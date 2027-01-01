"""Offline integration tests. Only 127.0.0.1 on ephemeral ports is allowed.

Set FROCK_PHOTO_TOOL to the compiled helper to exercise native JPEG and QR
conversion. No webcam, existing project, local network or model is involved.
"""
from base64 import b64decode, b64encode
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from http.client import HTTPSConnection
import json
import os
from pathlib import Path
import ssl
import struct
import subprocess
import sys
import tempfile
from threading import Event
import time
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4
import zlib

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "desktop"), str(ROOT / "mac")]
import photo_inbox as inbox
import photo_tools

LOCAL = "127.0.0.1"
TOOL = os.environ.get("FROCK_PHOTO_TOOL")


def solid_png(gray):
    """Small, deterministic grayscale swatch, entirely in memory."""
    def chunk(kind, payload):
        return (struct.pack(">I", len(payload)) + kind + payload
                + struct.pack(">I", zlib.crc32(kind + payload)))
    rows = (b"\0" + bytes([gray]) * 240) * 120
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">2I5B", 240, 120, 8, 0, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


class PhotoInboxTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if TOOL:
            tool = patch.object(photo_tools, "TOOL", Path(TOOL).resolve())
            tool.start()
            cls.addClassCleanup(tool.stop)
            with tempfile.TemporaryDirectory() as tmp:
                source = Path(tmp)/'sample.png'
                output = Path(tmp)/'sample.jpg'
                def sample(gray):
                    source.write_bytes(solid_png(gray))
                    subprocess.run(['/usr/bin/sips', '-s', 'format', 'jpeg', str(source), '--out', str(output)],
                                   stdout=subprocess.DEVNULL, check=True, timeout=10)
                    return output.read_bytes()
                cls.first, cls.second = sample(42), sample(221)
        else:
            # Still test the real server and SQLite on hosts without the native helper.
            cls.first, cls.second = (b"\xff\xd8\xff" + bytes([n]) + b"\xff\xd9" for n in (1, 2))

            def fake(command, raw):
                def enc(buf):
                    return b64encode(buf).decode("ascii")
                if command == "pairQR":
                    return {"qr": "data:image/png;base64," + enc(solid_png(255))}
                if command != "incoming" or raw not in (cls.first, cls.second):
                    raise ValueError("Invalid sample")
                uri = "data:image/jpeg;base64," + enc(raw)
                return {"image": uri, "thumbnail": uri}

            mock = patch.object(photo_tools, "invoke", fake)
            mock.start()
            cls.addClassCleanup(mock.stop)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        interfaces = patch.object(inbox, "interfaces", return_value=[LOCAL])
        interfaces.start()
        self.addCleanup(interfaces.stop)
        self.box = self.new_window()
        self.uid = str(uuid4())

    def new_window(self):
        box = inbox.Inbox(self.root)
        self.addCleanup(box.stop)
        box.prepare()
        return box

    def start(self, duration=40):
        start = self.box.start

        def loopback(address):
            self.assertEqual(address, LOCAL)
            start(LOCAL, port=0, duration=duration)

        with patch.object(self.box, "start", loopback):
            pair = self.box.run({"op": "start", "address": LOCAL})["pair"]
        url = urlsplit(pair["link"])
        args = parse_qs(url.query)
        self.assertEqual((url.scheme, url.netloc), ("frock", "receive"))
        self.assertEqual(args["host"], [LOCAL])
        self.port = int(args["port"][0])
        self.assertEqual(self.box.receiver.server_address, (LOCAL, self.port))
        self.pin = args["pin"][0]
        self.auth = "Bearer " + args["token"][0]
        self.client = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        self.client.minimum_version = ssl.TLSVersion.TLSv1_2
        # Trust only this test's ephemeral certificate. The client authenticates
        # the peer by its paired fingerprint, before sending any headers.
        self.client.check_hostname = False
        marker = "-----END CERTIFICATE-----"
        chain = (self.box.directory / "identity.pem").read_text()
        self.client.load_verify_locations(cadata=chain.split(marker)[0] + marker)
        return pair

    def post(self, uid=None, body=None, *, headers=None, path="/v1/photos"):
        fields = {"Authorization": self.auth, "X-Photo-Id": uid or self.uid,
                  "Content-Type": "image/jpeg"}
        fields.update(headers or {})
        fields = {name: value for name, value in fields.items() if value is not None}
        conn = HTTPSConnection(LOCAL, self.port, timeout=8, context=self.client)
        try:
            conn.connect()
            self.assertIn(conn.sock.version(), ("TLSv1.2", "TLSv1.3"))
            self.assertEqual(sha256(conn.sock.getpeercert(binary_form=True)).hexdigest(), self.pin)
            conn.request("POST", path, self.first if body is None else body, fields)
            res = conn.getresponse()
            reply = json.loads(res.read())
            self.assertEqual(res.getheader("Cache-Control"), "no-store")
            self.assertEqual(reply["ok"], res.status in (200, 201))
            if reply["ok"]:
                self.assertEqual(reply["id"], fields["X-Photo-Id"])
            return res.status
        finally:
            conn.close()

    def test_pair_and_authentication(self):
        pair = self.start()
        self.assertEqual(pair["address"], LOCAL)
        self.assertGreater(pair["until"], time.time() * 1000)
        self.assertEqual(b64decode(pair["qr"].split(",", 1)[1])[:8], b"\x89PNG\r\n\x1a\n")
        for name in ("identity.pem", "token"):
            self.assertEqual((self.box.directory / name).stat().st_mode & 0o077, 0)
        self.assertEqual(self.post(headers={"Authorization": None}), 401)
        self.assertEqual(self.post(headers={"Authorization": "Bearer unrelated"}), 401)
        self.assertEqual(self.post(path="/v1/unavailable"), 404)
        self.assertEqual(self.box.run({})["pending"], 0)
        self.assertEqual(self.post(), 201)

    def test_reject_invalid_or_oversized_uploads(self):
        self.start()
        for headers, body, expected in [
            ({"X-Photo-Id": "invalid"}, self.first, 400),
            ({"Content-Length": str(inbox.LIMIT + 1)}, b"", 413),
            ({}, b"", 413),
            ({"Content-Type": "image/png"}, solid_png(100), 415),
            ({}, b"invalid", 422),
            ({}, b"\xff\xd8\xffbroken\xff\xd9", 422),
        ]:
            with self.subTest(status=expected):
                self.assertEqual(self.post(headers=headers, body=body), expected)
        self.assertEqual(self.box.run({})["photos"], [])

    def test_pending_order_thumbnails_and_durable_idempotence(self):
        self.start()
        uid2 = str(uuid4())
        self.assertEqual(self.post(), 201)
        self.assertEqual(self.post(), 200)
        self.assertEqual(self.post(body=self.second), 409)
        self.assertEqual(self.post(uid2, self.second), 201)
        self.box.stop()
        other = self.new_window()
        records = other.run({"op": "list"})
        self.assertEqual((records["pending"], records["archived"], records["until"]), (2, 0, 0))
        self.assertNotIn("pair", records)
        self.assertEqual([p["id"] for p in records["photos"]], [uid2, self.uid])
        for item in records["photos"]:
            self.assertNotIn("image", item)
            self.assertTrue(photo_tools.image_bytes(item["thumb"]))
        pages = other.run({"op": "load", "ids": [self.uid, uid2]})["pages"]
        self.assertEqual([p["inboxId"] for p in pages], [self.uid, uid2])
        self.assertNotEqual(pages[0]["image"], pages[1]["image"])
        for page in pages:
            self.assertTrue(photo_tools.image_bytes(page["image"]))
        self.box = other
        self.start()
        self.assertEqual(self.post(), 200)

    def test_save_single_photo_cancel_or_refuse_overwrite(self):
        self.start()
        self.assertEqual(self.post(), 201)
        target = self.root / "照片.jpg"
        ids = [self.uid]
        ask = lambda *args: str(target)
        self.assertFalse(photo_tools.save_photo(self.box, ids, lambda *args: ''))
        for invalid in ([], [self.uid, self.uid], None, ['invalid']):
            with self.assertRaises(ValueError):
                photo_tools.save_photo(self.box, invalid, ask)
        with self.assertRaises(ValueError):
            photo_tools.save_photo(self.box, ids, lambda *args: str(target.with_suffix('.html')))
        self.assertFalse(target.exists())
        self.assertTrue(photo_tools.save_photo(self.box, ids, ask))
        expected = self.box.run({'op':'load','ids':ids})['pages'][0]['image']
        self.assertEqual(target.read_bytes(), photo_tools.image_bytes(expected))
        target.write_bytes(b'old')
        with self.assertRaisesRegex(ValueError, '已存在'):
            photo_tools.save_photo(self.box, ids, ask)
        self.assertEqual(target.read_bytes(), b'old')
        self.assertEqual(self.box.run({})['pending'], 1)

    def test_archive_restore_and_delete(self):
        self.start()
        self.assertEqual(self.post(), 201)
        ids = [self.uid]
        initial = self.box.run({})
        unchanged = self.box.run({"op": "watch", "version": initial["version"]})
        self.assertNotIn("photos", unchanged)
        self.assertNotIn("pair", unchanged)
        archived = self.box.run({"op": "archive", "ids": ids})
        self.assertEqual((archived["pending"], archived["archived"]), (0, 1))
        changed = self.box.run({"op": "watch", "version": initial["version"]})
        self.assertTrue(changed["photos"][0]["archived"])
        self.assertEqual(self.post(), 200)
        self.assertEqual(self.box.run({})["pending"], 0)
        restored = self.box.run({"op": "restore", "ids": ids})
        self.assertFalse(restored["photos"][0]["archived"])
        self.assertEqual((restored["pending"], restored["archived"]), (1, 0))
        self.assertEqual(self.box.run({"op": "delete", "ids": ids})["photos"], [])
        with self.assertRaises(ValueError):
            self.box.run({"op": "load", "ids": ids})

    def test_other_window_archive_swap_changes_watch_version(self):
        self.start()
        other = self.new_window()
        uid2 = str(uuid4())
        self.assertEqual(self.post(), 201)
        self.assertEqual(self.post(uid2, self.second), 201)
        before = self.box.run({"op": "archive", "ids": [self.uid]})
        other.run({"op": "restore", "ids": [self.uid]})
        other.run({"op": "archive", "ids": [uid2]})
        updated = self.box.run({"op": "watch", "version": before["version"]})
        self.assertNotEqual(before["version"], updated["version"])
        self.assertEqual([p["id"] for p in updated["photos"] if p["archived"]], [uid2])

    def test_reject_bad_selections_and_addresses(self):
        for ids in (None, [1], [self.uid] * 2, [str(uuid4()) for _ in range(13)]):
            with self.subTest(ids=ids), self.assertRaises(ValueError):
                self.box.run({"op": "load", "ids": ids})
        with patch.object(self.box, "start") as launch:
            with self.assertRaises(ValueError):
                self.box.run({"op": "start", "address": "not-an-interface"})
            launch.assert_not_called()

    def test_concurrent_duplicate_only_creates_one_item(self):
        self.start()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = [pool.submit(self.post) for _ in range(2)]
            self.assertEqual(sorted(f.result(10) for f in results), [200, 201])
        self.assertEqual(self.box.run({})["pending"], 1)

    def test_stop_while_processing_never_commits(self):
        self.start()
        decoding, proceed = Event(), Event()
        original = photo_tools.invoke

        def delayed(command, *args):
            result = original(command, *args)
            if command == "incoming":
                decoding.set()
                proceed.wait(6)
            return result

        with patch.object(photo_tools, "invoke", delayed), ThreadPoolExecutor(max_workers=1) as pool:
            task = pool.submit(self.post)
            try:
                self.assertTrue(decoding.wait(4))
                self.box.stop()
            finally:
                proceed.set()
            self.assertEqual(task.result(6), 403)
        self.assertEqual(self.box.run({})["pending"], 0)

    def test_stop_reopen_window_exclusivity_and_revocation(self):
        self.start()
        old_auth, old_pin = self.auth, self.pin
        self.assertEqual(self.post(), 201)
        other = self.new_window()
        with self.assertRaisesRegex(ValueError, "另一扇"):
            other.start(LOCAL, port=0)
        with self.assertRaisesRegex(ValueError, "另一扇"):
            other.run({"op": "revoke"})
        server = self.box.receiver
        stopped = self.box.run({"op": "stop"})
        self.assertFalse(server.active())
        self.assertEqual(server.fileno(), -1)
        self.assertEqual(stopped["until"], 0)
        self.assertNotIn("pair", stopped)
        self.box = other
        self.start()
        self.assertTrue(old_auth == self.auth and old_pin == self.pin)
        self.assertEqual(self.post(), 200)
        self.box.run({"op": "revoke"})
        self.assertFalse((self.box.directory / "token").exists())
        self.assertIsNone(self.box.receiver)
        self.start()
        self.assertFalse(old_auth == self.auth)
        self.assertEqual(self.post(headers={"Authorization": old_auth}), 401)
        self.assertEqual(self.post(), 200)
        self.assertEqual(self.box.run({})["pending"], 1)

    def test_session_expires_without_an_upload(self):
        self.start(duration=1.5)
        server = self.box.receiver
        self.assertTrue(server.halt.wait(5))
        # The accept thread can signal the halt just before the expiry thread
        # has acquired the lock to clear the pairing.
        deadline = time.monotonic() + 2
        while self.box.receiver is not None and time.monotonic() < deadline:
            time.sleep(.01)
        with self.box.lock:
            self.assertIsNone(self.box.pair)
            self.assertIsNone(self.box.session)
            self.assertIsNone(self.box.receiver)
        self.assertEqual(server.fileno(), -1)
        self.assertEqual(self.box.run({})["until"], 0)

    def test_failure_building_qr_releases_listener(self):
        with patch.object(photo_tools, "invoke", side_effect=ValueError("模拟二维码不可用")):
            with self.assertRaises(ValueError):
                self.start()
        self.assertIsNone(self.box.receiver)
        self.assertIsNone(self.box.session)
        self.box = self.new_window()
        self.start()
        self.assertEqual(self.post(), 201)

    def test_full_queue_does_not_acknowledge_a_new_photo(self):
        self.start()
        with self.box.database() as db:
            db.executemany("INSERT INTO photos(id, received, archived) VALUES(?,?,0)",
                           ((str(uuid4()), i) for i in range(300)))
        self.assertEqual(self.post(), 507)
        self.assertEqual(self.box.run({"op": "watch"})["pending"], 300)


if __name__ == "__main__":
    unittest.main()
