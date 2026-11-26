"use strict";
(() => {
  const views={overview:document.querySelector('#overview-view'),simulation:document.querySelector('#simulation-view'),terminal:document.querySelector('#terminal-view')};
  const scrolls={overview:0,simulation:0,terminal:0};
  let active=null;
  function route(){return ['#/simulation','#simulation-diagram'].includes(location.hash)?'simulation':location.hash==='#/terminal'?'terminal':'overview';}
  function navigate(){
    const next=route(),changed=next!==active;
    if(changed&&active)scrolls[active]=window.scrollY;
    for(const [name,view] of Object.entries(views)){view.hidden=name!==next;view.inert=view.hidden;}
    document.querySelector('#simulation-diagram').hidden=next!=='simulation';
    document.documentElement.dataset.screen=next;
    for(const name of Object.keys(views)){
      const link=document.querySelector('.'+name+'-nav');
      if(name===next)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    }
    if(changed){
      if(document.fullscreenElement&&next!=='simulation')document.exitFullscreen().catch(()=>{});
      const anchor=next==='overview'?document.getElementById(location.hash.slice(1)):null;
      if(anchor)anchor.scrollIntoView({behavior:'instant'});else window.scrollTo({top:scrolls[next],behavior:'instant'});
      const focus=next==='terminal'?document.querySelector('#terminal-input'):next==='simulation'?document.querySelector('#simulation-title'):null;
      if(focus)focus.focus({preventScroll:true});
      active=next;window.dispatchEvent(new CustomEvent('dnssec:screen',{detail:{route:next}}));
    }
  }
  window.DNSSEC_NAVIGATE=hash=>{location.hash=hash;navigate();};
  addEventListener('hashchange',navigate);navigate();
})();
