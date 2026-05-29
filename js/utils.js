/* ============================================================
   utils.js — math, RNG, color, pooling, DOM helpers
   Global namespace: window.U
   ============================================================ */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const inv = (a, b, v) => (b - a === 0 ? 0 : (v - a) / (b - a));
  const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
  const dist = (ax, ay, bx, by) => Math.sqrt(dist2(ax, ay, bx, by));
  const angle = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
  const sign = (v) => (v < 0 ? -1 : v > 0 ? 1 : 0);
  const approach = (cur, target, step) => {
    if (cur < target) return Math.min(cur + step, target);
    if (cur > target) return Math.max(cur - step, target);
    return cur;
  };
  // smooth exponential damping toward target, frame-rate independent
  const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

  /* ---- seeded RNG (mulberry32) for procedural runs ---- */
  function makeRNG(seed) {
    let a = seed >>> 0;
    const r = () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.range = (lo, hi) => lo + (hi - lo) * r();
    r.int = (lo, hi) => Math.floor(r.range(lo, hi + 1));
    r.pick = (arr) => arr[Math.floor(r() * arr.length)];
    r.chance = (p) => r() < p;
    r.sign = () => (r() < 0.5 ? -1 : 1);
    r.angle = () => r() * TAU;
    return r;
  }
  // default global rng (reseeded each run)
  let rng = makeRNG((Date.now() & 0xffffffff) >>> 0);

  /* ---- color helpers ---- */
  // hex -> {r,g,b}
  function hexRGB(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const rgba = (c, a) => `rgba(${c.r},${c.g},${c.b},${a})`;
  function lerpColor(c1, c2, t) {
    return {
      r: Math.round(lerp(c1.r, c2.r, t)),
      g: Math.round(lerp(c1.g, c2.g, t)),
      b: Math.round(lerp(c1.b, c2.b, t)),
    };
  }
  // HSL string quick
  const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

  /* ---- generic object pool ---- */
  class Pool {
    constructor(factory, reset) {
      this.factory = factory;
      this.reset = reset;
      this.free = [];
      this.active = [];
    }
    get() {
      const o = this.free.length ? this.free.pop() : this.factory();
      o._dead = false;
      this.active.push(o);
      return o;
    }
    // mark dead, swept on update
    sweep() {
      const a = this.active;
      for (let i = a.length - 1; i >= 0; i--) {
        if (a[i]._dead) {
          const o = a[i];
          a[i] = a[a.length - 1];
          a.pop();
          if (this.reset) this.reset(o);
          this.free.push(o);
        }
      }
    }
    clear() {
      for (const o of this.active) { if (this.reset) this.reset(o); this.free.push(o); }
      this.active.length = 0;
    }
  }

  /* ---- storage ---- */
  const Store = {
    get(key, def) {
      try { const v = localStorage.getItem(key); return v == null ? def : JSON.parse(v); }
      catch (e) { return def; }
    },
    set(key, val) {
      try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
    },
  };

  /* ---- DOM ---- */
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const on = (el, ev, fn, opt) => el && el.addEventListener(ev, fn, opt);
  const show = (el) => el && el.classList.remove('hidden');
  const hide = (el) => el && el.classList.add('hidden');

  function fmtTime(sec) {
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  const fmtNum = (n) => Math.floor(n).toLocaleString('en-US');

  global.U = {
    TAU, clamp, lerp, inv, dist, dist2, angle, sign, approach, damp,
    makeRNG, get rng() { return rng; }, reseed(seed) { rng = makeRNG((seed >>> 0) || ((Date.now()) >>> 0)); return rng; },
    hexRGB, rgba, lerpColor, hsl,
    Pool, Store, $, $$, on, show, hide, fmtTime, fmtNum,
  };
})(window);
