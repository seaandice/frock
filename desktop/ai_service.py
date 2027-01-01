"""Local HTTP access for AI providers, so the webview itself stays offline."""
from base64 import b64decode
import json
import os
from pathlib import Path
import re
import secrets
import tempfile
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "moyu-canvas" / "ai.json"
RESPONSE_LIMIT = 8 * 1024 * 1024
SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]")
SAFE_TYPE = re.compile(r"[\w.+-]+/[\w.+-]+")


def load_settings():
    try:
        data = json.loads(CONFIG.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def save_settings(settings):
    if not isinstance(settings, dict):
        raise ValueError("设置格式无效")
    CONFIG.parent.mkdir(parents=True, exist_ok=True)
    handle, temporary = tempfile.mkstemp(prefix=".ai.", dir=CONFIG.parent)
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as stream:
            json.dump(settings, stream, ensure_ascii=False)
        os.replace(temporary, CONFIG)
    finally:
        Path(temporary).unlink(missing_ok=True)


def encode_multipart(multipart):
    boundary = "----frock" + secrets.token_hex(8)
    parts = []
    for name, value in (multipart.get("fields") or {}).items():
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode())
    upload = multipart.get("file") or {}
    filename = SAFE_NAME.sub("_", str(upload.get("name") or "speech.webm"))[:64] or "speech.webm"
    content_type = str(upload.get("type") or "")
    if not SAFE_TYPE.fullmatch(content_type):
        content_type = "application/octet-stream"
    try:
        data = b64decode(str(upload.get("base64") or ""), validate=True)
    except ValueError as error:
        raise ValueError("录音数据无效") from error
    parts.append(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
        f"Content-Type: {content_type}\r\n\r\n".encode() + data + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode())
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def perform(payload):
    url = payload["url"]
    if not isinstance(url, str):
        raise ValueError("接口地址无效")
    address = urlsplit(url)
    if address.scheme not in {"http", "https"} or not address.hostname:
        raise ValueError("仅支持 HTTP 和 HTTPS 接口地址")
    headers = {}
    for name, value in (payload.get("headers") or {}).items():
        if not isinstance(name, str) or not isinstance(value, str) or "\n" in name or "\n" in value:
            raise ValueError("请求头无效")
        headers[name] = value
    body = payload.get("body")
    if isinstance(body, dict) and isinstance(body.get("multipart"), dict):
        data, content_type = encode_multipart(body["multipart"])
        headers.setdefault("Content-Type", content_type)
    elif isinstance(body, str):
        data = body.encode("utf-8")
    elif body is None:
        data = None
    else:
        raise ValueError("请求内容无效")
    try:
        with urlopen(Request(url, data=data, headers=headers, method="POST"), timeout=180) as response:
            return {"status": response.status, "body": response.read(RESPONSE_LIMIT).decode("utf-8", "replace")}
    except HTTPError as error:
        return {"status": error.code, "body": error.read(RESPONSE_LIMIT).decode("utf-8", "replace")}
    except URLError as error:
        raise ValueError(f"无法连接接口：{error.reason}") from error
    except TimeoutError as error:
        raise ValueError("接口响应超时") from error
