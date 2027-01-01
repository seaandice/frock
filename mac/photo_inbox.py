"""Mac-local, opt-in photo drop. Project sharing requires a separate temporary pairing.
Each window owns its listener. All projects share an inbox outside the workspace.
"""
import base64
import contextlib
import fcntl
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
import sqlite3
import ssl
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlencode

import photo_tools
from mobile_notes import ProjectDrop

PORT = 48672
LIMIT = 10 * 1024 * 1024
LIFETIME = 30 * 60
LOCAL = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
PHOTO = re.compile(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}")


def private(address):
    return any(ipaddress.ip_address(address) in net for net in LOCAL)


def interfaces():
    try:
        text = subprocess.check_output(['/sbin/ifconfig', '-a'], timeout=4, encoding='utf8')
    except (OSError, subprocess.SubprocessError):
        return []
    names = []
    selected = False
    for line in text.splitlines():
        if line and not line[0].isspace():
            selected = bool(re.match(r'en\d+:', line))
        parts = line.split()
        if selected and len(parts)>1 and parts[0]=='inet' and private(parts[1]):
            names.append(parts[1])
    return list(dict.fromkeys(names))


def tls_identity(directory, renew=False):
    # Keep the credentials in a private directory, never in a note or web storage.
    pem = directory/'identity.pem'
    secret = directory/'token'
    if not pem.is_file() or subprocess.run(
            ['/usr/bin/openssl','x509','-noout','-checkend','3600','-in',str(pem)],
            stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=5).returncode:
        with tempfile.TemporaryDirectory(dir=directory) as path:
            cert, key = Path(path)/'cert', Path(path)/'key'
            subprocess.run(['/usr/bin/openssl','req','-x509','-newkey','rsa:2048','-nodes',
                            '-sha256','-days','730','-subj','/CN=frock local inbox',
                            '-keyout',str(key),'-out',str(cert)],check=True,timeout=18,
                           stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            with tempfile.NamedTemporaryFile(dir=directory,delete=False) as f:
                f.write(cert.read_bytes()+key.read_bytes())
            os.replace(f.name,pem)
    if renew or not secret.is_file():
        with tempfile.NamedTemporaryFile(dir=directory,delete=False) as f:
            f.write(secrets.token_urlsafe(32).encode('ascii'))
        os.replace(f.name,secret)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(pem)
    marker = "-----END CERTIFICATE-----"
    der = ssl.PEM_cert_to_DER_cert(pem.read_text().split(marker)[0]+marker)
    return ctx, hashlib.sha256(der).hexdigest(), secret.read_text()


class Upload(BaseHTTPRequestHandler):
    server_version = 'frock'
    sys_version = ''

    def log_message(self, *args):
        pass

    def respond(self, status, **fields):
        data = json.dumps(dict(ok=status in (200,201), **fields)).encode('ascii')
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        self.close_connection = True
        # A client can still be writing a rejected request. Drain only a bounded
        # amount for a short time so a TCP reset does not hide the status code.
        if not getattr(self, 'consumed', False):
            length=self.headers.get('Content-Length','')
            if re.fullmatch(r'[0-9]{1,10}',length):
                left=min(int(length),LIMIT)
                end=time.monotonic()+0.4
                while left and time.monotonic()<end:
                    self.connection.settimeout(max(.01,end-time.monotonic()))
                    chunk=self.rfile.read1(min(65536,left))
                    if not chunk:
                        break
                    left-=len(chunk)

    def project(self,service):
        drop=service.project
        if drop is None:
            return self.respond(403)
        length=self.headers.get('Content-Length','')
        if (self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length', []))!=1
                or not re.fullmatch(r'[0-9]{1,10}',length)):
            return self.respond(400)
        total=int(length)
        query=self.path=='/v1/project'
        if query:
            if not 0<total<=16384 or self.headers.get_content_type()!='application/json':
                return self.respond(400)
            size=total
        else:
            size=self.headers.get('X-Note-Size','')
            if (not re.fullmatch('[0-9]{1,6}',size) or not 1<=int(size)<=384*1024
                    or not 0<total-int(size)<=LIMIT or self.headers.get_content_type()!='application/octet-stream'):
                return self.respond(413)
            size=int(size)
        try:
            data=json.loads(self.rfile.read(size).decode('utf8'))
            if not isinstance(data,dict):
                return self.respond(400)
            if not query:
                uid=self.headers.get('X-Note-Id','')
                photo=self.rfile.read(total-size)
                if (not PHOTO.fullmatch(uid) or len(photo)!=total-size or not photo.startswith(b'\xff\xd8\xff')
                        or not photo.endswith(b'\xff\xd9')):
                    return self.respond(422)
                digest=hashlib.sha256(photo).hexdigest()
                jpeg=photo_tools.image_bytes(photo_tools.invoke("incoming",photo)["image"])
            self.consumed=True
            with service.inbox.lock:
                if service is not service.inbox.receiver or not service.active():
                    return self.respond(403)
                if query:
                    status,reply=drop.query(data)
                else:
                    with service.inbox.database() as db:
                        status,reply=drop.save(db,data,uid,digest,photo if data.get('format')=='html' else jpeg)
            if not service.active():
                return self.respond(403)
            return self.respond(status,**reply)
        except (ValueError,TypeError,RecursionError,FileNotFoundError,NotADirectoryError):
            return self.respond(422)
        except (sqlite3.Error,OSError):
            return self.respond(507)

    def do_POST(self):
        service = self.server
        if self.path not in ('/v1/photos','/v1/project','/v1/note'):
            return self.respond(404)
        if not service.active() or not secrets.compare_digest(
                self.headers.get('Authorization','').encode('utf8'), service.authorization):
            return self.respond(401)
        if self.path!='/v1/photos':
            return self.project(service)
        uid = self.headers.get("X-Photo-Id","")
        length = self.headers.get("Content-Length","")
        if (not PHOTO.fullmatch(uid) or self.headers.get('Transfer-Encoding') or
                len(self.headers.get_all('Content-Length', [])) != 1 or not re.fullmatch(r'\d{1,10}',length)):
            return self.respond(400)
        if not 0 < int(length) <= LIMIT:
            return self.respond(413)
        if self.headers.get_content_type()!='image/jpeg':
            return self.respond(415)
        raw = self.rfile.read(int(length))
        self.consumed = True
        if len(raw)!=int(length) or not raw.startswith(b'\xff\xd8\xff') or not raw.endswith(b'\xff\xd9'):
            return self.respond(422)
        try:
            status = service.inbox.accept(service, uid, raw)
        except ValueError:
            return self.respond(422)
        except (sqlite3.Error, OSError):
            return self.respond(507)
        return self.respond(status,id=uid)


class Receiver(ThreadingHTTPServer):
    # Avoid blocking the accept loop on TLS negotiation or a slow upload.
    daemon_threads = True
    request_queue_size = 6
    allow_reuse_address = True

    def __init__(self, inbox, address, ctx, token, port, duration):
        self.slots = threading.BoundedSemaphore(4)
        self.ctx = ctx
        self.inbox = inbox
        self.project = None
        self.deadline = time.time()+duration
        self.authorization = b'Bearer '+token.encode('ascii')
        self.halt = threading.Event()
        super().__init__((address,port),Upload)
        self.timeout = .3

    def active(self):
        return not self.halt.is_set() and self.deadline > time.time()

    def verify_request(self, sock, peer):
        return self.active() and (private(peer[0]) or peer[0]=='127.0.0.1')

    def process_request(self, sock, peer):
        if not self.slots.acquire(False):
            self.shutdown_request(sock)
            return
        super().process_request(sock,peer)

    def process_request_thread(self, sock, peer):
        try:
            sock.settimeout(15)
            with self.ctx.wrap_socket(sock,server_side=True) as stream:
                if self.active():
                    self.finish_request(stream,peer)
        except (OSError,ValueError):
            pass
        finally:
            sock.close()
            self.slots.release()

    def serve(self):
        try:
            while self.active():
                self.handle_request()
        finally:
            self.halt.set()
            self.server_close()


class Inbox:
    def __init__(self, parent):
        self.directory = Path(parent)/'PhotoInbox'
        self.lock = threading.RLock()
        self.receiver = self.worker = self.session = None
        self.pair = None

    def prepare(self):
        self.directory.mkdir(mode=0o700,parents=True,exist_ok=True)
        if self.directory.is_symlink():
            raise ValueError('请检查本机照片收件目录。')
        with self.database() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS photos(
                id TEXT PRIMARY KEY, digest TEXT, received INTEGER, archived INTEGER,
                image BLOB, thumb TEXT)""")

    @contextlib.contextmanager
    def database(self):
        with contextlib.closing(sqlite3.connect(self.directory/'inbox.sqlite',timeout=5)) as db:
            with db:
                yield db

    def accept(self, server, uid, raw):
        digest = hashlib.sha256(raw).hexdigest()
        with self.database() as db:
            duplicate = db.execute('SELECT digest FROM photos WHERE id=?',(uid,)).fetchone()
            if duplicate:
                return 200 if duplicate[0]==digest else 409
        # Only normalized, orientation-corrected JPEGs enter the queue.
        result = photo_tools.invoke("incoming", raw)
        img = photo_tools.image_bytes(result["image"])
        with self.lock, self.database() as db:
            if server is not self.receiver or not server.active():
                return 403
            db.execute('BEGIN IMMEDIATE')
            duplicate = db.execute('SELECT digest FROM photos WHERE id=?',(uid,)).fetchone()
            if duplicate:
                return 200 if duplicate[0]==digest else 409
            n, size = db.execute('SELECT COUNT(*),coalesce(SUM(length(image)),0) FROM photos').fetchone()
            if n>=300 or size+len(img)>512*1024**2:
                return 507
            db.execute('INSERT INTO photos VALUES(?,?,?,0,?,?)',
                       (uid,digest,time.time_ns()//1000000,img,result['thumbnail']))
        return 201

    def _exclusive(self):
        # A different project window must not rotate a live pairing.
        file = (self.directory/'listener.lock').open('a')
        try:
            fcntl.flock(file,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError:
            file.close()
            raise ValueError("另一扇 frock 窗口正在接收，请先在该窗口停止。")
        return file

    def start(self, address, port=PORT, duration=LIFETIME, project=None):
        with self.lock:
            self.stop()
            self.session=self._exclusive()
            try:
                ctx,pin,token = tls_identity(self.directory)
                if project is not None:
                    token=secrets.token_urlsafe(32)
                server = Receiver(self,address,ctx,token,port,duration)
                server.project=project
                self.receiver=server
                url='frock://receive?'+urlencode(dict(host=address,port=server.server_port,pin=pin,token=token))
                qr=photo_tools.invoke('pairQR',url.encode('ascii'))['qr']
                self.pair=dict(address=address,until=int(server.deadline*1000),qr=qr,link=url)
                if project is not None:
                    self.pair.update(mode=project.mode,project=project.root.name)
                self.worker=threading.Thread(target=server.serve,daemon=True)
                self.worker.start()
                threading.Thread(target=self.expire,args=(server,),daemon=True).start()
            except Exception:
                self.stop()
                raise

    def expire(self,server):
        server.halt.wait(max(0,server.deadline-time.time()))
        with self.lock:
            if self.receiver is server:
                self.stop()

    def stop(self):
        with self.lock:
            if self.receiver:
                self.receiver.halt.set()
                if self.worker and self.worker.is_alive():
                    self.worker.join(1.2)
                self.receiver.server_close()
            if self.session:
                self.session.close()
            self.receiver=self.worker=self.session=self.pair=None

    def run(self, data, root=None):
        self.prepare()
        op = data.get('op','list')
        ids = data.get('ids',[])
        if (not isinstance(ids,list) or len(ids)>12 or
                not all(isinstance(x,str) and PHOTO.fullmatch(x) for x in ids) or len(set(ids))!=len(ids)):
            raise ValueError('照片编号无效。')
        if op=='load':
            with self.database() as db:
                pages=[]
                for uid in ids:
                    row=db.execute('SELECT image,received FROM photos WHERE id=?',(uid,)).fetchone()
                    if not row:
                        raise ValueError('有照片已移除，请刷新后重新选择。')
                    pages.append(dict(inboxId=uid, image='data:image/jpeg;base64,'+
                                      base64.b64encode(row[0]).decode('ascii'), received=row[1]))
                return dict(pages=pages)
        if op in ('archive','restore','delete'):
            with self.database() as db:
                if op=='delete':
                    db.executemany('DELETE FROM photos WHERE id=?',[(x,) for x in ids])
                else:
                    db.executemany('UPDATE photos SET archived=? WHERE id=?',[(int(op=='archive'),x) for x in ids])
        elif op=='start':
            address=data.get('address')
            if address not in interfaces():
                raise ValueError('未找到这个局域网地址，请连接 Wi-Fi 后刷新。')
            try:
                mode=data.get('mode','photos')
                if mode=='photos':
                    self.start(address)
                elif root is not None:
                    self.start(address,project=ProjectDrop(root,mode))
                else:
                    raise ValueError('请先打开项目。')
            except (OSError,subprocess.SubprocessError) as exc:
                raise ValueError('无法开启接收，请检查局域网权限、端口和本机证书。') from exc
        elif op=='stop':
            self.stop()
        elif op=='revoke':
            self.stop()
            with self._exclusive():
                (self.directory/'token').unlink(missing_ok=True)
        elif op not in ('list','watch'):
            raise ValueError('未知收件操作。')
        with self.lock:
            pair=self.pair
        with self.database() as db:
            db.execute("BEGIN")
            metadata=db.execute("SELECT id,received,archived FROM photos ORDER BY rowid").fetchall()
            version=hashlib.sha256(json.dumps(metadata).encode('ascii')).hexdigest()
            done=sum(row[2] for row in metadata)
            result=dict(pending=len(metadata)-done,archived=done,version=version,
                        until=pair['until'] if pair else 0)
            if op=='watch' and data.get('version')==version:
                return result
            if op!='watch':
                result['addresses']=interfaces()
            if op in ('start','list') and pair:
                result['pair']=pair
            if op!='watch' or 'version' in data:
                result['photos']=[dict(id=i,received=t,archived=bool(a),thumb=b) for i,t,a,b in
                                  db.execute('SELECT id,received,archived,thumb FROM photos ORDER BY received DESC,rowid DESC')]
            return result

