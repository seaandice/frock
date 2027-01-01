"""Project permissions and publishing, over a temporary loopback-only TLS pairing."""
from base64 import b64encode
from html import escape
from hashlib import sha256
from http.client import HTTPSConnection
import json
import os
import unittest
from unittest.mock import patch
from uuid import uuid4

import test_photo_inbox as fixtures
import mobile_notes
from mobile_notes import MAX_FILE, MAX_NOTE, PAGE, ProjectDrop


class MobileNotesTests(unittest.TestCase):
    # Share the existing native helper, sample pictures, certificate setup,
    # isolated inbox and teardown without running the photo suite twice.
    setUpClass = classmethod(fixtures.PhotoInboxTests.setUpClass.__func__)
    new_window = fixtures.PhotoInboxTests.new_window
    post = fixtures.PhotoInboxTests.post

    def setUp(self):
        fixtures.PhotoInboxTests.setUp(self)
        self.project = self.root / "示例项目"
        self.folder = self.project / "阅读"
        self.folder.mkdir(parents=True)
        (self.folder / "笔记.md").write_text("仅浏览权限可读", encoding="utf-8")
        (self.project / "图.canvas").write_text('{"nodes":[],"edges":[]}', encoding="utf-8")
        self.session = None

    def start(self, mode):
        original = self.box.start
        project = ProjectDrop(self.project, mode) if mode else None

        def start_local(address, port, duration):
            self.assertEqual((address, port), (fixtures.LOCAL, 0))
            original(address, port=port, duration=duration, project=project)

        with patch.object(self.box, "start", start_local):
            pair = fixtures.PhotoInboxTests.start(self)
        self.session = None
        if mode:
            self.assertEqual((pair["mode"], pair["project"]), (mode, self.project.name))
            data = self.query()
            self.assertEqual(data["browse"], mode == "browse")
            self.assertEqual(data["project"], self.project.name)
            self.session = data["session"]
            return data

    def request(self, route, data, expected, uid=None, photo=None, auth=None):
        body = json.dumps(data, ensure_ascii=False).encode()
        headers = {"Authorization": auth or self.auth, "Content-Type": "application/json"}
        if uid is not None:
            headers.update({"Content-Type": "application/octet-stream", "X-Note-Id": uid,
                            "X-Note-Size": str(len(body))})
            body += self.first if photo is None else photo
        connection = HTTPSConnection(fixtures.LOCAL, self.port, context=self.client, timeout=8)
        try:
            connection.connect()
            cert = connection.sock.getpeercert(binary_form=True)
            self.assertEqual(sha256(cert).hexdigest(), self.pin)
            connection.request("POST", route, body, headers)
            res = connection.getresponse()
            result = json.loads(res.read())
            self.assertEqual(res.getheader("Cache-Control"), "no-store")
            self.assertIn(res.status, expected if isinstance(expected, tuple) else (expected,), result)
            if res.status not in (200, 201):
                self.assertEqual(result, {"ok": False})
            else:
                self.assertIs(result["ok"], True)
            return result
        finally:
            connection.close()

    def query(self, expected=200, auth=None, **args):
        return self.request("/v1/project", dict({"op": "list", "path": ".", "session": self.session}, **args),
                            expected, auth=auth)

    def save(self, expected=201, uid=None, photo=None, **kwargs):
        data = dict({"title": "笔记", "format": "md", "path": "阅读", "session": self.session,
                     "content": "# 课堂小结"}, **kwargs)
        return self.request("/v1/note", data, expected, uid or self.uid, photo)

    def test_photos_only_and_fresh_project_pairing(self):
        self.start(None)
        self.assertEqual(self.post(), 201)
        self.assertEqual(self.box.run({})["pending"], 1)
        photos_auth = self.auth
        self.query(403)
        self.save(403)
        self.start("browse")
        self.query(401, auth=photos_auth)
        self.assertEqual(self.post(str(uuid4())), 201)
        self.assertEqual(self.box.run({})["pending"], 2)
        auth, session = self.auth, self.session
        self.start("write")
        self.query(401, auth=auth)
        self.query(409, session=session)
        self.save(409, session=session)
        self.assertEqual(self.box.run({"op":"archive","ids":[self.uid]})["archived"], 1)

    def test_write_cannot_read_and_same_name_never_replaces(self):
        listing = self.start("write")
        self.assertEqual([r["name"] for r in listing["entries"]], ["阅读"])
        self.assertEqual(self.query(path="阅读")["entries"], [])
        self.query(403, op="read", path="阅读", name="笔记.md")
        receipt = self.save()
        self.assertEqual(receipt["name"], "笔记 (2).md")
        self.assertEqual(receipt["id"], self.uid)
        self.assertEqual(self.save(200), receipt)
        self.save(409, content="改动")
        self.save(409, photo=self.second)
        self.save(409, path=".")
        self.assertEqual((self.folder/"笔记.md").read_text(), "仅浏览权限可读")
        asset = "assets/frock-" + self.uid + ".jpg"
        self.assertEqual((self.folder/receipt["name"]).read_text(), "# 课堂小结\n\n![照片]("+asset+")\n")
        self.assertTrue((self.folder/asset).read_bytes().startswith(b"\xff\xd8\xff"))
        self.assertEqual(self.save(uid=str(uuid4()))["name"], "笔记 (3).md")
        self.assertEqual(len(list((self.folder/"assets").iterdir())), 2)
        self.box.stop()
        self.box = self.new_window()
        self.start("write")
        self.assertEqual(self.save(200), receipt)
        self.assertEqual(len(list(self.folder.glob("*.md"))), 3)

    def test_browse_list_read_and_limits(self):
        for name in ["assets",".hidden","test.app","test.bundle","test.photoslibrary"]:
            (self.project/name).mkdir()
        (self.project/"other.txt").write_text("忽略")
        root = self.start("browse")
        self.assertEqual([(e["kind"],e["name"]) for e in root["entries"]],
                         [("folder","阅读"),("canvas","图.canvas")])
        self.assertEqual(self.query(op="read",name="图.canvas")["content"], '{"nodes":[],"edges":[]}')
        self.assertEqual(self.query(path="阅读",op="read",name="笔记.md")["content"], "仅浏览权限可读")
        self.query(403, op="read", name="other.txt")
        for n in range(PAGE):
            (self.folder / (str(n)+".md")).touch()
        first, second = self.query(path="阅读"), self.query(path="阅读",page=1)
        self.assertTrue(first["more"])
        self.assertFalse(second["more"])
        self.assertEqual(len(first["entries"]), PAGE)
        self.assertEqual(len(second["entries"]), 1)
        self.query(422, page=-1)
        (self.project/"large.md").write_bytes(b"x" * (MAX_FILE+1))
        self.query(422, op="read", name="large.md")
        self.save(422, content="x"*(MAX_NOTE+1))

    def test_original_photo_html_only_named_receipt_and_retry(self):
        self.assertIs(self.start("browse")["namedNotes"], True)
        title = "第一节：A → B"
        caption = "∧ 插入这行\n</script><script>1</script> 作为普通文字"
        # Distinguish byte preservation from a visually identical JPEG re-encode.
        photo = self.first[:2]+b"\xff\xfe\x00\x07frock"+self.first[2:] if fixtures.TOOL else self.first
        args = dict(title=title, format="html", content=caption, folder="课堂记录", photo=photo)
        with patch.object(mobile_notes, "photo_html", wraps=mobile_notes.photo_html) as template:
            receipt = self.save(**args)
            self.assertEqual(receipt["name"], "课堂记录/第一节：A → B.frock.html")
            target = self.folder / receipt["name"]
            first_file = target.read_bytes()
            self.assertNotIn(caption.encode(), first_file)
            self.assertNotIn(b"<script", first_file.lower())
            self.assertIn(b"default-src 'none'", first_file)
            self.assertIn(f"<title>{title}</title>".encode(), first_file)
            self.assertIn(b"data:image/jpeg;base64," + b64encode(photo), first_file)
            self.assertIn(escape(caption).encode(), first_file)
            self.assertEqual(list(target.parent.iterdir()), [target])
            self.assertEqual(self.save(200, **args), receipt)
            self.save(409, **dict(args, folder="另一份"))
            self.save(409, **dict(args, content="修改"))
            self.save(409, **dict(args, photo=self.second))
            template.assert_called_once_with(title, photo, caption)
            next_note = self.save(uid=str(uuid4()), **args)
            self.assertEqual(next_note["name"], "课堂记录 (2)/第一节：A → B.frock.html")
            self.assertEqual(target.read_bytes(), first_file)
            auto = self.save(uid=str(uuid4()), format="html", content="")
            self.assertEqual(auto["name"], "笔记/笔记.frock.html")
        # Browsing grants no new read access to HTML or images.
        self.assertEqual(self.query(path="阅读/课堂记录")["entries"], [])
        self.query(403, path="阅读/课堂记录", op="read", name=target.name)

    def test_static_photo_does_not_allow_markup_in_title(self):
        self.start("write")
        title = '</title><img src="https://example.invalid" onerror="alert(1)">'
        info = self.save(title=title, format="html", folder="照片")
        html = (self.folder / info["name"]).read_text()
        self.assertIn(escape(title), html)
        self.assertEqual(html.count('<img '), 1)
        self.assertNotIn('<script', html)

    def test_old_mobile_receipt_survives_image_label_change(self):
        self.start("write")
        original = mobile_notes.note_bytes
        with patch.object(mobile_notes, "note_bytes",
                          lambda data, path: original(data, path, label='手写原稿')):
            receipt = self.save()
        path = self.folder / receipt["name"]
        before = path.read_bytes()
        self.assertEqual(self.save(200), receipt)
        self.save(409, content="修改内容")
        self.assertEqual(path.read_bytes(), before)

    def test_new_named_markdown_and_failed_publication_cleanup(self):
        self.start("write")
        with patch("mobile_notes.os.link", side_effect=OSError("unavailable")):
            self.save(507, folder="新目录")
        self.assertFalse((self.folder/"新目录").exists())
        receipt = self.save(folder="新目录")
        self.assertEqual(receipt["name"], "新目录/笔记.md")
        self.assertEqual(self.save(200, folder="新目录"), receipt)
        self.save(409)
        self.assertTrue((self.folder/"新目录"/"assets"/("frock-"+self.uid+".jpg")).is_file())
        self.assertEqual((self.folder/"笔记.md").read_text(), "仅浏览权限可读")

    def test_new_folder_boundaries_and_existing_symlink(self):
        self.start("write")
        for invalid in [None, [], "", " ", ".", "..", " .hidden", "x/y", "x\\y", "x:y", "\0x",
                        "ASSETS", "bundle.APP", "abc.bundle", "x.photoslibrary", "x.", "书"*53,
                        "x*y", "x[y]", "x|y", "x?y", "x#y", 'x"y', "x  y"]:
            with self.subTest(name=invalid):
                self.save(422, folder=invalid, format="html")
        self.save(422, title="", folder="题", format="html")
        self.save(422, folder="题", format="html", content="a"*(MAX_NOTE+1))
        self.assertEqual(list(self.folder.iterdir()), [self.folder/"笔记.md"])
        outside = self.root/"outside"
        outside.mkdir()
        (self.folder/"课堂记录").symlink_to(outside, target_is_directory=True)
        receipt = self.save(folder="课堂记录")
        self.assertEqual(receipt["name"], "课堂记录 (2)/笔记.md")
        self.assertEqual(list(outside.iterdir()), [])
        self.assertTrue((self.folder/"课堂记录").is_symlink())

    def test_canvas_is_reconstructed_without_file_fields(self):
        self.start("browse")
        a = dict(id="source",type="text",x=10,y=10,width=200,height=80,text="笔记",
                 moyuTitle="问题",file="outside.md",url="file:///example",color="3")
        b = dict(a, id="idea", x=360)
        board = dict(nodes=[a,b], edges=[dict(fromNode="source",toNode="idea",file="bad")])
        for invalid in [dict(a,type="file"),dict(a,type="link"),dict(a,id="../other"),dict(a,width=-20)]:
            self.save(422,format="canvas",content=json.dumps(dict(board,nodes=[invalid,b])))
        self.assertFalse((self.folder/"assets").exists())
        content = json.dumps(board,ensure_ascii=False)
        receipt = self.save(format="canvas",content=content)
        self.assertEqual(receipt["name"],"笔记.canvas")
        self.assertEqual(self.save(200,format="canvas",content=content),receipt)
        saved = json.loads(self.query(op="read",path="阅读",name=receipt["name"])["content"])
        self.assertEqual([n["type"] for n in saved["nodes"]], ["text","text","file"])
        self.assertEqual(len({n["id"] for n in saved["nodes"]}),3)
        self.assertEqual(saved["nodes"][0]["text"],"笔记")
        self.assertNotIn("file",saved["edges"][0])
        for n in saved["nodes"][:2]:
            self.assertNotIn("file",n)
            self.assertNotIn("url",n)
        self.assertEqual(saved["nodes"][2]["file"],"assets/frock-"+self.uid+".jpg")
        self.assertTrue((self.folder/saved["nodes"][2]["file"]).is_file())

    def test_project_boundary_and_redirected_assets(self):
        self.start("browse")
        outside = self.root/"outside"
        outside.mkdir()
        original = outside/"private.md"
        original.write_text("原文")
        (self.project/"redirect").symlink_to(outside, target_is_directory=True)
        (self.project/"linked.md").symlink_to(original)
        os.link(original,self.project/"hard.md")
        (self.folder/"assets").symlink_to(outside, target_is_directory=True)
        self.assertEqual({e["name"] for e in self.query()["entries"]},{"图.canvas","阅读"})
        for path in ["../outside",str(outside),"阅读/..","assets",".hidden","redirect","阅读/","阅读\\.."]:
            with self.subTest(path=path):
                self.query((422,507),path=path)
                self.save((422,507),path=path)
        for name in ("linked.md","hard.md","../outside/private.md"):
            self.query((422,507),op="read",name=name)
        self.save((422,507))
        self.assertEqual(list(outside.iterdir()),[original])
        self.assertEqual(original.read_text(),"原文")
        self.assertEqual(set(self.folder.iterdir()),{self.folder/"笔记.md",self.folder/"assets"})
        self.project.rename(self.root/"old")
        self.project.mkdir()
        self.query(422)
        self.save(422,path=".")
        self.assertFalse(list(self.project.iterdir()))
