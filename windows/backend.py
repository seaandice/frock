"""Run frock's local file service for the Windows desktop window."""
import json
import os
from pathlib import Path
from queue import Empty, Queue
import sys
from threading import Thread
from time import monotonic
from urllib.parse import urlsplit

from operations import DesktopOperations


class DirectoryMonitor:
    def __init__(self, publish):
        self.publish = publish
        self.clear()

    def clear(self):
        self.workspace = None
        self.listings = {}

    def watch(self, workspace, paths):
        self.workspace = workspace
        self.listings = dict.fromkeys({".", *paths}, False)
        self.refresh()

    def refresh(self):
        if self.workspace is None:
            return
        changes = []
        for path, previous in self.listings.items():
            try:
                folder = self.workspace.list(path)
            except (FileNotFoundError, NotADirectoryError, ValueError, RuntimeError):
                folder = None
            except OSError:
                continue
            if folder != previous:
                self.listings[path] = folder
                changes.append({"path": path, "folder": folder})
        if changes:
            self.publish(str(self.workspace.root), changes)


class WindowsHost(DesktopOperations):
    def __init__(self, autosave):
        self.autosave = autosave
        self.window = self.view = object()
        self.commands = Queue()
        self.dialog_results = Queue()
        self.init_operations()

    def create_monitor(self):
        return DirectoryMonitor(self.publish_workspace_changes)

    def dispatch(self, callback, *args):
        self.commands.put(lambda: callback(*args))

    def send(self, kind, **detail):
        print(json.dumps({"kind": kind, **detail}), flush=True)

    def notify(self, **detail):
        self.send("result", detail=detail)

    def dialog(self, method, **options):
        self.send("dialog", method=method, options=options)
        return self.dialog_results.get()

    def choose_folder(self, title="打开项目文件夹"):
        path = self.dialog("folder", title=title)
        return Path(path) if path else None

    def choose_project_name(self):
        return self.dialog("name")

    def choose_file(self, saving, filename=None, title=None):
        path = self.dialog("save" if saving else "open",
                           title=title, filename=filename,
                           folder=str(self.workspace.root) if self.workspace else None)
        return Path(path) if path else None

    def rename_entry(self, source, destination):
        source.rename(destination)

    def open_link(self, url):
        # Only allow the checked HTTP(S) URL to be launched by the desktop shell.
        if urlsplit(url).scheme not in {"http", "https"}:
            raise ValueError("仅支持 HTTP 和 HTTPS 网页")
        self.dialog("link", url=url)

    def edit_office(self, path):
        os.startfile(path)

    def read_commands(self):
        for line in sys.stdin:
            try:
                message = json.loads(line)
                if message["kind"] == "dialog":
                    self.dialog_results.put(message["value"])
                elif message["kind"] == "action" and isinstance(message["payload"], dict):
                    self.dispatch(self.handle_payload, message["payload"])
            except (ValueError, KeyError, TypeError):
                continue
        self.dialog_results.put(None)
        self.commands.put(None)

    def run(self):
        Thread(target=self.read_commands, daemon=True).start()
        self.send("ready", initial=self.load_initial())
        next_refresh = monotonic() + 0.5
        while True:
            try:
                callback = self.commands.get(timeout=max(0, next_refresh - monotonic()))
            except Empty:
                pass
            else:
                if callback is None:
                    break
                callback()
            if monotonic() >= next_refresh:
                self.workspace_monitor.refresh()
                next_refresh = monotonic() + 0.5


if __name__ == "__main__":
    WindowsHost(Path(sys.argv[1])).run()
