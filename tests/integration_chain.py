"""Real Docker acceptance of the private DNSSEC hierarchy, including a signed bad DS.

Run only in a dedicated project. Restores normal signed zones and relay OFF in finally.
"""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'lab'))
from topology import ADDRESSES

ROOT=Path(__file__).resolve().parents[1]
def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--project',required=True)
    args=parser.parse_args()
    if args.project=='dnssec-visual-lab':raise SystemExit('Use a dedicated project, not the presentation lab')
    report={'schema_version':1,'project':args.project,'addresses':ADDRESSES,'phases':[]}
    def compose(*words,timeout=90):
        result=subprocess.run(['docker','compose','-p',args.project,*words],cwd=ROOT,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=timeout)
        if result.returncode:raise RuntimeError(f'{words}: {result.stderr}\n{result.stdout}')
        return result.stdout
    def client(code):return compose('exec','-T','client','python','-c',code)
    def measure():return json.loads(compose('exec','-T','client','python','/app/lab/api_worker.py','compare'))
    def mode(on):
        compose('exec','-T','client','python','/app/lab/dns_scenario.py','on' if on else 'off')
        for service in ['plain','secure']:
            compose('exec','-T',service,'unbound-control','-c',f'/app/conf/{service}.conf','flush_zone','.')
            compose('exec','-T',service,'unbound-control','-c',f'/app/conf/{service}.conf','flush_bogus')
    def refresh(bad=False):
        code="import sys; sys.path.insert(0,'/app'); import init_dnssec as m; "
        if bad:
            code+="original=m.zone_texts; m.zone_texts=lambda serial,ds_demo,ds_test: original(serial, ds_demo[:-1]+('0' if ds_demo[-1]!='0' else '1'), ds_test); "
        code+='m.main(refresh_only=True)'
        compose('run','--rm','--no-deps','init','python3','-c',code)
        compose('restart','root','tld','authority','tamper','secure','plain')
        # Bound readiness to actual DNS service response, not a guessed sleep.
        client("import time,socket; deadline=time.monotonic()+20\nwhile True:\n try:\n  s=socket.create_connection(('"+ADDRESSES['secure']+"',53),1);s.close();break\n except OSError:\n  if time.monotonic()>deadline: raise\n  time.sleep(.2)")
    failure=None
    try:
        mode(False)
        since=datetime.now(timezone.utc).isoformat()
        compose('restart','secure','plain')
        # Start with fresh processes, so there is no old delegation/key cache.
        result=measure()
        for branch in ['plain','secure']:
            row=result['results'][branch]
            assert row['dns']['answers']==[ADDRESSES['web-good']],row
            assert row['http']['connected_ip']==ADDRESSES['web-good'] and row['http']['status']==200,row
        assert result['results']['secure']['dns']['ad'],result
        logs=compose('logs','--no-color','--since',since,'root','tld')
        assert 'query: www.demo.test IN A' in logs and 'root-1' in logs and 'tld-1' in logs,logs
        # Check both referral hops individually, not just the existence of service logs.
        for service in ['root','tld']:
            assert 'query: www.demo.test IN A' in compose('logs','--no-color','--since',since,service)
        report['cold_query_context']=logs
        report['phases'].append({'phase':'baseline','result':result});print('PASS cold recursion and baseline',flush=True)
        link_code='''
import sys,json,dns.message,dns.query,dns.name,dns.dnssec,dns.rdatatype
sys.path.insert(0,'/app/lab')
from topology import ADDRESSES as a
def ask(server,name,kind):
 r=dns.query.tcp(dns.message.make_query(name,kind,want_dnssec=True),a[server],timeout=3)
 return next(x for x in r.answer if x.rdtype==dns.rdatatype.from_text(kind))
links=[]
for child,parent,server in [('test.','root','tld'),('demo.test.','tld','authority')]:
 ds=ask(parent,child,'DS');keys=ask(server,child,'DNSKEY')
 matching=[str(dns.dnssec.make_ds(dns.name.from_text(child),key,'SHA256')) for key in keys if key.flags==257 and dns.dnssec.make_ds(dns.name.from_text(child),key,'SHA256') in ds]
 assert matching,(child,str(ds),str(keys))
 links.append({'child':child,'parent':parent,'matching_ds':matching})
print(json.dumps(links))
'''
        report['ds_links']=json.loads(client(link_code));print('PASS DS digest links',flush=True)
        mode(True);result=measure()
        assert result['results']['plain']['http']['connected_ip']==ADDRESSES['web-fake'],result
        assert result['results']['secure']['dns']['rcode']=='SERVFAIL',result
        assert not result['results']['secure']['http']['attempted'],result
        report['phases'].append({'phase':'attack','result':result});print('PASS A tamper through full chain',flush=True)
        mode(False)
        previous=json.loads(compose('exec','-T','secure','cat','/trust/chain.json'))
        refresh(bad=True);result=measure()
        assert result['results']['plain']['dns']['answers']==[ADDRESSES['web-good']],result
        assert result['results']['secure']['dns']['rcode']=='SERVFAIL',result
        assert not result['results']['secure']['http']['attempted'],result
        report['phases'].append({'phase':'signed_bad_ds','result':result});print('PASS signed bad DS is rejected',flush=True)
        refresh();result=measure()
        assert result['results']['secure']['dns']['ad'] and result['results']['secure']['http']['connected_ip']==ADDRESSES['web-good'],result
        after=json.loads(compose('exec','-T','secure','cat','/trust/chain.json'))
        assert previous['keys']==after['keys'],'refresh must preserve all key pairs'
        assert after['serial']>previous['serial']
        report['phases'].append({'phase':'recovery','result':result});print('PASS recovery and stable keys',flush=True)
        report['status']='PASS'
    except Exception as exc:
        failure=exc;report['status']='FAIL';report['error']=str(exc)
    finally:
        try:mode(False);refresh()
        except Exception as exc:
            report['cleanup_error']=str(exc)
            if failure is None:failure=exc;report['status']='FAIL'
        directory=ROOT/'evidence'/'runs'/('chain-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S'))
        directory.mkdir(parents=True,exist_ok=True)
        (directory/'chain-acceptance.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
        print(str(directory),flush=True)
    if failure:raise failure

if __name__=='__main__':main()
