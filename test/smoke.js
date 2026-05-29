/* Headless smoke test: stub DOM + canvas, run the real game code,
   boot, start a run, simulate input, force level-ups & a boss, tick frames.
   Goal: surface runtime errors without a browser. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(__dirname, '..', 'js');
const FILES = ['utils', 'audio', 'input', 'particles', 'weapons', 'entities', 'upgrades', 'spawner', 'ui', 'game', 'main']
  .map((n) => path.join(DIR, n + '.js'));

/* ---- canvas 2d context stub ---- */
function gradientStub() { return { addColorStop() {} }; }
function makeCtx() {
  const noop = () => {};
  const ctx = {};
  const methods = ['save', 'restore', 'translate', 'scale', 'rotate', 'beginPath', 'closePath',
    'moveTo', 'lineTo', 'arc', 'ellipse', 'rect', 'fill', 'stroke', 'fillRect', 'strokeRect',
    'fillText', 'strokeText', 'setTransform', 'clearRect', 'drawImage', 'clip', 'setLineDash'];
  methods.forEach((m) => (ctx[m] = noop));
  ctx.createRadialGradient = gradientStub;
  ctx.createLinearGradient = gradientStub;
  // assignable style props are just plain fields
  return ctx;
}

/* ---- element stub ---- */
function makeEl(sel) {
  const el = {
    _sel: sel, _children: [], style: {}, dataset: {},
    classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, toggle(c,f){f?this._s.add(c):this._s.delete(c);}, contains(c){return this._s.has(c);} },
    textContent: '', innerHTML: '', value: '', checked: true,
    addEventListener() {}, removeEventListener() {}, appendChild(c){this._children.push(c);return c;},
    querySelector(s){ return makeEl(sel+' '+s); }, focus() {}, getBoundingClientRect(){return {left:0,top:0,width:1280,height:720};},
    setAttribute(){}, getAttribute(){return null;}, setProperty(){},
  };
  el.style.setProperty = () => {};
  if (sel === '#game') {
    el.getContext = () => makeCtx();
    el.width = 1280; el.height = 720;
  }
  return el;
}

const elCache = new Map();
function qs(sel) { if (!elCache.has(sel)) elCache.set(sel, makeEl(sel)); return elCache.get(sel); }

/* ---- window/document sandbox ---- */
let rafCb = null;
const listeners = {};
const store = {};
const sandbox = {
  console,
  performance: { now: () => Date.now() },
  Math, Date, JSON, Array, Object, String, Number, Boolean, Set, Map, parseInt, parseFloat, isNaN,
  setTimeout: (fn) => { /* run immediately-ish but guard recursion */ return 0; },
  clearTimeout: () => {},
  requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
  cancelAnimationFrame: () => {},
  devicePixelRatio: 1,
  innerWidth: 1280, innerHeight: 720,
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
  addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
  removeEventListener: () => {},
  document: {
    readyState: 'complete',
    querySelector: qs,
    querySelectorAll: () => [],
    createElement: () => makeEl('dyn'),
    addEventListener: () => {},
    body: makeEl('body'),
  },
};
sandbox.window = sandbox;
sandbox.global = sandbox;
sandbox.AudioContext = function () {
  return {
    state: 'running', currentTime: 0, sampleRate: 44100, destination: {},
    resume() {}, createGain() { return { gain: { value: 1, setValueAtTime(){}, linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){} }, connect(){} }; },
    createOscillator() { return { type: '', frequency: { value: 0, setValueAtTime(){}, exponentialRampToValueAtTime(){} }, detune: { value: 0 }, connect(){}, start(){}, stop(){} }; },
    createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect(){} }; },
    createBuffer() { return { getChannelData: () => new Float32Array(16) }; },
    createBufferSource() { return { buffer: null, connect(){}, start(){}, stop(){} }; },
  };
};

const ctx = vm.createContext(sandbox);

/* ---- load all game files into the same context ---- */
for (const f of FILES) {
  const code = fs.readFileSync(f, 'utf8');
  vm.runInContext(code, ctx, { filename: path.basename(f) });
}

/* ---- drive the game ---- */
const G = sandbox.__NR;
if (!G) throw new Error('game did not boot (window.__NR missing)');
console.log('booted OK. state =', G.state);

const Input = sandbox.Input;

// start a run
G.start();
console.log('after start: state =', G.state, '| weapons =', G.player.weapons.map((w) => w.id).join(','));

// give the player every weapon to exercise all fire paths
['shotgun', 'smg', 'rail', 'orbit', 'lightning'].forEach((id) => {
  const inst = new sandbox.WeaponInstance(id);
  G.player.weapons.push(inst);
  if (id === 'orbit') G.initOrbs(inst);
});

// simulate movement + aim + fire
Input.keys['w'] = true; Input.keys['d'] = true;
Input.mouse.x = 900; Input.mouse.y = 300; Input.mouse.down = true;

let t = 0;
function tick(seconds, steps) {
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) {
    t += dt;
    G.frame(t * 1000);
  }
}

// run ~6s of gameplay so waves spawn, bullets collide, xp drops
tick(6, 360);
console.log('after 6s: enemies =', G.enemyCount(), '| bullets =', G.bullets.active.length,
  '| orbs =', G.orbs.active.length, '| score =', G.score, '| kills =', G.kills, '| level =', G.player.level);

// force several level-ups and auto-pick the first card each time
let picks = 0;
for (let i = 0; i < 12 && picks < 12; i++) {
  G.player.gainXP(G.player.xpNext + 1);
  if (G.state === 'levelup' && G.ui.currentChoices && G.ui.currentChoices.length) {
    G.ui.pickCard(G.ui.currentChoices[0]);
    picks++;
  }
}
console.log('after level-ups: picks =', picks, '| level =', G.player.level,
  '| weapons =', G.player.weapons.map((w) => w.id + 'L' + w.level).join(','));

// force a boss and fight a bit
G.spawner.nextBossTime = 0; G.spawner.bossActive = false;
tick(4, 240);
console.log('boss present =', !!G.boss, '| bossActive =', G.spawner.bossActive);
if (G.boss) { G.damageEnemy(G.boss, G.boss.maxHp + 1, G.boss.x + 10, G.boss.y, true, true); }
console.log('after boss kill: bosses =', G.bosses, '| boss =', G.boss);

// kill the player
G.player.hp = 1;
G.player.invuln = 0;
G.player.takeDamage(999, 0, 0);
console.log('player death: state =', G.state, '| alive =', G.player.alive);

// run a few more frames in dead state (must not crash)
tick(1, 60);

// reroll path + leaderboard + settings
G.start();
G.player.gainXP(G.player.xpNext + 1);
if (G.state === 'levelup') { G.ui.doReroll(); console.log('reroll OK, rerolls left =', G.ui.rerolls); }
G.ui._pendingScore = { time: 42, score: 12345, level: 7, kills: 99, bestCombo: 3.2, bosses: 2 };
sandbox.document.querySelector('#name-input').value = 'TESTER';
G.ui.saveScore();
console.log('leaderboard =', JSON.stringify(G.ui.getBoard()));

console.log('\n=== SMOKE TEST PASSED: no runtime errors ===');
