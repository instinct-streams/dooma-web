'use strict';
/* Dooma Web 1.0: offline learning app for kids 4-11. No network use except loading its own files. */
const VERSION='1.0.0';
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rnd=n=>Math.floor(Math.random()*n);
const pick=a=>a[rnd(a.length)];
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
const uniq=a=>[...new Set(a)];
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const GRADES=['Vorschule','Klasse 1','Klasse 2','Klasse 3','Klasse 4'];
const gradeFromAge=a=>a<=5?0:a>=9?4:a-5;
const AVATARS=['🦉','🦊','🐼','🦁','🐯','🐸','🐙','🦄','🐧','🐬','🦋','🐢'];
const PRAISE=['Richtig! 🎉','Super gemacht!','Toll! ⭐','Genau!','Prima! 👏','Stark!'];
const TRY=['Fast! Versuch es nochmal.','Schau noch einmal genau hin.','Nicht schlimm. Probier es nochmal!'];

/* ---------- storage ---------- */
const KEY='dooma.web.v1';
let mem=null;
function load(){
  try{const r=localStorage.getItem(KEY);if(r){const s=JSON.parse(r);if(s&&s.kids)return s;}}catch(e){}
  return mem||{ver:1,pin:null,pinOn:true,mute:false,kids:[],cur:null};
}
let S=load();
function save(){mem=S;try{localStorage.setItem(KEY,JSON.stringify(S));}catch(e){}}
const kid=()=>S.kids.find(k=>k.id===S.cur)||null;
function newKid(o){return Object.assign({id:'k'+Date.now()+rnd(999),name:'Kind',avatar:'🦉',age:7,grade:2,limS:45,limF:90,holiday:false,
  allowed:{de:1,ma:1,wi:1,en:1,sp:1,lo:1,st:1},stars:0,streak:0,lastDay:'',stickers:[],fav:[],log:[],used:{},extra:{},lvl:{},wrong:{},recent:[]},o||{});}
const kidKnows=(k,sec)=>k.allowed[sec]!==0&&k.allowed[sec]!==false;
function limitMin(k){const d=new Date().getDay();const free=k.holiday||d===0||d===6;return (free?k.limF:k.limS)+(k.extra[today()]||0);}
const usedSec=k=>k.used[today()]||0;
const leftSec=k=>Math.max(0,limitMin(k)*60-usedSec(k));

/* ---------- audio & speech ---------- */
let actx=null;
function beep(seq){if(S.mute)return;try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();if(actx.state==='suspended')actx.resume();let t=actx.currentTime;
  seq.forEach(([f,d])=>{const o=actx.createOscillator(),g=actx.createGain();o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.15,t+.02);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g);g.connect(actx.destination);o.start(t);o.stop(t+d+.02);t+=d*.9;});}catch(e){}}
const snd={ok:()=>beep([[660,.12],[880,.18]]),bad:()=>beep([[300,.2]]),win:()=>beep([[523,.12],[659,.12],[784,.12],[1046,.3]]),tick:()=>beep([[500,.05]])};
let voice=null;
function pickVoice(){const vs=speechSynthesis.getVoices();voice=vs.find(v=>/^de[-_]AT/i.test(v.lang))||vs.find(v=>/^de/i.test(v.lang))||null;}
if('speechSynthesis' in window){pickVoice();speechSynthesis.onvoiceschanged=pickVoice;}
function speak(t,slow){
  if(!('speechSynthesis' in window)){toast('Vorlesen ist auf diesem Gerät nicht verfügbar.');return false;}
  try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(String(t).replace(/___/g,'Lücke'));u.lang=voice?voice.lang:'de-DE';if(voice)u.voice=voice;u.rate=slow?.8:.9;speechSynthesis.speak(u);return true;}catch(e){return false;}
}
const stopSpeak=()=>{try{speechSynthesis.cancel();}catch(e){}};
let toastT=0;
function toast(m,ms){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),ms||2200);}

/* ---------- view plumbing ---------- */
let navStack=[];let kidMode=false;let curView=null;
const ACT={};
function render(html,cls){stopSpeak();$('#app').innerHTML=html;document.body.className=cls||'';window.scrollTo(0,0);}
function go(fn,push){if(push!==false&&curView)navStack.push(curView);curView=fn;fn();}
function back(){const f=navStack.pop();if(f){curView=f;f();}else home();}
document.addEventListener('click',e=>{const el=e.target.closest('[data-a]');if(!el)return;const a=el.dataset.a;if(ACT[a]){e.preventDefault();ACT[a](el.dataset.p,el);}});
document.addEventListener('keydown',e=>{if(pinCb&&/^[0-9]$/.test(e.key))pinKey(e.key);else if(pinCb&&e.key==='Backspace')pinKey('<');});

/* ---------- PIN ---------- */
let pinCb=null,pinBuf='',pinTitle='';
function askPin(title,cb,cancel){pinCb=cb;pinBuf='';pinTitle=title;showPin(cancel);}
function showPin(cancel){
  const ov=$('#overlay');ov.classList.add('show');
  ov.innerHTML=`<div class="qwrap center"><h1>${esc(pinTitle)}</h1><div class="pin">${[0,1,2,3].map(i=>`<i class="${i<pinBuf.length?'f':''}"></i>`).join('')}</div>
  <div class="keys">${[1,2,3,4,5,6,7,8,9].map(n=>`<button data-a="pk" data-p="${n}">${n}</button>`).join('')}<button data-a="pk" data-p="x" class="btn">✕</button><button data-a="pk" data-p="0">0</button><button data-a="pk" data-p="<">⌫</button></div></div>`;
  ov.dataset.cancel=cancel?'1':'';
}
ACT.pk=(p)=>{if(p==='x'){closePin();pinCancelCb&&pinCancelCb();return;}pinKey(p);};
let pinCancelCb=null;
function closePin(){pinCb=null;pinBuf='';const ov=$('#overlay');ov.classList.remove('show');ov.innerHTML='';}
function pinKey(k){
  if(!pinCb)return;
  if(k==='<')pinBuf=pinBuf.slice(0,-1);else if(pinBuf.length<4)pinBuf+=k;
  showPin();
  if(pinBuf.length===4){const cb=pinCb,v=pinBuf;pinBuf='';setTimeout(()=>{const r=cb(v);if(r===false){snd.bad();pinBuf='';showPin();const p=$('#overlay .pin');p&&p.classList.add('shake');}else closePin();},120);}
}
let pinFails=0,pinLockUntil=0;
function checkParentPin(then,cancel){
  if(!S.pin||!S.pinOn){then();return;}
  pinCancelCb=cancel||null;
  askPin('PIN für Eltern',v=>{
    if(Date.now()<pinLockUntil){toast('Bitte kurz warten.');return false;}
    if(v===S.pin){pinFails=0;setTimeout(then,10);return true;}
    if(++pinFails>=5){pinLockUntil=Date.now()+60000;pinFails=0;toast('Falsche PIN. Bitte eine Minute warten.',3000);}else toast('Falsche PIN');
    return false;},true);
}

/* ---------- data ---------- */
let D={};let ACTS=[];
async function loadData(){
  const names=['lists','content_de','content_en','content_ma','content_su','content_vs','v2_facts','v2_stories'];
  const r=await Promise.all(names.map(n=>fetch(n+'.json').then(x=>x.json())));
  names.forEach((n,i)=>D[n]=r[i]);
}

/* ---------- time tracking ---------- */
let lastTick=Date.now(),warned={};
setInterval(()=>{
  const now=Date.now();const dt=Math.min(5,(now-lastTick)/1000);lastTick=now;
  const k=kid();if(!k||!kidMode||document.visibilityState!=='visible'||locked)return;
  const day=today();k.used[day]=(k.used[day]||0)+dt;
  const left=leftSec(k);
  [[600,'Noch 10 Minuten.'],[300,'Noch 5 Minuten. Mach in Ruhe fertig.'],[60,'Noch 1 Minute.']].forEach(([s,m])=>{if(left<=s&&!warned[day+k.id+s]){warned[day+k.id+s]=1;toast(m,3500);}});
  if(Math.floor(k.used[day])%10===0)save();
  if(left<=0)lockScreen();
  const c=$('#timechip');if(c)c.textContent='Heute noch '+Math.ceil(left/60)+' Min.';
},1000);
document.addEventListener('visibilitychange',()=>{lastTick=Date.now();if(document.visibilityState==='hidden')save();});
let locked=false;
function lockScreen(){
  const k=kid();if(!k)return;locked=true;stopSpeak();save();
  const ov=$('#overlay');ov.classList.add('show');
  ov.innerHTML=`<div class="qwrap center" style="padding-top:12vh"><div class="pop">🌙</div><h1>Für heute ist Schluss.</h1><p>Bis morgen, ${esc(k.name)}!</p><p class="mut">Deine Lernzeit ist heute vorbei.</p>
  <p class="mt"><button class="btn" data-a="extend">Eltern: Mehr Zeit</button></p><p><button class="btn sm" data-a="switchKid">Anderes Kind</button></p></div>`;
}
ACT.extend=()=>{checkParentPin(()=>{const ov=$('#overlay');ov.classList.add('show');ov.innerHTML=`<div class="qwrap center" style="padding-top:10vh"><h1>Mehr Zeit für heute</h1><p class="mut">Gilt nur heute.</p>
  <p><button class="btn pri" data-a="more" data-p="10">+10 Min.</button> <button class="btn pri" data-a="more" data-p="15">+15 Min.</button> <button class="btn pri" data-a="more" data-p="30">+30 Min.</button></p><p><button class="btn" data-a="closeLock">Abbrechen</button></p></div>`;},()=>lockScreen());};
ACT.more=(p)=>{const k=kid();k.extra[today()]=(k.extra[today()]||0)+Number(p);save();locked=false;closeOverlay();home();toast('+'+p+' Minuten');};
ACT.closeLock=()=>lockScreen();
function closeOverlay(){const ov=$('#overlay');ov.classList.remove('show');ov.innerHTML='';}

/* ---------- start / profiles ---------- */
const isStandalone=()=>window.navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function start(){
  kidMode=false;locked=false;closeOverlay();
  if(!S.pin){welcome();return;}
  go(profileSelect,false);navStack=[];
}
function welcome(){
  const hint=(!isStandalone()&&isIOS())?`<div class="ins"><b>Wichtig für iPhone und iPad:</b> Tippe unten in Safari auf <b>Teilen</b> und dann auf <b>Zum Home-Bildschirm</b>. Öffne Dooma danach vom Home-Bildschirm und richte erst dort alles ein. Das Home-Bildschirm-Symbol hat einen eigenen Speicher, getrennt von Safari.</div>`:'';
  render(`<div class="qwrap center"><img src="icon-192.png" width="120" height="120" style="border-radius:28px" alt=""><h1>Willkommen bei Dooma</h1><p class="mut">Lernen und Denken für Kinder von 4 bis 11 Jahren. Ohne Werbung, ohne Internet, alles auf diesem Gerät.</p>${hint}
  <p><button class="btn pri" data-a="setPin">Eltern: PIN festlegen</button></p></div>`);
}
ACT.setPin=()=>{pinCancelCb=null;askPin('Neue PIN (4 Ziffern)',v1=>{setTimeout(()=>{askPin('PIN wiederholen',v2=>{if(v1!==v2){toast('Die PINs sind verschieden.');setTimeout(ACT.setPin,50);return true;}S.pin=v1;S.pinOn=true;save();setTimeout(()=>{go(()=>kidForm(null,true),false);},50);return true;},true);},30);return true;},true);};
function profileSelect(){
  kidMode=false;S.cur=null;
  const ks=S.kids;
  render(`<div class="center"><img src="icon-192.png" width="84" height="84" style="border-radius:20px" alt=""><h1>Wer spielt heute?</h1></div>
  <div class="grid" style="max-width:640px;margin:10px auto">${ks.map(k=>`<button class="tile" style="background:#3A4190" data-a="pickKid" data-p="${k.id}"><span class="ic" style="background:var(--gold)">${k.avatar}</span>${esc(k.name)}<span class="sub">${GRADES[k.grade]}</span></button>`).join('')}</div>
  <p class="center mt"><button class="btn" data-a="parent">Eltern</button></p><p class="center mut" style="font-size:.6em">Dooma Web ${VERSION}</p>`);
}
ACT.pickKid=(id)=>{S.cur=id;const k=kid();save();if(leftSec(k)<=0){kidMode=true;home();lockScreen();return;}kidMode=true;locked=false;lastTick=Date.now();navStack=[];go(home,false);};
ACT.switchKid=()=>{locked=false;closeOverlay();stopSpeak();save();navStack=[];go(profileSelect,false);};
ACT.parent=()=>{checkParentPin(()=>{kidMode=false;navStack=[];go(parentHome,false);});};

/* ---------- home ---------- */
const SECS=[
 {id:'st',t:'Geschichten',ic:'📖',c:'#FF6B6B',sub:'Lesen und Zuhören'},
 {id:'de',t:'Deutsch lernen',ic:'🔤',c:'#2ECC71',sub:'Buchstaben, Wörter, Sätze'},
 {id:'ma',t:'Mathematik',ic:'➕',c:'#3498DB',sub:'Rechnen und Uhr'},
 {id:'wi',t:'Wissen',ic:'🌍',c:'#1ABC9C',sub:'Tiere, Natur, Österreich'},
 {id:'en',t:'Englisch',ic:'🇬🇧',c:'#FF9F43',sub:'Erste Wörter'},
 {id:'sp',t:'Spiele',ic:'🎮',c:'#9B59B6',sub:'Gedächtnis und mehr'},
 {id:'lo',t:'Denken & Logik',ic:'🧩',c:'#E6A800',sub:'Muster und Rätsel'},
 {id:'fav',t:'Meine Favoriten',ic:'⭐',c:'#F368A8',sub:'Und dein Album'}
];
function actsFor(sec,k){return ACTS.filter(a=>a.sec===sec&&k.grade>=a.lo&&k.grade<=a.hi);}
function home(){
  const k=kid();if(!k){start();return;}
  kidMode=true;curView=home;
  const rec=k.recent[0];const ra=rec&&ACTS.find(a=>a.id===rec);
  render(`<div class="top"><span class="av">${k.avatar}</span><div class="grow"><div class="t1">Hallo, ${esc(k.name)}!</div><div class="t2" id="timechip">Heute noch ${Math.ceil(leftSec(k)/60)} Min.</div></div><button class="chip" data-a="parent">Eltern</button></div>
  <div class="row" style="margin:-4px 0 12px"><span class="chip gold">⭐ ${k.stars}</span><span class="chip">🔥 ${k.streak} ${k.streak===1?'Tag':'Tage'}</span></div>
  ${ra?`<button class="banner" data-a="open" data-p="${ra.id}"><span style="font-size:36px">${ra.ic}</span><span><div class="s">Weiter ansehen</div><div class="m">${esc(ra.t)}</div></span></button>`:''}
  <div class="grid">${SECS.filter(s=>s.id==='fav'||(kidKnows(k,s.id)&&actsFor(s.id,k).length)).map(s=>`<button class="tile" style="background:${s.c}" data-a="sec" data-p="${s.id}"><span class="ic">${s.ic}</span>${s.t}<span class="sub">${s.sub}</span></button>`).join('')}</div>
  <p class="center mt"><button class="btn sm" data-a="switchKid">Anderes Kind</button></p>`);
}
function secScreen(id){
  const k=kid();const s=SECS.find(x=>x.id===id);
  const list=id==='fav'?favScreenList(k):actsFor(id,k);
  const extra=id==='fav'?albumHtml(k):'';
  render(`<div class="top"><button class="back" data-a="back">←</button><div class="grow"><div class="t1">${s.ic} ${s.t}</div></div><span class="chip gold">⭐ ${k.stars}</span></div>
  ${list.length?list.map(a=>actCard(a,k)).join(''):(id==='fav'?'<p class="mut center">Tippe bei einer Aktivität auf das Herz ♡, dann erscheint sie hier.</p>':'')}${extra}`);
}
function favScreenList(k){return k.fav.map(f=>ACTS.find(a=>a.id===f)).filter(Boolean);}
function actCard(a,k){const l=(k.lvl[a.id]||1);const fav=k.fav.includes(a.id);
  return `<div class="card" style="padding:0"><button class="card" style="margin:0;flex:1" data-a="open" data-p="${a.id}"><span class="ic">${a.ic}</span><span class="tx"><div class="tt">${esc(a.t)}</div><div class="ss">${esc(a.sub)}</div>${a.q?`<div class="dots">${'●'.repeat(l)}${'○'.repeat(3-l)}</div>`:''}</span></button><button class="heart" aria-label="Favorit" data-a="fav" data-p="${a.id}">${fav?'❤️':'🤍'}</button></div>`;}
function albumHtml(k){const all=D.lists.STICKERS.concat(D.lists.RARE);
  return `<h2 class="mt">Mein Sammelalbum (${k.stickers.length} von ${all.length})</h2><div class="panel center">${all.map(s=>`<span class="sticker ${k.stickers.includes(s)?'':'off'}">${s}</span>`).join('')}</div>`;}
ACT.back=()=>back();
ACT.sec=(id)=>go(()=>secScreen(id));
ACT.fav=(id)=>{const k=kid();const i=k.fav.indexOf(id);if(i>=0)k.fav.splice(i,1);else k.fav.push(id);save();curView();};
ACT.open=(id)=>{const a=ACTS.find(x=>x.id===id);if(!a)return;curAct=id;_t0=Date.now();const k=kid();k.recent=[id].concat(k.recent.filter(x=>x!==id)).slice(0,3);save();go(()=>a.run?a.run(a):startQuiz(a));};

/* ---------- quiz engine ---------- */
let Q=null;let _t0=Date.now();
function mkItem(q,correct,wrongs,o){o=o||{};const opts=shuffle([correct].concat(wrongs.slice(0,o.max||2)));return Object.assign({q,opts,ans:opts.indexOf(correct),id:null},o);}
function startQuiz(a){
  const k=kid();const lvl=k.lvl[a.id]||1;
  let items=a.gen(k,lvl,10).filter(Boolean);
  if(!items.length){toast('Hier gibt es noch keine Aufgaben.');back();return;}
  Q={a,items,i:0,first:0,tries:0,hintShown:false,t0:Date.now()};
  showQ();
}
function showQ(){
  const k=kid(),it=Q.items[Q.i];Q.tries=0;Q.done=false;
  const pct=Math.round(Q.i/Q.items.length*100);
  render(`<div class="top"><button class="back" data-a="quitQ">←</button><div class="grow"><div class="t1">${Q.a.ic} ${esc(Q.a.t)}</div><div class="t2">Frage ${Q.i+1} von ${Q.items.length}</div></div><button class="chip" data-a="say">🔊</button></div>
  <div class="qwrap"><div class="prog"><i style="width:${pct}%"></i></div><div class="qbox">
  ${it.vis?`<div class="vis ${it.fact?'fact':''}">${it.fact?esc(it.vis):it.vis}</div>`:''}
  <div class="q ${it.q.length<22?'big':''}">${esc(it.q)}</div>
  <div class="opts n${it.opts.length}">${it.opts.map((o,i)=>`<button class="opt" data-a="ans" data-p="${i}">${esc(o)}</button>`).join('')}</div>
  <div id="fb"></div>
  ${(it.hint||it.expl)?`<p class="mt"><button class="btn sm" data-a="hint">💡 Tipp anzeigen</button></p>`:''}</div></div>`);
  if(k.grade===0&&!S.mute)setTimeout(()=>ACT.say(),200);
}
ACT.say=()=>{if(!Q)return;const it=Q.items[Q.i];speak((it.fact?it.vis+' ':'')+(it.speak||it.q)+' '+(Q.a.sayOpts?it.opts.join(', '):''));};
ACT.hint=()=>{const it=Q.items[Q.i];$('#fb').innerHTML=`<div class="hint">💡 ${esc(it.hint||it.expl)}</div>`;};
ACT.quitQ=()=>{Q=null;back();};
ACT.ans=(p,el)=>{
  if(Q.done)return;const it=Q.items[Q.i],k=kid();const i=Number(p);
  if(i===it.ans){
    Q.done=true;snd.ok();el.classList.add('ok');document.querySelectorAll('.opt').forEach(b=>b.disabled=true);
    const first=Q.tries===0;if(first){Q.first++;}
    if(it.id){const w=(k.wrong[Q.a.id]=k.wrong[Q.a.id]||[]);const ix=w.indexOf(it.id);if(first&&ix>=0)w.splice(ix,1);if(!first&&ix<0)w.push(it.id);if(w.length>30)w.shift();}
    const fb=$('#fb');fb.innerHTML=`<div class="hint good">${pick(PRAISE)}${it.expl?'<br><span style="font-weight:500">'+esc(it.expl)+'</span>':''}</div>${it.expl?'<p class="mt"><button class="btn pri" data-a="nextQ">Weiter</button></p>':''}`;
    if(!it.expl)setTimeout(()=>ACT.nextQ(),900);
  }else{
    Q.tries++;snd.bad();el.classList.add('bad');el.disabled=true;
    $('#fb').innerHTML=`<div class="hint">${pick(TRY)}</div>`;
    if(Q.tries===1&&it.id){const w=(k.wrong[Q.a.id]=k.wrong[Q.a.id]||[]);if(!w.includes(it.id))w.push(it.id);}
    if(Q.tries===2&&(it.hint||it.expl))ACT.hint();
  }
};
ACT.nextQ=()=>{if(!Q)return;Q.i++;if(Q.i>=Q.items.length)endQuiz();else showQ();};
function award(k,stars){
  let got=null;
  if(stars>=2){const pool=D.lists.STICKERS.filter(s=>!k.stickers.includes(s));const rare=D.lists.RARE.filter(s=>!k.stickers.includes(s));
    if(stars===3&&rare.length&&Math.random()<.3)got=pick(rare);else if(pool.length)got=pick(pool);else if(rare.length)got=pick(rare);
    if(got)k.stickers.push(got);}
  return got;
}
function touchStreak(k){const t=today();if(k.lastDay===t)return;const y=new Date();y.setDate(y.getDate()-1);const ys=y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0');k.streak=(k.lastDay===ys)?k.streak+1:1;k.lastDay=t;}
function finish(a,right,total,stars,extra){
  const k=kid();k.stars+=stars;touchStreak(k);
  k.log.push({t:Date.now(),id:a.id,sec:a.sec,r:right,n:total,s:Math.round((Date.now()-_t0)/1000)});if(k.log.length>400)k.log.splice(0,k.log.length-400);
  if(a.q){const l=k.lvl[a.id]||1;if(right>=8&&l<3)k.lvl[a.id]=l+1;else if(right<=4&&l>1)k.lvl[a.id]=l-1;}
  const st=award(k,stars);save();return st;
}
function starsFor(r,n){const p=r/n;return p>=.9?3:p>=.7?2:p>=.4?1:0;}
function endQuiz(){
  const a=Q.a,n=Q.items.length,r=Q.first;const stars=starsFor(r,n);const st=finish(a,r,n,stars);
  snd.win();const msg=stars===3?'Fantastisch!':stars===2?'Sehr gut!':stars===1?'Gut gemacht!':'Du übst fleißig. Das wird immer besser!';
  render(`<div class="qwrap center" style="padding-top:6vh"><div class="stars">${'⭐'.repeat(stars)}${'☆'.repeat(3-stars)}</div><h1>${msg}</h1><p>Du hast ${r} von ${n} geschafft!</p>
  ${st?`<p class="mut">Neuer Sticker:</p><div class="pop">${st}</div>`:''}
  <p class="mt"><button class="btn pri" data-a="again">Nochmal</button> <button class="btn" data-a="back">Weiter</button> <button class="btn" data-a="menu">Zum Menü</button></p></div>`);
  Q=null;
}
let curAct=null;
ACT.again=()=>{const a=ACTS.find(x=>x.id===curAct);if(a)startQuiz(a);};
ACT.menu=()=>{navStack=[];go(home,false);};

/* ---------- generators ---------- */
function packGen(file,key){return (k,lvl,n)=>{
  const all=D['content_'+file][key].tasks.map((t,i)=>({t,i,id:key+'#'+i}));const g=k.grade;const maxD=lvl<=1?1:lvl<=2?2:3;
  let pool=all.filter(o=>o.t[0]<=g&&o.t[3]<=maxD&&o.t[0]>=g-1);
  if(pool.length<n)pool=all.filter(o=>o.t[0]<=g&&o.t[3]<=maxD+1);
  if(pool.length<n)pool=all.filter(o=>o.t[0]<=g);
  if(pool.length<3)pool=all;
  const wr=(k.wrong[key]||[]);const wrongFirst=shuffle(pool.filter(o=>wr.includes(o.id))).slice(0,3);
  const rest=shuffle(pool.filter(o=>!wrongFirst.includes(o)));
  return shuffle(wrongFirst.concat(rest).slice(0,n)).map(o=>{const t=o.t;return mkItem(t[4],t[5],[t[6],t[7]],{expl:t[8],vis:t[9],hint:t[10],id:o.id,sayOpts:g===0});});
};}
function dist(ans,cands,min){const s=uniq(cands.filter(x=>x!==ans&&x>=(min||0)));while(s.length<2){const x=ans+1+s.length+rnd(3);if(x!==ans&&!s.includes(x))s.push(x);}return shuffle(s).slice(0,2);}
function mathItem(k,lvl,mode){
  const g=Math.max(1,k.grade);let a,b,ans,txt,op;
  const kind=mode||(g===1?'pm':g===2?pick(['pm','pm','mul']):g===3?pick(['mul','div','pm','pm']):pick(['mul','div','pm','br','mul']));
  if(kind==='pm'){
    const max=g===1?(lvl<=1?10:20):g===2?100:g===3?1000:10000;
    op=rnd(2)?'+':'−';
    if(g===2){a=10+rnd(80);b=1+rnd(lvl<=1?9:50);if(lvl<=1){if(op==='+')b=Math.min(b,9-a%10);else b=Math.min(b,a%10);b=Math.max(b,1);}}
    else if(g===3){a=100+rnd(800);b=10+rnd(lvl<=1?80:300);}else if(g===4){a=1000+rnd(8000);b=100+rnd(lvl<=1?900:3000);}
    else{a=2+rnd(max-2);b=1+rnd(Math.max(1,max-a));}
    if(op==='+'){if(a+b>max)b=Math.max(1,max-a);ans=a+b;}else{if(b>=a)[a,b]=[b,a];if(a===b)a++;ans=a-b;}
    txt=a+' '+op+' '+b+' = ?';
    return mkItem(txt,String(ans),dist(ans,[ans+1,ans-1,ans+10,ans-10,ans+2,ans-2,op==='+'?a-b:a+b]).map(String),{speak:txt.replace('−','minus').replace('+','plus').replace('= ?','gleich?')});
  }
  if(kind==='mul'){
    const tabs=g<=2?[2,5,10].concat(lvl>=2?[3,4]:[]):g===3?[2,3,4,5,6,7,8,9,10]:[3,4,6,7,8,9,11,12];
    a=pick(tabs);b=1+rnd(g<=2?10:lvl>=3?12:10);if(g===4&&lvl>=3&&rnd(2)){a=12+rnd(18);b=2+rnd(8);}
    ans=a*b;txt=a+' × '+b+' = ?';
    return mkItem(txt,String(ans),dist(ans,[ans+a,ans-a,ans+b,ans-b,ans+10,ans-10]).map(String),{speak:a+' mal '+b+' gleich?'});
  }
  if(kind==='div'){
    b=pick(g===3?[2,3,4,5,10]:[2,3,4,5,6,7,8,9,10,12]);const c=1+rnd(g===3?10:12);a=b*c;ans=c;txt=a+' ÷ '+b+' = ?';
    return mkItem(txt,String(ans),dist(ans,[ans+1,ans-1,ans+2,b,ans*2],1).map(String),{speak:a+' geteilt durch '+b+' gleich?'});
  }
  // brackets (grade 4)
  a=2+rnd(8);b=2+rnd(8);const c=2+rnd(5);ans=(a+b)*c;txt='('+a+' + '+b+') × '+c+' = ?';
  return mkItem(txt,String(ans),dist(ans,[a+b*c,ans+c,ans-c,a+b+c]).map(String),{hint:'Zuerst rechnest du die Klammer aus.',speak:txt});
}
function countItem(){const e=pick(['🍎','⭐','🐟','🎈','🐞','🌸']);const n=1+rnd(10);return mkItem('Wie viele siehst du?',String(n),dist(n,[n+1,n-1,n+2],1).map(String),{vis:e.repeat(n),sayOpts:true});}
function nextItem(){const n=1+rnd(8);const before=rnd(2);return mkItem(before?'Welche Zahl kommt vor '+(n+1)+'?':'Welche Zahl kommt nach '+n+'?',String(before?n:n+1),dist(before?n:n+1,[n-1,n+2,n+3,n+1],0).map(String),{sayOpts:true});}
function wordProblem(k){
  const N=k.name,g=k.grade;const kind=g<=2?pick(['p','m']):pick(['p','m','x','d']);let a,b,ans,q;
  if(kind==='p'){a=5+rnd(g<=2?30:200);b=3+rnd(g<=2?20:150);ans=a+b;q=`${N} sammelt ${a} Muscheln. Am nächsten Tag findet ${N} noch ${b}. Wie viele Muscheln sind es zusammen?`;}
  else if(kind==='m'){a=20+rnd(g<=2?70:400);b=3+rnd(a-10>15?15:a-5);ans=a-b;q=`${N} hat ${a} Sticker und verschenkt ${b}. Wie viele Sticker bleiben?`;}
  else if(kind==='x'){a=3+rnd(8);b=2+rnd(8);ans=a*b;q=`In einer Schachtel sind ${a} Kekse. ${N} hat ${b} Schachteln. Wie viele Kekse sind das?`;}
  else{b=2+rnd(8);const c=2+rnd(9);a=b*c;ans=c;q=`${a} Bonbons werden gerecht an ${b} Kinder verteilt. Wie viele Bonbons bekommt jedes Kind?`;}
  return mkItem(q,String(ans),dist(ans,[ans+1,ans-1,ans+10,ans-10,ans+2]).map(String),{hint:'Lies die Aufgabe langsam. Was musst du rechnen?'});
}
function clockSvg(h,m){
  let s='<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92" fill="#fff" stroke="#FFC93C" stroke-width="8"/>';
  for(let i=1;i<=12;i++){const a=i*Math.PI/6;s+=`<text x="${100+72*Math.sin(a)}" y="${100-72*Math.cos(a)+7}" font-size="20" font-weight="800" text-anchor="middle" fill="#12163A">${i}</text>`;}
  const ma=m*Math.PI/30,ha=((h%12)+m/60)*Math.PI/6;
  s+=`<line x1="100" y1="100" x2="${100+48*Math.sin(ha)}" y2="${100-48*Math.cos(ha)}" stroke="#12163A" stroke-width="9" stroke-linecap="round"/><line x1="100" y1="100" x2="${100+70*Math.sin(ma)}" y2="${100-70*Math.cos(ma)}" stroke="#E8575F" stroke-width="5" stroke-linecap="round"/><circle cx="100" cy="100" r="7" fill="#12163A"/></svg>`;return s;}
function clockItem(k,lvl){
  const g=k.grade;const h=1+rnd(12);const m=g<=1?0:g===2?pick([0,30]):pick([0,15,30,45,5,10,20,25,35,40,50,55].slice(0,lvl<=1?4:12));
  const f=(h,m)=>h+':'+String(m).padStart(2,'0')+' Uhr';const ans=f(h,m);const w=new Set();
  while(w.size<2){const hh=rnd(3)?h:1+rnd(12);const mm=g<=1?0:pick([0,15,30,45]);const v=f(hh,mm);if(v!==ans)w.add(v);}
  return mkItem('Wie spät ist es?',ans,[...w],{vis:clockSvg(h,m),hint:'Der kurze Zeiger zeigt die Stunde. Der lange Zeiger zeigt die Minuten.'});
}
function letterItem(k,lvl){
  const W=D.lists.WORDS.filter(w=>Number(w[3])<=Math.min(3,lvl+(k.grade>=2?1:0)));const w=pick(W);const word=w[2];
  const idx=1+rnd(word.length-1);const L=word[idx];const alpha='abcdefghijklmnoprstuwzäöü'.split('');
  const wr=shuffle(alpha.filter(c=>c!==L.toLowerCase())).slice(0,2);const isUp=L===L.toUpperCase();
  const shown=word.slice(0,idx)+'_'+word.slice(idx+1);
  return mkItem('Welcher Buchstabe fehlt?',L,wr.map(c=>isUp?c.toUpperCase():c),{vis:w[0]+'<br><span style="font-size:.6em;letter-spacing:6px;font-weight:800">'+esc(shown)+'</span>',speak:'Welcher Buchstabe fehlt im Wort '+word+'?',sayOpts:true});
}
function articleItem(k,lvl){const W=D.lists.WORDS.filter(w=>Number(w[3])<=lvl+(k.grade>=3?1:0));const w=pick(W);
  const o=['der','die','das'];return mkItem('Welcher Artikel passt: ___ '+w[2]+'?',w[1],o.filter(x=>x!==w[1]),{vis:w[0],speak:'Welcher Artikel passt zu '+w[2]+'?',hint:'Probiere es laut: der, die oder das '+w[2]+'?',max:2});}
function rhymeItem(){const R=D.lists.RHYMES;const r=pick(R);const flip=rnd(2);const a=r[flip],b=r[1-flip];const others=shuffle(R.filter(x=>x!==r)).slice(0,2).map(x=>x[rnd(2)]);
  return mkItem('Was reimt sich auf '+a+'?',b,others,{hint:a+' und '+b+' klingen am Ende gleich.',sayOpts:true});}
function gapItem(){const g=pick(D.lists.GAPS);return mkItem(g[0],g[1],[g[2],g[3]],{hint:'Lies den Satz laut mit jeder Möglichkeit.'});}
function spellItem(){const s=pick(D.lists.SPELL);return mkItem('Wie schreibt man das Wort richtig?',s[0],[s[1]],{max:1,hint:'Sprich das Wort langsam. Welche Schreibweise sieht richtig aus?'});}
function patternItem(k,lvl){
  const pool=shuffle(['🔴','🟦','🟢','⭐','🍎','🐟','🔺','🌙']);const len=k.grade<=1?2:lvl<=1?2:3;const unit=pool.slice(0,len);
  const reps=len===2?4:3;let seq=[];for(let i=0;i<reps*len;i++)seq.push(unit[i%len]);
  const ansIdx=seq.length%len;const ans=unit[ansIdx];const wr=pool.filter(x=>x!==ans).slice(0,2);
  return mkItem('Was kommt als Nächstes?',ans,wr,{vis:seq.join(' ')+' ❓',hint:'Das Muster wiederholt sich. Suche den Anfang.'});
}
function oddItem(k){
  if(k.grade>=2&&rnd(3)===0){const ev=shuffle([2,4,6,8,10,12,14,16,18,20,22,24]).slice(0,3);const od=1+2*rnd(12);const all=shuffle(ev.concat([od]).map(String));
    return {q:'Welche Zahl ist ungerade?',opts:all,ans:all.indexOf(String(od)),hint:'Gerade Zahlen kann man in zwei gleiche Teile teilen.'};}
  const G=D.lists.GROUPS;const A=pick(G);let B=pick(G);while(B===A)B=pick(G);
  const a3=shuffle(A.slice(1)).slice(0,3),b1=pick(B.slice(1));const opts=shuffle(a3.concat([b1]));
  return {q:'Was passt nicht dazu?',opts,ans:opts.indexOf(b1),hint:'Drei gehören zur Gruppe "'+A[0]+'". Eins nicht.',max:3};
}
function seqItem(k,lvl){
  const g=Math.max(1,k.grade);let s,d,type=pick(g<=1?['add']:g===2?['add','add','sub']:['add','sub','dbl','grow']);let seq=[];
  if(type==='add'){d=pick(g<=1?[1,2,3]:g===2?[2,5,10]:[3,4,6,7,25]);s=rnd(10)+(g>=3?rnd(40):0);for(let i=0;i<6;i++)seq.push(s+d*i);}
  else if(type==='sub'){d=pick(g<=2?[2,5,10]:[3,4,6,9]);s=d*(6+rnd(6));for(let i=0;i<6;i++)seq.push(s-d*i);}
  else if(type==='dbl'){s=1+rnd(4);for(let i=0;i<6;i++)seq.push(s*Math.pow(2,i));}
  else{s=rnd(6);let add=1;for(let i=0;i<6;i++){seq.push(s);s+=add;add++;}}
  const ans=seq[5];const shown=seq.slice(0,5).join(', ')+', ?';
  return mkItem('Welche Zahl kommt als Nächstes?',String(ans),dist(ans,[ans+1,ans-1,ans+2,ans-2,ans+10]).map(String),{vis:'<span style="font-size:.55em;font-weight:800">'+shown+'</span>',hint:type==='dbl'?'Jede Zahl ist das Doppelte der Zahl davor.':type==='grow'?'Schau, wie groß der Abstand wird.':'Schau auf den Abstand zwischen den Zahlen.'});
}
function factItems(k,n){
  const F=D.v2_facts.map((f,i)=>({f,i}));const pool=F.filter(o=>k.grade>=2||o.f[0]===0||k.grade>=1&&o.f[0]<=1);
  return shuffle(pool.length>=n?pool:F).slice(0,n).map(o=>mkItem(o.f[2],o.f[3],[o.f[4],o.f[5]],{vis:o.f[1],fact:true,speak:o.f[2],id:'fact#'+o.i}));
}
const gen=fn=>(k,lvl,n)=>Array.from({length:n},()=>fn(k,lvl));
const genU=fn=>(k,lvl,n)=>{const seen=new Set(),out=[];let t=0;while(out.length<n&&t++<200){const it=fn(k,lvl);const key=it.q+'|'+(it.vis||'')+'|'+it.opts.slice().sort().join(',');if(!seen.has(key)){seen.add(key);const o=it;if(o.ans===undefined)o.ans=0;out.push(o);}}return out;};

/* ---------- activity registry ---------- */
function buildActs(){
  const A=[];const add=(id,sec,t,sub,ic,lo,hi,g,o)=>A.push(Object.assign({id,sec,t,sub,ic,lo,hi,gen:g,q:true},o||{}));
  add('vs_buch','de','Buchstaben und Laute','Hören und Reimen','🔊',0,0,packGen('vs','vs_buchstaben'));
  add('letters','de','Buchstaben-Detektiv','Welcher Buchstabe fehlt?','🔎',0,2,genU(letterItem));
  add('rhyme','de','Reime finden','Was klingt gleich?','🎵',0,3,genU(rhymeItem));
  add('article','de','Wörter und Artikel','der, die oder das?','📚',1,4,genU(articleItem));
  add('gaps','de','Lückensätze','Das passende Wort','✏️',2,4,genU(gapItem));
  add('spell','de','Richtig geschrieben?','Rechtschreibung','✅',2,4,genU(spellItem));
  add('dg_wortart','de','Wortarten','Nomen, Verb, Adjektiv','🏷️',2,4,packGen('de','dg_wortart'));
  add('dg_schreib','de','Rechtschreibung 2','Schreibweisen','📝',2,4,packGen('de','dg_schreib'));
  add('dg_wortschatz','de','Wortschatz und Österreich','Wörter und Wendungen','🇦🇹',2,4,packGen('de','dg_wortschatz'));
  add('sentence','de','Sätze bauen','Wörter in die richtige Reihenfolge','🧱',1,4,null,{q:false,run:runSentence});
  add('vs_zahlen','ma','Zahlen und Mengen','Zählen und Rechnen','🔢',0,0,packGen('vs','vs_zahlen'));
  add('count','ma','Zählen bis 10','Wie viele sind es?','🍎',0,0,genU((k,l)=>rnd(3)?countItem():nextItem()));
  add('math','ma','Kopfrechnen','Plus, Minus und mehr','🧮',1,4,genU((k,l)=>mathItem(k,l)));
  add('times','ma','Einmaleins','Mal und geteilt','✖️',2,4,genU((k,l)=>mathItem(k,l,rnd(4)?'mul':'div')));
  add('words_math','ma','Textaufgaben','Rechnen mit Geschichten','📝',2,4,genU((k)=>wordProblem(k)));
  add('clock','ma','Uhr lesen','Wie spät ist es?','🕒',1,4,genU(clockItem));
  add('ma_groessen','ma','Größen und Maße','Geld, Länge, Gewicht, Zeit','📏',1,4,packGen('ma','ma_groessen'));
  add('ma_geo','ma','Geometrie und Brüche','Formen und Teile','🔺',1,4,packGen('ma','ma_geo'));
  add('vs_welt','wi','Welt entdecken','Farben, Formen, Tiere','🌈',0,0,packGen('vs','vs_welt'));
  add('facts','wi','Wissenskarten','Spannende Fakten','💡',0,4,(k,l,n)=>factItems(k,Math.min(6,n)));
  [['su_natur','Tiere und Pflanzen','🐾'],['su_koerper','Mensch und Gesundheit','🫀'],['su_wetter','Wetter und Jahreszeiten','⛅'],['su_wasser','Wasser und Energie','💧'],['su_oe','Orientierung und Österreich','🗺️'],['su_verkehr','Verkehr und Sicherheit','🚦'],['su_zeit','Zeit und Zusammenleben','⏳']]
    .forEach(([id,t,ic])=>add(id,'wi',t,'Sachunterricht',ic,1,4,packGen('su',id)));
  add('en_woerter','en','Englisch: Wörter und Sätze','Englisch, spielerisch','🇬🇧',1,4,packGen('en','en_woerter'));
  add('memory','sp','Gedächtnis','Finde die Paare','🃏',0,4,null,{q:false,run:runMemory});
  add('pattern','lo','Muster fortsetzen','Was kommt als Nächstes?','🔴',0,4,genU(patternItem));
  add('odd','lo','Was passt nicht?','Finde den Außenseiter','🕵️',0,4,genU(oddWrapper));
  add('numseq','lo','Zahlenreihen','Finde die Regel','🔗',1,4,genU(seqItem));
  add('sudoku','lo','Sudoku 4×4','Jedes Bild nur einmal','🔷',2,4,null,{q:false,run:runSudoku});
  add('adv1','st','Doo und der verlorene Schlüssel','Eine Geschichte zum Mitentscheiden','🗝️',0,4,null,{q:false,run:a=>runAdv(a,0)});
  add('adv2','st','Die Schatzinsel','Eine Geschichte zum Mitentscheiden','🏝️',1,4,null,{q:false,run:a=>runAdv(a,1)});
  add('adv3','st','Reise zum Mond','Eine Geschichte zum Mitentscheiden','🚀',1,4,null,{q:false,run:a=>runAdv(a,2)});
  add('serial','st','Das Geheimnis der Bibliothek','Fortsetzungsgeschichte in 5 Folgen','📚',2,4,null,{q:false,run:runSerial});
  add('bau','st','Geschichten-Baukasten','Baue deine eigene Geschichte','🧱',0,4,null,{q:false,run:runBau});
  add('night','st','Gute-Nacht-Geschichten','Zum Einschlafen','🌙',0,4,null,{q:false,run:runNight});
  ACTS=A;
}
function oddWrapper(k){const it=oddItem(k);return it;}

/* ---------- games ---------- */
function simpleEnd(a,right,total,stars,title){
  const st=finish(a,right,total,stars);snd.win();
  render(`<div class="qwrap center" style="padding-top:6vh"><div class="stars">${'⭐'.repeat(stars)}${'☆'.repeat(3-stars)}</div><h1>${title||'Geschafft!'}</h1>
  ${st?`<p class="mut">Neuer Sticker:</p><div class="pop">${st}</div>`:''}<p class="mt"><button class="btn pri" data-a="rerun">Nochmal</button> <button class="btn" data-a="back">Weiter</button> <button class="btn" data-a="menu">Zum Menü</button></p></div>`);
}
ACT.rerun=()=>{const a=ACTS.find(x=>x.id===curAct);_t0=Date.now();a.run(a);};
function gameTop(a,sub){const k=kid();return `<div class="top"><button class="back" data-a="back">←</button><div class="grow"><div class="t1">${a.ic} ${esc(a.t)}</div><div class="t2">${sub||''}</div></div></div>`;}

/* memory */
let M=null;
function runMemory(a){
  const k=kid();const pairs=[3,4,6,8,10][k.grade];const cols=pairs<=3?3:pairs===4?4:pairs===6?4:pairs===8?4:5;
  const em=shuffle(['🐶','🐱','🐸','🦊','🐼','🦁','🐙','🦋','🐢','🐬','🍎','🍌','🚀','🌈']).slice(0,pairs);
  M={a,cards:shuffle(em.concat(em)).map((e,i)=>({e,i,up:false,done:false})),open:[],moves:0,left:pairs,pairs,busy:false};
  drawMem(cols);
}
function drawMem(cols){
  cols=cols||(M.pairs<=3?3:M.pairs===10?5:4);
  render(gameTop(M.a,'Züge: '+M.moves)+`<div class="mem" style="grid-template-columns:repeat(${cols},1fr)">${M.cards.map(c=>`<button class="mc ${c.up?'up':''} ${c.done?'done':''}" data-a="flip" data-p="${c.i}" aria-label="Karte">${c.up||c.done?c.e:'❓'}</button>`).join('')}</div>`);
}
ACT.flip=(p)=>{
  if(!M||M.busy)return;const c=M.cards[Number(p)];if(c.up||c.done)return;c.up=true;M.open.push(c);snd.tick();
  if(M.open.length===2){M.moves++;M.busy=true;const [x,y]=M.open;
    if(x.e===y.e){setTimeout(()=>{x.done=y.done=true;x.up=y.up=false;M.open=[];M.busy=false;M.left--;snd.ok();if(M.left===0){const m=M.moves,p=M.pairs;const stars=m<=Math.ceil(p*1.6)?3:m<=p*2.6?2:1;const a=M.a;M=null;simpleEnd(a,p,p,stars,'Alle Paare gefunden!');}else drawMem();},500);}
    else setTimeout(()=>{x.up=y.up=false;M.open=[];M.busy=false;drawMem();},900);
  }
  drawMem();
};

/* sudoku 4x4 */
let SU=null;
function runSudoku(a){
  const k=kid();let base=[[1,2,3,4],[3,4,1,2],[2,3,4,1],[4,1,2,3]];
  const perm=shuffle([1,2,3,4]);base=base.map(r=>r.map(v=>perm[v-1]));
  if(rnd(2))base=[base[1],base[0],base[3],base[2]];if(rnd(2))base=base.map(r=>[r[1],r[0],r[3],r[2]]);
  const sol=base.flat();const holes=k.grade>=4?9:k.grade===3?7:6;const given=sol.map(v=>v);
  shuffle([...Array(16).keys()]).slice(0,holes).forEach(i=>given[i]=0);
  SU={a,sol,cur:given.slice(),fix:given.map(v=>v>0),sel:-1,errs:0,sym:shuffle(['🍎','🍌','🍇','🐟','🌙','⭐']).slice(0,4)};drawSu();
}
function suBad(i){const r=Math.floor(i/4),c=i%4,v=SU.cur[i];if(!v)return false;
  for(let j=0;j<16;j++){if(j===i||SU.cur[j]!==v)continue;const r2=Math.floor(j/4),c2=j%4;if(r2===r||c2===c||(Math.floor(r2/2)===Math.floor(r/2)&&Math.floor(c2/2)===Math.floor(c/2)))return true;}return false;}
function drawSu(){
  render(gameTop(SU.a,'Jede Zeile, Spalte und jedes 2×2-Feld: alle Bilder genau einmal')+`<div class="sud">${SU.cur.map((v,i)=>`<button class="sc ${SU.fix[i]?'fix':''} ${SU.sel===i?'sel':''} ${suBad(i)?'bad':''}" data-a="suc" data-p="${i}">${v?SU.sym[v-1]:''}</button>`).join('')}</div>
  <div class="pal">${SU.sym.map((s,i)=>`<button data-a="sup" data-p="${i+1}">${s}</button>`).join('')}<button data-a="sup" data-p="0">⌫</button></div>`);
}
ACT.suc=(p)=>{const i=Number(p);if(SU.fix[i])return;SU.sel=i;drawSu();};
ACT.sup=(p)=>{if(!SU||SU.sel<0)return;SU.cur[SU.sel]=Number(p);if(Number(p)&&SU.sol[SU.sel]!==Number(p)&&!SU.fix[SU.sel]){SU.errs++;snd.bad();}else if(p!=='0')snd.tick();
  if(SU.cur.every((v,i)=>v===SU.sol[i])){const a=SU.a,e=SU.errs;SU=null;simpleEnd(a,1,1,e<=1?3:e<=4?2:1,'Rätsel gelöst!');return;}drawSu();};

/* sentence builder */
let SB=null;
function runSentence(a){const L=shuffle(D.lists.SENTENCES.filter(s=>kid().grade>=3||s.split(' ').length<=6)).slice(0,5);SB={a,L,i:0,first:0,miss:0,built:[]};drawSb();}
function drawSb(){
  const s=SB.L[SB.i];const words=s.replace(/[.!?]$/,'').split(' ');SB.words=words;if(!SB.pool)SB.pool=shuffle(words.map((w,i)=>({w,i})));
  render(gameTop(SB.a,'Satz '+(SB.i+1)+' von '+SB.L.length)+`<div class="qwrap center"><p class="q">Tippe die Wörter in der richtigen Reihenfolge.</p><div class="built">${SB.built.length?esc(SB.built.map(o=>o.w).join(' ')):'&nbsp;'}</div>
  <div class="words">${SB.pool.filter(o=>!SB.built.includes(o)).map(o=>`<button data-a="sbw" data-p="${o.i}">${esc(o.w)}</button>`).join('')}</div><p><button class="btn sm" data-a="sbreset">Neu anfangen</button> <button class="chip" data-a="sbsay">🔊</button></p><div id="fb"></div></div>`);
}
ACT.sbsay=()=>speak(SB.L[SB.i]);
ACT.sbreset=()=>{SB.built=[];drawSb();};
ACT.sbw=(p)=>{const o=SB.pool.find(x=>x.i===Number(p));SB.built.push(o);const n=SB.built.length;
  if(SB.built.length===SB.words.length){const ok=SB.built.map(x=>x.w).join(' ')===SB.words.join(' ');
    if(ok){snd.ok();if(!SB.miss)SB.first++;speak(SB.L[SB.i]);SB.i++;SB.pool=null;SB.built=[];SB.miss=0;if(SB.i>=SB.L.length){const a=SB.a,f=SB.first,t=SB.L.length;SB=null;simpleEnd(a,f,t,starsFor(f,t),'Alle Sätze gebaut!');}else{toast('Richtig! 🎉');setTimeout(drawSb,700);}return;}
    SB.miss=1;snd.bad();SB.built=[];drawSb();$('#fb').innerHTML='<div class="hint">Fast! Versuch es nochmal.</div>';return;}
  drawSb();};

/* ---------- stories ---------- */
let TTS_ON=false;
function storyShell(a,title,body,extra,cls){
  render(`<div class="top"><button class="back" data-a="stopBack">←</button><div class="grow"><div class="t1">${a.ic} ${esc(title)}</div></div><button class="chip" data-a="storySay">🔊 Vorlesen</button></div><div class="qwrap">${body}${extra||''}</div>`,cls);
}
let storyText='';
ACT.storySay=()=>{if(!storyText)return;speak(storyText,document.body.classList.contains('night'));};
ACT.stopBack=()=>{stopSpeak();back();};
function storyDone(a){const k=kid();k.stars+=1;touchStreak(k);k.log.push({t:Date.now(),id:a.id,sec:'st',r:1,n:1,s:Math.round((Date.now()-_t0)/1000)});save();}
function runAdv(a,idx){const st=D.v2_stories.adv[idx];advNode(a,st,0,false);}
function advNode(a,st,n,gatePassed){
  const node=st.nodes[n];storyText=node.t;
  if(node.g&&!gatePassed){const k=kid();let it;
    if(node.g==='ma')it=mathItem(k,1);else if(node.g==='su'){it=packGen('su','su_natur')(k,1,1)[0];}else{it=k.grade>=2?(rnd(2)?gapItem():spellItem()):articleItem(k,1);}
    window._gate={a,st,n,it};
    storyShell(a,st.title,`<div class="story">${esc(node.t)}</div><div class="qbox"><p class="mut">Löse das Rätsel, um weiterzugehen!</p>${it.vis?`<div class="vis">${it.vis}</div>`:''}<div class="q">${esc(it.q)}</div><div class="opts n${it.opts.length}">${it.opts.map((o,i)=>`<button class="opt" data-a="gate" data-p="${i}">${esc(o)}</button>`).join('')}</div><div id="fb"></div></div>`);return;}
  if(node.end){storyShell(a,st.title,`<div class="story">${esc(node.t)}</div><div class="center"><div class="pop">🎉</div><p class="mt"><button class="btn pri" data-a="storyEnd">Fertig</button></p></div>`);window._endA=a;return;}
  storyShell(a,st.title,`<div class="story">${esc(node.t)}</div><div class="opts n${node.c.length}">${node.c.map(c=>`<button class="opt" data-a="advGo" data-p="${c[1]}">${esc(c[0])}</button>`).join('')}</div>`);
  window._adv={a,st};
  if(kid().grade===0)speak(node.t);
}
ACT.gate=(p,el)=>{const g=window._gate;if(Number(p)===g.it.ans){snd.ok();advNode(g.a,g.st,g.n,true);}else{snd.bad();el.classList.add('bad');el.disabled=true;$('#fb').innerHTML='<div class="hint">Fast! Versuch es nochmal.</div>';}};
ACT.advGo=(p)=>{const v=window._adv;advNode(v.a,v.st,Number(p),false);};
ACT.storyEnd=()=>{storyDone(window._endA);stopSpeak();back();toast('Super! Du hast ⭐ bekommen.');};
function runSerial(a){serialShow(a,Number(kid().serial||0));}
function serialShow(a,i){const S2=D.v2_stories.serial;const ep=S2[i];storyText=ep.text;
  storyShell(a,ep.title,`<div class="story">${esc(ep.text)}</div><p class="center mut">Folge ${i+1} von ${S2.length}</p><p class="center">${i+1<S2.length?`<button class="btn pri" data-a="serialNext" data-p="${i+1}">Nächste Folge</button>`:`<button class="btn pri" data-a="serialEnd">Ende. Fertig!</button>`}</p>`);
  window._serA=a;if(i>0||true){const k=kid();k.serial=i;save();}}
ACT.serialNext=(p)=>serialShow(window._serA,Number(p));
ACT.serialEnd=()=>{const k=kid();k.serial=0;storyDone(window._serA);stopSpeak();back();toast('Super! Du hast ⭐ bekommen.');};
function runNight(a){const L=D.v2_stories.night;
  render(`<div class="top"><button class="back" data-a="back">←</button><div class="grow"><div class="t1">🌙 Gute-Nacht-Geschichten</div></div></div>${L.map((s,i)=>`<button class="card" data-a="nightShow" data-p="${i}"><span class="ic">🌙</span><span class="tx"><div class="tt">${esc(s.title)}</div></span></button>`).join('')}`,'night');window._nightA=a;}
ACT.nightShow=(p)=>{const s=D.v2_stories.night[Number(p)];storyText=s.text;const a=window._nightA;
  storyShell(a,s.title,`<div class="story">${esc(s.text)}</div><p class="center"><button class="btn" data-a="storySay">🔊 Vorlesen</button> <button class="btn pri" data-a="nightDone">Gute Nacht</button></p>`,'','night');};
ACT.nightDone=()=>{storyDone(window._nightA);stopSpeak();back();};
function runBau(a){const b=D.v2_stories.bau;window._bau={a,h:null,p:null};
  bauStep(1);}
function bauStep(n){const b=D.v2_stories.bau,w=window._bau,a=w.a;
  const lists=[null,b.heroes.map(h=>h[0]),b.places,b.things];const labels=[null,'Wer ist die Hauptfigur?','Wo spielt die Geschichte?','Was entdeckt die Figur?'];
  render(`<div class="top"><button class="back" data-a="stopBack">←</button><div class="grow"><div class="t1">${a.ic} ${esc(a.t)}</div><div class="t2">Schritt ${n} von 3</div></div></div><div class="qwrap"><div class="q center">${labels[n]}</div><div class="opts n4">${lists[n].map((x,i)=>`<button class="opt" data-a="bauPick" data-p="${n}:${i}">${esc(x)}</button>`).join('')}</div></div>`);}
ACT.bauPick=(p)=>{const [n,i]=p.split(':').map(Number);const w=window._bau;const b=D.v2_stories.bau;
  if(n===1)w.h=i;else if(n===2)w.p=i;else{const h=b.heroes[w.h];
    const txt=b.tpl.replace(/%A/g,h[0]).replace(/%P/g,b.places[w.p]).replace(/%p/g,h[2]).replace(/%T/g,b.things[i]).replace(/%o/g,h[3]).replace(/%N/g,h[1]);
    storyText=txt;storyShell(w.a,'Deine Geschichte',`<div class="story">${esc(txt)}</div><p class="center"><button class="btn pri" data-a="bauDone">Fertig</button> <button class="btn" data-a="bauAgain">Neue Geschichte</button></p>`);return;}
  bauStep(n+1);};
ACT.bauDone=()=>{storyDone(window._bau.a);stopSpeak();back();};
ACT.bauAgain=()=>{window._bau.h=null;window._bau.p=null;bauStep(1);};

/* ---------- parent area ---------- */
function parentHome(){
  kidMode=false;
  render(`<div class="top"><button class="back" data-a="leaveParent">←</button><div class="grow"><div class="t1">Elternbereich</div><div class="t2">Dooma Web ${VERSION}</div></div></div>
  <div class="panel"><h2>Kinderprofile</h2>${S.kids.map(k=>`<button class="card" data-a="editKid" data-p="${k.id}"><span class="ic">${k.avatar}</span><span class="tx"><div class="tt">${esc(k.name)}</div><div class="ss">${k.age} Jahre · ${GRADES[k.grade]} · Heute ${Math.round(usedSec(k)/60)} von ${limitMin(k)} Min.</div></span></button>`).join('')||'<p class="mut">Noch kein Kind.</p>'}
  ${S.kids.length<6?'<button class="btn pri" data-a="addKid">+ Kind hinzufügen</button>':''}</div>
  <div class="panel"><h2>Aktivität</h2>${S.kids.map(k=>`<button class="card" data-a="report" data-p="${k.id}"><span class="ic">📊</span><span class="tx"><div class="tt">${esc(k.name)}</div><div class="ss">Lernzeit, Treffer, letzte Aktivität</div></span></button>`).join('')}</div>
  <div class="panel"><h2>Sicherheit</h2>
   <div class="tg"><span>PIN-Abfrage</span><button class="sw ${S.pinOn?'on':''}" data-a="tgPin" aria-label="PIN-Abfrage"></button></div>
   <div class="tg"><span>Töne</span><button class="sw ${S.mute?'':'on'}" data-a="tgMute" aria-label="Töne"></button></div>
   <p class="mt"><button class="btn sm" data-a="chPin">PIN ändern</button> <button class="btn sm" data-a="backup">Daten sichern</button> <button class="btn sm" data-a="restore">Daten wiederherstellen</button></p>
   <input type="file" id="rf" accept="application/json" style="display:none"></div>
  <div class="panel"><h2>Hinweise</h2><p class="mut" style="font-size:.75em">Die Sperren gelten nur innerhalb von Dooma. Andere Apps und die Einstellungen des Geräts kann Dooma nicht sperren. Lernfortschritt und Zeiten werden nur auf diesem Gerät gespeichert. Wenn die Website-Daten gelöscht werden, gehen sie verloren: nutze "Daten sichern".</p></div>`);
  const rf=$('#rf');if(rf)rf.onchange=()=>{const f=rf.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{try{const d=JSON.parse(r.result);if(!d.kids||!d.pin)throw 0;S=d;save();toast('Daten wiederhergestellt.');parentHome();}catch(e){toast('Die Datei passt nicht.');}};r.readAsText(f);};
}
ACT.leaveParent=()=>{navStack=[];go(profileSelect,false);};
ACT.tgPin=()=>{S.pinOn=!S.pinOn;save();parentHome();};
ACT.tgMute=()=>{S.mute=!S.mute;save();parentHome();};
ACT.chPin=()=>{pinCancelCb=null;askPin('Neue PIN (4 Ziffern)',v1=>{setTimeout(()=>askPin('PIN wiederholen',v2=>{if(v1!==v2){toast('Die PINs sind verschieden.');return true;}S.pin=v1;save();toast('PIN geändert.');return true;},true),30);return true;},true);};
ACT.backup=()=>{try{const b=new Blob([JSON.stringify(S)],{type:'application/json'});const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download='dooma-sicherung-'+today()+'.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(u);a.remove();},2000);}catch(e){toast('Sichern ist hier nicht möglich.');}};
ACT.restore=()=>{const rf=$('#rf');rf&&rf.click();};
ACT.addKid=()=>go(()=>kidForm(null,false));
ACT.editKid=(id)=>go(()=>kidForm(id,false));
let KF=null;
function kidForm(id,first){
  if(!KF||KF.id!==(id||'new')){const k=id?S.kids.find(x=>x.id===id):null;KF={id:id||'new',first,d:k?JSON.parse(JSON.stringify(k)):newKid({id:null,name:''})};}
  const d=KF.d;
  render(`<div class="top">${first?'':'<button class="back" data-a="kfCancel">←</button>'}<div class="grow"><div class="t1">${first?'Erstes Kinderprofil':id?'Profil bearbeiten':'Neues Kind'}</div></div></div>
  <div class="panel"><label>Name</label><input type="text" id="kn" value="${esc(d.name)}" maxlength="14" placeholder="z. B. Adam" autocomplete="off">
  <label>Bild</label><div class="avs">${AVATARS.map(a=>`<button class="${d.avatar===a?'sel':''}" data-a="kfAv" data-p="${a}">${a}</button>`).join('')}</div>
  <label>Alter</label><select id="ka">${[4,5,6,7,8,9,10,11].map(a=>`<option ${a===d.age?'selected':''}>${a}</option>`).join('')}</select>
  <label>Lernstufe</label><select id="kg">${GRADES.map((g,i)=>`<option value="${i}" ${i===d.grade?'selected':''}>${g}</option>`).join('')}</select>
  <label>Tageslimit Schultage (Mo bis Fr), Minuten</label><input type="number" id="kls" min="5" max="300" value="${d.limS}">
  <label>Tageslimit Wochenende und Ferien, Minuten</label><input type="number" id="klf" min="5" max="300" value="${d.limF}">
  <div class="tg"><span>Ferienmodus (längeres Limit gilt täglich)</span><button class="sw ${d.holiday?'on':''}" data-a="kfHol" aria-label="Ferienmodus"></button></div></div>
  <div class="panel"><h2>Erlaubte Bereiche</h2>${SECS.filter(s=>s.id!=='fav').map(s=>`<div class="tg"><span>${s.ic} ${s.t}</span><button class="sw ${kidKnows(d,s.id)?'on':''}" data-a="kfSec" data-p="${s.id}" aria-label="${s.t}"></button></div>`).join('')}</div>
  <p class="center"><button class="btn pri" data-a="kfSave">Speichern</button> ${first||!id?'':'<button class="btn bad" data-a="kfDel">Profil löschen</button>'}</p>`);
  const age=$('#ka');age.onchange=()=>{KF.d.age=Number(age.value);KF.d.grade=gradeFromAge(KF.d.age);readKf();kidForm(id,first);};
}
function readKf(){const d=KF.d;const n=$('#kn');if(n)d.name=n.value;const a=$('#ka');if(a)d.age=Number(a.value);const g=$('#kg');if(g)d.grade=Number(g.value);const s=$('#kls');if(s)d.limS=Math.max(5,Number(s.value)||45);const f=$('#klf');if(f)d.limF=Math.max(5,Number(f.value)||90);}
ACT.kfAv=(p)=>{readKf();KF.d.avatar=p;kidForm(KF.id==='new'?null:KF.id,KF.first);};
ACT.kfHol=()=>{readKf();KF.d.holiday=!KF.d.holiday;kidForm(KF.id==='new'?null:KF.id,KF.first);};
ACT.kfSec=(p)=>{readKf();KF.d.allowed[p]=kidKnows(KF.d,p)?0:1;kidForm(KF.id==='new'?null:KF.id,KF.first);};
ACT.kfCancel=()=>{KF=null;back();};
ACT.kfSave=()=>{readKf();const d=KF.d;if(!d.name.trim()){toast('Bitte einen Namen eingeben.');return;}d.name=d.name.trim();
  if(KF.id==='new'){d.id='k'+Date.now()+rnd(999);S.kids.push(d);}else{const i=S.kids.findIndex(x=>x.id===KF.id);if(i>=0)S.kids[i]=d;}
  save();const first=KF.first;KF=null;if(first){navStack=[];go(parentHome,false);toast('Gespeichert. Tippe oben auf den Pfeil, um zu starten.',3500);}else{back();}};
ACT.kfDel=()=>{if(!confirm('Profil und Fortschritt von '+KF.d.name+' löschen?'))return;S.kids=S.kids.filter(x=>x.id!==KF.id);if(S.cur===KF.id)S.cur=null;save();KF=null;back();};
function report(id){
  const k=S.kids.find(x=>x.id===id);const days=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');days.push([['So','Mo','Di','Mi','Do','Fr','Sa'][d.getDay()],Math.round((k.used[key]||0)/60)]);}
  const mx=Math.max(10,...days.map(d=>d[1]));
  const agg={};k.log.forEach(l=>{const a=agg[l.sec]=agg[l.sec]||{r:0,n:0};a.r+=l.r;a.n+=l.n;});
  const names={de:'Deutsch',ma:'Mathematik',wi:'Wissen',en:'Englisch',sp:'Spiele',lo:'Denken und Logik',st:'Geschichten'};
  const last=k.log.slice(-8).reverse();
  render(`<div class="top"><button class="back" data-a="back">←</button><div class="grow"><div class="t1">${k.avatar} ${esc(k.name)}</div><div class="t2">Aktivität</div></div></div>
  <div class="panel"><h2>Lernzeit der letzten 7 Tage (Minuten)</h2><div class="bars">${days.map(d=>`<div><b style="height:${Math.round(d[1]/mx*90)}px"></b>${d[1]}<br>${d[0]}</div>`).join('')}</div><p>Heute: ${Math.round(usedSec(k)/60)} von ${limitMin(k)} Minuten · Sterne: ${k.stars} · Lernreihe: ${k.streak} Tage</p></div>
  <div class="panel"><h2>Treffer beim ersten Versuch</h2><table>${Object.keys(agg).map(s=>`<tr><td>${names[s]||s}</td><td>${agg[s].r} von ${agg[s].n}</td><td>${agg[s].n?Math.round(agg[s].r/agg[s].n*100):0} %</td></tr>`).join('')||'<tr><td>Noch keine Aktivität.</td></tr>'}</table></div>
  <div class="panel"><h2>Zuletzt gespielt</h2><table>${last.map(l=>{const a=ACTS.find(x=>x.id===l.id);const d=new Date(l.t);return `<tr><td>${esc(a?a.t:l.id)}</td><td>${l.r}/${l.n}</td><td>${d.getDate()}.${d.getMonth()+1}. ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}</td></tr>`;}).join('')||'<tr><td>Noch nichts.</td></tr>'}</table></div>`);
}
ACT.report=(id)=>go(()=>report(id));

/* ---------- init ---------- */
window.__dooma={M:()=>M,SU:()=>SU,S:()=>S,ACT,ACTS:()=>ACTS,go,home,start,kid,D:()=>D,startQuiz,mathItem,render};
(async function init(){
  $('#app').innerHTML='<p class="center mut" style="padding-top:30vh">Dooma wird geladen …</p>';
  try{await loadData();}catch(e){$('#app').innerHTML='<div class="qwrap center" style="padding-top:20vh"><h1>Dooma konnte nicht geladen werden.</h1><p class="mut">Bitte einmal mit Internet öffnen.</p></div>';return;}
  buildActs();
  if('serviceWorker' in navigator){navigator.serviceWorker.register('sw.js').catch(()=>{});}
  if(navigator.storage&&navigator.storage.persist){navigator.storage.persist().catch(()=>{});}
  start();
})();
