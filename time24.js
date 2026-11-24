/* time24.js — 24-timers klokkeslett i alle skjema
   ====================================================
   Nettleseren viser <input type="time"> og <input type="datetime-local"> med
   AM/PM når Windows/Chrome står på engelsk, og det kan ikke overstyres med
   CSS eller lang-attributt. Derfor bytter vi dem ut:

   - type="time"  →  tekstfelt «HH:MM» som retter seg selv ved blur:
                     «8» → 08:00, «830» → 08:30, «8.30» → 08:30, «14:5» → 14:05.
                     Ugyldig → tømmes og markeres rødt. .value leses og settes
                     som før («HH:MM»), så sidene trenger ingen endring.
   - datetime-local → dato-felt + HH:MM-felt. Det opprinnelige feltet skjules,
                     men beholder id og en .value som gir/tar «YYYY-MM-DDTHH:MM»,
                     så eksisterende kode virker uendret.

   Klokkevelger (24.11.2026): trykk i feltet gir en tabell med timer og minutter i stedet for
   at man må skrive — se «Klokkevelger» lenger ned.

   Nye felt som lages senere (behandlingsmodalen, linjekortene i Innstillinger)
   fanges av en MutationObserver. Lastes etter theme.js på alle sider. */
(function(){
  'use strict';
  var pad=function(n){return String(n).padStart(2,'0');};

  /* «8», «830», «8.30», «8:3», «1430» → «HH:MM» eller '' */
  function normHM(v){
    v=String(v||'').trim().replace(/[.,;h ]/g,':');
    if(!v)return '';
    var h,m,x;
    if(v.indexOf(':')>=0){x=v.split(':');h=parseInt(x[0],10);m=parseInt(x[1]||'0',10);}
    else if(v.length<=2){h=parseInt(v,10);m=0;}
    else if(v.length===3){h=parseInt(v.slice(0,1),10);m=parseInt(v.slice(1),10);}
    else{h=parseInt(v.slice(0,2),10);m=parseInt(v.slice(2,4),10);}
    if(isNaN(h)||isNaN(m))return '';
    if(h===24&&m===0)h=0;
    if(h<0||h>23||m<0||m>59)return '';
    return pad(h)+':'+pad(m);
  }

  function makeTimeText(el){
    if(el.dataset.t24)return;
    el.dataset.t24='1';
    var cur=el.value;
    el.type='text';
    el.inputMode=COARSE?'none':'numeric';      // på berøringsskjerm: ikke tastatur oppå klokkevelgeren
    el.placeholder='HH:MM';
    el.maxLength=5;
    el.autocomplete='off';
    el.classList.add('t24');
    if(cur)el.value=cur;
    el.addEventListener('blur',function(){
      var raw=el.value, n=normHM(raw);
      el.classList.toggle('t24-bad',!!raw&&!n);
      if(n!==raw){el.value=n;el.dispatchEvent(new Event('change',{bubbles:true}));}
    });
    el.addEventListener('keydown',function(ev){if(ev.key==='Enter'){el.blur();}else if(ev.key==='Escape'){closePk();}});
    el.addEventListener('focus',function(){openPk(el);});
    el.addEventListener('click',function(){openPk(el);});
    el.addEventListener('blur',function(){setTimeout(function(){if(pkFor===el&&document.activeElement!==el)closePk();},150);});
    el.addEventListener('input',function(){if(pkFor===el)drawPk();});
  }

  /* ── Klokkevelger (24.11.2026) ─────────────────────────────────────────────
     Trykk i et klokkefelt → en liten tabell med timer (00–23) og minutter (hvert 5.), pluss
     ± 1 min og «Nå». Skriving virker som før på PC. «change» sendes først når velgeren lukkes,
     ellers ville sider som tegner seg på nytt ved endring fjerne feltet midt i valget. */
  var COARSE=!!(window.matchMedia&&window.matchMedia('(pointer:coarse)').matches);
  var pk=null, pkFor=null, pkStart='';
  function closePk(){
    if(!pk)return;
    var el=pkFor, changed=el&&el.value!==pkStart;
    pk.remove();pk=null;pkFor=null;
    if(el&&changed&&document.body.contains(el))el.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function cur(){var v=normHM(pkFor.value);return v?{h:+v.slice(0,2),m:+v.slice(3)}:null;}
  function put(h,m){pkFor.value=pad(h)+':'+pad(m);pkFor.classList.remove('t24-bad');pkFor.dispatchEvent(new Event('input',{bubbles:true}));}
  function drawPk(){
    if(!pk)return;
    var c=cur(), s='<div class="t24-h">Time</div><div class="t24-g">', i;
    for(i=0;i<24;i++)s+='<button type="button" data-h="'+i+'"'+(c&&c.h===i?' class="on"':'')+'>'+pad(i)+'</button>';
    s+='</div><div class="t24-h">Minutt</div><div class="t24-g">';
    for(i=0;i<60;i+=5)s+='<button type="button" data-m="'+i+'"'+(c&&c.m===i?' class="on"':'')+'>'+pad(i)+'</button>';
    s+='</div><div class="t24-f"><button type="button" data-a="-1">− 1 min</button><button type="button" data-a="1">+ 1 min</button><button type="button" data-a="now">Nå</button><button type="button" data-a="ok" class="t24-ok">Ferdig</button></div>';
    pk.innerHTML=s;
  }
  function placePk(){
    if(!pk||!pkFor)return;
    if(window.innerWidth<=600){pk.style.left='';pk.style.top='';return;}        // telefon: fast nederst (CSS)
    var r=pkFor.getBoundingClientRect(), w=pk.offsetWidth, h=pk.offsetHeight;
    var left=Math.max(8,Math.min(r.left,document.documentElement.clientWidth-w-8));
    var top=r.bottom+4;if(top+h>window.innerHeight-8&&r.top-h-4>8)top=r.top-h-4;
    pk.style.left=(left+window.pageXOffset)+'px';pk.style.top=(top+window.pageYOffset)+'px';
  }
  function openPk(el){
    if(el.disabled||el.readOnly||pkFor===el)return;
    closePk();
    pkFor=el;pkStart=el.value;
    pk=document.createElement('div');pk.className='t24-pk';
    pk.addEventListener('mousedown',function(ev){ev.preventDefault();});          // behold fokus i feltet
    pk.addEventListener('click',function(ev){
      var b=ev.target.closest&&ev.target.closest('button');if(!b||!pkFor)return;
      var c=cur(), n=new Date(), d=b.dataset;
      if(d.h!==undefined){put(+d.h,c?c.m:0);drawPk();}
      else if(d.m!==undefined){put(c?c.h:n.getHours(),+d.m);closePk();}
      else if(d.a==='now'){put(n.getHours(),n.getMinutes());drawPk();}
      else if(d.a==='ok'){closePk();}
      else{var t=((c?c.h*60+c.m:n.getHours()*60+n.getMinutes())+(+d.a)+1440)%1440;put(Math.floor(t/60),t%60);drawPk();}
    });
    drawPk();document.body.appendChild(pk);placePk();
  }
  document.addEventListener('mousedown',function(ev){if(pk&&!pk.contains(ev.target)&&ev.target!==pkFor)closePk();},true);
  window.addEventListener('resize',placePk);
  document.addEventListener('scroll',function(ev){if(pk&&!(ev.target&&pk.contains&&ev.target.nodeType===1&&pk.contains(ev.target)))placePk();},true);

  function makeDateTime(el){
    if(el.dataset.t24)return;
    el.dataset.t24='1';
    var init=el.value||'';
    var wrap=document.createElement('span');
    wrap.className='t24-pair';
    var d=document.createElement('input');d.type='date';d.className=el.className;d.style.flex='1.4';
    var t=document.createElement('input');t.type='text';t.className=el.className;t.style.flex='1';
    makeTimeText(t);
    el.parentNode.insertBefore(wrap,el);
    wrap.appendChild(d);wrap.appendChild(t);wrap.appendChild(el);
    el.type='hidden';
    function setPair(v){
      v=String(v||'');
      var m=v.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
      d.value=m?m[1]:'';t.value=m?m[2]:'';
    }
    // .value på det skjulte feltet speiler paret — eksisterende kode leser og skriver som før
    Object.defineProperty(el,'value',{
      get:function(){return (d.value&&t.value)?d.value+'T'+t.value:'';},
      set:function(v){setPair(v);},
      configurable:true
    });
    setPair(init);
    function sync(){el.dispatchEvent(new Event('change',{bubbles:true}));}
    d.addEventListener('change',sync);t.addEventListener('change',sync);
  }

  function scan(root){
    (root.querySelectorAll?root:document).querySelectorAll('input[type="time"]').forEach(makeTimeText);
    (root.querySelectorAll?root:document).querySelectorAll('input[type="datetime-local"]').forEach(makeDateTime);
  }

  var css=document.createElement('style');
  css.textContent='.t24{font-variant-numeric:tabular-nums}.t24-bad{border-color:#dc2626!important;background:rgba(220,38,38,.08)!important}'
    +'.t24-pair{display:flex;gap:6px;width:100%}.t24-pair input{min-width:0}'
    +'.t24-pk{position:absolute;z-index:1000;background:var(--bg2,#fff);color:var(--text,#18202e);border:1px solid var(--border,#d5d9e0);border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.28);padding:10px;width:284px;font-family:inherit}'
    +'.t24-h{font-size:10px;text-transform:uppercase;letter-spacing:.06em;opacity:.6;margin:2px 2px 4px}'
    +'.t24-g{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;margin-bottom:8px}'
    +'.t24-pk button{padding:8px 0;border:1px solid var(--border,#d5d9e0);background:var(--bg3,#f1f3f6);color:inherit;border-radius:7px;font-size:14px;font-family:inherit;cursor:pointer;font-variant-numeric:tabular-nums;width:auto;min-height:0}'
    +'.t24-pk button:hover{border-color:var(--accent,#e4003a)}'
    +'.t24-pk button.on{background:var(--accent,#e4003a);border-color:var(--accent,#e4003a);color:#fff;font-weight:700}'
    +'.t24-f{display:grid;grid-template-columns:1fr 1fr .8fr 1.1fr;gap:4px}.t24-f button{font-size:12px;padding:8px 2px}'
    +'.t24-f button.t24-ok{background:var(--text,#18202e);color:var(--bg2,#fff);border-color:var(--text,#18202e);font-weight:700}'
    +'@media(max-width:600px){.t24-pk{position:fixed;left:8px;right:8px;bottom:8px;width:auto}.t24-pk button{padding:12px 0;font-size:16px}.t24-f button{font-size:13px}}'
    +'@media print{.t24-pk{display:none}}';
  document.head.appendChild(css);

  function start(){
    scan(document);
    new MutationObserver(function(muts){
      muts.forEach(function(m){
        m.addedNodes.forEach(function(n){
          if(n.nodeType!==1)return;
          if(n.matches&&n.matches('input[type="time"]'))makeTimeText(n);
          else if(n.matches&&n.matches('input[type="datetime-local"]'))makeDateTime(n);
          else scan(n);
        });
      });
    }).observe(document.body,{childList:true,subtree:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
