"""GTK entry point for frock."""
import json
import os
from pathlib import Path
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit2

from gtk_monitor import WorkspaceMonitor
from operations import DesktopOperations


APP_ID = "io.moyu.Canvas"
PAGE = Path(__file__).resolve().parents[1] / "dist" / "index.html"
DATA_HOME = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share")
AUTOSAVE = DATA_HOME / "moyu-canvas" / "board.json"


class CanvasApp(Gtk.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.HANDLES_COMMAND_LINE)
        self.sessions = {}

    def open_window(self, folder=None):
        slot = next(index for index in range(len(self.sessions) + 1) if index not in self.sessions)
        autosave = AUTOSAVE if slot == 0 else AUTOSAVE.parent / "windows" / str(slot) / "board.json"
        session = CanvasWindow(self, autosave, folder)
        self.sessions[slot] = session
        session.window.connect("destroy", lambda *_: self.sessions.pop(slot, None))

    def do_activate(self):
        self.open_window()

    def do_command_line(self, command_line):
        folders = []
        for argument in command_line.get_arguments()[1:]:
            folder = command_line.create_file_for_arg(argument).get_path()
            if not folder or not Path(folder).is_dir():
                command_line.printerr_literal(f"无法打开项目文件夹：{argument}\n")
                return 2
            folder = str(Path(folder).resolve())
            if folder not in folders:
                folders.append(folder)
        for folder in folders:
            self.open_window(folder)
        if not folders:
            self.activate()
        return 0


class CanvasWindow(DesktopOperations):
    platform_errors = (GLib.Error,)

    def __init__(self, app, autosave, folder):
        self.app = app
        self.autosave = autosave
        self.close_requested = False
        self.init_operations()
        self.build_window(folder)

    def create_monitor(self):
        return WorkspaceMonitor(self.publish_workspace_changes)

    def dispatch(self, callback, *args):
        GLib.idle_add(callback, *args)

    def handle_message(self, _manager, result):
        try:
            payload = json.loads(result.get_js_value().to_string())
        except ValueError:
            return
        if not isinstance(payload, dict):
            return
        action = payload.get("action")
        if action in {"markdownCloseReady", "markdownCloseBlocked"}:
            if self.close_requested:
                self.close_requested = False
                if action == "markdownCloseReady" and self.window is not None:
                    self.window.destroy()
            return
        if action == "newWindow":
            self.app.open_window()
            return
        if action == "openProjectWindows":
            dialog = Gtk.FileChooserNative.new("选择项目文件夹", self.window,
                                               Gtk.FileChooserAction.SELECT_FOLDER, "打开", "取消")
            dialog.set_select_multiple(True)
            try:
                folders = dialog.get_filenames() if dialog.run() == Gtk.ResponseType.ACCEPT else []
            finally:
                dialog.destroy()
            for folder in folders:
                self.app.open_window(folder)
            return
        self.handle_payload(payload)

    def request_close(self, window, _event):
        if self.close_requested:
            return True
        self.close_requested = True

        def checked(view, result, *_):
            if not self.close_requested or self.window is not window:
                return
            try:
                ready = view.evaluate_javascript_finish(result).to_boolean()
            except GLib.Error:
                ready = True
            if ready:
                self.close_requested = False
                window.destroy()

        self.view.evaluate_javascript(
            "window.dispatchEvent(new Event('frock-prepare-close', {cancelable: true}))",
            -1, None, None, None, checked,
        )
        return True

    def rename_entry(self, source, destination):
        Gio.File.new_for_path(str(source)).move(
            Gio.File.new_for_path(str(destination)), Gio.FileCopyFlags.NONE, None, None, None)

    def open_link(self, url):
        Gio.AppInfo.launch_default_for_uri(url, None)

    def edit_office(self, path):
        editor = next((app for desktop_id in (
            "wps-office-wps.desktop", "libreoffice-writer.desktop", "org.libreoffice.LibreOffice.writer.desktop",
        ) if (app := Gio.DesktopAppInfo.new(desktop_id))), None)
        if editor is None:
            raise ValueError("请安装 WPS Writer 或 LibreOffice Writer 以编辑该文档")
        if not editor.launch([Gio.File.new_for_path(str(path))], None):
            raise OSError("无法打开办公软件")

    def build_window(self, folder):
        self.window = Gtk.ApplicationWindow(application=self.app, title="frock")
        self.window.connect("destroy", self.window_destroyed)
        self.window.connect("delete-event", self.request_close)
        self.window.set_default_size(1220, 800)
        self.window.set_size_request(560, 430)
        self.window.set_icon_from_file(str(Path(__file__).with_name("io.moyu.Canvas.svg")))

        manager = WebKit2.UserContentManager()
        manager.register_script_message_handler("canvas")
        manager.connect("script-message-received::canvas", self.handle_message)
        saved = self.load_initial()
        if folder is not None:
            saved["startupFolder"] = folder
        initial = "window.canvasInitial = JSON.parse(" + json.dumps(json.dumps(saved)) + ");"
        manager.add_script(WebKit2.UserScript.new(
            initial, WebKit2.UserContentInjectedFrames.TOP_FRAME,
            WebKit2.UserScriptInjectionTime.START, None, None,
        ))

        self.view = WebKit2.WebView.new_with_user_content_manager(manager)
        self.view.get_settings().set_allow_file_access_from_file_urls(True)
        if hasattr(self.view.get_settings(), "set_enable_media_stream"):
            self.view.get_settings().set_enable_media_stream(True)
        self.view.connect("permission-request", self.handle_permission)
        self.view.connect("decide-policy", self.navigation_policy)
        self.view.connect("context-menu", lambda *_: True)
        self.view.connect("notify::title", self.update_title)
        self.view.drag_dest_set(Gtk.DestDefaults.MOTION | Gtk.DestDefaults.DROP,
                                [Gtk.TargetEntry.new("text/uri-list", 0, 0)], Gdk.DragAction.COPY)
        self.view.connect("drag-data-received", self.receive_file_drop)
        self.window.add(self.view)
        self.window.show_all()
        self.view.load_uri(PAGE.as_uri())

    def update_title(self, view, _property):
        if self.window is not None:
            self.window.set_title(view.get_title() or "frock")

    def window_destroyed(self, _window):
        self.close_requested = False
        self.workspace_monitor.clear()
        self.window = None
        self.previews.shutdown(wait=False, cancel_futures=True)
        self.documents.shutdown(wait=False, cancel_futures=True)
        self.ai_requests.shutdown(wait=False, cancel_futures=True)

    def handle_permission(self, _view, request):
        # Voice input needs the microphone; every other permission stays denied.
        media = getattr(WebKit2, "MediaAccessPermissionRequest", None)
        if media is not None and isinstance(request, media):
            request.allow()
        else:
            request.deny()

    def navigation_policy(self, _view, decision, kind):
        if kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
            decision.ignore()
            return True
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
            request = decision.get_navigation_action().get_request()
            if request.get_uri() != PAGE.as_uri():
                decision.ignore()
                return True
        return False

    def notify(self, **detail):
        script = "window.dispatchEvent(new CustomEvent('canvas-result', {detail:" + json.dumps(detail) + "}));"
        if self.window is not None:
            self.view.evaluate_javascript(script, -1)

    def receive_file_drop(self, view, _context, x, y, selection, _info, _time):
        # The file tree is rendered in the WebView, so let it choose the destination.
        view.stop_emission_by_name("drag-data-received")
        uris = selection.get_uris()
        if uris:
            self.notify(action="fileDrop", x=x, y=y, uris=uris)

    def choose_folder(self, title="打开项目文件夹"):
        dialog = Gtk.FileChooserNative.new(title, self.window,
                                           Gtk.FileChooserAction.SELECT_FOLDER, "打开", "取消")
        try:
            if dialog.run() == Gtk.ResponseType.ACCEPT and dialog.get_filename():
                return Path(dialog.get_filename())
        finally:
            dialog.destroy()
        return None

    def choose_project_name(self):
        dialog = Gtk.Dialog(title="新建项目", transient_for=self.window, modal=True)
        dialog.add_button("取消", Gtk.ResponseType.CANCEL)
        dialog.add_button("创建项目", Gtk.ResponseType.OK)
        dialog.set_default_response(Gtk.ResponseType.OK)
        entry = Gtk.Entry(placeholder_text="项目名称", activates_default=True)
        entry.set_text("未命名项目")
        dialog.get_content_area().pack_start(entry, True, True, 12)
        dialog.show_all()
        entry.select_region(0, -1)
        entry.grab_focus()
        try:
            return entry.get_text().strip() if dialog.run() == Gtk.ResponseType.OK else None
        finally:
            dialog.destroy()

    def choose_file(self, saving, filename=None, title=None):
        dialog = Gtk.FileChooserNative.new(
            title or ("保存白板" if saving else "打开白板"), self.window,
            Gtk.FileChooserAction.SAVE if saving else Gtk.FileChooserAction.OPEN,
            "保存" if saving else "打开", "取消",
        )
        file_filter = Gtk.FileFilter()
        file_filter.set_name("白板文件 (*.canvas, *.json)")
        file_filter.add_pattern("*.[cC][aA][nN][vV][aA][sS]")
        file_filter.add_pattern("*.[jJ][sS][oO][nN]")
        dialog.add_filter(file_filter)
        if self.workspace:
            dialog.set_current_folder(str(self.workspace.root))
        if saving:
            dialog.set_current_name(filename)
            dialog.set_do_overwrite_confirmation(True)
        else:
            any_file = Gtk.FileFilter()
            any_file.set_name("所有文件")
            any_file.add_pattern("*")
            dialog.add_filter(any_file)
        try:
            if dialog.run() == Gtk.ResponseType.ACCEPT:
                selected = dialog.get_filename()
                if selected:
                    return Path(selected)
                raise OSError("请选择本地文件")
        finally:
            dialog.destroy()
        return None

if __name__ == "__main__":
    if not PAGE.is_file():
        sys.exit("缺少白板构建文件，请通过项目中的 launch.sh 启动。")
    if not Gtk.init_check()[0]:
        sys.exit("无法连接 Linux 图形桌面。请在桌面会话中运行 launch.sh。")
    sys.exit(CanvasApp().run(sys.argv))
