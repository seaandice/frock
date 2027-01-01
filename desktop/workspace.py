"""Browse and edit documents in the folder selected by the user."""
from base64 import b64decode, b64encode
from binascii import Error as Base64Error
from contextlib import contextmanager
import errno
from hashlib import sha256
import json
import os
from pathlib import Path
import re
from secrets import token_hex
from shutil import copy2, rmtree, which
from stat import S_ISREG
import subprocess
from tempfile import TemporaryDirectory

from urllib.parse import unquote, urlsplit
from urllib.request import url2pathname

OFFICE = {".docx", ".doc", ".wps"}
MARKDOWN = {".md", ".markdown"}
CANVAS = {".canvas"}
CODE = {
    ".pyi", ".pyx", ".pxd", ".mts", ".cts", ".cu", ".cuh", ".inl",
    ".ipp", ".metal", ".cl", ".cxxm", ".vert", ".frag", ".glsl", ".comp",
    ".geom", ".f", ".f90", ".f95", ".f03", ".f08", ".hs", ".tex",
    ".sty", ".ll", ".proto", ".v", ".sv", ".svh", ".vhd", ".vhdl",
    ".asm", ".s", ".ex", ".exs", ".erl", ".hrl", ".clj", ".ml",
    ".mli", ".graphql", ".gql", ".diff", ".patch", ".wat", ".svg", ".xhtml",
    ".dockerfile", ".bashrc", ".jsonl", ".ndjson", ".ipynb", ".properties", ".vb",

    ".py", ".pyw", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
    ".c", ".h", ".cpp", ".cc", ".cxx", ".hpp", ".hh", ".hxx",
    ".java", ".go", ".rs", ".rb", ".php", ".sh", ".bash", ".zsh", ".fish", ".ps1", ".bat", ".cmd",
    ".html", ".htm", ".css", ".scss", ".sass", ".less", ".vue", ".svelte",
    ".json", ".jsonc", ".xml", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf", ".sql",
    ".lua", ".pl", ".pm", ".swift", ".kt", ".kts", ".cs", ".m", ".mm",
    ".r", ".jl", ".dart", ".scala", ".groovy", ".gradle", ".cmake", ".mk",
    ".txt", ".log", ".csv", ".tsv",
}
CODE_NAMES = {"makefile", "gnumakefile", "dockerfile", "containerfile", "gemfile", "rakefile"}
WEEKLY_CALENDAR = "每周日历.md"
IMAGE_LIMIT = 20 * 1024 * 1024
IMAGE_TYPES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg",
               "gif": "image/gif", "webp": "image/webp", "bmp": "image/bmp", "avif": "image/avif"}


def image_format(raw):
    # Never trust an extension or clipboard MIME type, and never serve active SVG/HTML.
    if len(raw) > IMAGE_LIMIT:
        raise ValueError("单张图片不能超过 20 MB")
    if raw.startswith(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR") and raw.find(b"IEND", 33) >= 0:
        return "png"
    if raw.startswith(b"\xff\xd8\xff") and raw.find(b"\xff\xd9", 8) >= 0:
        return "jpg"
    if raw.startswith((b"GIF87a", b"GIF89a")) and raw.find(b";", 13) >= 0:
        return "gif"
    if (raw.startswith(b"RIFF") and 18 <= int.from_bytes(raw[4:8], "little") <= len(raw)-8
            and raw[8:16] in (b"WEBPVP8 ", b"WEBPVP8L", b"WEBPVP8X")):
        return "webp"
    if raw.startswith(b"BM") and len(raw) >= 26 and 26 <= int.from_bytes(raw[10:14], "little") < len(raw):
        return "bmp"
    if raw[4:8] == b"ftyp" and raw[8:12] in (b"avif", b"avis") and len(raw) >= 24:
        return "avif"
    raise ValueError("无法识别图片，请使用 PNG、JPEG、GIF、WebP、BMP 或 AVIF")


def decode_image(data):
    if not isinstance(data, str) or not data.startswith("data:"):
        raise ValueError("无法读取图片数据")
    if len(data) > ((IMAGE_LIMIT + 2) // 3) * 4 + 100:
        raise ValueError("单张图片不能超过 20 MB")
    header_end = data.find(";base64,", 5, 100)
    if header_end < 0:
        raise ValueError("图片数据格式错误")
    try:
        raw = b64decode(data[header_end+8:], validate=True)
    except (Base64Error, ValueError) as error:
        raise ValueError("图片数据不完整") from error
    ext = image_format(raw)
    mime = data[5:header_end].lower()
    mime = {"image/jpg": "image/jpeg", "image/x-ms-bmp": "image/bmp"}.get(mime, mime)
    if mime not in ("", "application/octet-stream", IMAGE_TYPES[ext]):
        raise ValueError("图片内容与声明的格式不一致")
    return raw, ext


@contextmanager
def image_directory(root, folder, create_assets=False):
    """On macOS/Linux, pin the directory while reading or publishing an image."""
    parts = folder.relative_to(root).parts
    if os.open not in os.supports_dir_fd:
        if create_assets:
            folder.mkdir(exist_ok=True)
        if folder.is_symlink() or not folder.resolve(strict=True).is_relative_to(root):
            raise ValueError("图片目录必须在当前项目内")
        yield folder, None
        return
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open(root, flags)
    try:
        for i, name in enumerate(parts):
            if create_assets and i == len(parts) - 1:
                try:
                    os.mkdir(name, dir_fd=fd)
                except FileExistsError:
                    pass
            child = os.open(name, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        yield Path("."), fd
    finally:
        os.close(fd)


def read_image_bytes(path, directory):
    if directory is None and path.is_symlink():
        raise ValueError("图片不能是符号链接")
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0)
    with os.fdopen(os.open(path, flags, dir_fd=directory), "rb") as stream:
        if not S_ISREG(os.fstat(stream.fileno()).st_mode):
            raise ValueError("图片路径必须指向文件")
        return stream.read(IMAGE_LIMIT + 1)


def publish_image(folder, directory, name, raw):
    # Link a complete file into place without replacing a concurrent writer.
    # Some removable and network drives only support exclusive creation.
    def write(path):
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0)
        fd = os.open(path, flags, 0o600, dir_fd=directory)
        try:
            with os.fdopen(fd, "wb") as stream:
                stream.write(raw)
                stream.flush()
                os.fsync(stream.fileno())
        except OSError:
            os.unlink(path, dir_fd=directory)
            raise

    dest = folder / name
    # A repeated paste should not write another temporary 20 MB on a shared volume.
    try:
        os.stat(dest, dir_fd=directory, follow_symlinks=False)
    except FileNotFoundError:
        pass
    else:
        raise FileExistsError(name)
    tmp = folder / (".frock-image-" + token_hex(12))
    write(tmp)
    try:
        try:
            os.link(tmp, dest, src_dir_fd=directory, dst_dir_fd=directory)
        except OSError as error:
            if error.errno not in (errno.EPERM, errno.ENOTSUP, errno.ENOSYS):
                raise
            write(dest)
    finally:
        os.unlink(tmp, dir_fd=directory)


def validate_name(name):
    if not isinstance(name, str) or not name.strip() or name.startswith(".") or any(
        character in '/\\:*?"<>|' or ord(character) < 32 for character in name
    ):
        raise ValueError("请输入有效的文件或文件夹名称")
    if os.name == "nt" and os.path.isreserved(name):
        raise ValueError("此名称不能在 Windows 中使用")
    return name


def entry_kind(path):
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        return "pdf"
    if suffix in OFFICE:
        return "office"
    if suffix in MARKDOWN:
        return "markdown"
    if suffix in CANVAS:
        return "canvas"
    if suffix in CODE or path.name.lower() in CODE_NAMES:
        return "code"
    return None


def parent_of(relative):
    return Path(relative).parent.as_posix() or "."


def create_folder_with_calendar(path, extra_files=None):
    files = {WEEKLY_CALENDAR: "# 每周日历\n\n<!-- frock:weekly-tasks -->\n\n<!-- /frock:weekly-tasks -->\n"}
    files.update(extra_files or {})
    path.mkdir()
    created = []
    try:
        for name, text in files.items():
            destination = path / name
            with destination.open("x", encoding="utf-8", newline="") as handle:
                created.append(destination)
                handle.write(text)
    except OSError:
        for destination in created:
            destination.unlink(missing_ok=True)
        if not any(path.iterdir()):
            path.rmdir()
        raise


class Workspace:
    def __init__(self, root):
        self.root = root.resolve(strict=True)

    def resolve(self, path):
        if not isinstance(path, str) or Path(path).is_absolute():
            raise ValueError("需要文件夹内的相对路径")
        resolved = (self.root / path).resolve(strict=True)
        if not resolved.is_relative_to(self.root):
            raise ValueError("无法打开工作区以外的文件")
        return resolved

    def image_owner(self, relative):
        doc = self.resolve(relative)
        if not doc.is_file() or entry_kind(doc) != "markdown":
            raise ValueError("请先打开 Markdown 文档")
        return doc

    def save_image(self, relative, data):
        doc = self.image_owner(relative)
        raw, ext = decode_image(data)
        stem = "image-" + sha256(raw).hexdigest()[:24]
        with image_directory(self.root, doc.parent / "assets", create_assets=True) as (folder, directory):
            name = f"{stem}.{ext}"
            try:
                publish_image(folder, directory, name, raw)
            except FileExistsError:
                if read_image_bytes(folder / name, directory) != raw:
                    name = f"{stem}-{token_hex(6)}.{ext}"
                    publish_image(folder, directory, name, raw)
        return "assets/" + name

    def read_image(self, relative, src):
        doc = self.image_owner(relative)
        if not isinstance(src, str) or not src or len(src) > 4096:
            raise ValueError("图片路径无效")
        link = urlsplit(src)
        name = unquote(link.path, errors="strict")
        if link.scheme or link.netloc or not name or name.startswith("/") or "\\" in name or ":" in name:
            raise ValueError("只支持当前项目内的相对图片路径")
        path = self.resolve((doc.parent.relative_to(self.root) / name).as_posix())
        mime = IMAGE_TYPES.get(path.suffix[1:].lower())
        if not mime or not path.is_file():
            raise ValueError("图片格式不支持或文件不存在")
        with image_directory(self.root, path.parent) as (folder, directory):
            raw = read_image_bytes(folder / path.name, directory)
        if mime != IMAGE_TYPES[image_format(raw)]:
            raise ValueError("图片内容与文件扩展名不一致")
        return f"data:{mime};base64," + b64encode(raw).decode("ascii")

    def calendar_boards(self):
        boards = []
        for directory, folders, names in os.walk(self.root):
            folders[:] = [name for name in folders if not name.startswith(".")]
            for name in names:
                path = Path(directory) / name
                if name.startswith(".") or path.suffix.lower() != ".canvas" or path.is_symlink() or not path.is_file():
                    continue
                try:
                    data = json.loads(path.read_text(encoding="utf-8-sig"))
                except (OSError, ValueError):
                    continue
                nodes = data.get("nodes") if isinstance(data, dict) else None
                if not isinstance(nodes, list):
                    continue
                tasks = []
                for node in nodes:
                    if not isinstance(node, dict) or node.get("type") != "text" or not isinstance(node.get("id"), str):
                        continue
                    task = node.get("moyuTask")
                    if isinstance(task, dict) and isinstance(task.get("completedAt"), str):
                        text = node.get("text")
                        item = {"type": "text", "id": node["id"], "text": text if isinstance(text, str) else "", "moyuTask": task}
                        if isinstance(node.get("moyuTitle"), str):
                            item["moyuTitle"] = node["moyuTitle"]
                        notes = node.get("moyuPositionedText")
                        if isinstance(notes, list):
                            item["moyuPositionedText"] = notes
                        tasks.append(item)
                if tasks:
                    boards.append({"absolute": str(path), "path": path.relative_to(self.root).as_posix(), "nodes": tasks})
        return boards

    def entry_path(self, relative):
        try:
            self.resolve(relative)
        except FileNotFoundError as error:
            raise ValueError("这个文件或文件夹已经不存在") from error
        entry = Path(relative)
        if not entry.name or entry.name == "..":
            raise ValueError("请选择项目内的文件或文件夹")
        return self.resolve(entry.parent.as_posix()) / entry.name

    def folders(self):
        found = ["."]
        for directory, folders, _ in os.walk(self.root):
            folders[:] = [name for name in folders if not name.startswith(".")]
            for name in folders:
                found.append((Path(directory) / name).relative_to(self.root).as_posix())
        found.sort(key=lambda item: (item.count("/"), item.casefold()))
        return found

    def search(self, query, limit=200):
        if not isinstance(query, str) or not query.strip():
            raise ValueError("请输入搜索关键字")
        needle = query.strip().casefold()
        matches = []
        for directory, folders, names in os.walk(self.root):
            folders[:] = [name for name in folders if not name.startswith(".")]
            for name in [*folders, *names]:
                if name.startswith(".") or needle not in name.casefold():
                    continue
                path = Path(directory) / name
                kind = self.kind_of(path)
                if kind:
                    matches.append({"name": name, "path": path.relative_to(self.root).as_posix(), "kind": kind})
                if len(matches) >= limit:
                    return matches
        matches.sort(key=lambda item: (item["kind"] != "folder", item["name"].casefold(), item["name"]))
        return matches

    def kind_of(self, path):
        try:
            resolved = path.resolve(strict=True)
            if not resolved.is_relative_to(self.root):
                return None
            if path.is_dir():
                return "folder"
            return (entry_kind(resolved) or "file") if path.is_file() else None
        except (OSError, RuntimeError):
            return None

    def delete(self, relative):
        entry = self.entry_path(relative)
        if entry.is_dir() and not entry.is_symlink():
            rmtree(entry)
        else:
            entry.unlink()
        return {"oldPath": relative, "oldAbsolute": str(entry), "folder": self.list(parent_of(relative))}

    def move(self, relative, destination):
        source = self.entry_path(relative)
        folder = self.resolve(destination)
        if not folder.is_dir():
            raise ValueError("请选择项目内的文件夹")
        target = folder / source.name
        if target == source:
            raise ValueError("它已经在这个文件夹里")
        if source.is_dir() and target.is_relative_to(source):
            raise ValueError("不能把文件夹移动到它自己里面")
        if target.exists() or target.is_symlink():
            raise ValueError("目标文件夹中已有同名项目")
        source.rename(target)
        return {"oldPath": relative, "newPath": target.relative_to(self.root).as_posix(),
                "oldAbsolute": str(source), "newAbsolute": str(target),
                "source": self.list(parent_of(relative)), "destination": self.list(destination)}

    def list(self, relative="."):
        folder = self.resolve(relative)
        entries = []
        for path in folder.iterdir():
            kind = self.kind_of(path)
            if kind and not path.name.startswith("."):
                entries.append({"name": path.name, "path": path.relative_to(self.root).as_posix(), "kind": kind})
        entries.sort(key=lambda item: (item["kind"] != "folder", item["name"].casefold(), item["name"]))
        return {"name": self.root.name or str(self.root), "root": str(self.root),
                "path": folder.relative_to(self.root).as_posix(), "entries": entries}

    def import_files(self, relative, uris):
        folder = self.resolve(relative)
        if not folder.is_dir():
            raise ValueError("请选择项目内的文件夹")
        imported = 0
        skipped = []
        for uri in uris:
            name = "拖入的项目"
            try:
                address = urlsplit(uri)
                if address.scheme != "file" or address.netloc.lower() not in {"", "localhost"}:
                    raise ValueError("仅支持本地文件")
                source = Path(url2pathname(address.path))
                if not source.is_absolute():
                    raise ValueError("仅支持本地文件")
                name = source.name or name
                if source.suffix.lower() != ".md" or source.is_symlink() or not source.is_file():
                    raise ValueError("目前仅支持导入 .md 文件")
                destination = folder / source.name
                if destination.exists() or destination.is_symlink():
                    raise ValueError("目标中已有同名项目")
                with TemporaryDirectory(prefix=".moyu-import-", dir=folder) as temp:
                    staged = Path(temp) / source.name
                    copy2(source, staged, follow_symlinks=False)
                    if staged.is_symlink():
                        raise ValueError("目前仅支持导入 .md 文件")
                    if os.name == "nt":
                        staged.rename(destination)
                    else:
                        from gi.repository import Gio, GLib
                        try:
                            Gio.File.new_for_path(str(staged)).move(
                                Gio.File.new_for_path(str(destination)), Gio.FileCopyFlags.NO_FALLBACK_FOR_MOVE)
                        except GLib.Error as error:
                            raise OSError(error.message) from error
                imported += 1
            except (OSError, ValueError, RuntimeError) as error:
                skipped.append(f"{name}（{error}）")
        return {"folder": self.list(relative), "imported": imported, "skipped": skipped}


def read_markdown(path):
    with path.open("rb") as handle:
        raw = handle.read(4 * 1024 * 1024 + 1)
    if len(raw) > 4 * 1024 * 1024:
        raise ValueError("Markdown 文件超过 4 MB")
    return raw, raw.decode("utf-8-sig"), sha256(raw).hexdigest()


def read_code(path):
    with path.open("rb") as handle:
        raw = handle.read(2 * 1024 * 1024 + 1)
    if len(raw) > 2 * 1024 * 1024:
        raise ValueError("代码文件超过 2 MB")
    if b"\x00" in raw:
        raise ValueError("这是二进制文件，无法以文本预览")
    for encoding in ("utf-8-sig", "gb18030"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        text = raw.decode("latin-1")
    return text, sha256(raw).hexdigest()


def markdown_preview(path):
    limit = 2 * 1024
    with path.open("rb") as handle:
        raw = handle.read(limit + 1)
    truncated = len(raw) > limit
    text = raw[:limit].decode("utf-8-sig", errors="ignore" if truncated else "strict")
    if truncated and "\n" in text:
        text = text.rsplit("\n", 1)[0]
    return {"text": text}


def markdown_for_save(raw, text):
    if b"\r\n" in raw and b"\n" not in raw.replace(b"\r\n", b""):
        text = text.replace("\r\n", "\n").replace("\n", "\r\n")
    return ("\ufeff" if raw.startswith(b"\xef\xbb\xbf") else "") + text


def markdown_from_code(name, text):
    language = Path(name).suffix.lower().lstrip(".") or "text"
    longest = max((len(run) for run in re.findall(r"`+", text)), default=0)
    fence = "`" * max(3, longest + 1)
    body = text if text.endswith("\n") else text + "\n"
    return f"# {name}\n\n{fence}{language}\n{body}{fence}\n"


class OfficePreview:
    def __init__(self):
        self.directory = None
        self.key = None

    def close(self):
        if self.directory:
            self.directory.cleanup()
            self.directory = None
        self.key = None

    def render(self, path, page, refresh=False):
        direct_pdf = entry_kind(path) == "pdf"
        pdfinfo = which("pdfinfo")
        raster = which("pdftoppm")
        if not pdfinfo or not raster:
            raise ValueError("分页预览需要 Poppler（Debian/Ubuntu 软件包：poppler-utils）。")
        stat = path.stat()
        key = (path, stat.st_mtime_ns, stat.st_size)
        if refresh or key != self.key:
            self.close()
            pdf = path
            if not direct_pdf:
                office = which("libreoffice") or which("soffice")
                if not office:
                    raise ValueError("办公文档预览需要 LibreOffice。仍可使用办公软件编辑原文件。")
                self.directory = TemporaryDirectory(prefix="moyu-office-preview-")
                folder = Path(self.directory.name)
                subprocess.run([
                    office, f"-env:UserInstallation={(folder / 'profile').as_uri()}",
                    "--headless", "--convert-to", "pdf", "--outdir", str(folder), str(path),
                ], capture_output=True, check=True, timeout=30)
                pdf = folder / (path.stem + ".pdf")
                if not pdf.is_file():
                    raise ValueError("预览工具无法转换这个文档")
            info = subprocess.check_output([pdfinfo, str(pdf)], text=True, env={**os.environ, "LC_ALL": "C"}, timeout=8)
            match = re.search(r"^Pages:\s+(\d+)", info, re.MULTILINE)
            if not match:
                raise ValueError("无法读取文档页数")
            self.pdf = pdf
            self.pages = int(match[1])
            self.key = key
        if not isinstance(page, int) or not 1 <= page <= self.pages:
            page = 1
        data = subprocess.check_output([
            raster, "-f", str(page), "-l", str(page), "-scale-to", "1400", "-jpeg", "-singlefile", str(self.pdf),
        ], timeout=12)
        return {"page": page, "pages": self.pages, "image": "data:image/jpeg;base64," + b64encode(data).decode("ascii")}
