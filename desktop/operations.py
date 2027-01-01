"""Desktop operations shared by the GTK and Windows hosts."""
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from hashlib import sha256
from http.client import HTTPException
import json
import os
from itertools import count
from pathlib import Path
from subprocess import SubprocessError
import sys
import tempfile
from threading import BoundedSemaphore

from versions import archive, versions, checkpoint, keep
from web_preview import link_preview, web_url
from ai_service import load_settings as load_ai_settings
from ai_service import perform as perform_ai_request
from ai_service import save_settings as save_ai_settings
from workspace import (
    OfficePreview, Workspace, create_folder_with_calendar, entry_kind, publish_image as publish_new_file,
    image_directory as pinned_directory, markdown_for_save, markdown_from_code, markdown_preview,
    read_code, read_markdown, validate_name,
)


def is_logic_canvas(doc):
    return (isinstance(doc, dict) and doc.get("moyuDiagram") == "logic"
            and all(isinstance(doc.get(key), list) for key in ("nodes", "edges")))


def logic_content(raw):
    # The marker, not the suffix, survives external renames and Save As.
    if b'"moyuDiagram"' not in raw:
        return False
    try:
        return is_logic_canvas(json.loads(raw.decode("utf-8-sig")))
    except (ValueError, RecursionError):
        return False


def canvas_kind(raw, *, allow_legacy=True):
    """Classify by content, regardless of the filename chosen in Save As."""
    try:
        doc = json.loads(raw.decode("utf-8-sig"))
    except (ValueError, RecursionError):
        return None
    if not isinstance(doc, dict):
        return None
    if doc.get("moyuDiagram") == "logic" and not is_logic_canvas(doc):
        return None
    if not all(isinstance(doc.get(k, [] if allow_legacy else None), list) for k in ("nodes", "edges")):
        return None
    # Match parseCanvas when offering files for insertion. A broken diagram
    # should not leave a new, unreadable copy inside a Markdown document.
    node_ids = set()
    for collection, seen in (("nodes", node_ids), ("edges", set())):
        for item in doc.get(collection, []):
            if (not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"]
                    or item["id"] in seen or not isinstance(item.get("label", ""), str)):
                return None
            seen.add(item["id"])
            if collection == "edges":
                if not all(isinstance(item.get(k), str) and item[k] in node_ids for k in ("fromNode", "toNode")):
                    return None
                continue
            if not all(type(item.get(k)) in (int, float) and abs(item[k]) < 2**53 and int(item[k]) == item[k]
                       for k in ("x", "y", "width", "height")) or item["width"] <= 0 or item["height"] <= 0:
                return None
            kind = item.get("type")
            if kind not in ("group", "text", "file", "link"):
                return None
            if kind != "group" and not isinstance(item.get("url" if kind == "link" else kind), str):
                return None
    if doc.get("moyuDiagram") != "logic":
        return "board"
    mode = doc.get("moyuLogicMode", "circuit")
    return mode if mode in ("circuit", "free") else None


@lru_cache(maxsize=512)
def listed_canvas_kind(path, revision):
    # Only menu labels are cached, never the document or insertion checks.
    return canvas_kind(path.read_bytes())


def new_canvas_content(payload):
    if "logicDoc" not in payload:
        return b'{"nodes":[],"edges":[]}\n'
    doc = payload["logicDoc"]
    if not is_logic_canvas(doc):
        raise ValueError("逻辑图内容无效")
    return (json.dumps(doc, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode("utf-8")


def logic_filename(name):
    for suffix in (".logic.canvas", ".canvas"):
        if name.lower().endswith(suffix):
            name = name[:-len(suffix)]
            break
    return validate_name(name.strip()) + ".logic.canvas"


def publish_canvas(root, directory, name, content):
    """Publish a complete new file without replacing another window's work."""
    suffix = name[-len(".logic.canvas"):] if name.lower().endswith(".logic.canvas") else Path(name).suffix
    stem = name[:-len(suffix)]
    with pinned_directory(root, directory) as (folder, fd):
        for index in count(1):
            candidate = name if index == 1 else f"{stem} ({index}){suffix}"
            try:
                publish_new_file(folder, fd, candidate, content)
                return directory / candidate
            except FileExistsError:
                continue


def write_atomic(path, content):
    fd, temp = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def checked_write(autosave, path, revision, content, kind):
    checkpoint(autosave, path, revision, content, kind)
    with archive(autosave) as db:
        if sha256(path.read_bytes()).hexdigest() == revision:
            write_atomic(path, content)
            return
        keep(db, path, content.encode('utf-8'), '冲突草稿')
    raise ValueError(kind + "在保存时发生变化，已保留冲突草稿，未覆盖原件。")


class DesktopOperations:
    platform_errors = ()

    def init_operations(self):
        self.previews = ThreadPoolExecutor(max_workers=3)
        self.preview_slots = BoundedSemaphore(12)
        self.workspace = None
        self.workspace_monitor = self.create_monitor()
        self.office_preview = OfficePreview()
        self.documents = ThreadPoolExecutor(max_workers=1)
        self.ai_requests = ThreadPoolExecutor(max_workers=3)

    def load_initial(self):
        try:
            saved = json.loads(self.autosave.read_text(encoding="utf-8"))
        except FileNotFoundError:
            saved = None
        except (OSError, ValueError) as error:
            saved = None
            print(f"无法读取本地白板：{error}", file=sys.stderr)
        if isinstance(saved, dict):
            saved.pop("workspaceFolder", None)
            root = saved.get("workspaceRoot")
            if isinstance(root, str):
                try:
                    saved["workspaceFolder"] = self.select_workspace(Path(root))
                except (OSError, ValueError, RuntimeError):
                    pass
            if self.workspace is None:
                file = saved.get("file")
                if isinstance(file, dict) and isinstance(file.get("path"), str):
                    try:
                        path = Path(file["path"])
                        if path.is_absolute() and path.is_file():
                            saved["workspaceFolder"] = self.select_workspace(path.resolve().parent)
                    except (OSError, ValueError, RuntimeError):
                        pass

        initial = saved if isinstance(saved, dict) else {}
        initial["ai"] = {} if getattr(self,"native_models",False) else load_ai_settings()
        initial["tree"] = self.load_tree_state()
        return initial

    def load_tree_state(self):
        try:
            data = json.loads(self.autosave.with_name("tree.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def save_tree_state(self, state):
        if not isinstance(state, dict):
            raise ValueError("状态格式无效")
        write_atomic(self.autosave.with_name("tree.json"), json.dumps(state, ensure_ascii=False))

    def select_workspace(self, root):
        workspace = Workspace(root)
        listing = workspace.list()
        if self.workspace is not None and self.workspace.root == workspace.root:
            return listing
        self.workspace_monitor.clear()
        self.workspace = workspace
        return listing

    def workspace_for_board(self, path):
        if self.workspace is not None and self.workspace.root.is_dir():
            try:
                return self.workspace.list()
            except OSError:
                return None
        try:
            return self.select_workspace(path.parent)
        except OSError:
            return None

    def publish_workspace_changes(self, root, changes):
        self.notify(action="workspaceChanged", root=root, changes=changes)

    def request_preview(self, url):
        web_url(url)
        if not self.preview_slots.acquire(blocking=False):
            self.notify(action="previewLink", url=url, preview=None)
            return
        view = self.view

        def deliver(preview):
            if self.window is not None and self.view is view:
                self.notify(action="previewLink", url=url, preview=preview)
            return False

        def work():
            preview = None
            try:
                preview = link_preview(url)
            except (OSError, ValueError, HTTPException):
                pass
            finally:
                self.preview_slots.release()
                self.dispatch(deliver, preview)

        self.previews.submit(work)

    def request_ai(self, payload):
        request_id = payload.get("requestId")
        view = self.view

        def deliver(detail):
            if self.window is not None and self.view is view:
                self.notify(action="aiFetch", requestId=request_id, **detail)
            return False

        def work():
            try:
                detail = perform_ai_request(payload)
            except (OSError, ValueError, KeyError, TypeError) as error:
                detail = {"error": str(error) or "接口请求失败"}
            self.dispatch(deliver, detail)

        self.ai_requests.submit(work)

    def create_project(self, parent, name):
        try:
            validate_name(name)
        except ValueError as error:
            raise ValueError("请输入有效的项目名称") from error
        root = parent.resolve(strict=True) / name
        path = root / f"{name}.canvas"
        raw = '{"nodes": [], "edges": []}\n'
        try:
            create_folder_with_calendar(root, {path.name: raw})
        except FileExistsError as error:
            raise ValueError("所选位置已有同名文件或文件夹") from error
        self.workspace_monitor.clear()
        self.workspace = Workspace(root)
        return self.project_canvas(path, raw.encode("utf-8"))

    def project_canvas(self, path, content):
        return {"raw": content.decode("utf-8-sig"), "filename": path.name,
                "file": {"path": str(path), "revision": sha256(content).hexdigest()}}

    def save_project_canvas(self, payload):
        """A first edit creates a file. A later edit must match the exact opened file."""
        workspace = self.workspace
        root = workspace.root
        if payload.get("root") != str(root):
            raise ValueError("项目已切换，未修改任何文件")
        raw = payload.get("raw")
        content = raw.encode("utf-8") if isinstance(raw, str) else b""
        if not content or not canvas_kind(content, allow_legacy=False):
            raise ValueError("画布内容无效，未保存")
        result = {}
        if "name" in payload:
            name = validate_name(payload["name"])
            if Path(name).suffix.lower() != ".canvas" or any(k in payload for k in ("path", "absolute", "revision")):
                raise ValueError("请使用项目内的新画布文件名")
            path = publish_canvas(root, root, name, content)
            result["newPath"] = path.name
            # A transient listing failure must not prompt another creation.
            try:
                result["folder"] = workspace.list()
            except (OSError, RuntimeError, ValueError):
                pass
        else:
            relative = payload.get("path")
            path = workspace.resolve(relative)
            if (path != root / relative or str(path) != payload.get("absolute")
                    or not path.is_file() or entry_kind(path) != "canvas"):
                raise ValueError("画布路径已变化，请重新打开文档")
            revision = payload.get("revision")
            if not isinstance(revision, str) or not revision:
                raise ValueError("缺少画布版本，未覆盖原件")
            checked_write(self.autosave, path, revision, raw, "画布")
        return dict(result, filename=path.name, file={"path": str(path), "revision": sha256(content).hexdigest()})

    def workspace_action(self, action, payload):
        request_id = payload.get("requestId")

        def reply(**detail):
            self.notify(action=action, requestId=request_id, **detail)

        if action == "workspaceClose":
            self.workspace_monitor.clear()
            self.workspace = None
            reply()
            return

        if action == "workspaceCreate":
            parent = self.choose_folder("选择新项目的存放位置")
            name = self.choose_project_name() if parent else None
            if name is None:
                reply(cancelled=True)
                return
            canvas = self.create_project(parent, name)
            reply(folder=self.workspace.list(), **canvas)
            return
        if action == "workspaceChoose":
            if payload.get("folder"):
                folder = Path(payload["folder"])
                if not folder.is_dir():
                    raise ValueError("项目文件夹已移动、删除或无法访问")
            else:
                folder = self.choose_folder()
            if folder is None:
                reply(cancelled=True)
                return
            listing = self.select_workspace(folder)
            canvases = [entry for entry in listing["entries"] if entry["kind"] == "canvas"]
            primary = next((entry for entry in canvases if entry["name"] == f"{listing['name']}.canvas"),
                           canvases[0] if canvases else None)
            if primary:
                try:
                    path = self.workspace.resolve(primary["path"])
                    board = self.project_canvas(path, path.read_bytes())
                except (OSError, ValueError, RuntimeError):
                    board = {}
                reply(folder=listing, **board)
            else:
                reply(folder=listing)
            return
        if self.workspace is None:
            raise ValueError("请先打开文件夹")
        if action == "workspaceSaveProjectCanvas":
            reply(**self.save_project_canvas(payload))
            return
        relative = payload.get("path", ".")
        if action in {"workspaceListCanvases", "workspaceEmbedCanvas", "workspaceCreateCanvas"} and payload.get("root", str(self.workspace.root)) != str(self.workspace.root):
            raise ValueError("项目已切换，请重新选择文件")
        if action in {"workspaceSaveImage", "workspaceReadImage"}:
            workspace = self.workspace
            if payload.get("root") != str(workspace.root):
                raise ValueError("项目已切换，请重新打开文档")
            try:
                if action == "workspaceSaveImage":
                    reply(src=workspace.save_image(relative, payload.get("data")))
                else:
                    reply(data=workspace.read_image(relative, payload.get("src")))
            except (NotADirectoryError, RuntimeError) as error:
                raise ValueError("请检查图片文件夹路径，assets 必须是项目内的普通目录") from error
            except PermissionError as error:
                raise ValueError("没有访问图片文件夹的权限") from error
            except FileNotFoundError as error:
                raise ValueError("找不到图片或关联的 Markdown 文档") from error
            return
        if action == "workspaceCreateCell":
            import re
            import uuid
            from urllib.parse import quote
            doc = self.workspace.resolve(relative)
            if not doc.is_file() or entry_kind(doc) != "markdown":
                raise ValueError("请先打开 Markdown 文档")
            name = validate_name(payload["name"].strip().removesuffix(".md")) + ".md"
            if len(name.encode()) > 200 or "|" in name:
                raise ValueError("文件名太长或含有表格分隔符")
            data = payload["text"].encode("utf-8")
            if len(data) > 4 * 1024 * 1024 or b"\x00" in data:
                raise ValueError("请选择不超过 4 MB 的 Markdown 文本")
            table = payload.get("table") or "table-" + uuid.uuid4().hex
            if not re.fullmatch(r"table-[0-9a-f]{32}", table):
                raise ValueError("表格标识不合法")
            directory = doc.parent
            for part in (doc.stem + ".cells", table):
                directory /= part
                if directory.is_symlink():
                    raise ValueError("单元格目录不能是符号链接")
                directory.mkdir(exist_ok=True)
            for version in count(1):
                dest = directory / (name if version == 1 else f"{name[:-3]}-{version}.md")
                try:
                    with dest.open("xb") as stream:
                        stream.write(data)
                    break
                except FileExistsError:
                    continue
            reply(name=dest.name, href=quote(dest.relative_to(doc.parent).as_posix()))
            return
        if action == "workspaceExportTables":
            root = self.workspace.root
            document = self.workspace.resolve(relative)
            if not document.is_file() or entry_kind(document) != "markdown":
                raise ValueError("请选择 Markdown 文档")
            if read_markdown(document)[2] != payload.get("revision"):
                raise ValueError("文档已更新，请重新打开后导出")
            files = payload.get("files")
            if not isinstance(files, list) or not 1 <= len(files) <= 3000:
                raise ValueError("一次可导出 1 至 3000 个文件")
            planned = []
            for item in files:
                index = item["table"]
                name = validate_name(item["name"])
                if type(index) is not int or index < 1 or not name.endswith(".md"):
                    raise ValueError("表格编号或文件名无效")
                planned.append((f"表格 {index:02d}", name, item["text"].encode("utf-8")))
            if sum(len(data) for _, _, data in planned) > 16 * 1024 * 1024:
                raise ValueError("导出内容超过 16 MB，请分批导出")
            first = None
            for folder, name, data in planned:
                directory = root
                for part in ("表格渲染", *document.relative_to(root).parts, folder):
                    directory = directory / part
                    if directory.is_symlink():
                        raise ValueError("导出目录不能是符号链接")
                    directory.mkdir(exist_ok=True)
                for version in count(1):
                    dest = directory / (name if version == 1 else f"{name[:-3]} ({version}).md")
                    try:
                        with dest.open("xb") as stream:
                            stream.write(data)
                        break
                    except FileExistsError:
                        if (not dest.is_symlink() and dest.is_file() and
                                dest.stat().st_size == len(data) and dest.read_bytes() == data):
                            break
                if first is None:
                    first = dest.relative_to(root).as_posix()
            reply(newPath=first, count=len(planned))
            return
        if action == "workspaceSearch":
            reply(matches=self.workspace.search(payload.get("query", "")))
            return
        if action == "workspaceFolders":
            reply(folders=self.workspace.folders())
            return
        if action == "workspaceDelete":
            reply(**self.workspace.delete(relative))
            return
        if action == "workspaceMove":
            reply(**self.workspace.move(relative, payload.get("destination", ".")))
            return
        if action == "workspaceListCanvases":
            paths = []
            classify = payload.get("classify") is True
            kinds = {}
            for directory, folders, files in os.walk(self.workspace.root):
                folders[:] = sorted(name for name in folders if not name.startswith("."))
                for name in sorted(files):
                    path = Path(directory) / name
                    if path.is_symlink() or entry_kind(path) != "canvas" or not path.is_file():
                        continue
                    key = path.relative_to(self.workspace.root).as_posix()
                    try:
                        if classify:
                            stat = path.stat()
                            kind = listed_canvas_kind(path, (stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns))
                            if kind is None or (payload.get("logicOnly") and kind == "board"):
                                continue
                            kinds[key] = kind
                        elif payload.get("logicOnly") and not logic_content(path.read_bytes()):
                            continue
                    except OSError:
                        continue
                    paths.append(key)
            reply(paths=paths, **({"kinds": kinds} if classify else {}))
            return
        if action == "workspaceEmbedCanvas":
            document = self.workspace.resolve(relative)
            if not document.is_file() or entry_kind(document) != "markdown":
                raise ValueError("请选择 Markdown 文档")
            source_path = payload.get("source")
            source = self.workspace.resolve(source_path) if source_path else None
            if source is not None and (not source.is_file() or entry_kind(source) != "canvas"):
                raise ValueError("请选择白板文件")
            if source and "logicDoc" in payload:
                raise ValueError("请选择新建或插入已有的逻辑图")
            expected = payload.get("diagramKind")
            if "diagramKind" in payload and expected not in ("board", "circuit", "free"):
                raise ValueError("请选择有效的图形类型")
            if expected and source and self.workspace.root / source_path != source:
                raise ValueError("文件路径已变化，请重新选择")
            content = source.read_bytes() if source else new_canvas_content(payload)
            if expected and canvas_kind(content) != expected:
                raise ValueError("图形类型不匹配或文件已损坏，请重新选择")
            if payload.get("logicOnly") and (expected == "board" if expected else not logic_content(content)):
                raise ValueError("请选择逻辑图文件")
            if source:
                name = source.name
            elif "logicDoc" in payload:
                name = logic_filename(payload["name"])
            else:
                name = validate_name(payload["name"].removesuffix(".canvas")) + ".canvas"
            if any(character in str(document) or character in name for character in ("\r", "\n")):
                raise ValueError("白板和文档路径不能包含换行")
            if source and payload.get("reference") and (expected or payload.get("logicOnly")):
                link = source.relative_to(self.workspace.root).as_posix()
                if "\n" in link or "\r" in link or link.strip() != link or link.startswith("```"):
                    raise ValueError("此路径无法直接引用，请复制到文档")
                reply(newPath=link)
                return
            directory = self.workspace.root
            for part in ("白板", *document.relative_to(self.workspace.root).parts):
                directory = directory / part
                directory.mkdir(exist_ok=True)
                if directory.is_symlink():
                    raise ValueError("白板目录不能是符号链接")
            if source is not None and source.parent == directory:
                reply(newPath=source.relative_to(self.workspace.root).as_posix())
                return
            destination = publish_canvas(self.workspace.root, directory, name, content)
            reply(newPath=destination.relative_to(self.workspace.root).as_posix())
            return
        if action == "workspaceRenderMarkdown":
            source = self.workspace.resolve(relative)
            if not source.is_file() or source.is_symlink():
                raise ValueError("请选择一个文件")
            text, _ = read_code(source)
            folder = source.parent / "Markdown 副本"
            if folder.is_symlink() or (folder.exists() and not folder.is_dir()):
                raise ValueError("无法创建「Markdown 副本」子文件夹")
            folder.mkdir(exist_ok=True)
            for index in count(1):
                destination = folder / (source.name + ".md" if index == 1 else f"{source.name} ({index}).md")
                if not destination.exists() and not destination.is_symlink():
                    break
            write_atomic(destination, markdown_from_code(source.name, text))
            reply(newPath=destination.relative_to(self.workspace.root).as_posix())
            return
        if action == "workspaceList":
            reply(folder=self.workspace.list(relative))
            return
        if action == "workspaceCalendarBoards":
            workspace = self.workspace
            if payload.get("root") != str(workspace.root):
                raise ValueError("项目已切换")
            view = self.view

            def deliver(boards):
                if self.window is not None and self.view is view and self.workspace is workspace:
                    reply(boards=boards)
                return False

            def scan():
                self.dispatch(deliver, workspace.calendar_boards())

            self.documents.submit(scan)
            return
        if action == "workspaceWatch":
            paths = payload["paths"]
            if payload["root"] == str(self.workspace.root) and isinstance(paths, list) and all(
                isinstance(path, str) for path in paths
            ):
                self.workspace_monitor.watch(self.workspace, paths)
            return
        if action == "workspaceMarkdownPreview":
            if payload["root"] != str(self.workspace.root):
                raise ValueError("请打开该链接所在的项目文件夹")
            path = self.workspace.resolve(relative)
            if not path.is_file() or entry_kind(path) != "markdown":
                raise ValueError("找不到链接的 Markdown 文件")
            reply(**markdown_preview(path))
            return
        if action == "workspaceImport":
            workspace = self.workspace
            if payload["root"] != str(workspace.root):
                raise ValueError("项目已切换，请重新拖入文件")
            uris = payload["uris"]
            if not isinstance(uris, list) or not all(isinstance(uri, str) for uri in uris):
                raise ValueError("无法读取拖入的文件")
            view = self.view

            def deliver(detail):
                if self.window is not None and self.view is view:
                    reply(**detail)
                return False

            def work():
                try:
                    detail = workspace.import_files(relative, uris)
                except (OSError, ValueError, RuntimeError, *self.platform_errors) as error:
                    detail = {"error": str(error)}
                self.dispatch(deliver, detail)

            self.documents.submit(work)
            return
        if action in {"workspaceMkdir", "workspaceCreateMarkdown", "workspaceCreateCanvas"}:
            parent = self.workspace.resolve(relative)
            name = validate_name(payload["name"])
            if action == "workspaceCreateMarkdown" and Path(name).suffix.lower() != ".md":
                raise ValueError("请使用 .md 文件扩展名")
            if action == "workspaceCreateCanvas" and "logicDoc" in payload:
                name = logic_filename(name)
            if action == "workspaceCreateCanvas" and Path(name).suffix.lower() != ".canvas":
                raise ValueError("请使用 .canvas 文件扩展名")
            try:
                if action == "workspaceCreateMarkdown":
                    with (parent / name).open("xb"):
                        pass
                elif action == "workspaceCreateCanvas":
                    publish_new_file(parent, None, name, new_canvas_content(payload))
                else:
                    create_folder_with_calendar(parent / name)
            except FileExistsError as error:
                raise ValueError("此处已有同名文件或文件夹") from error
            folder = self.workspace.list(relative)
            created = (Path(relative) / name).as_posix()
            reply(folder=folder, newPath=created)
            return
        if action == "workspaceRename":
            source = self.workspace.entry_path(relative)
            name = validate_name(payload["name"])
            if not source.is_dir() and Path(name).suffix != source.suffix:
                raise ValueError("请保留文件扩展名")
            destination = source.with_name(name)
            if source.name != destination.name:
                self.rename_entry(source, destination)
            parent = Path(relative).parent.as_posix()
            reply(folder=self.workspace.list(parent), oldPath=relative, newPath=(Path(parent) / name).as_posix(),
                  oldAbsolute=str(source), newAbsolute=str(destination))
            return
        if action == "workspacePdfPreview" and payload.get("root") != str(self.workspace.root):
            raise ValueError("请打开该链接所在的项目文件夹")
        if action in {"workspaceRead", "workspaceSave", "workspaceVersions", "workspaceSaveCopy"} and payload.get("root", str(self.workspace.root)) != str(self.workspace.root):
            raise ValueError("项目已切换，未修改任何文件")
        try:
            path = self.workspace.resolve(relative)
        except FileNotFoundError:
            if action == "workspaceRead" and payload.get("allowMissing"):
                reply(removed=True)
                return
            if action not in {"workspaceSaveCopy", "workspaceVersions"}:
                raise
            # The original may have been removed externally. Resolve the parent
            # strictly and only create a new sibling, never recreate the missing file.
            parent = self.workspace.resolve(str(Path(relative).parent))
            path = parent / Path(relative).name
            if not path.name or path.is_symlink() or path.exists():
                raise ValueError("文档位置已变化，请重新打开")
        kind = entry_kind(path)
        if action == "workspaceVersions" and kind in {"markdown", "canvas"}:
            reply(**versions(self.autosave, path, payload.get("index")))
        elif action == "workspaceSaveCopy" and kind in {"markdown", "canvas"}:
            if "index" in payload:
                text = versions(self.autosave, path, payload["index"], for_copy=True)["text"]
            else:
                text = payload["text"]
                if kind == "markdown" and isinstance(text, str) and path.is_file():
                    try:
                        original = read_markdown(path)[0]
                    except (OSError, ValueError):
                        original = b""
                    text = markdown_for_save(original, text)
            if not isinstance(text, str) or len(text.encode("utf-8")) > (4 if kind == "markdown" else 32) * 1024 * 1024:
                raise ValueError("文档超出保存大小限制")
            if kind == "canvas":
                doc = json.loads(text.lstrip("\ufeff"))
                if not isinstance(doc, dict) or not all(isinstance(doc.get(k), list) for k in ("nodes", "edges")):
                    raise ValueError("无效的画布")
            for index in count(1):
                dest = path.with_name(f"{path.stem} (恢复副本 {index}){path.suffix}")
                try:
                    with dest.open("xb") as stream:
                        stream.write(text.encode("utf-8"))
                        stream.flush()
                        os.fsync(stream.fileno())
                    reply(name=dest.name)
                    break
                except FileExistsError:
                    continue
        elif action in {"workspaceCanvas", "workspaceCanvasPreview"} and kind == "canvas":
            reply(**self.project_canvas(path, path.read_bytes()))
        elif action == "workspaceSaveInlineCanvas" and kind == "canvas":
            if str(path) != payload.get("absolute"):
                raise ValueError("项目路径已变化，请重新打开文档")
            raw = payload["raw"]
            data = json.loads(raw)
            if not isinstance(data, dict) or not all(isinstance(data.get(k), list) for k in ("nodes", "edges")):
                raise ValueError("无效的画布")
            if payload.get("copy"):
                for index in count(1):
                    dest = path.with_name(f"{path.stem} (副本 {index}).canvas")
                    try:
                        with dest.open("xb") as output:
                            output.write(raw.encode("utf-8"))
                        path = dest
                        break
                    except FileExistsError:
                        continue
            else:
                checked_write(self.autosave, path, payload.get("revision"), raw, "画布")
            reply(**self.project_canvas(path, raw.encode("utf-8")))
        elif action == "workspaceRead" and kind == "markdown":
            _, text, revision = read_markdown(path)
            reply(text=text, revision=revision)
        elif action == "workspaceRead" and kind == "code":
            text, revision = read_code(path)
            reply(text=text, revision=revision)
        elif action == "workspaceSave" and kind == "markdown":
            raw, _, revision = read_markdown(path)
            text = payload["text"]
            if not isinstance(text, str) or len(text.encode("utf-8")) > 4 * 1024 * 1024:
                raise ValueError("Markdown 内容超过 4 MB")
            content = markdown_for_save(raw, text)
            if len(content.encode("utf-8")) > 4 * 1024 * 1024:
                raise ValueError("保存后的 Markdown 超过 4 MB，已保留原文件")
            checked_write(self.autosave, path, payload.get("revision"), content, "文件")
            reply(revision=sha256(content.encode("utf-8")).hexdigest(), root=str(self.workspace.root), path=relative)
        elif action == "workspaceEditOffice" and kind == "office":
            self.edit_office(path)
            reply()
        elif (action == "workspaceRead" and kind in {"office", "pdf"}) or (
            action == "workspacePdfPreview" and kind == "pdf" and path.is_file()
        ):
            view = self.view

            def deliver(detail):
                if self.window is not None and self.view is view:
                    reply(**detail)
                return False

            def work():
                try:
                    detail = self.office_preview.render(path, payload.get("page", 1), payload.get("refresh") is True)
                except (OSError, ValueError, SubprocessError) as error:
                    message = "无法预览 PDF。请确认文件完整且无需密码。" if kind == "pdf" else "无法生成预览，可在办公软件中打开原文件。"
                    detail = {"error": str(error) if isinstance(error, ValueError) else message}
                self.dispatch(deliver, detail)

            self.documents.submit(work)
        else:
            raise ValueError("这个操作不适用于所选文件")

    def handle_payload(self, payload):
        action = None
        try:
            action = payload["action"]
            if action == "store":
                self.autosave.parent.mkdir(parents=True, exist_ok=True)
                board = payload["board"]
                if self.workspace:
                    board["workspaceRoot"] = str(self.workspace.root)
                write_atomic(self.autosave, json.dumps(board, ensure_ascii=False))
                self.notify(action=action)
            elif action == "open":
                path = self.choose_file(False)
                if path:
                    path = path.resolve()
                    content = path.read_bytes()
                    board = self.project_canvas(path, content)
                    self.notify(action=action, folder=self.workspace_for_board(path), **board)
                else:
                    self.notify(action=action, cancelled=True)
            elif action in {"new", "save", "saveAs"}:
                self.save_board(action, payload)
            elif action == "workspaceTreeState":
                self.save_tree_state(payload.get("state"))
                self.notify(action=action)
            elif isinstance(action, str) and action.startswith("workspace"):
                self.workspace_action(action, payload)
            elif action == "previewLink":
                self.request_preview(payload["url"])
            elif action == "openLink":
                url = payload["url"]
                web_url(url)
                self.open_link(url)
            elif action == "aiSettings":
                save_ai_settings(payload.get("settings"))
                self.notify(action=action)
            elif action == "aiFetch":
                self.request_ai(payload)
        except (OSError, ValueError, KeyError, TypeError, *self.platform_errors) as error:
            if isinstance(action, str) and action.startswith("workspace"):
                self.notify(action=action, requestId=payload.get("requestId"), error=str(error))
                return
            if action == "previewLink":
                self.notify(action=action, url=payload.get("url"), preview=None)
                return
            reason = {"store": "草稿自动保存失败", "open": "无法打开白板", "new": "无法新建白板", "openLink": "无法打开网页",
                      "aiSettings": "无法保存 AI 设置", "workspaceTreeState": "无法保存文件栏状态"}
            self.notify(action=action, error=f"{reason.get(action, '无法保存白板')}：{error}")

    def save_board(self, action, payload):
        current = payload.get("file") if action == "save" else None
        if current:
            path = Path(current["path"])
        else:
            title = "新建白板文件" if action == "new" else "另存白板"
            if payload["filename"].lower().endswith(".logic.canvas"):
                title = "保存逻辑图"
            path = self.choose_file(True, payload["filename"], title)
            if path is None:
                self.notify(action=action, cancelled=True)
                return
            if path.suffix.lower() != ".canvas":
                raise ValueError("请使用 .canvas 文件扩展名。")
            path = path.resolve()
        if path == self.autosave.resolve():
            raise ValueError("请选择其他文件位置。")
        raw = '{"nodes": [], "edges": []}\n' if action == "new" else payload["raw"]
        content = raw.encode("utf-8")
        if current:
            checked_write(self.autosave, path, current["revision"], raw, "画布")
        elif path.exists():
            checked_write(self.autosave, path, sha256(path.read_bytes()).hexdigest(), raw, "画布")
        else:
            write_atomic(path, raw)
        try:
            folder = self.workspace_for_board(path)
        except (OSError, ValueError, RuntimeError):
            folder = None
        self.notify(
            action=action, filename=path.name, folder=folder,
            file={"path": str(path), "revision": sha256(content).hexdigest()},
        )



