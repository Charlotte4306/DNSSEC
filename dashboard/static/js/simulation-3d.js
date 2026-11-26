"use strict";
(() => {
  const root=document.querySelector('#sim3d');if(!root)return;
  const $=s=>root.querySelector(s),NS='http://www.w3.org/2000/svg';
  const svg=$('#sim3d-svg'),grid=$('#sim3d-grid'),wires=$('#sim3d-wires'),objects=$('#sim3d-objects'),packets=$('#sim3d-packets'),annotations=$('#sim3d-annotations');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),lab=window.DNSSEC_LAB||{};
  const good=lab['web-good']||'.80',fake=lab['web-fake']||'.90';
  const nodes={
    client:{x:-250,z:0,h:32,w:54,d:42,color:'#4d98ff',title:'Máy khách',sub:'DNS trước · HTTP sau',note:'Worker hỏi DNS rồi kết nối HTTP đến IP đã nhận. DNS và HTTP là hai bước riêng.'},
    plain:{x:-80,z:-120,h:42,w:62,d:46,color:'#8e9eaf',title:'Resolver plain',sub:lab.plain||'.40',note:'Cùng hệ thống delegation với secure nhưng không chạy validator DNSSEC.'},
    secure:{x:-80,z:120,h:48,w:62,d:46,color:'#25c981',title:'Resolver secure',sub:lab.secure||'.30',note:'Unbound xác thực theo trust anchor root của lab; AD và SERVFAIL thật phải đọc ở kết quả đo.'},
    tamper:{x:110,z:0,h:46,w:62,d:46,color:'#8d7aac',title:'Relay',sub:lab.tamper||'.20',note:'Đứng trước authoritative demo.test. Trong bài attack, sửa A của www từ .80 sang .90, giữ RRSIG cũ.'},
    authority:{x:280,z:0,h:92,w:70,d:58,color:'#ffbd35',title:'BIND · demo.test.',sub:lab.authority||'.10',note:'Giữ dữ liệu zone và chữ ký. KSK/ZSK riêng của zone không được gửi trong câu trả lời DNS.'},
    root:{x:70,z:-220,h:57,w:58,d:48,color:'#8669e9',title:'Root · .',sub:lab.root||'.11',note:'Trust anchor là khóa root nội bộ. Root phục vụ DS và delegation của test.'},
    tld:{x:260,z:-220,h:57,w:58,d:48,color:'#ad85f2',title:'TLD · test.',sub:lab.tld||'.12',note:'Zone test. được root liên kết bằng DS; test. chứa DS của demo.test.'},
    good:{x:250,z:160,h:27,w:66,d:48,color:'#27c983',title:'Web thật',sub:good,note:'Website legitimate trong mạng lab. HTTP đi trực tiếp từ client đến IP này.'},
    fake:{x:110,z:220,h:27,w:66,d:48,color:'#f56b68',title:'Web giả lập',sub:fake,note:'Website training-fake để quan sát hậu quả của DNS bị sửa, không thu tài khoản thật.'},
  };
  const scenes=[
    {title:'Ai hỏi? Ai trả lời?',tab:'Bản đồ hệ thống',summary:'Một máy khách, hai cách xử lý dữ liệu DNS. Cả hai resolver có thể đi qua cùng root, TLD và zone con.',steps:['Client cần IP của www.demo.test trước khi mở web.','Plain nhận câu trả lời; secure còn xác thực DNSSEC.','HTTP là bước riêng từ client đến website đích.'],captions:['DNS tìm địa chỉ. Website cung cấp nội dung.','Khác biệt nằm ở việc resolver có xác thực dữ liệu DNS hay không.','Root và TLD là các tầng delegation; chúng không chuyển tiếp truy vấn hộ resolver.'],record:`Tên: www.demo.test\nWeb thật: ${good}\nWeb giả lập: ${fake}`,limit:'Lưới và khối máy là hình minh họa kiến trúc. Không có truy vấn mạng nào được chạy khi phát cảnh.',camera:{x:0,z:0,scale:1},active:Object.keys(nodes)},
    {title:'Chữ ký được tạo ở đâu?',tab:'Ký dữ liệu',summary:'Zone demo.test được ký trước khi authoritative phục vụ. Resolver nhận dữ liệu và chữ ký công khai để kiểm tra.',steps:['ZSK ký RRset cùng thông tin cần thiết của RRSIG.','Trong cách tách khóa của lab, KSK ký RRset DNSKEY.','Khóa riêng ở lại máy ký; dữ liệu công khai mới được phục vụ.'],captions:['RRSIG bảo vệ một RRset, không phải chỉ riêng một chuỗi địa chỉ IP.','DNSKEY công bố khóa kiểm tra; RRSIG đi cùng dữ liệu đã ký.','Không có khóa riêng nào đi theo gói trả lời DNS.'],record:`RRset A: www.demo.test → ${good}\nChữ ký: RRSIG(A)\nKhóa công khai: DNSKEY\nThuật toán lab: ECDSAP256SHA256`,limit:'Đây là sơ đồ ký giản lược. RRSIG bao gồm thời hạn và siêu dữ liệu; không đồng nhất chữ ký với checksum của một file.',camera:{x:245,z:0,scale:1.55},active:['authority']},
    {title:'Tin khóa nhờ đâu?',tab:'Chuỗi tin cậy',summary:'Có DNSKEY chưa đủ để tin. Resolver bắt đầu từ khóa root đã tin cậy rồi xác thực từng liên kết xuống zone con.',steps:['Trust anchor: DNSKEY root nội bộ của lab.','DS trong root tham chiếu DNSKEY của test.','DS trong test. tham chiếu DNSKEY của demo.test.'],captions:['Điểm bắt đầu tin cậy là khóa root được cấu hình ở resolver.','Zone cha ký RRset DS của zone con.','Liên kết hợp lệ cho phép tiếp tục kiểm tra chữ ký ở zone con.'],record:'Root .\n  DS(test.) → DNSKEY test.\n    DS(demo.test.) → DNSKEY demo.test.\n      RRSIG → RRset',limit:'Đường DS trong cảnh này biểu diễn quan hệ tin cậy, không phải đường truyền gói DNS từ root sang TLD.',camera:{x:145,z:-135,scale:1.3},active:['root','tld','authority']},
    {title:'Resolver phải kiểm tra gì?',tab:'Xác thực',summary:'Để chấp nhận dữ liệu là secure, validator phải thỏa các điều kiện về thời hạn, khóa tin cậy và chữ ký.',steps:['Thời gian hiện tại phải nằm trong hiệu lực RRSIG.','Khóa ký phải được xác thực qua DNSKEY và chuỗi DS.','Chữ ký phải khớp RRset và siêu dữ liệu được ký.'],captions:['Hạn chữ ký được so với đồng hồ của resolver.','Không tin một khóa lạ chỉ vì nó đi cùng phản hồi.','Có chữ ký không đồng nghĩa chữ ký hợp lệ.'],record:'Các điều kiện cần kiểm tra\n• Thời hạn RRSIG\n• Khóa và chuỗi tin cậy\n• Chữ ký trên RRset',limit:'Ba mục là cách giải thích, không phải thứ tự xử lý hoặc telemetry mật mã của Unbound. SERVFAIL đơn lẻ chưa xác định nguyên nhân.',camera:{x:-85,z:90,scale:1.45},active:['client','secure','tamper']},
    {title:'Cùng dữ liệu bị sửa. Hai kết quả.',tab:'Can thiệp',summary:'Relay sửa A nhưng giữ chữ ký cũ. Plain nhận IP giả; secure từ chối dữ liệu không xác thực được.',steps:[`BIND trả A=${good} và RRSIG hợp lệ.`,`Relay đổi A thành ${fake}; RRSIG vẫn là bản cũ.`,'Plain dẫn client tới web giả; secure SERVFAIL và client không gửi HTTP qua nhánh đó.'],captions:['Phản hồi gốc rời authoritative với A và chữ ký đi kèm.','Thay dữ liệu không tạo ra chữ ký hợp lệ cho dữ liệu mới.','Plain: tới web giả. Secure: dừng trước HTTP.'],record:`A gốc: ${good}\nA sau sửa: ${fake}\nRRSIG: giữ nguyên\nKết quả mong đợi: SERVFAIL ở secure`,limit:'Đây là kịch bản sửa phản hồi có kiểm soát, không phải minh họa khai thác cache poisoning kiểu Kaminsky. Kết quả thật cần xem proof, log và access log.',camera:{x:0,z:0,scale:1},active:Object.keys(nodes)},
    {title:'Khôi phục rồi đo lại.',tab:'Khôi phục',summary:'Tắt sửa phản hồi, xóa cache cần thiết và chạy một phép đo mới. Cả hai nhánh lại nhận địa chỉ web thật.',steps:['Relay trở về chuyển tiếp nguyên bản.','Dữ liệu, khóa và chữ ký lại nhất quán với chuỗi tin cậy.',`Client ở cả hai nhánh tới ${good}; đối chiếu run_id mới với lần attack.`],captions:['Không dùng lại kết quả cũ để kết luận đã khôi phục.','Trong lab thật, phải chạy phép đo mới sau khi phục hồi.','DNSSEC bảo vệ tính xác thực và toàn vẹn dữ liệu DNS; không thay thế HTTPS.'],record:`Mong đợi sau recovery\nPlain: ${good} → HTTP\nSecure: ${good}, AD=1 → HTTP\nCần kiểm chứng bằng lần đo mới`,limit:'DNSSEC không mã hóa truy vấn, không bảo vệ website đã bị xâm nhập và không ngăn người dùng gõ tên miền khác.',camera:{x:0,z:0,scale:1},active:Object.keys(nodes)},
  ];
  let viewMode='live';
  let index=0,progress=0,playing=false,frame=0,last=0,lastPhase=-1,staticKey='',drag=null;
  let camera={x:0,z:0,scale:1},yaw=-.45,tilt=.5,zoom=1,tween=null;
  const livePulseDuration=350;
  const duration=12000,canMove=()=>!reduced.matches&&document.documentElement.dataset.motion!=='off';
  const visible=()=>!document.querySelector('#simulation-diagram').hidden&&document.documentElement.dataset.screen==='simulation'&&!document.hidden;
  function el(tag,attrs={},text){const node=document.createElementNS(NS,tag);for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);if(text!==undefined)node.textContent=text;return node;}
  function project(x,z,h=0){const dx=x-camera.x,dz=z-camera.z,rx=dx*Math.cos(yaw)-dz*Math.sin(yaw),rz=dx*Math.sin(yaw)+dz*Math.cos(yaw),s=camera.scale*zoom;return{x:450+rx*s,y:300+(rz*Math.sin(tilt)-h*Math.cos(tilt))*s,depth:rz*Math.cos(tilt)+h*Math.sin(tilt)};}
  function pt(p){return p.x.toFixed(2)+','+p.y.toFixed(2);}
  function shade(hex,k){return '#'+[1,3,5].map(i=>Math.max(0,Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*k))).toString(16).padStart(2,'0')).join('');}
  function phase(){return Math.min(2,Math.floor(progress*3));}
  function nodeColor(id){if(viewMode==='live')return liveNodeColor(id);if(index===4&&phase()>=1&&id==='tamper')return '#ee5e57';if(index===4&&phase()===2&&id==='secure')return '#ee5e57';return nodes[id].color;}
  function curve(from,to){const a=nodes[from],b=nodes[to],p=project(a.x,a.z,16),q=project(b.x,b.z,16);return{p,q,d:`M${pt(p)} L${pt(q)}`};}
  function buildStatic(){
    grid.replaceChildren();wires.replaceChildren();objects.replaceChildren();
    const scene=viewMode==='live'?{active:Object.keys(nodes)}:scenes[index],active=new Set(scene.active);
    for(let v=-400;v<=400;v+=40){for(const axis of [0,1]){const a=axis?project(v,-340):project(-400,v),b=axis?project(v,340):project(400,v);grid.append(el('path',{d:`M${pt(a)} L${pt(b)}`,stroke:'#2a4263','stroke-width':.7,opacity:.48,fill:'none'}));}}
    const isTrust=(viewMode==='lesson'||viewMode==='setup')&&index===2;
    const links=isTrust?[['root','tld'],['tld','authority']]:[['client','plain'],['client','secure'],['plain','tamper'],['secure','tamper'],['tamper','authority'],['plain','root'],['secure','root'],['plain','tld'],['secure','tld'],['client','good'],['client','fake']];
    for(const [a,b] of links){if(!active.has(a)||!active.has(b))continue;const line=curve(a,b);const upstream=![a,b].includes('client');wires.append(el('path',{'data-from':a,'data-to':b,'data-observable':String(!upstream),d:line.d,stroke:isTrust?'#b59aee':'#42628b','stroke-width':isTrust?2:1.1,opacity:isTrust?.85:.45,fill:'none','stroke-dasharray':isTrust||viewMode==='live'&&upstream?'7 5':'none'}));if(isTrust)wires.append(el('text',{x:(line.p.x+line.q.x)/2,y:(line.p.y+line.q.y)/2-16,'text-anchor':'middle',class:'sim-wire-label'},a==='root'?'DS(test.)':'DS(demo.test.)'));}
    const ordered=Object.entries(nodes).sort((a,b)=>project(a[1].x,a[1].z).depth-project(b[1].x,b[1].z).depth);
    for(const [id,n] of ordered){
      if(!active.has(id))continue;
      const center=project(n.x,n.z),top=project(n.x,n.z,n.h),c=nodeColor(id),w=n.w/2,d=n.d/2;
      const group=el('g',{class:'sim-cube',tabindex:'0',role:'button','aria-label':n.title+' · '+n.note,'data-machine':id});
      const ring=[];for(let i=0;i<32;i++){const t=i/32*Math.PI*2;ring.push(project(n.x+Math.cos(t)*(w+12),n.z+Math.sin(t)*(d+10)));}
      group.append(el('polygon',{points:ring.map(pt).join(' '),fill:'#030811',opacity:.4}));
      const corners=[[-w,-d],[w,-d],[w,d],[-w,d]];
      const bottom=corners.map(([x,z])=>project(n.x+x,n.z+z)),upper=corners.map(([x,z])=>project(n.x+x,n.z+z,n.h));
      const faces=[{points:upper,k:1.08}];for(let i=0;i<4;i++)faces.push({points:[bottom[i],bottom[(i+1)%4],upper[(i+1)%4],upper[i]],k:[.55,.72,.84,.64][i]});
      faces.sort((a,b)=>a.points.reduce((s,p)=>s+p.depth,0)/a.points.length-b.points.reduce((s,p)=>s+p.depth,0)/b.points.length);
      for(const face of faces)group.append(el('polygon',{points:face.points.map(pt).join(' '),fill:shade(c,face.k),stroke:shade(c,.47),'stroke-width':.7}));
      const labelY=Math.min(...upper.map(p=>p.y))-12;
      group.append(el('text',{x:top.x,y:labelY,'text-anchor':'middle',class:'sim-label'},n.title));
      group.append(el('text',{x:top.x,y:labelY+15,'text-anchor':'middle',class:'sim-sub'},n.sub));
      const select=()=>{pause();$('#sim3d-node-note').textContent=n.title+': '+n.note;};
      group.addEventListener('click',()=>{if(!drag?.moved)select();});group.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}});
      objects.append(group);
    }
  }
  function packet(route,f,color,label){
    const portion=Math.max(0,Math.min(.999,f))*(route.length-1),segment=Math.floor(portion),t=portion-segment;
    const a=nodes[route[segment]],b=nodes[route[segment+1]],p=project(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,20);
    packets.append(el('circle',{cx:p.x,cy:p.y,r:11,fill:color,opacity:.13}),el('circle',{cx:p.x,cy:p.y,r:4.5,fill:color,stroke:'#ffffff','stroke-width':1}));
    if(label)packets.append(el('text',{x:p.x,y:p.y-16,'text-anchor':'middle',class:'sim-wire-label'},label));
  }
  function badge(id,text,color){const n=nodes[id],p=project(n.x,n.z,n.h+15);annotations.append(el('rect',{x:p.x-59,y:p.y-2,width:118,height:24,rx:6,fill:'#101b2b',stroke:color}),el('text',{x:p.x,y:p.y+14,'text-anchor':'middle',fill:color,'font-size':11,'font-weight':800},text));}
  function dynamic(){
    if(viewMode==='setup'){packets.replaceChildren();annotations.replaceChildren();return;}
    if(viewMode==='live'){liveDynamic();return;}
    packets.replaceChildren();annotations.replaceChildren();
    const p=progress,part=(p*3)%1;
    if(index===0){if(p<.33)packet(['client','plain'],part,'#76b2ff','DNS');else if(p<.66)packet(['client','secure'],part,'#76b2ff','DNS');else packet(['client','good'],part,'#6de4ad','HTTP');}
    if(index===1)badge('authority',phase()===0?'ZSK → RRset':phase()===1?'KSK → DNSKEY':'Khóa riêng ở lại','#ffd168');
    if(index===2){if(p<.5)packet(['root','tld'],p*2,'#be9dff','DS → DNSKEY');else packet(['tld','authority'],(p-.5)*2,'#be9dff','DS → DNSKEY');}
    if(index===3){if(p<.33)packet(['client','secure'],part,'#76b2ff','DNS');else if(p<.66)packet(['tamper','secure'],part,'#ffd168','A + RRSIG');else badge('secure','Đủ điều kiện?','#7ce6b0');}
    if(index===4){
      if(p<.25)packet(['authority','tamper'],p*4,'#ffd168','A .80 + RRSIG');
      else if(p<.5){badge('tamper','A .80 → .90','#ff8a83');packet(['tamper','plain'],(p-.25)*4,'#ff8a83','A .90');}
      else if(p<.75){packet(['tamper','secure'],(p-.5)*4,'#ff8a83','A .90 + RRSIG cũ');packet(['client','fake'],(p-.5)*4,'#ff8a83','HTTP · plain');}
      else {badge('secure','SERVFAIL · ∅ HTTP','#ff8a83');badge('fake','Plain tới web giả','#ff8a83');}
    }
    if(index===5){
      if(p<.33)badge('tamper','Chuyển tiếp','#b8c8e6');
      else if(p<.66){packet(['authority','tamper','plain'],part,'#6de4ad','A .80');packet(['authority','tamper','secure'],part,'#6de4ad','A .80 + RRSIG');}
      else {packet(['client','good'],part,'#6de4ad','HTTP · cả hai nhánh');badge('secure','AD=1 · minh họa','#6de4ad');}
    }
  }
  function updateText(){
    if(viewMode==='setup')return;
    if(viewMode==='live'){liveText();return;}
    const scene=scenes[index],phaseNow=phase();
    if(phaseNow!==lastPhase){lastPhase=phaseNow;$('#sim3d-caption').textContent=scene.captions[phaseNow];$('#sim3d-steps').querySelectorAll('li').forEach((item,i)=>item.classList.toggle('is-active',i===phaseNow));}
    $('#sim3d-seek').value=String(Math.round(progress*1000));$('#sim3d-progress').textContent=`${index+1} / 6 · ${Math.round(progress*100)}%`;
  }
  function draw(){const key=[viewMode,viewMode==='live'?live.revision:0,index,phase(),camera.x.toFixed(2),camera.z.toFixed(2),camera.scale.toFixed(3),yaw.toFixed(3),tilt.toFixed(3),zoom.toFixed(3)].join(':');if(key!==staticKey){staticKey=key;buildStatic();}dynamic();updateText();}
  function schedule(){if(!frame)frame=requestAnimationFrame(tick);}
  function tick(now){
    frame=0;const dt=last?Math.min(80,now-last):0;last=now;
    if(tween){const t=Math.min(1,(now-tween.start)/420),e=1-Math.pow(1-t,3);for(const key of ['x','z','scale'])camera[key]=tween.from[key]+(tween.to[key]-tween.from[key])*e;if(t===1)tween=null;}
    if(playing){if(!visible()||!canMove()){pause();return;}progress+=dt/duration;if(progress>=1){if(index<scenes.length-1){choose(index+1,true);return;}progress=1;pause();}}
    if(viewMode==='live'&&livePulse){if(!visible()||!canMove())flushLive();else if(now-livePulse.start>=livePulseDuration){livePulse=null;drainLive();}}
    draw();if(playing||tween||livePulse)schedule();else last=0;
  }
  function sync(){const enabled=canMove();$('#sim3d-play').disabled=!enabled;$('#sim3d-play').title=enabled?'Phát hoặc dừng sáu cảnh minh họa':'Chuyển động đang tắt. Chọn từng cảnh hoặc dùng thanh diễn tiến để đọc nội dung.';$('#sim3d-play').textContent=playing?'Tạm dừng':index===5&&progress>=1?'Phát lại từ đầu':'Phát mô phỏng';$('#sim3d-prev').disabled=index===0;$('#sim3d-next').disabled=index===5;}
  function pause(){playing=false;sync();if(!tween&&!livePulse&&frame){cancelAnimationFrame(frame);frame=0;last=0;}}
  function choose(next,keepPlaying=false){
    if(!keepPlaying)pause();index=Math.max(0,Math.min(5,next));progress=0;lastPhase=-1;
    const scene=scenes[index];$('#sim3d-scene-title').textContent=scene.title;$('#sim3d-scene-index').textContent=`Cảnh ${index+1} / 6`;$('#sim3d-summary').textContent=scene.summary;$('#sim3d-record').textContent=scene.record;$('#sim3d-limit').textContent=scene.limit;
    $('#sim3d-steps').replaceChildren(...scene.steps.map(text=>{const li=document.createElement('li');li.textContent=text;return li;}));
    root.querySelectorAll('[data-scene]').forEach((button,i)=>{if(i===index)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');});
    if(canMove()&&visible())tween={start:performance.now(),from:{...camera},to:{...scene.camera}};else{camera={...scene.camera};tween=null;}
    staticKey='';draw();sync();if(playing||tween)schedule();
  }
  for(const [i,scene] of scenes.entries()){const button=document.createElement('button');button.type='button';button.dataset.scene=String(i);const n=document.createElement('span');n.textContent=String(i+1).padStart(2,'0');button.append(n,document.createTextNode(scene.tab));button.addEventListener('click',()=>choose(i));$('.sim3d-chapters').append(button);}
  $('#sim3d-play').addEventListener('click',()=>{if(playing){pause();return;}if(!canMove()||!visible())return;if(index===5&&progress>=1)choose(0);playing=true;last=0;sync();schedule();});
  $('#sim3d-prev').addEventListener('click',()=>choose(index-1));$('#sim3d-next').addEventListener('click',()=>choose(index+1));
  $('#sim3d-seek').addEventListener('input',e=>{pause();progress=Number(e.target.value)/1000;draw();sync();});
  function reset(){pause();yaw=-.45;tilt=.5;zoom=1;tween=null;camera={...(viewMode==='live'?scenes[0]:scenes[index]).camera};staticKey='';draw();}
  $('#sim3d-reset').addEventListener('click',reset);
  for(const [id,delta] of [['#sim3d-zoom-in',.12],['#sim3d-zoom-out',-.12]])$(id).addEventListener('click',()=>{pause();zoom=Math.max(.7,Math.min(1.6,zoom+delta));draw();});
  svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;pause();tween=null;drag={x:e.clientX,y:e.clientY,yaw,tilt,moved:false};$('.sim3d-stage').classList.add('is-dragging');});
  svg.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;if(!drag.moved)return;svg.setPointerCapture(e.pointerId);yaw=Math.max(-1.1,Math.min(.9,drag.yaw+dx*.006));tilt=Math.max(.22,Math.min(.78,drag.tilt+dy*.004));draw();});
  function release(){const moved=drag?.moved;$('.sim3d-stage').classList.remove('is-dragging');setTimeout(()=>{drag=null;},0);return moved;}
  svg.addEventListener('pointerup',release);svg.addEventListener('pointercancel',release);
  $('#sim3d-fullscreen').addEventListener('click',async()=>{try{if(document.fullscreenElement===root)await document.exitFullscreen();else await root.requestFullscreen();}catch{$('#sim3d-node-note').textContent='Trình duyệt chưa hỗ trợ toàn màn hình; bạn vẫn có thể dùng nút phóng lớn góc nhìn.';}});
  document.addEventListener('fullscreenchange',()=>{const full=document.fullscreenElement===root;$('#sim3d-fullscreen').textContent=full?'Thu gọn':'Phóng to';svg.setAttribute('viewBox',full?'0 50 900 440':'0 0 900 540');});
  $('#sim3d-to-lab').addEventListener('click',async()=>{pause();if(document.fullscreenElement===root)await document.exitFullscreen();window.DNSSEC_NAVIGATE('#lab');document.querySelector('.controls').scrollIntoView({behavior:canMove()?'smooth':'instant',block:'center'});const run=document.querySelector('#run'),target=run.disabled?document.querySelector('#lab-title'):run;if(target!==run)target.tabIndex=-1;target.focus({preventScroll:true});});
  function onMotion(){if(!canMove()){if(viewMode==='live')flushLive();pause();tween=null;camera={...(viewMode==='live'?scenes[0]:scenes[index]).camera};staticKey='';draw();}sync();}
  new MutationObserver(onMotion).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});reduced.addEventListener('change',onMotion);
  function onView(){if(!visible()){pause();if(viewMode==='live')flushLive();}else draw();}
  new MutationObserver(onView).observe(document.querySelector('#simulation-diagram'),{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(onView).observe(document.documentElement,{attributes:true,attributeFilter:['data-screen']});
  document.addEventListener('visibilitychange',onView);
  // The geometry is shared with the lesson. Live state comes only from accepted
  // worker/supervisor events or a confirmed final result, never the lesson clock.
  function emptyLive(){return {runId:null,action:null,status:'idle',attack:null,branches:{plain:{},secure:{}},events:[],proof:null,result:null,error:null,replaying:false,revision:0};}
  let live=emptyLive(),liveQueue=[],livePulse=null,recorded=[],seen=new Set(),retired=new Set(),lastLiveUI=-1,liveLocked=true;
  function touch(){live.revision++;staticKey='';lastLiveUI=-1;}
  function liveNodeColor(id){
    if(id==='tamper')return live.attack===true?'#ee6e59':nodes[id].color;
    if(id==='plain'||id==='secure'){
      const b=live.branches[id];if(b.dnsError||b.rcode==='SERVFAIL')return '#ed6b67';
      if(b.rcode){if(id==='secure')return b.ad===true?'#25c981':'#dfb34f';return '#7aa9d2';}
      return b.started?'#e0b94c':'#7d8da4';
    }
    if(id==='good'||id==='fake'){
      const rows=Object.values(live.branches).filter(b=>b.target===id&&b.connected);
      if(!rows.length)return '#56677d';
      if(rows.some(b=>b.httpError))return '#ed6b67';
      if(rows.some(b=>b.httpStatus!==undefined))return rows.every(b=>b.httpStatus===200)?nodes[id].color:'#dfb34f';
      return '#69adf4';
    }
    return nodes[id].color;
  }
  function liveDynamic(){
    packets.replaceChildren();annotations.replaceChildren();
    if(livePulse&&canMove()){
      const f=Math.min(1,(performance.now()-livePulse.start)/livePulseDuration);
      packet(livePulse.route,f,livePulse.color,livePulse.label);
      packets.dataset.eventSequence=String(livePulse.sequence);packets.dataset.route=livePulse.route.join('→');
    }else {delete packets.dataset.eventSequence;delete packets.dataset.route;}
    for(const branch of ['plain','secure']){
      const b=live.branches[branch];
      if(b.dnsError)badge(branch,'Lỗi / timeout DNS','#ff9c94');
      else if(b.rcode)badge(branch,b.rcode+(b.ad===true?' · AD=1':b.ad===false?' · AD=0':''),b.rcode==='SERVFAIL'?'#ff9c94':b.ad===true?'#7ce6b0':'#b7d5fa');
      else if(b.started)badge(branch,'Đang chờ DNS','#ffd168');
    }
    for(const target of ['good','fake']){
      const rows=Object.entries(live.branches).filter(([,b])=>b.connected&&b.target===target);
      if(!rows.length)continue;
      const statuses=rows.map(([,b])=>b.httpStatus).filter(s=>s!==undefined);
      const text=statuses.length?'HTTP '+[...new Set(statuses)].join('/'):'TCP đã kết nối';
      badge(target,text,rows.some(([,b])=>b.httpError)?'#ff9c94':target==='fake'?'#ffac94':'#83dabb');
    }
  }
  const eventLabels={'job.accepted':'Nhận tác vụ','mode.changed':'Đổi mode relay','cache.flushed':'Xóa cache','presentation.wait':'Chờ nhịp trình diễn','dns.started':'Bắt đầu hỏi DNS','dns.response':'Nhận phản hồi DNS','dns.error':'Lỗi / timeout DNS','validation.observed':'AD/RCODE của resolver','http.connecting':'Thử kết nối TCP','http.connected':'TCP đã kết nối','http.request_sent':'Đã gửi HTTP request','http.response':'Nhận HTTP response','http.error':'Lỗi HTTP','http.skipped':'Bỏ qua HTTP','http.finished':'Kết thúc HTTP','branch.completed':'Nhánh kết thúc','proof.started':'Thu proof bổ sung','proof.observed':'Nhận proof bổ sung','proof.unavailable':'Thiếu proof','evidence.saved':'Lưu evidence','job.completed':'Tác vụ hoàn tất','job.failed':'Tác vụ thất bại'};
  function textNode(tag,text,className){const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;}
  function stopText(reason){
    if(reason?.startsWith('DNS_RCODE_'))return 'resolver trả '+reason.slice(10);
    return {DNS_TRANSPORT_ERROR:'lỗi / timeout DNS',DNS_ERROR:'lỗi DNS',SECURE_REQUIRES_AUTHENTICATED_DATA:'chưa có dữ liệu được xác thực',DNS_ANSWER_NOT_SINGLE_ALLOWED_IPV4:'không có một địa chỉ IPv4 thuộc lab'}[reason]||reason;
  }
  function branchMeaning(b){
    if(b.waitStage)return b.waitStage==='before_dns'?'Chờ nhịp trình diễn trước khi hỏi DNS.':'DNS đã trả lời; chờ nhịp trước khi bắt đầu HTTP.';
    if(b.dnsError)return 'Chưa nhận được phản hồi DNS.';
    if(b.rcode==='SERVFAIL')return 'DNS gặp lỗi; cần log để xác định nguyên nhân.';
    if(b.rcode==='NXDOMAIN')return b.ad===true?'Tên không tồn tại; kết quả phủ định đã xác thực.':'Resolver báo tên không tồn tại.';
    if(b.connected&&b.target==='fake')return 'Máy khách đã kết nối đích web giả lập.';
    if(b.connected&&b.target==='good')return b.ad===true?'DNS đã xác thực; máy khách kết nối web thật.':'Máy khách đã kết nối web thật.';
    if(b.rcode)return b.answers?.length?'Đã nhận địa chỉ; chưa xác nhận kết nối HTTP.':'DNS không trả địa chỉ A sử dụng được.';
    return b.started?'Đang hỏi resolver.':'Chưa có truy vấn.';
  }
  function liveText(){
    if(lastLiveUI===live.revision)return;lastLiveUI=live.revision;
    const states={idle:'Chưa có truy vấn',starting:'Đang chuẩn bị',running:'Đang thu sự kiện',completed:'Đã hoàn tất phép đo',failed:'Tác vụ thất bại','request-error':'Chưa chạy được yêu cầu',unconfirmed:'Chưa xác nhận kết quả'};
    root.dataset.liveStatus=live.status;root.dataset.replaying=String(live.replaying);root.dataset.runId=live.runId||'';
    $('#sim3d-live-status').textContent=(live.stale?'Lần đo trước · ':'')+(live.replaying?'Diễn lại · ':'')+(states[live.status]||live.status)+(liveQueue.length||livePulse?' · đang diễn tiến sự kiện đã nhận':'');
    $('#sim3d-live-run').textContent=live.runId?(({baseline:'Bình thường',attack:'Can thiệp',recovery:'Khôi phục'}[live.action]||'Lần đo')+' · run_id '+live.runId):'Chưa cấp run_id';
    $('#sim3d-live-error').hidden=!live.error;$('#sim3d-live-error').textContent=live.error||'';
    for(const branch of ['plain','secure']){
      const b=live.branches[branch],card=$('#sim3d-live-'+branch);card.dataset.state=b.dnsError?'error':b.rcode==='SERVFAIL'?'rejected':b.ad===true?'validated':b.rcode?'response':'waiting';
      card.querySelector('[data-field=dns]').textContent=b.dnsError?'Lỗi / timeout':b.rcode|| (b.started?'Đang chờ':'Chưa hỏi');
      card.querySelector('[data-field=ad]').textContent=b.ad===true?'1 · đã xác thực':b.ad===false?'0 · chưa xác nhận':'Chưa biết';
      card.querySelector('[data-field=ip]').textContent=b.answers?b.answers.join(', ')||'Không có A':'Chưa có';
      card.querySelector('[data-field=meaning]').textContent=branchMeaning(b);
      let http=b.skipped?'Không gửi HTTP · '+stopText(b.skipped):b.httpError?'Lỗi HTTP · '+b.httpError:b.httpStatus!==undefined?'HTTP '+b.httpStatus+' · '+(b.siteId||'chưa rõ site_id'):b.connected?'TCP đã kết nối · chưa có HTTP response':b.connecting?'Đang thử TCP · chưa kết nối':'Chưa bắt đầu';
      if(b.bodyReceived===false)http+=' · chưa nhận đủ nội dung';
      card.querySelector('[data-field=http]').textContent=http;
      card.querySelector('[data-field=connected]').textContent=b.connectedIP||'Chưa kết nối';
      const evidence=b.evidence;
      card.querySelector('[data-field=evidence]').textContent=evidence?.http_corroborated===true?'Access log xác nhận HTTP':evidence?.no_http_observed===true?'Không có HTTP trong access log đã thu':evidence?'Bằng chứng chưa đủ kết luận':'Chờ kết quả và access log';
    }
    const lastEvent=live.events.at(-1),seq=lastEvent?.sequence||0;
    $('#sim3d-live-count').textContent=`${live.events.length} mốc đã hiển thị · ${recorded.length} mốc đã nhận`;
    $('#sim3d-progress').textContent='';
    const details=$('#sim3d-live-events'),opened=new Set([...details.querySelectorAll('details[open]')].map(n=>n.dataset.sequence));
    details.replaceChildren(...live.events.slice(-8).map(e=>{
      const item=document.createElement('li'),detail=document.createElement('details');detail.dataset.sequence=String(e.sequence);detail.open=opened.has(String(e.sequence));
      const stamp=new Date(e.timestamp).toLocaleTimeString('vi-VN',{hour12:false});
      detail.append(textNode('summary',`${e.sequence} · ${stamp} · ${e.branch||'lab'} · ${eventLabels[e.kind]||e.kind}`),textNode('pre',JSON.stringify(e,null,2)));item.append(detail);return item;
    }));
    let caption='Chọn tình huống và bấm Truy vấn thật. Cảnh sẽ chuyển theo mốc worker.';
    if(lastEvent)caption=`${seq} · ${lastEvent.branch||'lab'} · ${eventLabels[lastEvent.kind]||lastEvent.kind}`;
    if(live.error)caption=live.error;
    $('#sim3d-caption').textContent=caption;
    $('#sim3d-live-proof').textContent=live.proof?.available===true?live.proof.consistent===true?(live.proof.rrsig_unchanged===true?'Proof bổ sung cùng revision: RRSIG A giữ nguyên. Xem A và log ở bằng chứng.':'Đã thu proof bổ sung cùng revision; xem nội dung để kết luận.'):'Proof đã thu nhưng chưa xác nhận cùng revision.':'Root/TLD/relay/BIND: cấu trúc lab, chưa có telemetry từng hop. Chỉ client ↔ resolver và kết nối HTTP có pulse theo worker.';
    $('#sim3d-replay-live').disabled=!recorded.length||!['completed','failed'].includes(live.status)||Boolean(liveQueue.length||livePulse);
  }
  function applyLive(e){
    const data=e.data||{},branch=['plain','secure'].includes(e.branch)?e.branch:null,b=branch?live.branches[branch]:null;
    live.events.push(e);
    if(e.kind==='job.accepted'){live.action=data.action;live.status='running';if(['baseline','attack','recovery'].includes(data.action))$('#sim3d-scenario').value=data.action;}
    if(e.kind==='mode.changed')live.attack=data.attack===true;
    if(e.kind==='presentation.wait'&&b)b.waitStage=data.stage;
    if(e.kind==='dns.started'&&b){b.started=true;b.waitStage=null;}
    if(e.kind==='dns.response'&&b){b.rcode=data.rcode;b.ad=data.ad;b.answers=Array.isArray(data.answers)?data.answers:[];}
    if(e.kind==='validation.observed'&&b){b.rcode=data.rcode;b.ad=data.ad;}
    if(e.kind==='dns.error'&&b)b.dnsError=data.error||'Không nhận được phản hồi';
    if(e.kind==='http.connecting'&&b){b.connecting=true;b.waitStage=null;}
    if(e.kind==='http.connected'&&b){b.connected=true;b.connectedIP=data.ip;b.target=data.ip===good?'good':data.ip===fake?'fake':null;}
    if(e.kind==='http.request_sent'&&b)b.requestSent=true;
    if(e.kind==='http.response'&&b){b.httpStatus=data.status;b.siteId=data.site_id;}
    if(e.kind==='http.finished'&&b)b.bodyReceived=data.body_received;
    if(e.kind==='http.error'&&b)b.httpError=data.error||'Lỗi HTTP';
    if(e.kind==='http.skipped'&&b)b.skipped=data.reason||'Xem stop_reason';
    if(e.kind==='branch.completed'&&b)b.completed=true;
    if(e.kind==='proof.observed')live.proof=data;
    if(e.kind==='job.completed')live.status='completed';
    if(e.kind==='job.failed'){live.status='failed';live.error=data.message||'Xem lỗi tác vụ';}
    touch();
    if(!branch)return null;
    if(e.kind==='dns.started')return{route:['client',branch],color:'#76b2ff',label:'DNS · '+branch};
    if(e.kind==='dns.response')return{route:[branch,'client'],color:data.rcode==='SERVFAIL'?'#ff9c94':'#a6cbf6',label:data.rcode||'DNS response'};
    if(e.kind==='http.connected'&&b.target)return{route:['client',b.target],color:b.target==='fake'?'#ff9c94':'#7ce6b0',label:'TCP · '+branch};
    return null;
  }
  function finalLive(){
    if(liveQueue.length||livePulse||!live.result)return;
    if(live.result.consistent===false){live.stale=true;live.error='Cấu hình thay đổi trong khi đo; đối chiếu evidence trước khi kết luận.';}
    for(const branch of ['plain','secure']){
      const source=live.result.results[branch],b=live.branches[branch];
      Object.assign(b,{rcode:source.dns.rcode,ad:source.dns.ad,answers:source.dns.answers,dnsError:source.dns.error,httpError:source.http.error,evidence:source.evidence});
      if(source.http.connected_ip){b.connected=true;b.connectedIP=source.http.connected_ip;b.target=source.http.connected_ip===good?'good':source.http.connected_ip===fake?'fake':null;}
      if(source.http.status!==null&&source.http.status!==undefined){b.httpStatus=source.http.status;b.siteId=source.http.site_id;}
      if(source.http.attempted===false)b.skipped=source.stop_reason||b.skipped||'Không có IP sử dụng được';
    }
    touch();
  }
  function drainLive(){
    while(!livePulse&&liveQueue.length){
      const e=liveQueue.shift(),pulse=applyLive(e);
      if(pulse&&viewMode==='live'&&visible()&&canMove()&&!e.replayed){livePulse={...pulse,start:performance.now(),sequence:e.sequence};break;}
    }
    finalLive();if(viewMode==='live')draw();
    if(livePulse)schedule();
  }
  function flushLive(){livePulse=null;while(liveQueue.length)applyLive(liveQueue.shift());finalLive();touch();if(viewMode==='live')draw();}
  function clearLive(){
    if(live.runId){retired.add(live.runId);if(retired.size>32)retired.delete(retired.values().next().value);}
    live=emptyLive();liveQueue=[];livePulse=null;recorded=[];seen=new Set();lastLiveUI=-1;staticKey='';
    if(viewMode==='live')draw();
  }
  function receiveLive(e){
    if(!e||typeof e.run_id!=='string'||!Number.isInteger(e.sequence)||e.sequence<1||retired.has(e.run_id))return;
    if(e.run_id!==live.runId){clearLive();live.runId=e.run_id;live.status='running';}
    if(seen.has(e.sequence)||e.sequence<Math.max(0,...seen))return;
    seen.add(e.sequence);recorded.push(e);liveQueue.push(e);touch();
    if(e.replayed||viewMode!=='live'||!visible()||!canMove())flushLive();else drainLive();
  }
  function setMode(mode){
    if(mode!==viewMode){pause();flushLive();viewMode=mode;tween=null;camera={...scenes[0].camera};index=0;lastPhase=-1;staticKey='';}
    if(mode==='setup'){
      root.dataset.viewMode='setup';
      for(const id of ['live','lesson','setup'])$('#sim3d-'+id+'-mode').setAttribute('aria-pressed',String(id==='setup'));
      $('.sim3d-chapters').hidden=true;$('.sim3d-controls').hidden=true;$('#sim3d-live-controls').hidden=true;
      $('#sim3d-lesson-panel').hidden=true;$('#sim3d-live-panel').hidden=true;$('#setup-panel').hidden=false;$('#setup-nav').hidden=false;
      $('.sim3d-explanation').setAttribute('aria-labelledby','setup-title');
      $('.sim3d-badge').textContent='Thiết lập từ artifact thật';$('#sim3d-heading').textContent='Từ khóa đến chuỗi tin cậy.';
      $('#sim3d-intro').textContent='Sáu bước thiết lập lab; dữ liệu đọc từ file công khai và cấu hình container.';
      $('#sim3d-footer-copy').textContent='Sơ đồ là kiến trúc tham chiếu. Kiểm tra file không đồng nghĩa đã quan sát máy chủ nạp file hay từng bước mật mã của resolver. Dùng Terminal và truy vấn thật để đối chiếu.';
      dispatchEvent(new CustomEvent('dnssec:setup-open'));draw();return;
    }
    $('#setup-panel').hidden=true;$('#setup-nav').hidden=true;$('#sim3d-setup-mode').setAttribute('aria-pressed','false');
    const isLive=mode==='live';root.dataset.viewMode=mode;$('.sim3d-explanation').setAttribute('aria-labelledby',isLive?'sim3d-live-heading':'sim3d-scene-title');
    $('#sim3d-live-mode').setAttribute('aria-pressed',String(isLive));$('#sim3d-lesson-mode').setAttribute('aria-pressed',String(!isLive));
    $('.sim3d-chapters').hidden=isLive;$('#sim3d-lesson-panel').hidden=isLive;$('#sim3d-live-panel').hidden=!isLive;
    $('.sim3d-controls').hidden=isLive;$('#sim3d-live-controls').hidden=!isLive;
    $('.sim3d-badge').textContent=isLive?'Theo truy vấn thật':'Minh họa cơ chế';
    $('#sim3d-heading').textContent=isLive?'Truy vấn chạy đến đâu, cảnh chuyển đến đó.':'Đi theo một câu trả lời DNS.';
    $('#sim3d-intro').textContent=isLive?'Hai nhánh, một run_id. DNS và HTTP lấy từ sự kiện backend.':'Sáu cảnh để hiểu dữ liệu được ký, tin cậy và kiểm tra như thế nào.';
    $('#sim3d-footer-copy').textContent=isLive?'Pulse chỉ cho trao đổi client ↔ resolver và TCP đã kết nối. Các máy upstream là cấu trúc lab; ký khóa và kiểm tra mật mã nội bộ không được dựng thành sự kiện thật.':'Đây là minh họa. Phát, tua, xoay và chuyển cảnh không gửi truy vấn Docker. Dùng chế độ Theo truy vấn thật để kiểm chứng.';
    if(!isLive)choose(0);else {lastLiveUI=-1;draw();}
  }
  $('#sim3d-setup-mode').addEventListener('click',()=>setMode('setup'));
  addEventListener('dnssec:setup-focus',({detail})=>{if(viewMode!=='setup')return;index=detail.scene;progress=0;camera={...scenes[index].camera};tween=null;staticKey='';$('#sim3d-caption').textContent=detail.caption;draw();});
  $('#sim3d-live-mode').addEventListener('click',()=>setMode('live'));
  $('#sim3d-lesson-mode').addEventListener('click',()=>setMode('lesson'));
  $('#sim3d-run-live').addEventListener('click',()=>{if(!document.querySelector('#run').disabled)document.querySelector('#run').click();});
  $('#sim3d-scenario').addEventListener('change',e=>{const radio=document.querySelector(`input[name=scenario][value="${e.target.value}"]`);if(radio&&!radio.disabled){radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));}});
  document.querySelectorAll('input[name=scenario]').forEach(radio=>radio.addEventListener('change',()=>{$('#sim3d-scenario').value=document.querySelector('input[name=scenario]:checked').value;}));
  addEventListener('dnssec:state',({detail})=>{liveLocked=detail.locked||!detail.ready;$('#sim3d-run-live').disabled=liveLocked;$('#sim3d-run-live').title=liveLocked?'Lab đang bận hoặc chưa sẵn sàng':'Chạy một job DNS → HTTP mới, dùng chung với Overview';$('#sim3d-scenario').disabled=detail.locked;});
  addEventListener('dnssec:reset',clearLive);
  addEventListener('dnssec:run-start',({detail})=>{setMode('live');live.status='starting';live.action=detail.action;touch();draw();if(visible()&&!document.fullscreenElement)root.scrollIntoView({behavior:'instant',block:'start'});});
  addEventListener('dnssec:event',({detail})=>receiveLive(detail));
  addEventListener('dnssec:result',({detail:result})=>{
    if(result.source!=='live'||!result.results?.plain||!result.results?.secure)return;
    if(live.runId&&live.runId!==result.run_id)return;
    // An explicit confirmed restore may reopen the run that reset just retired.
    // Keep rejecting late events/results when another run is already active.
    if(!live.runId)retired.delete(result.run_id);
    live.runId=result.run_id;live.result=result;
    if(!recorded.length)live.status='completed';finalLive();if(viewMode==='live')draw();
  });
  addEventListener('dnssec:stale',({detail})=>{if(live.runId===detail.run_id){live.stale=true;live.error=detail.reason+' Dữ liệu 3D thuộc lần đo '+live.runId;touch();if(viewMode==='live')draw();}});
  addEventListener('dnssec:run-error',({detail})=>{flushLive();live.error=detail.message;live.status=detail.code==='CONNECTION_UNKNOWN'?'unconfirmed':live.runId?'failed':'request-error';touch();if(viewMode==='live')draw();});
  $('#sim3d-replay-live').addEventListener('click',()=>{
    if($('#sim3d-replay-live').disabled)return;
    const old=live,events=[...recorded];live=emptyLive();live.runId=old.runId;live.result=old.result;live.replaying=true;live.status='running';liveQueue=events.map(e=>({...e,replayed:false}));livePulse=null;touch();drainLive();
  });
  $('#sim3d-open-evidence').addEventListener('click',async()=>{if(document.fullscreenElement===root)await document.exitFullscreen();window.DNSSEC_NAVIGATE('#evidence');const evidence=document.querySelector('#evidence');evidence.open=true;evidence.scrollIntoView({behavior:'instant',block:'start'});});

  setMode('live');
})();
