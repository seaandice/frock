"""Read lightweight previews from public HTTP(S) URLs."""
from base64 import b64encode
from html.parser import HTMLParser
import http.client
from ipaddress import ip_address, ip_network
import json
import re
import socket
import ssl
from time import monotonic
from urllib.parse import quote, urlencode, urljoin, urlsplit, urlunsplit


HTML_LIMIT = 256 * 1024
IMAGE_LIMIT = 384 * 1024
VIDEO_IMAGE_LIMIT = 1024 * 1024
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
BILIBILI_HOSTS = {"bilibili.com", "www.bilibili.com", "m.bilibili.com"}
BILIBILI_PREVIEW_HOSTS = BILIBILI_HOSTS | {"api.bilibili.com", "b23.tv"}
PROXY_FAKE_IPS = ip_network("198.18.0.0/15")
BILIBILI_VIDEO = re.compile(r"/video/(BV[0-9A-Za-z]{10}|av[0-9]{1,20})/?$")
BILIBILI_EPISODE = re.compile(r"/bangumi/play/(?:ep|ss)[0-9]+/?$")
REDIRECTS = {301, 302, 303, 307, 308}
TLS = ssl.create_default_context()


def web_url(value):
    if not isinstance(value, str) or len(value) > 2048 or any(char.isspace() or ord(char) < 32 for char in value):
        raise ValueError("无效的网页地址")
    address = urlsplit(value)
    if address.scheme not in {"http", "https"} or not address.hostname or address.username is not None:
        raise ValueError("仅支持 HTTP 和 HTTPS 网页")
    return address


def public_ip(hostname, port):
    # Some desktop proxies synthesize DNS addresses for HTTPS. Only the known
    # Bilibili endpoints use these addresses, with normal TLS validation intact.
    trusted_proxy_host = port == 443 and (
        hostname in BILIBILI_PREVIEW_HOSTS or re.fullmatch(r"i[0-9]+\.hdslb\.com", hostname)
    )
    for answer in socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM):
        ip = ip_address(answer[4][0])
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if (ip.is_global and not (ip.is_multicast or ip.is_reserved)) or (trusted_proxy_host and ip in PROXY_FAKE_IPS):
            return str(ip)
    raise ValueError("网页地址未解析到公网")


def fetch(url, allowed_types, limit, deadline, *, resolve_bilibili=False):
    for _ in range(4):
        address = web_url(url)
        secure = address.scheme == "https"
        port = 443 if secure else 80
        if address.port not in {None, port}:
            raise ValueError("仅支持标准网页端口")
        hostname = address.hostname.encode("idna").decode("ascii")
        ip = public_ip(hostname, port)
        remaining = deadline - monotonic()
        if remaining <= 0:
            raise TimeoutError
        connection_type = http.client.HTTPSConnection if secure else http.client.HTTPConnection
        options = {"context": TLS} if secure else {}
        connection = connection_type(hostname, port, timeout=min(3, remaining), **options)
        # Connect to the checked address, while retaining the original Host and TLS name.
        connection._create_connection = lambda _address, timeout, source: socket.create_connection(
            (ip, port), timeout, source
        )
        path = quote(address.path or "/", safe="/%:@!$&'()*+,;=-._~")
        if address.query:
            path += "?" + quote(address.query, safe="/%?:@!$&'()*+,;=-._~")
        try:
            connection.request("GET", path, headers={
                "User-Agent": "MoyuCanvas/1.0 (link preview)",
                "Accept": ", ".join(sorted(allowed_types)),
                "Accept-Encoding": "identity",
            })
            with connection.getresponse() as response:
                if response.status in REDIRECTS and response.getheader("Location"):
                    url = urljoin(url, response.getheader("Location"))
                    if resolve_bilibili and is_bilibili_video(web_url(url)):
                        return url, None, None, None
                    continue
                media_type = response.headers.get_content_type()
                if response.status != 200 or not response.getheader("Content-Type") or media_type not in allowed_types:
                    raise ValueError("网页没有可用的预览内容")
                body = bytearray()
                while len(body) <= limit:
                    if monotonic() >= deadline:
                        raise TimeoutError
                    chunk = response.read1(min(16384, limit + 1 - len(body)))
                    if not chunk:
                        break
                    body.extend(chunk)
                return url, media_type, response.headers.get_content_charset(), body
        finally:
            connection.close()
    raise ValueError("网页重定向次数过多")


class PageMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.fields = {}
        self.title = ""
        self.in_title = False
        self.head_finished = False

    def handle_starttag(self, tag, attrs):
        if tag == "body":
            self.head_finished = True
        if self.head_finished:
            return
        if tag == "title":
            self.in_title = True
        if tag == "meta":
            values = dict(attrs)
            name = (values.get("property") or values.get("name") or "").lower()
            content = values.get("content")
            if content and name in {
                "og:title", "twitter:title", "og:description", "twitter:description", "description",
                "og:image", "og:image:secure_url", "twitter:image", "og:site_name", "og:type",
            }:
                self.fields.setdefault(name, content.strip())

    def handle_endtag(self, tag):
        if tag == "head":
            self.head_finished = True
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title and not self.head_finished:
            self.title += data

    def get(self, *names):
        return next((self.fields[name] for name in names if self.fields.get(name)), "")


def compact(text, limit):
    return " ".join(text.split())[:limit]


def is_bilibili_video(address):
    return address.hostname in BILIBILI_HOSTS and bool(
        BILIBILI_VIDEO.fullmatch(address.path) or BILIBILI_EPISODE.fullmatch(address.path)
    )


def preview_image(url, deadline, limit):
    try:
        _, media_type, _, data = fetch(url, IMAGE_TYPES, limit, deadline)
        if 0 < len(data) <= limit:
            return f"data:{media_type};base64,{b64encode(data).decode('ascii')}"
    except (OSError, ValueError, http.client.HTTPException):
        pass
    return None


def bilibili_preview(address, deadline):
    video = BILIBILI_VIDEO.fullmatch(address.path)
    if address.hostname not in BILIBILI_HOSTS or not video:
        return None
    video_id = video[1]
    query = {"bvid": video_id} if video_id.startswith("BV") else {"aid": video_id[2:]}
    endpoint = "https://api.bilibili.com/x/web-interface/view?" + urlencode(query)
    try:
        _, _, _, body = fetch(endpoint, {"application/json"}, HTML_LIMIT, min(deadline, monotonic() + 3))
        response = json.loads(body)
        if not isinstance(response, dict) or response.get("code") != 0:
            return None
        data = response.get("data")
        if not isinstance(data, dict) or not isinstance(data.get("title"), str) or not data["title"].strip():
            return None
    except (OSError, ValueError, http.client.HTTPException):
        return None

    preview = {"kind": "video", "site": "哔哩哔哩", "title": compact(data["title"], 160)}
    owner = data.get("owner")
    if isinstance(owner, dict) and isinstance(owner.get("name"), str):
        preview["author"] = compact(owner["name"], 80)
    duration = data.get("duration")
    if type(duration) is int and 0 < duration <= 7 * 24 * 3600:
        preview["duration"] = duration
    cover = data.get("pic")
    if isinstance(cover, str) and cover.strip():
        cover = urljoin("https://www.bilibili.com/", cover)
        if cover.startswith("http://"):
            cover = "https://" + cover[len("http://"):]
        preview["image"] = preview_image(cover, deadline, VIDEO_IMAGE_LIMIT)
    return preview


def link_preview(url):
    deadline = monotonic() + 8
    address = web_url(url)
    if address.hostname in BILIBILI_PREVIEW_HOSTS and address.scheme == "http" and address.port in {None, 80}:
        url = urlunsplit(("https", address.hostname, address.path, address.query, ""))
        address = web_url(url)
    video = bilibili_preview(address, deadline)
    if video:
        return video
    html_types = {"text/html", "application/xhtml+xml"}
    page_url, _, charset, body = fetch(
        url, html_types, HTML_LIMIT, deadline, resolve_bilibili=address.hostname == "b23.tv",
    )
    page_address = web_url(page_url)
    if address.hostname not in BILIBILI_HOSTS and page_address.hostname in BILIBILI_HOSTS:
        video = bilibili_preview(page_address, deadline)
        if video:
            return video
    if body is None:
        page_url, _, charset, body = fetch(page_url, html_types, HTML_LIMIT, deadline)
        page_address = web_url(page_url)
    if not charset:
        match = re.search(rb"""charset\s*=\s*["']?([a-zA-Z0-9_-]+)""", body[:4096], re.IGNORECASE)
        charset = match[1].decode("ascii") if match else "utf-8-sig"
    try:
        page = body.decode(charset, errors="replace")
    except (LookupError, ValueError):
        page = body.decode("utf-8-sig", errors="replace")
    parser = PageMetadata()
    parser.feed(page)
    preview = {
        "title": compact(parser.get("og:title", "twitter:title") or parser.title, 160),
        "description": compact(parser.get("og:description", "twitter:description", "description"), 240),
        "site": compact(parser.get("og:site_name"), 50),
    }
    if is_bilibili_video(page_address):
        preview.update(kind="video", site="哔哩哔哩")
    elif parser.get("og:type").split(".", 1)[0].lower() == "video":
        preview["kind"] = "video"
    image = parser.get("og:image:secure_url", "og:image", "twitter:image")
    if image:
        limit = VIDEO_IMAGE_LIMIT if preview.get("kind") == "video" else IMAGE_LIMIT
        preview["image"] = preview_image(urljoin(page_url, image), deadline, limit)
    return preview
