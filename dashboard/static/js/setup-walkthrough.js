"use strict";
(() => {
  const root=document.querySelector('#sim3d'),panel=document.querySelector('#setup-panel');if(!panel)return;
  const $=s=>panel.querySelector(s),nav=document.querySelector('#setup-nav');
  let snapshot=null,step=0,loading=false;
  const steps=[
    ['Dựng các zone','Tạo hệ thống tên miền riêng','Root (.) ủy quyền test.; test. ủy quyền demo.test. Mỗi tầng là một authoritative server. Đây là root riêng của lab, không phải root Internet.'],
    ['Chuẩn bị khóa','Mỗi zone có hai vai trò khóa','ZSK ký các RRset dữ liệu. KSK ký RRset DNSKEY chứa các khóa công khai. Khóa riêng chỉ nằm ở bộ ký; inspector không được mount volume khóa.'],
    ['Ký & công bố','Dữ liệu đi cùng chữ ký','Bộ ký tạo RRSIG cho RRset, rồi BIND phục vụ zone đã ký. Lab dùng ký thủ công bằng dnssec-signzone, không cấu hình dnssec-policy tự gia hạn.'],
    ['Nối DS ở cha','Vì sao tin khóa của zone con?','DS đặt tại zone cha tham chiếu DNSKEY của con. Digest SHA-256 tính trên tên chủ sở hữu ở dạng chuẩn và DNSKEY RDATA; không chỉ hash chuỗi public key.'],
    ['Cấu hình resolver','Bắt đầu từ một khóa đã tin','Secure chỉ cài trust anchor root của lab, rồi xác thực xuống test. và demo.test. Plain dùng cùng delegation nhưng không chạy validator.'],
    ['Truy vấn thật','Từ thiết lập đến kiểm chứng','Đã có zone, chữ ký và chuỗi DS. Bây giờ chạy một phép đo DNS → HTTP mới để quan sát kết quả. Snapshot thiết lập không tự chứng minh resolver vừa xác thực một truy vấn.']
  ];
  function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
  function detail(title,text,parent=$('#setup-artifacts')){const d=node('details'),s=node('summary',title);d.append(s,node('pre',text));parent.append(d);}
  function fact(title,text,ok){const a=node('article',undefined,'setup-fact');if(ok!==undefined)a.dataset.ok=String(ok);a.append(node('h5',title),node('p',text));$('#setup-artifacts').append(a);}
  function terminal(command){const b=node('button',command);b.type='button';b.addEventListener('click',()=>{location.hash='/terminal';dispatchEvent(new CustomEvent('dnssec:terminal-command',{detail:command}));});$('#setup-commands').append(b);}
  function history(){
    const h=snapshot.history,j=h?.journal,box=$('#setup-history');box.replaceChildren();
    if(!h?.available){box.append(node('p',h?.reason||'Không có nhật ký thực thi. Các bản ghi bên trên là artifact hiện tại.'));return;}
    box.append(node('p',`${h.matches_current_artifacts?'Nhật ký khớp artifact hiện tại':'Nhật ký không khớp toàn bộ artifact hiện tại'} · setup_id ${j.setup_id}`));
    box.append(node('p',`Bắt đầu ${j.started_at} · kết thúc ${j.finished_at}. Đây là nhật ký lần khởi tạo/ký lại đã ghi nhận, không phải truy vấn mạng đang chạy.`));
    for(const e of j.events||[]){
      const data=e.data||{};
      const label=e.kind==='key.ready'?`${data.zone} ${data.role}: ${data.action==='reused'?'dùng lại khóa':'tạo khóa'}`:e.kind==='command.completed'?`${data.argv?.[0]} · exit ${data.exit_code}`:e.kind;
      detail(`${e.sequence} · ${e.at||e.timestamp||''} · ${label}`,JSON.stringify(e,null,2),box);
    }
  }
  function render(){
    $('#setup-title').textContent=steps[step][1];$('#setup-copy').textContent=steps[step][2];
    nav.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-current',i===step?'step':'false'));
    $('#setup-artifacts').replaceChildren();$('#setup-commands').replaceChildren();$('#setup-next').hidden=step===5;$('#setup-prev').disabled=step===0;$('#setup-to-live').hidden=step!==5;
    dispatchEvent(new CustomEvent('dnssec:setup-focus',{detail:{scene:[0,1,1,2,3,0][step],caption:steps[step][1]}}));
    if(!snapshot)return;
    const zones=snapshot.zones;
    if(step===0){
      for(const z of zones){fact(z.origin,`Serial ${z.serial} · ${z.path}`);detail(`Delegation / dữ liệu ${z.origin}`,z.records.filter(r=>/ IN (NS|A|SOA) /.test(r)).join('\n'));}
      terminal('dig @root test. NS +dnssec');terminal('dig @tld demo.test. NS +dnssec');
    }
    if(step===1){
      const actions=snapshot.history?.matches_current_artifacts?snapshot.history.journal.events.filter(e=>e.kind==='key.ready'):[];
      for(const z of zones)for(const k of z.keys){const a=actions.find(e=>e.data?.zone===z.origin&&e.data?.role===k.role.toLowerCase());fact(`${z.origin} · ${k.role} · tag ${k.key_tag}`,`Flags ${k.flags} · algorithm ${k.algorithm} (ECDSAP256SHA256) · ${a?(a.data.action==='reused'?'Lần ghi nhật ký dùng lại khóa':'Lần ghi nhật ký tạo khóa'):'Khóa đang tồn tại; không có lịch sử tạo để xác nhận.'}`);detail(`DNSKEY công khai · ${k.key_tag}`,k.record);}
      terminal('dig @authority demo.test. DNSKEY +dnssec');
    }
    if(step===2){
      for(const z of zones){fact(`Kiểm tra file ${z.origin}`,`dnssec-verify: ${z.verification.ok===true?'hợp lệ':z.verification.ok===false?'thất bại':'chưa kết luận'} · phủ nhận tồn tại: ${z.denial}`,z.verification.ok);detail(`Kết quả dnssec-verify ${z.origin}`,JSON.stringify(z.verification,null,2));detail(`RRSIG ${z.origin} · ${z.signatures.length} bản ghi`,z.signatures.map(s=>`${s.record}\nTag ${s.key_tag} · ${s.inception} → ${s.expiration}\nTrong thời hạn tại lúc kiểm tra: ${s.currently_in_window}`).join('\n\n'));}
      terminal('dig @authority www.demo.test. A +dnssec');
    }
    if(step===3){
      for(const link of snapshot.links){fact(`${link.parent} → ${link.child}`,link.matches?'DS cha khớp digest DNSKEY con':'DS cha không khớp DNSKEY con',link.matches);detail(`Đối chiếu DS ${link.child}`,`Tính từ DNSKEY con:\n${link.computed_ds.join('\n')}\n\nĐọc trong zone cha:\n${link.parent_ds.join('\n')}`);}
      terminal('dig @root test. DS +dnssec');terminal('dig @tld demo.test. DS +dnssec');
    }
    if(step===4){fact('Trust anchor root',snapshot.anchor.matches_root_dnskey?'Khóa được cài khớp DNSKEY root hiện tại':'Không khớp DNSKEY root',snapshot.anchor.matches_root_dnskey);detail('/trust/anchor.key · chỉ khóa công khai',snapshot.anchor.record);detail('Root hints · nơi bắt đầu tìm DNS',snapshot.root_hints);detail('Unbound common',snapshot.common_config);for(const [role,conf] of Object.entries(snapshot.configs))detail(`Cấu hình đang đọc từ container ${role}`,conf);terminal('dig @secure www.demo.test. A +dnssec');}
    if(step===5){fact('Thử ba trạng thái','Bình thường: cả hai tới web thật. Can thiệp: plain có thể nhận IP giả; secure phải từ chối dữ liệu bogus. Khôi phục: đo mới để đối chiếu. Kết quả cụ thể phải đọc từ run_id mới.');fact('Nối với demo DNSViz','DNSViz ở demo 1 giúp xem cấu trúc và lỗi của domain công khai. Lab này cho tự thay đổi phản hồi rồi quan sát validator và HTTP thật, trong một hệ thống riêng.');terminal('dig @secure www.demo.test. A +dnssec');terminal('dig @plain www.demo.test. A +dnssec');}
  }
  async function load(){
    if(loading)return;loading=true;$('#setup-refresh').disabled=true;$('#setup-status').textContent='Đang đọc artifact công khai và đối chiếu…';
    try{const r=await fetch('/api/setup',{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error?.message||`HTTP ${r.status}`);if(!Array.isArray(data.zones)||!Array.isArray(data.links))throw Error('Snapshot không hợp lệ');snapshot=data;$('#setup-status').textContent=`Đọc lúc ${data.observed_at} · ${data.consistent?'trạng thái relay nhất quán':'relay đã thay đổi trong lúc đọc'} · ${data.errors.length?data.errors.length+' lỗi artifact':'artifact công khai'}`;history();render();}
    catch(e){snapshot=null;$('#setup-artifacts').replaceChildren();$('#setup-commands').replaceChildren();$('#setup-history').replaceChildren();$('#setup-status').textContent=`Chưa đọc được thiết lập: ${e.message}. Bấm Đọc lại khi lab sẵn sàng.`;}
    finally{loading=false;$('#setup-refresh').disabled=false;}
  }
  steps.forEach(([label],i)=>{const b=node('button',`${i+1}. ${label}`);b.type='button';b.addEventListener('click',()=>{step=i;render();});nav.append(b);});
  $('#setup-prev').addEventListener('click',()=>{step=Math.max(0,step-1);render();});$('#setup-next').addEventListener('click',()=>{step=Math.min(5,step+1);render();});
  $('#setup-refresh').addEventListener('click',load);$('#setup-to-live').addEventListener('click',()=>document.querySelector('#sim3d-live-mode').click());
  addEventListener('dnssec:setup-open',()=>{render();if(!snapshot)load();});
})();
