"""Setup snapshots cannot bootstrap, change mode or bypass the lab lock."""
from copy import deepcopy
import tempfile
import unittest
from dashboard.app import create_app
from test_api import FakeRunner

class SetupRunner(FakeRunner):
    def setup_snapshot(self):
        self.calls.append(('setup',))
        return deepcopy(self.output)
    def command(self,args,timeout=None):
        assert args in [['exec','-T',role,'cat',f'/app/conf/{role}.conf'] for role in ['secure','plain']]
        self.calls.append(('read_config',args[2]))
        return 'module-config: "validator iterator"' if args[2]=='secure' else 'module-config: "iterator"'

class SetupTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.runner=SetupRunner();self.runner.output={'kind':'public_setup_snapshot','zones':[],'links':[]}
        self.app=create_app(self.runner,self.tmp.name);self.client=self.app.test_client();self.lab=self.app.extensions['lab']
    def test_read_preserves_measurement_and_relay(self):
        self.lab.prepared=deepcopy(self.runner.mode);self.lab.last_run_id='existing'
        before=deepcopy(self.runner.mode);r=self.client.get('/api/setup')
        self.assertEqual(r.status_code,200);self.assertTrue(r.json['consistent'])
        self.assertEqual(before,self.runner.mode);self.assertEqual(self.lab.prepared,before);self.assertEqual(self.lab.last_run_id,'existing')
        self.assertEqual(self.runner.calls,[('setup',),('read_config','secure'),('read_config','plain')])
    def test_busy_does_not_start_inspector(self):
        self.lab.reserve('measurement')
        try:self.assertEqual(self.client.get('/api/setup').status_code,409);self.assertEqual(self.runner.calls,[])
        finally:self.lab.release()
    def test_bad_worker_returns_502(self):
        for value in [[],None,{}, {'kind':'public_setup_snapshot','zones':{},'links':[]}]:
            self.runner.output=value;self.assertEqual(self.client.get('/api/setup').status_code,502)
    def test_not_a_mutation_endpoint(self):
        self.assertEqual(self.client.post('/api/setup',json={'action':'regenerate'}).status_code,405)
        self.assertEqual(self.client.get('/api/setup',headers={'Host':'attacker.invalid'}).status_code,403)

if __name__=='__main__':unittest.main()
