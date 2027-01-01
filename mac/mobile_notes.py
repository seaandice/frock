"""Short-lived access to one project. Only new notes can be published."""
from base64 import b64encode
from contextlib import contextmanager
from html import escape
import hashlib
import json
import os
import re
import secrets
import stat

from photo_tools import slug

MAX_FILE = 512 * 1024
MAX_NOTE = 96 * 1024
PAGE = 80
DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def component(name):
    if (not isinstance(name, str) or not name or name.startswith('.') or
            any(c in '/\\:\x00' or ord(c)<32 for c in name) or len(name.encode()) > 255):
        raise ValueError('path')
    return name


def allowed_folder(name):
    return name.casefold() != 'assets' and not name.lower().endswith(('.app','.bundle','.photoslibrary'))


def note_folder(name):
    if not isinstance(name, str):
        raise ValueError('folder')
    name = component(name.strip())
    if not allowed_folder(name) or name != slug(name):
        raise ValueError('folder')
    return name


def parts(path):
    if path == '.':
        return []
    if not isinstance(path, str) or len(path.encode()) > 3000 or path.count('/') >= 48:
        raise ValueError('path')
    return [component(name) for name in path.split('/')]


def read_file(folder, name):
    fd = os.open(component(name), os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=folder)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > MAX_FILE:
            raise ValueError('unavailable')
        raw = stream.read(MAX_FILE + 1)
        if len(raw) > MAX_FILE or b'\0' in raw:
            raise ValueError('unavailable')
        return raw.decode('utf-8-sig')


def names(folder, browse, page):
    if type(page) is not int or not 0 <= page <= 10000:
        raise ValueError('page')
    rows = []
    for name in os.listdir(folder):
        if name.startswith('.'):
            continue
        try:
            info = os.stat(component(name), dir_fd=folder, follow_symlinks=False)
        except (OSError, ValueError):
            continue
        if stat.S_ISDIR(info.st_mode):
            if not allowed_folder(name):
                continue
            kind = 'folder'
        elif (browse and stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and
              name.lower().endswith(('.md','.canvas'))):
            kind = name.lower().rsplit('.',1)[1]
        else:
            continue
        rows.append(dict(name=name,kind=kind,size=info.st_size))
    rows.sort(key=lambda r: (r['kind']!='folder', r['name'].casefold(), r['name']))
    start = page * PAGE
    return dict(entries=rows[start:start+PAGE], more=len(rows)>start+PAGE)


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch('[a-zA-Z0-9_-]{1,48}',value):
        raise ValueError('id')
    return value


def photo_html(title, jpeg, caption):
    """Portable, script-free image and caption for older phone clients."""
    encoded = b64encode(jpeg).decode("ascii")
    return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{escape(title)}</title>
<style>body{{max-width:60rem;margin:auto;padding:1.5rem;font:1rem/1.6 system-ui;overflow-wrap:anywhere}}
h1{{font-size:1.4rem}}img{{max-width:100%;height:auto}}p{{white-space:pre-wrap}}</style></head>
<body><h1>{escape(title)}</h1><img alt="照片" src="data:image/jpeg;base64,{encoded}"><p>{escape(caption)}</p></body></html>'''.encode("utf-8")


def note_bytes(meta, image, label="照片"):
    text = meta.get('content')
    if not isinstance(text,str) or len(text.encode()) > MAX_NOTE or '\0' in text:
        raise ValueError('note')
    if meta['format']=='html':
        # This is a plain caption. The trusted local template is applied only after deduplication.
        return text.encode()
    if meta['format']=='md':
        return (text.rstrip()+'\n\n!['+label+']('+image+')\n').encode()
    # Reconstruct a plain text board, ignoring external references and app commands.
    raw=json.loads(text)
    if (not isinstance(raw,dict) or not isinstance(raw.get('nodes'),list) or
        not 1<=len(raw['nodes'])<=60 or not isinstance(raw.get('edges'),list) or len(raw['edges'])>100):
        raise ValueError('canvas')
    ids=set()
    nodes, edges=[],[]
    for n in raw['nodes']:
        if not isinstance(n,dict) or n.get('type')!='text':
            raise ValueError('card')
        uid=identifier(n.get('id'))
        if (uid in ids or any(type(n.get(k)) is not int or abs(n[k])>100000 for k in ['x','y','width','height'])
            or not 80<=n['width']<=2048 or not 60<=n['height']<=8192
            or not isinstance(n.get('moyuTitle',''),str) or not isinstance(n.get('text'),str)):
            raise ValueError('card')
        ids.add(uid)
        node={k:n[k] for k in ('id','x','y','type','width','height','text')}
        node['moyuTitle']=n.get('moyuTitle','')
        if n.get('color') in ['1','2','3','4','5','6']:
            node['color']=n['color']
        nodes.append(node)
    for e in raw['edges']:
        if (not isinstance(e,dict) or identifier(e.get('fromNode')) not in ids
            or identifier(e.get('toNode')) not in ids or e['fromNode']==e['toNode']):
            raise ValueError('edge')
        edges.append(dict(id='edge'+str(len(edges)),fromNode=e['fromNode'],toNode=e['toNode'],
                          fromSide='right',toSide='left'))
    source='source'
    while source in ids:
        source+='0'
    nodes.append(dict(id=source,type='file',file=image,x=nodes[0]['x'],y=nodes[0]['y']+nodes[0]['height']+56,
                      width=300,height=136,moyuTitle=label))
    return (json.dumps(dict(nodes=nodes,edges=edges),ensure_ascii=False)+'\n').encode()


@contextmanager
def staged(directory, raw):
    name='.frock-'+secrets.token_hex(16)
    fd=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=directory)
    try:
        with os.fdopen(fd,'wb') as output:
            output.write(raw)
            output.flush()
            os.fsync(output.fileno())
        yield name
    finally:
        os.unlink(name,dir_fd=directory)


def publish(folder, title, fmt, uid, raw, jpeg):
    if fmt=='html':
        name=title+'.frock.html'
        with staged(folder,raw) as note:
            os.link(note,name,src_dir_fd=folder,dst_dir_fd=folder,follow_symlinks=False)
        return name
    try:
        os.mkdir('assets',0o755,dir_fd=folder)
    except FileExistsError:
        pass
    assets=os.open('assets', DIR_FLAGS, dir_fd=folder)
    try:
        image='frock-'+uid+'.jpg'
        with staged(assets,jpeg) as src, staged(folder,raw) as note:
            os.link(src,image,src_dir_fd=assets,dst_dir_fd=assets,follow_symlinks=False)
            try:
                for i in range(1,1001):
                    name=title+('' if i==1 else ' ('+str(i)+')')+'.'+fmt
                    try:
                        os.link(note,name,src_dir_fd=folder,dst_dir_fd=folder,follow_symlinks=False)
                        return name
                    except FileExistsError:
                        continue
                raise ValueError('duplicate')
            except Exception:
                if os.path.samestat(os.stat(src,dir_fd=assets),os.stat(image,dir_fd=assets,follow_symlinks=False)):
                    os.unlink(image,dir_fd=assets)
                raise
    finally:
        os.close(assets)


@contextmanager
def destination(parent, requested):
    if not requested:
        yield parent, ''
        return
    for i in range(1,1001):
        name=requested+('' if i==1 else ' ('+str(i)+')')
        try:
            os.mkdir(name,0o755,dir_fd=parent)
            break
        except FileExistsError:
            continue
    else:
        raise ValueError('duplicate')
    folder=os.open(name,DIR_FLAGS,dir_fd=parent)
    try:
        yield folder, name+'/'
    except Exception:
        # Clean up empty directories only. Never follow a link or remove a user's files.
        try:
            if 'assets' in os.listdir(folder):
                os.rmdir('assets',dir_fd=folder)
            if os.path.samestat(os.fstat(folder), os.stat(name,dir_fd=parent,follow_symlinks=False)):
                os.rmdir(name,dir_fd=parent)
        except OSError:
            pass
        raise
    finally:
        os.close(folder)


class ProjectDrop:
    def __init__(self, root, mode):
        if mode not in ('write','browse') or not root.name:
            raise ValueError('project')
        self.root=root
        self.identity=root.stat()
        self.mode=mode
        self.session=secrets.token_hex(16)

    @contextmanager
    def folder(self,path):
        fd=os.open(self.root,DIR_FLAGS)
        try:
            if not os.path.samestat(self.identity,os.fstat(fd)):
                raise ValueError('changed')
            for name in parts(path):
                if not allowed_folder(name):
                    raise ValueError('path')
                nxt=os.open(name,DIR_FLAGS,dir_fd=fd)
                os.close(fd)
                fd=nxt
            yield fd
        finally:
            os.close(fd)

    def query(self, args):
        path=args.get('path','.')
        if not (args.get('session')==self.session or
                (not args.get('session') and path=='.' and args.get('op')=='list')):
            return 409, {}
        with self.folder(path) as fd:
            if args.get('op')=='list':
                return 200,dict(names(fd,self.mode=='browse',args.get('page',0)),project=self.root.name,
                                session=self.session,browse=self.mode=='browse',namedNotes=True)
            if args.get('op')=='read' and self.mode=='browse':
                file=component(args.get('name'))
                if file.lower().endswith(('.md','.canvas')):
                    return 200,dict(content=read_file(fd,file),name=file)
            return 403,{}

    def save(self, db, args, uid, digest, jpeg):
        if self.session!=args.get('session'):
            return 409,{}
        path=args.get('path')
        fmt=args.get('format')
        if fmt not in ('md','canvas','html') or not isinstance(args.get('title'),str):
            raise ValueError('type')
        title=slug(args['title'])
        label=args['title'].strip()
        if fmt=='html' and (not label or len(label)>120 or '\0' in label):
            raise ValueError('title')
        requested=note_folder(args.get('folder',title)) if 'folder' in args or fmt=='html' else None
        raw=note_bytes(args,'assets/frock-'+uid+'.jpg')
        # A lost receipt must not create another file on retry. No note text in this table.
        fields=[str(self.root),self.identity.st_ino,path,fmt,title,digest]
        if requested:
            fields.extend([requested,label])
        header = json.dumps(fields,ensure_ascii=False).encode()
        stamp = hashlib.sha256(header + raw).hexdigest()
        with self.folder(path) as folder:
            db.execute('BEGIN IMMEDIATE')
            db.execute('CREATE TABLE IF NOT EXISTS published(id TEXT PRIMARY KEY, stamp TEXT, filename TEXT)')
            prior=db.execute('SELECT stamp,filename FROM published WHERE id=?',(uid,)).fetchone()
            if prior:
                if prior[0] != stamp:
                    # Before build 18 the image label participated in the upload receipt.
                    # Match a retry from an old phone without writing another file.
                    previous = note_bytes(args, 'assets/frock-'+uid+'.jpg', label='手写原稿')
                    if prior[0] != hashlib.sha256(header + previous).hexdigest():
                        return 409, {}
                return 200, dict(id=uid, name=prior[1])
            if fmt=='html':
                raw = photo_html(label, jpeg, raw.decode())
            with destination(folder,requested) as (target,prefix):
                file=prefix+publish(target,title,fmt,uid,raw,jpeg)
            db.execute('INSERT INTO published VALUES(?,?,?)',(uid,stamp,file))
        return 201,dict(id=uid,name=file)

