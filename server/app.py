import argparse
from contextlib import contextmanager
from getpass import getpass
import hashlib
from http.cookies import CookieError, SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("FROCK_DATA", ROOT / "server-data"))
SECURE = os.environ.get("FROCK_COOKIE_SECURE", "1") == "1"
COOKIE = "frock_session"
SESSION_AGE = 7 * 86400
MAX_BOARD = 2 * 1024 * 1024
USERNAME = re.compile(r"[a-z0-9_][a-z0-9_.-]{2,31}")


@contextmanager
def database():
    conn = sqlite3.connect(DATA / "frock.sqlite3")
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def initialize():
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    with database() as db:
        db.executescript("""
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL,
                salt BLOB NOT NULL, password BLOB NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                active INTEGER NOT NULL DEFAULT 1
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
                expires INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
            CREATE TABLE IF NOT EXISTS boards (
                user_id INTEGER PRIMARY KEY REFERENCES users(id),
                content TEXT NOT NULL, revision INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS auth_limits (
                key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, attempts INTEGER NOT NULL
            );
        """)


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=32768, r=8, p=3, maxmem=64 * 1024 * 1024)


def credentials(body):
    username = body.get("username")
    password = body.get("password")
    if not isinstance(username, str) or not isinstance(password, str):
        raise ApiError(400, "请输入账号和密码")
    username = username.strip().lower()
    if not USERNAME.fullmatch(username) or not 12 <= len(password) <= 128:
        raise ApiError(400, "账号须为 3–32 位英文字母、数字或 ._-，密码须为 12–128 位")
    return username, password


def create_user(db, username, password, role="user"):
    salt = secrets.token_bytes(16)
    try:
        return db.execute(
            "INSERT INTO users(username,salt,password,role) VALUES(?,?,?,?)",
            (username, salt, password_hash(password, salt), role),
        ).lastrowid
    except sqlite3.IntegrityError as error:
        raise ApiError(409, "该账号已存在") from error


def token_key(token):
    return hashlib.sha256(token.encode()).hexdigest()


class ApiError(Exception):
    def __init__(self, status, message):
        self.status = status
        self.message = message


class Handler(SimpleHTTPRequestHandler):
    timeout = 15
    auth_slots = threading.BoundedSemaphore(4)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT / "dist-web", **kwargs)

    def list_directory(self, path):
        self.send_error(403)
        return None

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_HEAD(self):
        if urlsplit(self.path).path.startswith("/api/"):
            self.send_error(405)
        else:
            super().do_HEAD()

    def do_GET(self):
        if urlsplit(self.path).path.startswith("/api/"):
            self.api()
        else:
            super().do_GET()

    def do_POST(self):
        self.api()

    def do_PUT(self):
        self.api()

    def respond(self, status, payload, cookie=None):
        encoded = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        if cookie is not None:
            secure = "; Secure" if SECURE else ""
            age = SESSION_AGE if cookie else 0
            self.send_header("Set-Cookie", f"{COOKIE}={cookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age={age}{secure}")
        self.end_headers()
        self.wfile.write(encoded)

    def read_json(self, limit):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > limit:
                raise ApiError(413, "提交内容超过大小限制")
            if length <= 0 or self.headers.get_content_type() != "application/json":
                raise ValueError()
            body = json.loads(self.rfile.read(length), parse_constant=lambda value: float(value))
            if not isinstance(body, dict):
                raise ValueError()
            return body
        except (ValueError, RecursionError) as error:
            raise ApiError(400, "请求内容无效") from error

    def session_key(self):
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except CookieError:
            return ""
        token = jar.get(COOKIE)
        return token_key(token.value) if token else ""

    def authenticate(self, route):
        username, password = credentials(self.read_json(4096))
        bucket = int(time.time()) // 300
        client = self.client_address[0]
        if os.environ.get("FROCK_TRUST_PROXY") == "1":
            client = self.headers.get("X-Frock-Client", client)
        with database() as db:
            db.execute("DELETE FROM auth_limits WHERE bucket < ?", (bucket,))
            attempts = []
            for key in (f"ip:{client}", f"user:{username}"):
                row = db.execute("""
                    INSERT INTO auth_limits VALUES (?, ?, 1)
                    ON CONFLICT(key) DO UPDATE SET attempts=attempts+1 RETURNING attempts
                """, (key, bucket)).fetchone()
                attempts.append(row["attempts"])
        if attempts[0] > 30 or attempts[1] > 12 or not self.auth_slots.acquire(blocking=False):
            raise ApiError(429, "请求过多，请稍后重试")
        try:
            with database() as db:
                if route == "/api/register":
                    if os.environ.get("FROCK_OPEN_REGISTRATION", "1") != "1":
                        raise ApiError(403, "当前已关闭公开注册")
                    user_id = create_user(db, username, password)
                    role = "user"
                else:
                    user = db.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
                    hashed = password_hash(password, user["salt"] if user else bytes(16))
                    if not user or not secrets.compare_digest(hashed, user["password"]) or not user["active"]:
                        raise ApiError(401, "账号或密码错误，或账号已停用")
                    user_id, role = user["id"], user["role"]
                now = int(time.time())
                token = secrets.token_urlsafe(32)
                db.execute("DELETE FROM sessions WHERE expires<=? OR token=?", (now, self.session_key()))
                db.execute("INSERT INTO sessions VALUES(?,?,?)", (token_key(token), user_id, now + SESSION_AGE))
        finally:
            self.auth_slots.release()
        self.respond(201 if route == "/api/register" else 200, {"username": username, "role": role}, token)

    def api(self):
        route = urlsplit(self.path).path
        method = self.command
        try:
            if method != "GET" and self.headers.get("X-Frock-Request") != "1":
                raise ApiError(403, "请求来源无效")
            if method == "POST" and route in ("/api/register", "/api/login"):
                self.authenticate(route)
                return
            body = self.read_json(MAX_BOARD if route == "/api/board" else 1024) if method == "PUT" else {}
            result, cookie = self.account_api(method, route, body)
            self.respond(200, result, cookie)
        except ApiError as error:
            self.respond(error.status, {"error": error.message})
        except (sqlite3.Error, UnicodeError, RecursionError) as error:
            self.log_error("API failure: %s", type(error).__name__)
            self.respond(500, {"error": "服务器处理请求失败"})

    def account_api(self, method, route, body):
        session = self.session_key()
        with database() as db:
            if method == "POST" and route == "/api/logout":
                db.execute("DELETE FROM sessions WHERE token=?", (session,))
                return {}, ""
            # Serialize authorized writes with account disabling and revision updates.
            if method != "GET":
                db.execute("BEGIN IMMEDIATE")
            user = db.execute("""
                SELECT users.id, username, role FROM users
                JOIN sessions ON sessions.user_id=users.id
                WHERE sessions.token=? AND sessions.expires>? AND users.active=1
            """, (session, int(time.time()))).fetchone()
            if not user:
                raise ApiError(401, "请先登录")
            if method == "GET" and route == "/api/account":
                return {"username": user["username"], "role": user["role"]}, None
            if route == "/api/board" and method in ("GET", "PUT"):
                return self.board_api(db, user["id"], method, body), None
            if route == "/api/admin/users" or route.startswith("/api/admin/users/"):
                if user["role"] != "admin":
                    raise ApiError(403, "需要管理员权限")
                if method == "GET" and route == "/api/admin/users":
                    try:
                        after = max(0, int(self.path.partition("?after=")[2] or "0"))
                        if after > 2**63 - 1:
                            raise ValueError()
                    except ValueError as error:
                        raise ApiError(400, "分页参数无效") from error
                    users = db.execute(
                        "SELECT id,username,role,active FROM users WHERE id>? ORDER BY id LIMIT 51", (after,)
                    ).fetchall()
                    return {"users": [dict(row) for row in users[:50]], "more": len(users) > 50}, None
                match = re.fullmatch(r"/api/admin/users/([0-9]{1,18})", route)
                if method == "PUT" and match:
                    active = body.get("active")
                    if not isinstance(active, bool):
                        raise ApiError(400, "账号状态无效")
                    target = int(match[1])
                    updated = db.execute("UPDATE users SET active=? WHERE id=? AND role='user'", (active, target))
                    if not updated.rowcount:
                        raise ApiError(404, "未找到可管理的普通账号")
                    if not active:
                        db.execute("DELETE FROM sessions WHERE user_id=?", (target,))
                    return {}, None
            raise ApiError(404, "接口不存在")

    def board_api(self, db, user_id, method, body):
        board = db.execute("SELECT content,revision FROM boards WHERE user_id=?", (user_id,)).fetchone()
        revision = board["revision"] if board else 0
        if method == "GET":
            return {"board": json.loads(board["content"]) if board else None, "revision": revision}
        if type(body.get("revision")) is not int or body["revision"] != revision:
            raise ApiError(409, "白板已在其他页面保存。请先导出当前副本，再刷新页面")
        snapshot = body.get("board")
        doc = snapshot.get("doc") if isinstance(snapshot, dict) else None
        if (not isinstance(doc, dict) or not isinstance(snapshot.get("title"), str)
                or not all(isinstance(doc.get(key), list) for key in ("nodes", "edges"))):
            raise ApiError(400, "白板格式无效")
        try:
            content = json.dumps({"title": snapshot["title"], "doc": doc}, ensure_ascii=False, allow_nan=False)
        except ValueError as error:
            raise ApiError(400, "白板含有无效数值") from error
        db.execute("""
            INSERT INTO boards VALUES(?,?,?) ON CONFLICT(user_id)
            DO UPDATE SET content=excluded.content, revision=excluded.revision
        """, (user_id, content, revision + 1))
        return {"revision": revision + 1}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--create-admin", metavar="USERNAME")
    args = parser.parse_args()
    os.umask(0o077)
    initialize()
    if args.create_admin:
        password = getpass("管理员密码: ")
        if password != getpass("再次输入密码: "):
            parser.exit(1, "两次输入的密码不一致\n")
        try:
            username, password = credentials({"username": args.create_admin, "password": password})
            with database() as db:
                create_user(db, username, password, "admin")
        except ApiError as error:
            parser.exit(1, error.message + "\n")
        print(f"已创建管理员 {username}")
        return
    if not (ROOT / "dist-web" / "index.html").is_file():
        parser.exit(1, "请先运行 npm run build:web\n")
    with ThreadingHTTPServer((args.bind, args.port), Handler) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
