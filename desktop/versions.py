"""Device-local checkpoints. All instances of the Mac app use the same write lock."""
from contextlib import closing, contextmanager
from hashlib import sha256
from pathlib import Path
import os
import sqlite3
import time
import zlib

MAX_VERSIONS = 60
MAX_BYTES = 160 * 1024 * 1024

@contextmanager
def archive(autosave):
    parent = Path(autosave).parent
    parent.mkdir(parents=True, exist_ok=True)
    path = parent / 'versions.sqlite'
    try:
        fd = os.open(path, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600)
    except FileExistsError:
        pass
    else:
        os.close(fd)
    try:
        with closing(sqlite3.connect(path, timeout=8)) as db, db:
            db.execute('CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, '
                       'path TEXT NOT NULL, stamp INTEGER, reason TEXT, digest TEXT, size INTEGER, body BLOB)')
            db.execute('CREATE INDEX IF NOT EXISTS by_document ON history(path,id)')
            db.execute('BEGIN IMMEDIATE')
            yield db
    except sqlite3.Error as exc:
        raise OSError('本机版本库暂不可用，未继续覆盖。' + str(exc)) from exc

def keep(db, path, data, reason='保存前'):
    name = str(path)
    digest = sha256(data).hexdigest()
    latest = db.execute('SELECT digest FROM history WHERE path=? ORDER BY id DESC LIMIT 1',(name,)).fetchone()
    if latest and latest[0] == digest:
        return
    packed = zlib.compress(data, 1)
    db.execute('INSERT INTO history(path,stamp,reason,digest,size,body) VALUES (?,?,?,?,?,?)',
               (name, time.time_ns()//1000000, reason, digest, len(data), packed))
    # Always keep the most recent edits. Thin older checkpoints by time,
    # preserving the start of a writing session even under frequent autosave.
    rows = list(db.execute('SELECT id,stamp FROM history WHERE path=? ORDER BY id DESC', (name,)))
    if len(rows) > MAX_VERSIONS:
        recent = max(1, MAX_VERSIONS // 2)
        selected = {i for i,_ in rows[:recent]}
        for span in (86400000, 3600000, 300000, 0):
            buckets = {}
            for i,stamp in rows[recent:]:
                buckets[stamp // span if span else i] = i
            for i in buckets.values():
                if len(selected) >= MAX_VERSIONS:
                    break
                selected.add(i)
        db.executemany('DELETE FROM history WHERE id=?', [(i,) for i,_ in rows if i not in selected])
    total = db.execute('SELECT SUM(length(body)) FROM history').fetchone()[0]
    if total > MAX_BYTES:
        for index, size in db.execute('SELECT id,length(body) FROM history ORDER BY id').fetchall():
            db.execute('DELETE FROM history WHERE id=?',(index,))
            total -= size
            if total <= MAX_BYTES:
                break

def versions(autosave,path,index=None,*,for_copy=False):
    with archive(autosave) as db:
        if index is None:
            rows = db.execute('SELECT id,stamp,reason,size FROM history WHERE path=? ORDER BY id DESC',(str(path),))
            return dict(entries=[dict(id=i,stamp=t,reason=r,size=s) for i,t,r,s in rows])
        row = db.execute('SELECT digest,body FROM history WHERE path=? AND id=?',(str(path),int(index))).fetchone()
        if row is None:
            raise ValueError('该版本已过期，请刷新')
        try:
            data = zlib.decompress(row[1])
        except zlib.error as exc:
            raise ValueError('历史版本损坏') from exc
        if sha256(data).hexdigest() != row[0]:
            raise ValueError('历史版本不完整')
        return dict(text=data.decode('utf-8' if for_copy else 'utf-8-sig'))

def checkpoint(autosave,path,revision,content,kind):
    """Commit the backup before writing. Caller rechecks the current bytes under the lock."""
    with archive(autosave) as db:
        raw = path.read_bytes()
        conflict = sha256(raw).hexdigest() != revision
        if conflict:
            keep(db,path,content.encode('utf-8'),'冲突草稿')
        else:
            keep(db,path,raw)
    if conflict:
        raise ValueError(kind+'已在其他位置更改，未覆盖原件。已保留冲突草稿，请另存副本。')
