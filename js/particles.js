/* ============================================================
   particles.js — pooled particles, floating text, shockwaves
   Global: window.FX  (constructed with a game ref)
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  function FX(game) {
    this.game = game;
    this.density = 1.0; // 0.2..1.5 from settings
    this.particles = new U.Pool(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, r: 2, color: '#fff', glow: 8, drag: 0.9, grav: 0, shape: 'dot', spin: 0, ang: 0, _dead: false }),
      (p) => { p._dead = false; }
    );
    this.texts = new U.Pool(
      () => ({ x: 0, y: 0, vy: 0, life: 0, max: 1, text: '', color: '#fff', size: 16, _dead: false }),
      null
    );
    this.waves = new U.Pool(
      () => ({ x: 0, y: 0, r: 0, max: 60, life: 0, dur: 0.4, color: '#fff', width: 3, _dead: false }),
      null
    );
  }

  FX.prototype.reset = function () {
    this.particles.clear(); this.texts.clear(); this.waves.clear();
  };

  // emit count particles. opts override defaults.
  FX.prototype.burst = function (x, y, count, opts) {
    count = Math.max(1, Math.round(count * this.density));
    const rng = U.rng;
    for (let i = 0; i < count; i++) {
      const p = this.particles.get();
      const a = opts.angle != null ? opts.angle + (rng() - 0.5) * (opts.spread || U.TAU) : rng.angle();
      const spd = U.lerp(opts.speedMin || 30, opts.speedMax || 220, rng());
      p.x = x + (opts.jitter ? (rng() - 0.5) * opts.jitter : 0);
      p.y = y + (opts.jitter ? (rng() - 0.5) * opts.jitter : 0);
      p.vx = Math.cos(a) * spd; p.vy = Math.sin(a) * spd;
      p.max = p.life = U.lerp(opts.lifeMin || 0.25, opts.lifeMax || 0.6, rng());
      p.r = U.lerp(opts.rMin || 1.5, opts.rMax || 4, rng());
      p.color = Array.isArray(opts.color) ? rng.pick(opts.color) : (opts.color || '#fff');
      p.glow = opts.glow != null ? opts.glow : 10;
      p.drag = opts.drag != null ? opts.drag : 0.88;
      p.grav = opts.grav || 0;
      p.shape = opts.shape || 'dot';
      p.spin = (rng() - 0.5) * 12;
      p.ang = rng.angle();
    }
  };

  FX.prototype.text = function (x, y, str, color, size) {
    const t = this.texts.get();
    t.x = x + (U.rng() - 0.5) * 14; t.y = y; t.vy = -42;
    t.life = t.max = 0.8; t.text = str; t.color = color || '#fff'; t.size = size || 15;
  };

  FX.prototype.shockwave = function (x, y, max, color, dur, width) {
    const w = this.waves.get();
    w.x = x; w.y = y; w.r = 0; w.max = max; w.life = w.dur = dur || 0.4;
    w.color = color || '#21e6ff'; w.width = width || 3;
  };

  FX.prototype.update = function (dt) {
    const pa = this.particles.active;
    for (let i = 0; i < pa.length; i++) {
      const p = pa[i];
      p.life -= dt;
      if (p.life <= 0) { p._dead = true; continue; }
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.ang += p.spin * dt;
    }
    this.particles.sweep();

    const ta = this.texts.active;
    for (let i = 0; i < ta.length; i++) {
      const t = ta[i];
      t.life -= dt;
      if (t.life <= 0) { t._dead = true; continue; }
      t.y += t.vy * dt; t.vy *= Math.pow(0.9, dt * 60);
    }
    this.texts.sweep();

    const wa = this.waves.active;
    for (let i = 0; i < wa.length; i++) {
      const w = wa[i];
      w.life -= dt;
      if (w.life <= 0) { w._dead = true; continue; }
      const t = 1 - w.life / w.dur;
      w.r = w.max * (1 - Math.pow(1 - t, 3));
    }
    this.waves.sweep();
  };

  // draw in world space (camera already applied). additive glow.
  FX.prototype.draw = function (ctx) {
    ctx.globalCompositeOperation = 'lighter';
    const pa = this.particles.active;
    for (let i = 0; i < pa.length; i++) {
      const p = pa[i];
      const a = U.clamp(p.life / p.max, 0, 1);
      ctx.shadowBlur = p.glow * a;
      ctx.shadowColor = p.color;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'spark') {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillRect(-p.r * 2.5, -p.r * 0.4, p.r * 5, p.r * 0.8);
        ctx.restore();
      } else if (p.shape === 'square') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang);
        ctx.fillRect(-p.r, -p.r, p.r * 2, p.r * 2); ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * a + 0.4, 0, U.TAU); ctx.fill();
      }
    }

    const wa = this.waves.active;
    for (let i = 0; i < wa.length; i++) {
      const w = wa[i];
      const a = U.clamp(w.life / w.dur, 0, 1);
      ctx.globalAlpha = a * 0.8;
      ctx.lineWidth = w.width * a;
      ctx.strokeStyle = w.color;
      ctx.shadowBlur = 18; ctx.shadowColor = w.color;
      ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, U.TAU); ctx.stroke();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  };

  FX.prototype.drawText = function (ctx) {
    const ta = this.texts.active;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < ta.length; i++) {
      const t = ta[i];
      const a = U.clamp(t.life / t.max, 0, 1);
      const scale = t.life > t.max - 0.12 ? U.lerp(1.5, 1, (t.max - t.life) / 0.12) : 1;
      ctx.globalAlpha = a;
      ctx.font = `900 ${t.size * scale}px ` + "'Segoe UI',sans-serif";
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)';
      ctx.shadowBlur = 8; ctx.shadowColor = t.color;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  };

  FX.prototype.count = function () { return this.particles.active.length; };

  global.FX = FX;
})(window);
