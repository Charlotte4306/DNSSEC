"""Presentation waits are real worker waits, separate from network measurements."""
import sys
from pathlib import Path
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'lab'))
from browse import browse
from topology import ADDRESSES

class PacingTests(unittest.TestCase):
    @patch('browse.time.sleep')
    @patch('browse.time.monotonic',side_effect=[10,11,20,21])
    @patch('browse.visit')
    @patch('browse.probe')
    def test_waits_before_dns_and_http_without_changing_measured_times(self,probe,visit,clock,sleep):
        probe.return_value={'error':None,'rcode':'NOERROR','ad':True,'answers':[ADDRESSES['web-good']],'elapsed_ms':2}
        visit.return_value={'http':{'error':None,'status':200,'connected_ip':ADDRESSES['web-good'],'site_id':'legitimate','elapsed_ms':4}}
        events=[]
        result=browse(resolver='secure',step_delay=1,on_event=lambda kind,data:events.append((kind,data)))
        self.assertEqual(sleep.call_count,2)
        self.assertEqual([e[1]['stage'] for e in events if e[0]=='presentation.wait'],['before_dns','before_http'])
        self.assertEqual(result['presentation_pacing']['wait_ms'],2000)
        self.assertEqual(result['dns']['elapsed_ms'],2)
        self.assertEqual(result['http']['elapsed_ms'],4)

    @patch('browse.time.sleep')
    @patch('browse.time.monotonic',side_effect=[10,11])
    @patch('browse.visit')
    @patch('browse.probe')
    def test_servfail_does_not_wait_for_or_start_http(self,probe,visit,clock,sleep):
        probe.return_value={'error':None,'rcode':'SERVFAIL','ad':False,'answers':[]}
        result=browse(resolver='secure',step_delay=1)
        sleep.assert_called_once_with(1);visit.assert_not_called()
        self.assertFalse(result['http']['attempted'])

    @patch('browse.probe')
    def test_invalid_delay_is_rejected_before_network(self,probe):
        for value in [-1,3,float('nan'),float('inf'),True,'1']:
            with self.subTest(delay=value),self.assertRaises(ValueError):browse(step_delay=value)
        probe.assert_not_called()

if __name__=='__main__':unittest.main()
