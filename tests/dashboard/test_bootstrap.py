"""Hierarchy construction, key reuse and independent signature refresh."""
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'lab'))
import init_dnssec as module

class BootstrapTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        base=Path(self.temp.name)
        self.paths={name:base/name.lower() for name in ['KEYS','SIGNED','TRUST','STATE']}
        for path in self.paths.values():path.mkdir()
        for label,zone in [('root','.'),('test','test.'),('demo.test','demo.test.')]:
            folder=self.paths['KEYS']/label;folder.mkdir()
            for flag in [256,257]:
                (folder/f'K{flag}.key').write_text(f'{zone} IN DNSKEY {flag} 3 13 TEST\n')
                (folder/f'K{flag}.private').write_text('TEST PRIVATE')

    def fake_run(self,*args,cwd=None):
        if args[0]=='dnssec-dsfromkey':
            zone=Path(args[-1]).read_text().split()[0]
            return f'{zone} IN DS 12345 13 2 ABCD'
        if args[0]=='dnssec-signzone':Path(args[args.index('-f')+1]).write_text('signed TEST')
        return ''

    def initialize(self,refresh=False):
        with patch.multiple(module,**self.paths),patch.object(module,'run',side_effect=self.fake_run) as calls:
            module.main(refresh)
        return calls


    def test_root_only_anchor_and_parent_ds_are_published(self):
        calls=self.initialize()
        self.assertTrue((self.paths['TRUST']/'anchor.key').read_text().startswith('. IN DNSKEY'))
        root=(self.paths['SIGNED']/'root').read_text();test=(self.paths['SIGNED']/'test').read_text()
        self.assertIn('test. IN DS',root);self.assertIn('demo.test. IN DS',test)
        manifest=json.loads((self.paths['TRUST']/'chain.json').read_text())
        self.assertEqual(manifest['trust_anchor_zone'],'.')
        self.assertFalse(any(c.args[0]=='dnssec-keygen' for c in calls.call_args_list))
        self.assertEqual(sum(c.args[0]=='dnssec-verify' for c in calls.call_args_list),3)
        self.assertFalse(json.loads((self.paths['STATE']/'mode.json').read_text())['attack'])

    def test_refresh_preserves_mode_and_keys_and_increments_serial(self):
        self.initialize();state=self.paths['STATE']/'mode.json';state.write_text('{"attack":true,"changed_at":"unchanged"}')
        old=int((self.paths['SIGNED']/'serial').read_text());self.initialize(True)
        self.assertEqual(json.loads(state.read_text()),{'attack':True,'changed_at':'unchanged'})
        self.assertGreater(int((self.paths['SIGNED']/'serial').read_text()),old)

    def test_journal_distinguishes_reuse_and_checksums_current_artifacts(self):
        import hashlib
        self.initialize(True)
        journal=json.loads((self.paths['TRUST']/'setup-journal.json').read_text())
        self.assertEqual(journal['status'],'completed')
        events=journal['events'];keys=[e for e in events if e['kind']=='key.ready']
        self.assertEqual(len(keys),6);self.assertTrue(all(e['data']['action']=='reused' for e in keys))
        self.assertEqual([e['sequence'] for e in events],list(range(1,len(events)+1)))
        self.assertEqual(len(journal['artifacts']),5)
        for path,digest in journal['artifacts'].items():self.assertEqual(hashlib.sha256(Path(path).read_bytes()).hexdigest(),digest)
        self.assertNotIn('TEST PRIVATE',json.dumps(journal))

    def test_missing_private_half_requires_a_new_pair_for_that_role(self):
        folder=self.paths['KEYS']/'test';(folder/'K256.private').unlink()
        def fake(*args,cwd=None):
            self.assertEqual(args[0],'dnssec-keygen');self.assertNotIn('-f',args)
            (cwd/'Knew.key').write_text('test. IN DNSKEY 256 3 13 NEW')
            (cwd/'Knew.private').write_text('NEW PRIVATE');return 'Knew'
        with patch.multiple(module,**self.paths),patch.object(module,'run',side_effect=fake) as run:
            _,keys=module.ensure_keys('test.','test')
        run.assert_called_once();self.assertEqual(keys['ksk'].name,'K257.key');self.assertEqual(keys['zsk'].name,'Knew.key')

    def test_complete_legacy_child_keys_are_imported_without_rotation(self):
        folder=self.paths['KEYS']/'demo.test'
        for flag in [256,257]:
            for suffix in ['key','private']:
                source=folder/f'K{flag}.{suffix}'
                source.rename(self.paths['KEYS']/f'Kdemo.test.+013+{flag:05d}.{suffix}')
        with patch.multiple(module,**self.paths),patch.object(module,'run') as run:
            _,keys=module.ensure_keys('demo.test.','demo.test')
        run.assert_not_called()
        self.assertEqual(keys['ksk'].read_text(),'demo.test. IN DNSKEY 257 3 13 TEST\n')
        self.assertTrue((self.paths['KEYS']/'Kdemo.test.+013+00257.private').exists())

    def test_delegation_glue_and_child_ns_both_point_to_relay(self):
        zones=module.zone_texts(123,'demo.test. IN DS 1 13 2 AA','test. IN DS 2 13 2 BB')
        ip=module.ADDRESSES['tamper']
        self.assertIn('ns.demo IN A '+ip,zones['test'])
        self.assertIn('ns IN A '+ip,zones['demo.test'])

if __name__=='__main__':unittest.main()
