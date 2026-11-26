"use strict";
(() => {
  const config=document.querySelector('#lab-config');
  window.DNSSEC_LAB=config?JSON.parse(config.textContent):{};
  const modes=['query','trust','simulation'];
  const headings={query:'Đường đi của truy vấn',trust:'Chuỗi tin cậy DNSSEC',simulation:'Mô phỏng 3D DNSSEC'};
  function show(mode,focus=false){
    for(const name of modes){const selected=name===mode,tab=document.querySelector('#'+name+'-tab');document.querySelector('#'+name+'-diagram').hidden=!selected;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;}
    document.querySelector('#flow-heading').textContent=headings[mode];document.querySelector('#node-tip').hidden=true;
    if(focus)document.querySelector('#'+mode+'-tab').focus();
  }
  for(const [i,mode] of modes.entries()){
    const tab=document.querySelector('#'+mode+'-tab');tab.addEventListener('click',()=>show(mode));
    tab.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?2:(i+(e.key==='ArrowRight'?1:2))%3;show(modes[next],true);}});
  }
  addEventListener('dnssec:run-start',()=>show('simulation'));
  if(location.hash==='#simulation-diagram')show('simulation');
  addEventListener('hashchange',()=>{if(location.hash==='#simulation-diagram')show('simulation');});
  document.querySelectorAll('[data-terminal-command]').forEach(button=>button.addEventListener('click',()=>{
    location.hash='/terminal';window.dispatchEvent(new CustomEvent('dnssec:terminal-command',{detail:button.dataset.terminalCommand}));
  }));
  function httpPath(branch,ip){
    const y=ip===window.DNSSEC_LAB['web-fake']?219:129;
    const start=branch==='plain'?86:108,bottom=branch==='plain'?276:296,edge=branch==='plain'?960:970;
    const known=[window.DNSSEC_LAB['web-good'],window.DNSSEC_LAB['web-fake']].includes(ip);
    document.querySelector('#http-'+branch).setAttribute('d',`M${start} 194 V${bottom} H${edge}`+(known?` V${y} H980`:''));
  }
  addEventListener('dnssec:event',({detail:e})=>{if(e.kind==='http.connected'&&['plain','secure'].includes(e.branch))httpPath(e.branch,e.data.ip);});
  addEventListener('dnssec:reset',()=>{for(const branch of ['plain','secure'])httpPath(branch,window.DNSSEC_LAB['web-good']);});
})();
