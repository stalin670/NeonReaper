/* Focused combat test: put an enemy in the player's crosshair, fire,
   assert damage + kill + xp + score actually happen. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const DIR = path.join(__dirname, '..', 'js');
const FILES = ['utils','audio','input','particles','weapons','entities','upgrades','spawner','ui','game','main'].map(n=>path.join(DIR,n+'.js'));

const grad=()=>({addColorStop(){}});
function ctx2d(){const c={};['save','restore','translate','scale','rotate','beginPath','closePath','moveTo','lineTo','arc','ellipse','rect','fill','stroke','fillRect','strokeRect','fillText','strokeText','setTransform','clearRect'].forEach(m=>c[m]=()=>{});c.createRadialGradient=grad;c.createLinearGradient=grad;return c;}
function el(s){const e={style:{setProperty(){}},classList:{add(){},remove(){},toggle(){},contains(){return false;}},textContent:'',innerHTML:'',value:'',checked:true,addEventListener(){},removeEventListener(){},appendChild(c){return c;},querySelector(x){return el(s+' '+x);},focus(){},getBoundingClientRect(){return{left:0,top:0,width:1280,height:720};}};if(s==='#game'){e.getContext=ctx2d;e.width=1280;e.height=720;}return e;}
const cache=new Map();const qs=s=>{if(!cache.has(s))cache.set(s,el(s));return cache.get(s);};
const store={};
const sb={console,performance:{now:()=>Date.now()},Math,Date,JSON,Array,Object,String,Number,Boolean,Set,Map,parseInt,parseFloat,isNaN,setTimeout:()=>0,clearTimeout:()=>{},requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{},devicePixelRatio:1,innerWidth:1280,innerHeight:720,
  localStorage:{getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}},
  addEventListener:()=>{},removeEventListener:()=>{},
  document:{readyState:'complete',querySelector:qs,querySelectorAll:()=>[],createElement:()=>el('dyn'),addEventListener:()=>{},body:el('body')}};
sb.window=sb;sb.global=sb;
sb.AudioContext=function(){return{state:'running',currentTime:0,sampleRate:44100,destination:{},resume(){},createGain(){return{gain:{value:1,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};},createOscillator(){return{type:'',frequency:{value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}},detune:{value:0},connect(){},start(){},stop(){}};},createBiquadFilter(){return{type:'',frequency:{value:0},Q:{value:0},connect(){}};},createBuffer(){return{getChannelData:()=>new Float32Array(16)};},createBufferSource(){return{buffer:null,connect(){},start(){},stop(){}};}};};
const c=vm.createContext(sb);
for(const f of FILES)vm.runInContext(fs.readFileSync(f,'utf8'),c,{filename:path.basename(f)});

const G=sb.__NR;
let fail=0;
function assert(cond,msg){if(cond)console.log('  PASS '+msg);else{console.log('  FAIL '+msg);fail++;}}

G.start();
const p=G.player;
p.x=0;p.y=0;
sb.Input.mouse.x=1200;sb.Input.mouse.y=360; // aim right
p.update(0.016);
assert(Math.abs(p.aim)<0.2,'aim points right (aim='+p.aim.toFixed(2)+')');

const e=G.spawnEnemy('grunt',120,0,1,false);
e.spawnT=0;const hp0=e.hp;
G.activeWeaponColor='#21e6ff';
const w=p.weapons[0];
w.def.fire(G,w.stats,p.x+18,p.y,p.aim);
assert(G.bullets.active.length>0,'bullet spawned ('+G.bullets.active.length+')');

G.buildGrid();
for(let i=0;i<40 && e.hp===hp0 && !e._dead;i++){G.updateBullets(0.016);G.buildGrid();}
assert(e.hp<hp0||e._dead,'enemy took damage (hp '+hp0.toFixed(0)+' -> '+e.hp.toFixed(0)+', dead='+e._dead+')');

const score0=G.score,kills0=G.kills;
G.damageEnemy(e,e.maxHp+999,p.x,p.y,true,false);
assert(e._dead,'enemy killed by damage');
assert(G.kills===kills0+1,'kill counted');
assert(G.score>score0,'score increased ('+score0+' -> '+G.score+')');
assert(G.orbs.active.length>0,'xp orbs dropped ('+G.orbs.active.length+')');

const lvl0=p.level;
for(const o of G.orbs.active){o.x=p.x;o.y=p.y;}
G.updateOrbsPickups(0.016);
G.player.gainXP(p.xpNext+1);
assert(p.level>lvl0,'level up works ('+lvl0+' -> '+p.level+')');

const ehp0=p.hp;p.invuln=0;
G.spawnEnemyBullet(p.x+20,p.y,Math.PI,500,15,'#ff2a8d'); // moving -x toward player
for(let i=0;i<20 && p.hp===ehp0;i++)G.updateEnemyBullets(0.016);
assert(p.hp<ehp0,'enemy bullet damages player ('+ehp0.toFixed(0)+' -> '+p.hp.toFixed(0)+')');

console.log(fail?('\n=== COMBAT TEST: '+fail+' FAILURES ==='):'\n=== COMBAT TEST PASSED ===');
process.exit(fail?1:0);
