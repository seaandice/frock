import sys, json, subprocess, threading
from pathlib import Path
import sqlite3
from photo_inbox import Inbox
from photo_tools import save_photo
from operations import DesktopOperations
from workspace import OfficePreview, entry_kind

class MacPreview(OfficePreview):
    def render(self, path, page, refresh=False):
        if path.suffix.lower() != '.pdf':
            return super().render(path, page, refresh)
        renderer = Path(__file__).parent.parent / 'MacOS' / 'PDFRender'
        result = subprocess.check_output([str(renderer), str(path), str(page)], timeout=20)
        number, total, image = result.split()
        return dict(page=int(number), pages=int(total), image='data:image/jpeg;base64,' + image.decode('ascii'))


lock = threading.Lock()
def send(**data):
    with lock:
        print(json.dumps(data), flush=True)

def ask(kind, title, name=''):
    send(dialog=kind, title=title, name=name)
    while True:
        line = sys.stdin.readline()
        if not line:
            sys.exit()
        data = json.loads(line)
        if 'answer' in data:
            return data['answer']
        pending.append(data)

class Monitor:
    def __init__(self):
        self.clear()
        threading.Thread(target=self.poll, daemon=True).start()
    def clear(self): self.state = None
    def watch(self, workspace, paths):
        self.state = (workspace, {".", *paths})
    def poll(self):
        import time
        previous, cache = None, {}
        while True:
            time.sleep(1)
            state = self.state
            if not state: continue
            workspace, paths = state
            if previous is not workspace: cache = {}
            previous = workspace
            changes = []
            for path in paths:
                try:
                    stamp = workspace.resolve(path).stat().st_mtime_ns
                    if cache.get(path) == stamp: continue
                    folder = workspace.list(path)
                except (OSError, ValueError, RuntimeError):
                    stamp, folder = -1, None
                if cache.get(path) != stamp:
                    changes.append(dict(path=path, folder=folder))
                    cache[path] = stamp
            if changes and self.state is state:
                host.publish_workspace_changes(str(workspace.root), changes)

class Host(DesktopOperations):
    @property
    def workspace(self):
        return getattr(self,'_workspace',None)

    @workspace.setter
    def workspace(self,value):
        with self.inbox.lock:
            if self.workspace is not value and self.inbox.receiver:
                self.inbox.stop()
            self._workspace=value

    native_models = True
    window = view = True
    autosave = Path.home()/'Library/Application Support/frock/autosave.json'
    def create_monitor(self): return Monitor()
    def workspace_action(self, action, payload):
        if action not in ("workspacePhotoInbox", "workspaceRevealFile"):
            return super().workspace_action(action, payload)
        ws = self.workspace
        if not ws or payload.get("root") != str(ws.root):
            raise ValueError("项目已切换，请返回当前项目后再试。")

        if action == "workspacePhotoInbox" and payload.get("op") == "export":
            saved = save_photo(self.inbox, payload.get("ids"), ask)
            self.notify(action=action, requestId=payload["requestId"], saved=saved)
            return

        def work():
            try:
                if self.workspace is not ws:
                    raise ValueError("项目已切换。")
                if action == "workspaceRevealFile":
                    relative = payload.get("path")
                    path = ws.resolve(relative)
                    if (not path.is_file() or not entry_kind(path) or
                            path != ws.root / relative or any(part.startswith('.') for part in Path(relative).parts)):
                        raise ValueError("请选择项目内的普通文件。")
                    if self.workspace is not ws:
                        raise ValueError("项目已切换。")
                    result = subprocess.run(["/usr/bin/open", "-R", str(path)], timeout=10,
                                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    if result.returncode:
                        raise ValueError("未能在访达中定位该文件。")
                    reply = {}
                elif payload.get("op") == "start":
                    with self.inbox.lock:
                        if self.workspace is not ws:
                            raise ValueError("项目已切换。")
                        reply = self.inbox.run(payload, ws.root)
                else:
                    reply = self.inbox.run(payload, ws.root)
            except Exception as exc:
                reply = {"error": str(exc)[:240] or "操作未完成，请稍后重试。"}
            self.notify(action=action, requestId=payload["requestId"], **reply)
        self.documents.submit(work)

    def dispatch(self, callback, *args): callback(*args)
    def notify(self, **detail): send(result=detail)
    def choose_folder(self, title='打开项目文件夹'):
        value = ask('folder', title)
        return Path(value) if value else None
    def choose_project_name(self): return ask('name', '新项目名称')
    def choose_file(self, saving, filename=None, title=None):
        value = ask('save' if saving else 'open', title or '选择白板', filename or '')
        return Path(value) if value else None
    def rename_entry(self, source, destination):
        if destination.exists() and not source.samefile(destination): raise FileExistsError(destination)
        source.rename(destination)
    def open_link(self, url): subprocess.Popen(['/usr/bin/open', str(url)], stdout=subprocess.DEVNULL)
    edit_office = open_link

pending = []
host = Host()
host.inbox = Inbox(host.autosave.parent)
host.autosave.parent.mkdir(parents=True, exist_ok=True)
host.init_operations()
host.office_preview = MacPreview()
db = sqlite3.connect(host.autosave.with_name("reading.sqlite"))
db.execute("CREATE TABLE IF NOT EXISTS positions(path TEXT PRIMARY KEY, data TEXT)")
positions = {k: json.loads(v) for k,v in db.execute("SELECT path,data FROM positions")}
send(initial=dict(host.load_initial(), readingPositions=positions, photoInbox=True))
while True:
    if pending:
        payload = pending.pop(0)
    else:
        line = sys.stdin.readline()
        if not line: break
        payload = json.loads(line)
    if payload.get("action") in ("aiSettings","aiFetch","aiTest","aiModels","aiCancel"):
        continue  # handled by the Mac app before the Python host
    if payload.get("action") == "readingPositions":
        try:
            with db:
                db.executemany("INSERT OR REPLACE INTO positions VALUES (?,?)",
                    [(k,json.dumps(v)) for k,v in payload["entries"].items() if isinstance(v,dict)])
        except sqlite3.Error as exc:
            print(exc, file=sys.stderr)
        continue
    try: host.handle_payload(payload)
    except Exception as exc: host.notify(action=payload.get('action'), requestId=payload.get('requestId'), error=str(exc))

host.inbox.stop()
