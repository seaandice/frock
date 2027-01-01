from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'desktop'))
from operations import DesktopOperations
from workspace import Workspace
import versions


class LocalHistory(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root=Path(folder.name).resolve()
        self.original=b'\xef\xbb\xbf# AA\r\n\r\n- test\r\n'
        self.doc=self.root/'中文.md'
        self.doc.write_bytes(self.original)
        self.rev=sha256(self.original).hexdigest()

    def call(self,action,**args):
        host=DesktopOperations()
        host.workspace=Workspace(self.root)
        host.autosave=self.root/'private'/'autosave.json'
        response=[]
        host.notify=lambda **fields:response.append(fields)
        host.handle_payload({'action':action,'requestId':2,'path':self.doc.name,
                             'root':str(self.root),**args})
        return response[0]

    def test_saved_and_recovered(self):
        self.assertIn('revision',self.call('workspaceSave',revision=self.rev,text='甲\n乙\n'))
        self.assertEqual(self.doc.read_bytes(),b'\xef\xbb\xbf'+'甲\r\n乙\r\n'.encode())
        entry=self.call('workspaceVersions')['entries'][0]
        text=self.call('workspaceVersions',index=entry['id'])['text']
        self.assertEqual(text,self.original.decode('utf-8-sig'))
        first=self.call('workspaceSaveCopy',text=text)['name']
        second=self.call('workspaceSaveCopy',text=text)['name']
        self.assertNotEqual(first,second)
        self.assertEqual((self.root/first).read_bytes(),self.original)
        recovered = self.call('workspaceSaveCopy',index=entry['id'])['name']
        self.assertEqual((self.root/recovered).read_bytes(),self.original)
        self.assertIn('甲',self.doc.read_text())

    def test_competing_windows(self):
        def save(text):
            return self.call('workspaceSave',revision=self.rev,text=text)
        with ThreadPoolExecutor(max_workers=2) as exe:
            result=list(exe.map(save,['甲','乙']))
        self.assertEqual(sum('revision' in r for r in result),1)
        lost='乙' if 'revision' in result[0] else '甲'
        self.assertNotEqual(self.doc.read_text(encoding='utf-8-sig'),lost)
        versions_list=self.call('workspaceVersions')['entries']
        self.assertIn(lost,[self.call('workspaceVersions',index=e['id'])['text'] for e in versions_list])

    def test_backup_failure_stops_write(self):
        with patch('versions.keep',side_effect=OSError('disk full')):
            self.assertIn('error',self.call('workspaceSave',revision=self.rev,text='changed'))
        self.assertEqual(self.doc.read_bytes(),self.original)

    def test_other_document_does_not_access_version(self):
        self.call('workspaceSave',revision=self.rev,text='')
        entry=self.call('workspaceVersions')['entries'][0]
        (self.root/'b.md').write_text('b')
        self.assertIn('error',self.call('workspaceVersions',path='b.md',index=entry['id']))
        self.assertIn('error',self.call('workspaceSave',root='different',text='b',revision=self.rev))

    def test_bound_history(self):
        with patch.object(versions,'MAX_VERSIONS',3):
            revision=self.rev
            for i in range(6):
                revision=self.call('workspaceSave',revision=revision,text=str(i))['revision']
        items = self.call('workspaceVersions')['entries']
        self.assertEqual(len(items),3)
        self.assertEqual(self.call('workspaceVersions',index=items[-1]['id'])['text'],self.original.decode('utf-8-sig'))
        self.assertEqual(self.call('workspaceVersions',index=items[0]['id'])['text'],'4')

    def test_canvas(self):
        self.doc=self.root/'test.canvas'
        self.doc.write_text('{"nodes":[],"edges":[]}')
        original=self.doc.read_bytes()
        response=self.call('workspaceSaveInlineCanvas',raw='{"nodes":[],"edges":[],"x":1}',
                           absolute=str(self.doc),revision=sha256(original).hexdigest())
        self.assertIn('file',response)
        entry=self.call('workspaceVersions')['entries'][0]
        self.assertEqual(self.call('workspaceVersions',index=entry['id'])['text'],original.decode())

    def test_recover_after_external_rename(self):
        self.call('workspaceSave',revision=self.rev,text='内容')
        self.doc.rename(self.root/'moved.md')
        self.assertIn('error',self.call('workspaceSave',revision=self.rev,text='暂存'))
        old=self.call('workspaceVersions')['entries'][0]
        old_copy=self.call('workspaceSaveCopy',index=old['id'])['name']
        self.assertEqual((self.root/old_copy).read_bytes(),self.original)
        copy=self.call('workspaceSaveCopy',text='暂存')['name']
        self.assertEqual((self.root/copy).read_text(),'暂存')
        self.assertFalse(self.doc.exists())
        self.assertTrue(self.call('workspaceRead',allowMissing=True)['removed'])
        self.assertIn('error',self.call('workspaceSaveCopy',path='../bad.md',text='a'))
