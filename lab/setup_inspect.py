"""Read fixed PUBLIC lab artifacts. Never mount/read private keys or accept paths."""
from datetime import datetime,timezone
import hashlib
import json
from pathlib import Path
import subprocess
import dns.dnssec
import dns.name
import dns.rdatatype
import dns.zone

SIGNED=Path('/signed');TRUST=Path('/trust')
def public_text(path):
    if path.suffix=='.private' or path.is_symlink() or path.stat().st_size>1024*1024:
        raise ValueError('Invalid public artifact')
    return path.read_text(encoding='utf-8')
def stamp(value):return datetime.fromtimestamp(value,timezone.utc).isoformat()
def inspect():
    observed=datetime.now(timezone.utc);zones=[];parsed={};errors=[]
    for label,origin in [('root','.'),('test','test.'),('demo.test','demo.test.')]:
        path=SIGNED/(label+'.signed')
        try:
            text=public_text(path);zone=dns.zone.from_text(text,origin=origin,relativize=False);parsed[label]=zone
            keys=zone.get_rdataset(zone.origin,'DNSKEY');soa=zone.get_rdataset(zone.origin,'SOA')[0]
            records=[];signatures=[];delegations=[]
            for owner,rdataset in zone.iterate_rdatasets():
                kind=dns.rdatatype.to_text(rdataset.rdtype)
                for item in rdataset:
                    if kind=='RRSIG':
                        signatures.append({'owner':owner.to_text(),'covered':dns.rdatatype.to_text(item.type_covered),'key_tag':item.key_tag,'algorithm':item.algorithm,'inception':stamp(item.inception),'expiration':stamp(item.expiration),'currently_in_window':item.inception<=observed.timestamp()<=item.expiration,'record':f'{owner} {rdataset.ttl} IN RRSIG {item}'})
                    elif kind in ['A','NS','SOA','DS','NSEC']:records.append(f'{owner} {rdataset.ttl} IN {kind} {item}')
                    if kind=='DS':delegations.append({'owner':owner.to_text(),'key_tag':item.key_tag,'algorithm':item.algorithm,'digest_type':item.digest_type,'digest':item.digest.hex().upper(),'record':f'{owner} {rdataset.ttl} IN DS {item}'})
            try:
                verified=subprocess.run(['dnssec-verify','-o',origin,str(path)],capture_output=True,text=True,timeout=3)
                verification={'ok':verified.returncode==0,'exit_code':verified.returncode,'output':(verified.stdout+verified.stderr)[-5000:],'scope':'independent_check_of_signed_file_not_Unbound_telemetry'}
            except (OSError,subprocess.TimeoutExpired) as exc:verification={'ok':None,'error':type(exc).__name__}
            zones.append({'id':label,'origin':origin,'serial':soa.serial,'path':str(path),'sha256':hashlib.sha256(text.encode()).hexdigest(),
                'keys':[{'role':'KSK' if int(key.flags)==257 else 'ZSK','flags':int(key.flags),'algorithm':key.algorithm,'key_tag':dns.dnssec.key_id(key),'record':f'{origin} IN DNSKEY {key}'} for key in keys],
                'records':records[:128],'signatures':signatures[:128],'ds':delegations,'verification':verification,'denial':'NSEC' if any(' IN NSEC ' in r for r in records) else 'not_observed'})
        except Exception as exc:errors.append({'zone':origin,'error':type(exc).__name__,'message':str(exc)[:400]})
    links=[]
    for parent,child,label in [('root','test','test.'),('test','demo.test','demo.test.')]:
        if parent not in parsed or child not in parsed:continue
        parent_ds=parsed[parent].get_rdataset(dns.name.from_text(label),'DS');keys=parsed[child].get_rdataset(parsed[child].origin,'DNSKEY')
        computed=[dns.dnssec.make_ds(dns.name.from_text(label),key,'SHA256') for key in keys if int(key.flags)==257]
        links.append({'parent':parsed[parent].origin.to_text(),'child':label,'matches':bool(parent_ds and any(ds in parent_ds for ds in computed)),'computed_ds':[f'{label} IN DS {ds}' for ds in computed],'parent_ds':[f'{label} IN DS {ds}' for ds in parent_ds or []],'scope':'digest_check_against_public_zone_files'})
    anchor=public_text(TRUST/'anchor.key');anchor_zone=dns.zone.from_text('$TTL 0\n'+anchor,origin='.',relativize=False,check_origin=False)
    anchor_keys=anchor_zone.get_rdataset(dns.name.root,'DNSKEY')
    root_keys=parsed.get('root').get_rdataset(dns.name.root,'DNSKEY') if 'root' in parsed else []
    anchor_match=bool(anchor_keys and any(key in root_keys for key in anchor_keys))
    history={'available':False,'reason':'Không có nhật ký cho lần thiết lập cũ; chỉ có artifact hiện tại.'}
    journal=TRUST/'setup-journal.json'
    if journal.exists():
        try:
            stored=json.loads(public_text(journal));artifact_map=stored.get('artifacts',{})
            expected={'/signed/root.signed','/signed/test.signed','/signed/demo.test.signed','/trust/anchor.key','/trust/root.hints'}
            if not isinstance(stored,dict) or stored.get('status')!='completed' or not isinstance(stored.get('events'),list) or len(stored['events'])>256 or not all(isinstance(e,dict) and isinstance(e.get('data'),dict) for e in stored['events']):
                raise ValueError('Invalid setup journal')
            matches=isinstance(artifact_map,dict) and set(artifact_map)==expected and all(hashlib.sha256(Path(path).read_bytes()).hexdigest()==digest for path,digest in artifact_map.items())
            history={'available':True,'matches_current_artifacts':matches,'journal':stored}
        except Exception as exc:history={'available':False,'reason':'Nhật ký không đọc/đối chiếu được: '+type(exc).__name__}
    return {'source':'live','kind':'public_setup_snapshot','observed_at':observed.isoformat(),'zones':zones,'links':links,'anchor':{'zone':'.','record':anchor,'matches_root_dnskey':anchor_match},'root_hints':public_text(TRUST/'root.hints'),'common_config':public_text(TRUST/'unbound-common.conf'),'manifest':json.loads(public_text(TRUST/'chain.json')),'history':history,'errors':errors,
        'scope':'current_public_files_and_independent_checks_not_a_packet_trace','private_keys':'not_mounted_not_read'}
if __name__=='__main__':
    try:print(json.dumps(inspect(),ensure_ascii=False))
    except Exception as exc:print(json.dumps({'error':type(exc).__name__,'message':str(exc)[:400]}));raise SystemExit(1)
