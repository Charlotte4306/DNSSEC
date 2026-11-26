"""Sign a private root -> test -> demo.test hierarchy, preserving key pairs."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import shutil
import time
import uuid
try:
    from topology import ADDRESSES, NETWORK
except ImportError:
    from lab.topology import ADDRESSES, NETWORK

KEYS=Path('/keys')
SIGNED=Path('/signed')
TRUST=Path('/trust')
STATE=Path('/state')

_SETUP_EVENTS=None
def record_setup(kind,**data):
    if _SETUP_EVENTS is not None:
        _SETUP_EVENTS.append({'sequence':len(_SETUP_EVENTS)+1,'timestamp':datetime.now(timezone.utc).isoformat(),'kind':kind,'data':data})

def run(*args,cwd=None):
    record_setup('command.started',argv=list(args),cwd=str(cwd) if cwd else None)
    try:value=subprocess.check_output(args,cwd=cwd,text=True).strip()
    except subprocess.CalledProcessError as exc:
        record_setup('command.failed',argv=list(args),exit_code=exc.returncode);raise
    record_setup('command.completed',argv=list(args),exit_code=0,output=value[:1500])
    return value

def publish(path,text):
    temp=path.with_name(path.name+'.tmp')
    temp.write_text(text,encoding='utf-8');temp.chmod(0o644);temp.replace(path)

def ensure_keys(zone,label):
    folder=KEYS/label;folder.mkdir(parents=True,exist_ok=True)
    # The previous lab stored demo.test keys directly under /keys. Import complete
    # pairs once; keep the originals and their private permissions untouched.
    if label=='demo.test' and not any(folder.glob('*.key')):
        for public in KEYS.glob('Kdemo.test.*.key'):
            private=public.with_suffix('.private')
            if private.exists():
                shutil.copy2(public,folder/public.name)
                shutil.copy2(private,folder/private.name)
    result={}
    for role,flag in [('ksk','257'),('zsk','256')]:
        matches=[]
        for public in folder.glob('*.key'):
            if public.with_suffix('.private').exists() and any(
                line.split()[0].rstrip('.')==zone.rstrip('.') and 'DNSKEY '+flag+' 3 13 ' in line
                for line in public.read_text().splitlines() if line and not line.startswith(';')):
                matches.append(public)
        if len(matches)>1:raise RuntimeError(f'Multiple active {role} pairs for {zone}; select a rollover policy explicitly')
        action="reused" if matches else "created"
        if not matches:
            args=['dnssec-keygen','-q','-a','ECDSAP256SHA256']
            if role=='ksk':args+=['-f','KSK']
            basename=run(*args,zone,cwd=folder)
            public=folder/(basename+'.key')
            if not public.exists() or not public.with_suffix('.private').exists():raise RuntimeError('Key generation did not produce a complete pair')
            matches=[public]
        result[role]=matches[0]
        record_setup("key.ready",zone=zone,role=role,action=action,public_file=str(matches[0]))
    return folder,result

def zone_texts(serial,ds_demo,ds_test):
    def header(zone,ns):
        return f'$ORIGIN {zone}\n$TTL 15\n@ IN SOA {ns} admin.demo.test. ({serial} 60 30 3600 15)\n@ IN NS {ns}\n'
    return {
      'demo.test':header('demo.test.','ns.demo.test.')+f"ns IN A {ADDRESSES['tamper']}\nwww IN A {ADDRESSES['web-good']}\ncontrol IN A {ADDRESSES['web-good']}\n",
      'test':header('test.','ns.test.')+f"ns IN A {ADDRESSES['tld']}\ndemo IN NS ns.demo.test.\nns.demo IN A {ADDRESSES['tamper']}\n{ds_demo}\n",
      'root':header('.','ns.root.')+f"ns.root. IN A {ADDRESSES['root']}\ntest. IN NS ns.test.\nns.test. IN A {ADDRESSES['tld']}\n{ds_test}\n",
    }

def initialize(refresh_only=False):
    for folder in [KEYS,SIGNED,TRUST,STATE]:folder.mkdir(parents=True,exist_ok=True);folder.chmod(0o755)
    keysets={label:ensure_keys(zone,label) for label,zone in [('demo.test','demo.test.'),('test','test.'),('root','.') ]}
    ds={label:run('dnssec-dsfromkey','-2',str(keys['ksk'])) for label,(_,keys) in keysets.items()}
    # A monotonic serial also supports multiple refreshes within the same second.
    serial_file=SIGNED/'serial';previous=int(serial_file.read_text()) if serial_file.exists() else 0
    serial=max(int(time.time()),previous+1)
    zones=zone_texts(serial,ds['demo.test'],ds['test'])
    for label,origin in [('demo.test','demo.test.'),('test','test.'),('root','.')]:
        source=SIGNED/label;publish(source,zones[label])
        run('named-checkzone',origin,str(source))
        output=SIGNED/(label+'.signed.tmp')
        run('dnssec-signzone','-S','-K',str(keysets[label][0]),'-n','1','-o',origin,
            '-s','now-3600','-e','now+2592000','-f',str(output),str(source),cwd=keysets[label][0])
        run('dnssec-verify','-o',origin,str(output))
        output.chmod(0o644);output.replace(SIGNED/(label+'.signed'))
    publish(serial_file,str(serial))
    publish(TRUST/'anchor.key',keysets['root'][1]['ksk'].read_text())
    publish(TRUST/'anchor.ds',ds['root']+'\n')
    publish(TRUST/'root.hints',f". 15 IN NS ns.root.\nns.root. 15 IN A {ADDRESSES['root']}\n")
    common=(Path(__file__).parent/'conf'/'unbound-common.conf').read_text().replace('__LAB_SUBNET__',str(NETWORK))
    publish(TRUST/'unbound-common.conf',common)
    manifest={'schema_version':1,'trust_anchor_zone':'.','serial':serial,'signed_at':datetime.now(timezone.utc).isoformat(),
      'algorithm':'ECDSAP256SHA256','denial':'NSEC','addresses':ADDRESSES,'ds':ds,
      'keys':{label:{role:hashlib.sha256(public.read_bytes()).hexdigest() for role,public in keys.items()} for label,(_,keys) in keysets.items()}}
    publish(TRUST/'chain.json',json.dumps(manifest,indent=2)+'\n')
    if not refresh_only or not (STATE/'mode.json').exists():
        publish(STATE/'mode.json',json.dumps({'attack':False,'changed_at':datetime.now(timezone.utc).isoformat()}))
    print('Signed root -> test -> demo.test; root-only trust anchor; existing key pairs retained.',flush=True)

def main(refresh_only=False):
    global _SETUP_EVENTS
    _SETUP_EVENTS=[];setup_id=str(uuid.uuid4());started=datetime.now(timezone.utc).isoformat()
    record_setup('setup.started',setup_id=setup_id,refresh_only=refresh_only)
    try:
        initialize(refresh_only)
        record_setup('setup.completed',setup_id=setup_id)
        artifacts={str(path):hashlib.sha256(path.read_bytes()).hexdigest() for path in [SIGNED/'root.signed',SIGNED/'test.signed',SIGNED/'demo.test.signed',TRUST/'anchor.key',TRUST/'root.hints']}
        publish(TRUST/'setup-journal.json',json.dumps({'schema_version':1,'setup_id':setup_id,'started_at':started,'finished_at':datetime.now(timezone.utc).isoformat(),'status':'completed','events':_SETUP_EVENTS,'artifacts':artifacts},ensure_ascii=False,indent=2))
    finally:
        _SETUP_EVENTS=None

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--refresh-only',action='store_true')
    main(parser.parse_args().refresh_only)
