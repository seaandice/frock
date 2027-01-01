"""Watch visible project folders with Gio on Linux."""
from gi.repository import Gio, GLib


class WorkspaceMonitor:
    TREE_EVENTS = {
        Gio.FileMonitorEvent.CREATED, Gio.FileMonitorEvent.DELETED, Gio.FileMonitorEvent.RENAMED,
        Gio.FileMonitorEvent.MOVED_IN, Gio.FileMonitorEvent.MOVED_OUT, Gio.FileMonitorEvent.UNMOUNTED,
    }

    def __init__(self, publish):
        self.publish = publish
        self.workspace = None
        self.monitors = {}
        self.pending = set()
        self.timer = 0

    def clear(self):
        if self.timer:
            GLib.source_remove(self.timer)
            self.timer = 0
        for monitor in self.monitors.values():
            monitor.cancel()
        self.monitors.clear()
        self.pending.clear()
        self.workspace = None

    def watch(self, workspace, paths):
        if self.workspace is not workspace:
            self.clear()
            self.workspace = workspace
        paths = {".", *paths}
        for path in self.monitors.keys() - paths:
            self.monitors.pop(path).cancel()
        self.pending.intersection_update(paths)
        for path in paths - self.monitors.keys():
            try:
                directory = workspace.resolve(path)
                monitor = Gio.File.new_for_path(str(directory)).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES)
                monitor.connect("changed", self.changed, path)
                self.monitors[path] = monitor
            except (OSError, ValueError, RuntimeError, GLib.Error):
                pass
        # Scan after installing new watches so activity during folder expansion is caught.
        self.pending.update(paths)
        self.schedule()

    def changed(self, monitor, file, other, event, path):
        if self.monitors.get(path) is not monitor or event not in self.TREE_EVENTS:
            return
        if event == Gio.FileMonitorEvent.UNMOUNTED or any(
            item is not None and not item.get_basename().startswith(".") for item in (file, other)
        ):
            self.pending.add(path)
            self.schedule()

    def schedule(self):
        if not self.timer:
            self.timer = GLib.timeout_add(100, self.refresh)

    def refresh(self):
        self.timer = 0
        changes = []
        for path in sorted(self.pending):
            try:
                folder = self.workspace.list(path)
            except (FileNotFoundError, NotADirectoryError, ValueError, RuntimeError):
                folder = None
                monitor = self.monitors.pop(path, None)
                if monitor:
                    monitor.cancel()
            except OSError:
                continue
            changes.append({"path": path, "folder": folder})
        self.pending.clear()
        if changes:
            self.publish(str(self.workspace.root), changes)
        return GLib.SOURCE_REMOVE
