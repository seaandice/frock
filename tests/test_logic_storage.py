"""Exercise local files only. Use the same desktop dispatch as the macOS host."""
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


class LogicStorage(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "课程"
        self.owner = "第一章/电路.md"
        self.note = self.root / self.owner
        self.note.parent.mkdir(parents=True)
        self.note.write_text("# 原文\n", encoding="utf-8")
        self.doc = {"moyuDiagram": "logic", "nodes": [
            {"id": "a", "type": "text", "moyuLogic": "input", "text": "输入 A",
             "width": 66, "height": 66, "x": -120, "y": 55},
            {"id": "xor", "type": "text", "moyuLogic": "gate", "text": "异或门 XOR",
             "width": 144, "height": 76, "x": 68, "y": 0}],
            "edges": [{"id": "e", "fromNode": "a", "toNode": "xor", "label": "A", "moyuRoute": "elbow"}]}

    def call(self, action, **args):
        host = DesktopOperations()
        host.workspace = Workspace(self.root)
        host.autosave = self.root / ".private" / "autosave.json"
        response = []
        host.notify = lambda **fields: response.append(fields)
        host.handle_payload({"action": action, "requestId": 11, "path": ".", "root": str(self.root), **args})
        self.assertEqual(len(response), 1)
        return response[0]

    def embed(self, **args):
        return self.call("workspaceEmbedCanvas", path=self.owner, logicOnly=True, **args)

    def create(self):
        return self.call("workspaceCreateCanvas", name="我的图.logic.canvas", logicDoc=self.doc)["newPath"]

    def test_standalone_and_file_marker(self):
        path = self.create()
        self.assertEqual(path, "我的图.logic.canvas")
        self.assertIn("error", self.call("workspaceCreateCanvas", name="我的图.canvas",
                                        logicDoc={**self.doc, "edges": []}))
        self.assertEqual(json.loads(self.call("workspaceCanvas", path=path)["raw"]), self.doc)
        (self.root / path).rename(self.root / "外部改名.canvas")
        self.call("workspaceCreateCanvas", name="白板.canvas")
        (self.root / "空壳.logic.canvas").write_text("{", encoding="utf-8")
        self.assertEqual(self.call("workspaceListCanvases", logicOnly=True)["paths"], ["外部改名.canvas"])
        self.assertIn("error", self.embed(source="白板.canvas"))
        self.assertIn("error", self.embed(source="空壳.logic.canvas", reference=True))

    def test_markdown_reopen_and_conflict(self):
        path = self.embed(name="电路", logicDoc=self.doc)["newPath"]
        self.assertEqual(path, "白板/第一章/电路.md/电路.logic.canvas")
        self.assertEqual(self.note.read_text(encoding="utf-8"), "# 原文\n")
        text = f"# 原文\n\n```canvas\n{path}\n```\n"
        self.call("workspaceSave", path=self.owner, text=text, revision=sha256(self.note.read_bytes()).hexdigest())
        opened = self.call("workspaceCanvasPreview", path=path)
        self.assertEqual(json.loads(opened["raw"]), self.doc)
        changed = json.loads(opened["raw"])
        changed["nodes"][0]["x"] += 50
        edit = {"path": path, "absolute": opened["file"]["path"], "revision": opened["file"]["revision"]}
        saved = self.call("workspaceSaveInlineCanvas", raw=json.dumps(changed), **edit)
        self.assertIn("file", saved)
        self.assertIn("error", self.call("workspaceSaveInlineCanvas", raw=opened["raw"], **edit))
        self.assertEqual(json.loads(self.call("workspaceCanvas", path=path)["raw"]), changed)
        self.assertEqual(self.call("workspaceRead", path=self.owner)["text"], text)
        second = self.embed(name="电路.logic.canvas", logicDoc=self.doc)["newPath"]
        self.assertEqual(second, "白板/第一章/电路.md/电路 (2).logic.canvas")
        self.assertEqual(json.loads(self.call("workspaceCanvas", path=path)["raw"]), changed)

    def test_embedded_copy_reuse_and_link(self):
        source = self.create()
        self.assertEqual(self.embed(source=source, reference=True)["newPath"], source)
        self.assertFalse((self.root / "白板").exists())
        path = self.embed(source=source)["newPath"]
        self.assertEqual(path, "白板/第一章/电路.md/我的图.logic.canvas")
        self.assertEqual((self.root / path).read_bytes(), (self.root / source).read_bytes())
        self.assertFalse((self.root / path).samefile(self.root / source))
        self.assertEqual(self.embed(source=path)["newPath"], path)

    def test_invalid_or_unsafe_input_creates_no_partial_file(self):
        self.assertIn("error", self.embed(name="无效", logicDoc={"moyuDiagram": "logic"}))
        self.assertIn("error", self.embed(name="../越界", logicDoc=self.doc))
        self.assertIn("error", self.embed(name="切换项目", root="another", logicDoc=self.doc))
        self.assertFalse((self.root / "白板").exists())
        with patch("workspace.os.fsync", side_effect=OSError("disk full")):
            self.assertIn("error", self.call("workspaceCreateCanvas", name="中断", logicDoc=self.doc))
        self.assertEqual([p.name for p in self.root.iterdir()], ["第一章"])
        (self.root / "白板").symlink_to(self.root.parent, target_is_directory=True)
        self.assertIn("error", self.embed(name="越界", logicDoc=self.doc))
        self.assertFalse((self.root.parent / "第一章").exists())

    def test_multiple_modes_same_note_and_standalone(self):
        free = {"moyuDiagram": "logic", "moyuLogicMode": "free",
                "nodes": [{**node, "moyuLogic": kind} for node, kind in
                          zip(self.doc["nodes"], ("topic", "decision"))],
                "edges": [{**self.doc["edges"][0], "moyuRoute": "curve", "label": "继续"}]}
        circuit = {**self.doc, "moyuLogicMode": "circuit"}
        standalone = self.call("workspaceCreateCanvas", name="流程", logicDoc=free)["newPath"]
        copy = self.embed(source=standalone)["newPath"]
        self.assertEqual(copy, "白板/第一章/电路.md/流程.logic.canvas")
        sibling = self.embed(name="流程", logicDoc=circuit)["newPath"]
        self.assertNotEqual(copy, sibling)
        self.assertEqual(self.embed(source=standalone, reference=True)["newPath"], standalone)
        for path, content in ((copy, free), (sibling, circuit), (standalone, free)):
            self.assertEqual(json.loads(self.call("workspaceCanvasPreview", path=path)["raw"]), content)
        self.assertEqual(self.note.read_text(encoding="utf-8"), "# 原文\n")

    def test_original_board_roundtrip(self):
        original = self.call("workspaceCreateCanvas", name="原画布.canvas")["newPath"]
        path = self.call("workspaceEmbedCanvas", path=self.owner, source=original)["newPath"]
        self.assertEqual(path, "白板/第一章/电路.md/原画布.canvas")
        self.assertEqual((self.root / path).read_bytes(), b'{"nodes":[],"edges":[]}\n')
        self.assertEqual(self.call("workspaceEmbedCanvas", path=self.owner, source=path)["newPath"], path)
        self.assertEqual(self.call("workspaceEmbedCanvas", path=self.owner, name="原画布")["newPath"],
                         "白板/第一章/电路.md/原画布 (2).canvas")

    def test_classified_listing_handles_renames_legacy_modes_and_damaged_files(self):
        (self.root / self.create()).rename(self.root / "旧电路.canvas")
        board = self.call("workspaceCreateCanvas", name="改名.logic.canvas")["newPath"]
        circuit = self.call("workspaceCreateCanvas", name="新电路",
                            logicDoc={**self.doc, "moyuLogicMode": "circuit"})["newPath"]
        free = self.call("workspaceCreateCanvas", name="复盘", path="第一章",
                         logicDoc={**self.doc, "moyuLogicMode": "free"})["newPath"]
        (self.root / "链接.canvas").symlink_to(self.root / board)
        (self.root / "损坏.canvas").write_bytes(b"{")
        (self.root / "损坏节点.canvas").write_text('{"nodes":[{}],"edges":[]}', encoding="utf-8")
        (self.root / "未连接.canvas").write_text(json.dumps({**self.doc, "nodes": []}), encoding="utf-8")
        ordinary = self.call("workspaceListCanvases")
        self.assertNotIn("kinds", ordinary)
        self.assertIn("损坏.canvas", ordinary["paths"])
        expected = {board: "board", "旧电路.canvas": "circuit", circuit: "circuit", free: "free"}
        selected = self.call("workspaceListCanvases", classify=True)
        self.assertEqual(selected["kinds"], expected)
        self.assertCountEqual(selected["paths"], expected)
        del expected[board]
        with patch.object(Path, "read_bytes", side_effect=AssertionError("repeated unchanged menu scan")):
            self.assertEqual(self.call("workspaceListCanvases", classify=True, logicOnly=True)["kinds"], expected)

    def test_old_whiteboard_without_edges_can_still_be_inserted(self):
        data = json.dumps({"nodes": self.doc["nodes"][:1]}).encode()
        (self.root / "早期白板.canvas").write_bytes(data)
        listing = self.call("workspaceListCanvases", classify=True)
        self.assertEqual(listing["kinds"]["早期白板.canvas"], "board")
        target = self.call("workspaceEmbedCanvas", path=self.owner, diagramKind="board",
                           source="早期白板.canvas")["newPath"]
        self.assertEqual((self.root / target).read_bytes(), data)

    def test_regular_board_copy_reference_and_insertion_recheck(self):
        board = self.call("workspaceCreateCanvas", name="素材.canvas")["newPath"]
        circuit = self.create()
        free = self.call("workspaceCreateCanvas", name="复盘",
                         logicDoc={**self.doc, "moyuLogicMode": "free"})["newPath"]

        def insert(kind, **args):
            return self.call("workspaceEmbedCanvas", path=self.owner, diagramKind=kind, **args)

        for kind, path in (("board", board), ("circuit", circuit), ("free", free)):
            self.assertEqual(insert(kind, source=path, reference=True)["newPath"], path)
        self.assertIn("error", insert("circuit", source=free))
        self.assertIn("error", insert("board", source=circuit, reference=True))
        self.assertIn("error", insert("board", source=board, logicOnly=True))
        self.assertIn("error", insert("invalid", name="未知"))
        self.assertIn("error", insert("board", name="错误", logicDoc=self.doc))
        self.assertIn("error", insert("circuit", name="错误"))
        (self.root / "链接.canvas").symlink_to(self.root / board)
        self.assertIn("error", insert("board", source="链接.canvas", reference=True))
        self.assertEqual(self.call("workspaceListCanvases", classify=True)["kinds"][board], "board")
        (self.root / board).write_bytes((self.root / circuit).read_bytes())
        self.assertIn("error", insert("board", source=board))
        self.assertEqual(self.call("workspaceListCanvases", classify=True)["kinds"][board], "circuit")
        self.assertFalse((self.root / "白板").exists())
        blank = insert("board", name="白板")["newPath"]
        self.assertEqual(blank, "白板/第一章/电路.md/白板.canvas")
        self.assertEqual((self.root / blank).read_bytes(), b'{"nodes":[],"edges":[]}\n')
        copy = insert("circuit", source=circuit)["newPath"]
        self.assertEqual(json.loads((self.root / copy).read_bytes()), self.doc)
        self.assertEqual(self.note.read_text(encoding="utf-8"), "# 原文\n")


if __name__ == "__main__":
    unittest.main()
