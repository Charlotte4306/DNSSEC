"""Run inside authority with fixed public mounts; fixtures stay in /tmp, never /keys."""
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
sys.path.insert(0,'/app')
import setup_inspect as reader

class PublicSetupTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.original=reader.TRUST;self.addCleanup(setattr,reader,'TRUST',self.original)
        reader.TRUST=Path(self.temp.name)
        for name in ['anchor.key','root.hints','chain.json','unbound-common.conf','setup-journal.json']:
            source=self.original/name
            if source.exists():shutil.copyfile(source,reader.TRUST/name)
    def journal(self,data):
        (reader.TRUST/'setup-journal.json').write_text(json.dumps(data))
    def test_actual_files_verify_and_digest_links_match(self):
        d=reader.inspect();self.assertEqual(d['errors'],[])
        self.assertEqual(len(d['zones']),3);self.assertTrue(all(z['verification']['ok'] for z in d['zones']))
        self.assertTrue(all(link['matches'] for link in d['links']));self.assertTrue(d['anchor']['matches_root_dnskey'])
        self.assertTrue(d['history']['matches_current_artifacts'])
    def test_legacy_no_journal_does_not_invent_history(self):
        (reader.TRUST/'setup-journal.json').unlink(missing_ok=True)
        d=reader.inspect();self.assertFalse(d['history']['available']);self.assertEqual(len(d['zones']),3)
    def test_unknown_or_incomplete_artifact_manifest_cannot_match(self):
        for artifacts in [{'/keys/secret.private':'abc'}, {}, {'/signed/root.signed':'wrong'}]:
            self.journal({'status':'completed','events':[],'artifacts':artifacts})
            self.assertFalse(reader.inspect()['history']['matches_current_artifacts'])
    def test_malformed_history_is_unavailable(self):
        self.journal({'status':'completed','events':'not a list','artifacts':{}})
        self.assertFalse(reader.inspect()['history']['available'])
    def test_private_or_symlink_file_is_rejected(self):
        path=reader.TRUST/'secret.private';path.write_text('NOT A REAL KEY')
        with self.assertRaises(ValueError):reader.public_text(path)
        link=reader.TRUST/'link.key';link.symlink_to(reader.TRUST/'anchor.key')
        with self.assertRaises(ValueError):reader.public_text(link)

if __name__=='__main__':unittest.main()
