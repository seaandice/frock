"""Run with /usr/bin/python3 -B -m unittest discover -s tests -p test_workspace_images.py."""
from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
import errno
from pathlib import Path
from struct import pack
import sys
import tempfile
import unittest
from unittest.mock import patch
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "desktop"))
from operations import DesktopOperations
from workspace import Workspace


def png(pixel=b"\x80\x80\x80"):
    def chunk(tag, value):
        return pack(">I", len(value)) + tag + value + pack(">I", zlib.crc32(tag + value))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\0" + pixel)) + chunk(b"IEND", b""))


def url(raw, mime="image/png"):
    return f"data:{mime};base64," + b64encode(raw).decode("ascii")


class Images(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve() / "图片项目"
        self.parent = self.root / "子目录 (1)"
        self.parent.mkdir(parents=True)
        self.owner = "子目录 (1)/笔记.md"
        (self.root / self.owner).write_text("前后", encoding="utf-8")
        self.workspace = Workspace(self.root)
        self.data = url(png())

    def request(self, action, **payload):
        host = DesktopOperations()
        host.workspace = self.workspace
        replies = []
        host.notify = lambda **fields: replies.append(fields)
        host.handle_payload({"action": action, "requestId": 9, "path": self.owner,
                             "root": str(self.root), **payload})
        self.assertEqual(len(replies), 1)
        self.assertEqual((replies[0]["requestId"], replies[0]["action"]), (9, action))
        return replies[0]

    def test_save_read_after_reopen(self):
        response = self.request("workspaceSaveImage", data=self.data, name="../../图 1 (副本).png")
        self.assertRegex(response["src"], r"^assets/image-[a-f0-9]{24}\.png$")
        self.assertEqual((self.parent / response["src"]).read_bytes(), png())
        self.assertEqual((self.root / self.owner).read_text(encoding="utf-8"), "前后")
        self.workspace = Workspace(self.root)
        self.assertEqual(self.request("workspaceReadImage", src=response["src"])["data"], self.data)

    def test_existing_escaped_relative_url(self):
        (self.root / "图 (例)#.PNG").write_bytes(png())
        src = "../%E5%9B%BE%20%28%E4%BE%8B%29%23.PNG?v=1#anchor"
        self.assertEqual(self.workspace.read_image(self.owner, src), self.data)

    def test_file_type_is_determined_by_content(self):
        for mime in ["image/png", "", "application/octet-stream"]:
            response = self.request("workspaceSaveImage", name="not-a-gif.gif", data=url(png(), mime))
            self.assertTrue(response["src"].endswith(".png"))
        (self.parent / "image.jpg").write_bytes(png())
        self.assertIn("error", self.request("workspaceReadImage", src="image.jpg"))

    def test_shared_drive_without_hard_links(self):
        with patch("workspace.os.link", side_effect=OSError(errno.ENOTSUP, "no hard links")):
            dest = self.parent / self.workspace.save_image(self.owner, self.data)
        self.assertEqual(dest.read_bytes(), png())
        with patch("workspace.os.fsync", side_effect=OSError(errno.ENOSPC, "disk full")):
            self.assertIn("error", self.request("workspaceSaveImage", data=url(png(b"xyz"))))
        self.assertEqual(list(dest.parent.iterdir()), [dest])

    def test_duplicate_content_and_conflicting_names(self):
        def add(_):
            return self.workspace.save_image(self.owner, self.data)

        with ThreadPoolExecutor(max_workers=5) as pool:
            paths = list(pool.map(add, range(12)))
        self.assertEqual(len(set(paths)), 1)
        dest = self.parent / paths[0]
        self.assertEqual(list(dest.parent.iterdir()), [dest])
        self.assertEqual(dest.read_bytes(), png())
        dest.write_text("保留", encoding="utf-8")
        replacement = self.parent / add(None)
        self.assertNotEqual(dest, replacement)
        self.assertEqual(replacement.read_bytes(), png())
        self.assertEqual(dest.read_text(encoding="utf-8"), "保留")
        other = self.workspace.save_image(self.owner, url(png(b"abc")))
        self.assertNotIn(self.parent / other, (dest, replacement))

    def test_invalid_data_does_not_create_assets(self):
        for data in (None, "abc", "data:image/png;base64,%%!", url(b"not a photo"),
                     url(png(), "image/jpeg"), url(b"<svg/>", "image/svg+xml")):
            with self.subTest(data=data):
                self.assertIn("error", self.request("workspaceSaveImage", data=data))
        (self.parent / "fake.png").write_bytes(b"<html/>")
        self.assertIn("error", self.request("workspaceReadImage", src="fake.png"))
        self.assertFalse((self.parent / "assets").exists())

    def test_project_switch_and_owner(self):
        (self.parent / "fake.txt").write_text("x")
        for fields in ({"path": "子目录 (1)/fake.txt"}, {"path": "missing.md"}, {"root": None},
                       {"root": str(self.root.parent)}, {"path": str(self.root / self.owner)}):
            with self.subTest(fields=fields):
                self.assertIn("error", self.request("workspaceSaveImage", data=self.data, **fields))
                self.assertIn("error", self.request("workspaceReadImage", src="a.png", **fields))
        self.assertFalse((self.parent / "assets").exists())

    def test_reject_urls_and_outside_project(self):
        outside = self.root.parent / "outside.png"
        outside.write_bytes(png())
        for src in (str(outside), outside.as_uri(), "../../outside.png", "%2e%2e/%2e%2e/outside.png",
                    "//example.com/image.png", "https://example.com/image.png",
                    "javascript:alert(1)", "%2fetc%2foutside.png", self.data):
            with self.subTest(src=src):
                self.assertIn("error", self.request("workspaceReadImage", src=src))

    def test_block_symlinks_to_other_directories(self):
        outside = self.root.parent / "outside.png"
        outside.write_bytes(png())
        (self.parent / "image.png").symlink_to(outside)
        (self.parent / "assets").symlink_to(self.root.parent, target_is_directory=True)
        for src in ("image.png", "assets/outside.png"):
            self.assertIn("error", self.request("workspaceReadImage", src=src))
        self.assertIn("error", self.request("workspaceSaveImage", data=self.data))
        self.assertEqual(set(self.root.parent.iterdir()), {self.root, outside})

    def test_size_limit_applies_in_both_directions(self):
        with patch("workspace.IMAGE_LIMIT", len(png()) - 1):
            self.assertIn("error", self.request("workspaceSaveImage", data=self.data))
            (self.parent / "photo.png").write_bytes(png())
            self.assertIn("error", self.request("workspaceReadImage", src="photo.png"))


if __name__ == "__main__":
    unittest.main()
