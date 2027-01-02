"""Exercise the Mac host's project writes using only temporary files."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "desktop"))
from operations import DesktopOperations
from workspace import Workspace


def canvas(text, logic=False):
    doc = {"nodes": [{"type": "text", "id": "a", "text": text,
                      "x": 0, "y": 0, "width": 120, "height": 60}], "edges": []}
    if logic:
        doc.update(moyuDiagram="logic", moyuLogicMode="circuit")
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


class ProjectAutosave(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve()
        self.root = self.base / "课程"
        self.root.mkdir()
        self.original = canvas("旧内容")

    def call(self, action="workspaceSaveProjectCanvas", **params):
        host = DesktopOperations()
        host.workspace = Workspace(self.root)
        host.autosave = self.base / "private" / "autosave.json"
        replies = []
        host.notify = lambda **fields: replies.append(fields)
        host.handle_payload({"action": action, "requestId": 12, "root": str(self.root), **params})
        self.assertEqual(len(replies), 1)
        self.assertEqual(replies[0]["requestId"], 12)
        self.assertEqual(replies[0]["action"], action)
        return replies[0]

    def test_create_edit_and_reopen(self):
        result = self.call(name="课程.canvas", raw=self.original)
        file = self.root / "课程.canvas"
        self.assertEqual(result["newPath"], file.name)
        self.assertEqual(result["filename"], file.name)
        self.assertEqual(result["folder"]["entries"][0]["path"], file.name)
        self.assertEqual(result["file"], {"path": str(file), "revision": sha256(file.read_bytes()).hexdigest()})
        for name in ("编辑一次", "最后改动"):
            result = self.call(path=file.name, absolute=result["file"]["path"],
                               revision=result["file"]["revision"], raw=canvas(name))
            self.assertNotIn("newPath", result)
            self.assertEqual(result["filename"], file.name)
            opened = self.call("workspaceCanvas", path=file.name)
            self.assertEqual(result["file"], opened["file"])
            self.assertEqual(opened["raw"], canvas(name))
        self.assertEqual(len(self.call("workspaceVersions", path=file.name)["entries"]), 2)
        self.assertEqual(list(self.root.iterdir()), [file])

    def test_free_lines_survive_project_and_inline_saves_without_cards(self):
        doc = {"nodes": [], "edges": [], "frockMarks": [
            {"kind": "question", "id": "q", "x1": -8.25, "y1": 31, "x2": 22, "y2": 120}
        ]}
        name = "批注.canvas"
        created = self.call(name=name, raw=json.dumps(doc))
        opened = self.call("workspaceCanvas", path=name)
        self.assertEqual(json.loads(opened["raw"]), doc)
        doc["frockMarks"].append({"kind": "underline", "id": "u", "x1": 10, "y1": 72, "x2": 34, "y2": 72})
        self.call("workspaceSaveInlineCanvas", path=name, absolute=created["file"]["path"],
                  revision=opened["file"]["revision"], raw=json.dumps(doc))
        self.assertEqual(json.loads(self.call("workspaceCanvas", path=name)["raw"]), doc)

    def test_duplicate_names_and_concurrent_create(self):
        for suffix in (".canvas", ".logic.canvas"):
            first = self.root / ("半加器" + suffix)
            first.write_text(self.original)
            def create(text):
                return self.call(name=first.name, raw=canvas(text, logic=suffix == ".logic.canvas"))
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(create, ("输入", "输出")))
            self.assertCountEqual([r["newPath"] for r in results],
                                  ["半加器 (2)" + suffix, "半加器 (3)" + suffix])
            for result, text in zip(results, ("输入", "输出")):
                self.assertEqual(Path(result["file"]["path"]).read_text(),
                                 canvas(text, logic=suffix == ".logic.canvas"))
            self.assertEqual(first.read_text(), self.original)

    def test_subfolder_conflict_preserves_both_versions(self):
        sub = self.root / "第 1 章"
        sub.mkdir()
        path = sub / "白板.canvas"
        path.write_text(self.original)
        relative = path.relative_to(self.root).as_posix()
        version = sha256(path.read_bytes()).hexdigest()

        def save(text):
            return self.call(path=relative, absolute=str(path), revision=version, raw=canvas(text))

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(save, ("甲", "乙")))
        self.assertEqual(sum("file" in r for r in results), 1)
        lost = "甲" if "error" in results[0] else "乙"
        self.assertEqual(path.read_text(), canvas("乙" if lost == "甲" else "甲"))
        entries = self.call("workspaceVersions", path=relative)["entries"]
        versions = [self.call("workspaceVersions", path=relative, index=e["id"])["text"] for e in entries]
        self.assertIn(canvas(lost), versions)
        self.assertIn(self.original, versions)

    def test_wrong_or_missing_target_does_not_create_a_file(self):
        target = self.root / "test.canvas"
        target.write_text(self.original)
        rev = sha256(target.read_bytes()).hexdigest()
        payload = {"path": target.name, "absolute": str(target), "revision": rev, "raw": canvas("新")}
        for change in ({"root": None}, {"root": str(self.base)}, {"path": str(target)},
                       {"absolute": str(self.base / target.name)}, {"revision": None},
                       {"name": "other.canvas"}, {"path": "missing.canvas"}):
            self.assertIn("error", self.call(**{**payload, **change}))
        self.assertEqual(target.read_text(), self.original)
        self.assertEqual(list(self.root.iterdir()), [target])
        target.rename(self.root / "已移动.canvas")
        self.assertIn("error", self.call(**payload))
        self.assertFalse(target.exists())

    def test_reject_links_escape_and_non_canvas(self):
        for path in (self.base / "outside.canvas", self.root / "inside.canvas", self.root / "old.md"):
            path.write_text(self.original)
            link = self.root / "link.canvas"
            link.symlink_to(path)
            for rel in (link.name, "../outside.canvas" if path.parent != self.root else "old.md"):
                self.assertIn("error", self.call(path=rel, absolute=str(path), raw=canvas("新"),
                                                 revision=sha256(path.read_bytes()).hexdigest()))
            self.assertEqual(path.read_text(), self.original)
            link.unlink()

    def test_reject_invalid_names_and_content(self):
        for name in ("", "test.md", "../test.canvas", "/test.canvas", ".hidden.canvas"):
            self.assertIn("error", self.call(name=name, raw=self.original))
        for raw in ("{", "{}", '{"edges":[]}', '{"nodes":[{}],"edges":[]}', None):
            self.assertIn("error", self.call(name="test.canvas", raw=raw))
        self.assertIn("error", self.call(name="test.canvas", raw=self.original, root=str(self.base)))
        self.assertFalse(list(self.root.iterdir()))

    def test_failed_flush_and_listing(self):
        with patch("workspace.os.fsync", side_effect=OSError("disk full")):
            self.assertIn("error", self.call(name="example.canvas", raw=self.original))
        self.assertFalse(list(self.root.iterdir()))
        with patch.object(Workspace, "list", side_effect=PermissionError()):
            result = self.call(name="example.canvas", raw=self.original)
        self.assertNotIn("folder", result)
        self.assertEqual(result["newPath"], "example.canvas")
        self.assertEqual(Path(result["file"]["path"]).read_text(), self.original)
        with patch("versions.keep", side_effect=OSError("disk full")):
            self.assertIn("error", self.call(path=result["newPath"], absolute=result["file"]["path"],
                                             revision=result["file"]["revision"], raw=canvas("新")))
        self.assertEqual(Path(result["file"]["path"]).read_text(), self.original)


if __name__ == "__main__":
    unittest.main()
