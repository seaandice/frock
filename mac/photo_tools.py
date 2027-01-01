"""Local phone photo validation and pairing QR generation."""
from base64 import b64decode
import json
import os
from pathlib import Path
import re
import subprocess

TOOL = Path(__file__).parent.parent / "MacOS" / "PhotoTool"


def invoke(command, raw):
    if command not in ("incoming", "pairQR"):
        raise ValueError("不支持的照片操作。")
    try:
        result = subprocess.run([str(TOOL), command], input=raw, capture_output=True, timeout=30)
    except subprocess.TimeoutExpired as exc:
        raise ValueError("处理照片或配对码超时，请重试。") from exc
    if result.returncode:
        message = result.stderr.decode("utf8", "replace").strip().splitlines()
        raise ValueError(message[-1][:240] if message else "无法处理照片或配对码。")
    return json.loads(result.stdout)


def slug(title):
    name = re.sub(r'[\x00-\x1f\\/:*?"<>|#%`\[\]]', ' ', title)
    return " ".join(name.split()).strip(". ")[:52] or "未命名笔记"


def decode(value, limit):
    if not isinstance(value, str) or len(value) > (limit+2)*4//3+4:
        raise ValueError("图片过大，请缩小后再试。")
    try:
        raw = b64decode(value, validate=True)
    except ValueError as exc:
        raise ValueError("图片内容无效。") from exc
    if not raw or len(raw) > limit:
        raise ValueError("文件过大或为空。")
    return raw


def image_bytes(uri):
    if not isinstance(uri, str) or not uri.startswith("data:image/jpeg;base64,"):
        raise ValueError("请重新选择照片。")
    raw = decode(uri.split(",", 1)[1], 8 * 1024**2)
    if not raw.startswith(b'\xff\xd8\xff') or not raw.endswith(b'\xff\xd9'):
        raise ValueError("无法读取照片。")
    return raw

def save_photo(inbox, ids, ask):
    """Prompt on the host thread, then write one new JPEG without overwriting."""
    if not isinstance(ids, list) or len(ids) != 1:
        raise ValueError("一次请选择一张照片。")
    page = inbox.run({"op": "load", "ids": ids})["pages"][0]
    photo = image_bytes(page["image"])
    dest = ask("save", "存储照片", "照片-" + page["inboxId"][:8] + ".jpg")
    if not dest:
        return False
    path = Path(dest)
    if not path.suffix:
        path = path.with_suffix(".jpg")
    if not path.is_absolute() or path.suffix.lower() not in (".jpeg", ".jpg"):
        raise ValueError("请使用 .jpg 或 .jpeg 扩展名。")
    try:
        with path.open("xb") as out:
            out.write(photo)
            out.flush()
            os.fsync(out.fileno())
    except FileExistsError as exc:
        raise ValueError("同名文件已存在，原文件已保留。请改名后再保存。") from exc
    return True
