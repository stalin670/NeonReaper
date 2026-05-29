/* ============================================================
   entities.js — Player, enemy archetypes + AI + drawing
   Global: window.Player, window.ENEMY_TYPES, window.EnemyLib
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  /* ===================== PLAYER ===================== */
  function Player(game) {
    this.game = game;
    this.reset();
  }
  Player.prototype.reset = function () {
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0;
    this.radius = 14;
    this.maxHp = 100; this.hp = 100;
    this.baseSpeed = 320;
    this.facing = 0; this.aim = 0;
    this.dashTimer = 0; this.dashCd = 0; this.dashDir = 0;
    this.invuln = 0;
    this.hitFlash = 0;
    this.level = 1; this.xp = 0; this.xpNext = 5;
    this.alive = true;
    this.trailTimer = 0;
    this.regenAccum = 0;
    // upgradeable stat multipliers / bonuses
    this.stats = {
      damageMul: 1, fireRateMul: 1, projSpeedMul: 1, sizeMul: 1,
      moveSpeedMul: 1, pickupRadius: 70, maxHpBonus: 0,
      dashCdMul: 1, critChance: 0.05, critMul: 2, regen: 0,
      lifesteal: 0, xpMul: 1, magnetMul: 1, thorns: 0,
    };
    this.weapons = [];
  };
  Player.prototype.speed = function () { return this.baseSpeed * this.stats.moveSpeedMul; };
  Player.prototype.dashReady = function () { return this.dashCd <= 0; };

  Player.prototype.tryDash = function () {
    if (this.dashCd > 0 || this.dashTimer > 0) return false;
    const inx = global.Input.moveX, iny = global.Input.moveY;
    let dir;
    if (inx || iny) dir = Math.atan2(iny, inx);
    else dir = this.aim;
    this.dashDir = dir;
    this.dashTimer = 0.16;
    this.dashCd = 1.15 * this.stats.dashCdMul;
    this.invuln = Math.max(this.invuln, 0.26);
    global.Audio2.play('dash');
    const fx = this.game.fx;
    fx.shockwave(this.x, this.y, 50, '#21e6ff', 0.3, 2);
    fx.burst(this.x, this.y, 16, { color: ['#21e6ff', '#9d4bff'], speedMin: 60, speedMax: 260, lifeMin: 0.2, lifeMax: 0.5, glow: 12, shape: 'spark', angle: dir + Math.PI, spread: 1.2 });
    this.game.addLight(this.x, this.y, 120, '#21e6ff', 0.6);
    return true;
  };

  Player.prototype.takeDamage = function (dmg, sourceX, sourceY) {
    if (this.invuln > 0 || !this.alive) return;
    this.hp -= dmg;
    this.invuln = 0.55;
    this.hitFlash = 1;
    this.game.shake(8 + dmg * 0.25, 0.3);
    this.game.fx.text(this.x, this.y - 22, '-' + Math.round(dmg), '#ff2a8d', 18);
    this.game.fx.burst(this.x, this.y, 14, { color: ['#ff2a8d', '#ff6f4d'], speedMin: 60, speedMax: 220, glow: 12 });
    global.Audio2.play('hurt');
    this.game.hitStop(0.06);
    if (sourceX != null) {
      const a = U.angle(sourceX, sourceY, this.x, this.y);
      this.vx += Math.cos(a) * 160; this.vy += Math.sin(a) * 160;
    }
    this.game.resetCombo();
    if (this.hp <= 0) { this.hp = 0; this.alive = false; this.game.onPlayerDeath(); }
  };

  Player.prototype.heal = function (amt) {
    if (this.hp >= this.maxHp) return;
    this.hp = Math.min(this.maxHp, this.hp + amt);
    this.game.fx.text(this.x, this.y - 22, '+' + Math.round(amt), '#a6ff3d', 16);
  };

  Player.prototype.gainXP = function (amt) {
    this.xp += amt * this.stats.xpMul;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.xpNext = Math.round(5 + this.level * 3.2 + Math.pow(this.level, 1.55));
      this.game.onLevelUp();
    }
  };

  Player.prototype.update = function (dt) {
    const In = global.Input;
    const sp = this.speed();
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      const ds = 1150;
      this.vx = Math.cos(this.dashDir) * ds;
      this.vy = Math.sin(this.dashDir) * ds;
      this.trailTimer -= dt;
      if (this.trailTimer <= 0) {
        this.trailTimer = 0.015;
        this.game.fx.burst(this.x, this.y, 2, { color: '#21e6ff', speedMin: 0, speedMax: 30, lifeMin: 0.18, lifeMax: 0.34, glow: 10, rMin: 3, rMax: 6 });
      }
    } else {
      // accelerate toward input
      const tx = In.moveX * sp, ty = In.moveY * sp;
      this.vx = U.damp(this.vx, tx, 14, dt);
      this.vy = U.damp(this.vy, ty, 14, dt);
    }
    this.x += this.vx * dt; this.y += this.vy * dt;

    // clamp to arena
    const a = this.game.arena;
    this.x = U.clamp(this.x, -a + this.radius, a - this.radius);
    this.y = U.clamp(this.y, -a + this.radius, a - this.radius);

    // aim toward mouse (world)
    const m = this.game.screenToWorld(In.mouse.x, In.mouse.y);
    this.aim = U.angle(this.x, this.y, m.x, m.y);
    if (In.moveX || In.moveY) this.facing = U.damp(this.facing, 0, 0, dt); // keep facing aim
    this.facing = this.aim;

    if (this.dashCd > 0) this.dashCd -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 4);

    // regen
    if (this.stats.regen > 0 && this.hp < this.maxHp) {
      this.regenAccum += this.stats.regen * dt;
      if (this.regenAccum >= 1) { const h = Math.floor(this.regenAccum); this.regenAccum -= h; this.hp = Math.min(this.maxHp, this.hp + h); }
    }
    // emit soft light
    this.game.addLight(this.x, this.y, 150, '#21e6ff', 0.5);
  };

  Player.prototype.draw = function (ctx) {
    const t = this.game.time;
    ctx.save();
    ctx.translate(this.x, this.y);
    // dash afterimage glow
    if (this.dashTimer > 0) { ctx.shadowBlur = 30; ctx.shadowColor = '#21e6ff'; }
    ctx.rotate(this.facing);
    const flash = this.hitFlash;
    const body = flash > 0 ? '#ffffff' : '#0b1830';
    const edge = flash > 0 ? '#ffffff' : '#21e6ff';
    // ship triangle
    ctx.shadowBlur = 16; ctx.shadowColor = edge;
    ctx.lineWidth = 2.4; ctx.strokeStyle = edge; ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(18, 0); ctx.lineTo(-12, -12); ctx.lineTo(-6, 0); ctx.lineTo(-12, 12);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // core
    ctx.shadowBlur = 14; ctx.shadowColor = '#fff';
    ctx.fillStyle = (this.invuln > 0 && Math.floor(t * 30) % 2 === 0) ? '#ff2a8d' : '#9d4bff';
    ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, U.TAU); ctx.fill();
    ctx.restore();

    // dash cooldown ring
    if (this.dashCd > 0) {
      const frac = 1 - this.dashCd / (1.15 * this.stats.dashCdMul);
      ctx.strokeStyle = 'rgba(33,230,255,.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(this.x, this.y, this.radius + 8, -Math.PI / 2, -Math.PI / 2 + U.TAU * frac); ctx.stroke();
    }
  };

  /* ===================== ENEMY ARCHETYPES ===================== */
  // base stats are scaled by difficulty in spawner
  const ENEMY_TYPES = {
    grunt:  { name: 'DRONE',   hp: 28,  speed: 92,  radius: 13, dmg: 10, xp: 3, score: 10, color: '#ff2a8d', shape: 'diamond', behavior: 'chase', minTime: 0 },
    swarm:  { name: 'MITE',    hp: 12,  speed: 168, radius: 9,  dmg: 7,  xp: 2, score: 8,  color: '#ffb028', shape: 'tri',     behavior: 'chase', minTime: 18 },
    tank:   { name: 'HULK',    hp: 120, speed: 56,  radius: 22, dmg: 18, xp: 8, score: 30, color: '#9d4bff', shape: 'hex',     behavior: 'chase', minTime: 45 },
    shooter:{ name: 'TURRET',  hp: 40,  speed: 70,  radius: 14, dmg: 12, xp: 6, score: 25, color: '#21e6ff', shape: 'square',  behavior: 'shooter', minTime: 35, fireRate: 1.6, bulletSpeed: 300, bulletDmg: 9 },
    bomber: { name: 'CHARGER', hp: 34,  speed: 150, radius: 15, dmg: 26, xp: 6, score: 25, color: '#ff6f4d', shape: 'star',    behavior: 'bomber', minTime: 60 },
  };

  // boss definitions
  const BOSS_TYPES = [
    { name: 'SENTINEL PRIME', hp: 2400, radius: 52, speed: 64, dmg: 28, xp: 120, score: 1000, color: '#ff2a8d' },
    { name: 'OVERMIND', hp: 4200, radius: 60, speed: 72, dmg: 34, xp: 180, score: 1800, color: '#9d4bff' },
    { name: 'NULL REAVER', hp: 6800, radius: 68, speed: 80, dmg: 42, xp: 260, score: 3000, color: '#21e6ff' },
  ];

  // ---------- AI ----------
  function updateEnemy(e, game, dt) {
    const p = game.player;
    const toP = U.angle(e.x, e.y, p.x, p.y);
    const d = U.dist(e.x, e.y, p.x, p.y);
    e.wobble += dt * 6;

    // knockback decays
    e.knockX *= Math.pow(0.86, dt * 60); e.knockY *= Math.pow(0.86, dt * 60);
    if (e.hitTimer > 0) e.hitTimer -= dt * 4;
    if (e.spawnT > 0) { e.spawnT -= dt; }

    let ax = 0, ay = 0;
    const beh = e.behavior;

    if (e.isBoss) {
      updateBoss(e, game, dt, toP, d);
    } else if (beh === 'chase') {
      ax = Math.cos(toP); ay = Math.sin(toP);
    } else if (beh === 'shooter') {
      const want = 260;
      if (d > want + 40) { ax = Math.cos(toP); ay = Math.sin(toP); }
      else if (d < want - 40) { ax = -Math.cos(toP); ay = -Math.sin(toP); }
      else { ax = Math.cos(toP + Math.PI / 2) * 0.6; ay = Math.sin(toP + Math.PI / 2) * 0.6; } // strafe
      e.fireTimer -= dt;
      if (e.fireTimer <= 0 && d < 520 && e.spawnT <= 0) {
        e.fireTimer = e.fireRate;
        game.spawnEnemyBullet(e.x, e.y, toP, e.bulletSpeed, e.bulletDmg, e.color);
        global.Audio2.play('hit');
      }
    } else if (beh === 'bomber') {
      ax = Math.cos(toP); ay = Math.sin(toP);
      e.boost = U.lerp(e.boost || 1, 1.7, dt * 2);
      if (d < e.radius + p.radius + 6) { bomberExplode(e, game); }
    }

    if (!e.isBoss) {
      const sp = e.speed * (e.boost || 1) * (e.spawnT > 0 ? 0.2 : 1);
      e.vx = U.damp(e.vx, ax * sp, 6, dt);
      e.vy = U.damp(e.vy, ay * sp, 6, dt);
    }
    e.x += (e.vx + e.knockX) * dt;
    e.y += (e.vy + e.knockY) * dt;

    // soft separation handled in game grid pass; emit light for elites/bosses
    if (e.isElite || e.isBoss) game.addLight(e.x, e.y, e.radius * 4, e.color, e.isBoss ? 0.7 : 0.45);

    // contact damage
    if (e.spawnT <= 0 && d < e.radius + p.radius) {
      p.takeDamage(e.dmg * (e.isBoss ? 1 : 1), e.x, e.y);
      if (!e.isBoss && beh !== 'bomber') {
        // small bounce
        e.knockX += Math.cos(toP) * -120; e.knockY += Math.sin(toP) * -120;
      }
      if (p.stats.thorns > 0) game.damageEnemy(e, e.maxHp * p.stats.thorns, e.x, e.y, false);
    }
  }

  function bomberExplode(e, game) {
    const p = game.player;
    game.fx.shockwave(e.x, e.y, 90, '#ff6f4d', 0.4, 4);
    game.fx.burst(e.x, e.y, 40, { color: ['#ff6f4d', '#ffb028', '#ff2a8d'], speedMin: 80, speedMax: 360, glow: 16, lifeMin: 0.3, lifeMax: 0.7 });
    game.addLight(e.x, e.y, 200, '#ff6f4d', 1);
    game.shake(14, 0.4);
    global.Audio2.play('explode');
    if (U.dist(e.x, e.y, p.x, p.y) < 90) p.takeDamage(e.dmg, e.x, e.y);
    e._dead = true; e.killedByPlayer = false;
  }

  // ---------- BOSS AI ----------
  function updateBoss(e, game, dt, toP, d) {
    const p = game.player;
    e.bossTimer -= dt;
    e.attackTimer -= dt;
    // movement: drift toward player slowly
    const sp = e.speed * (e.enraged ? 1.5 : 1);
    e.vx = U.damp(e.vx, Math.cos(toP) * sp, 3, dt);
    e.vy = U.damp(e.vy, Math.sin(toP) * sp, 3, dt);
    e.x += e.vx * dt; e.y += e.vy * dt;
    const a = game.arena;
    e.x = U.clamp(e.x, -a + e.radius, a - e.radius);
    e.y = U.clamp(e.y, -a + e.radius, a - e.radius);

    if (!e.enraged && e.hp < e.maxHp * 0.4) { e.enraged = true; game.shake(20, 0.6); game.fx.shockwave(e.x, e.y, 220, e.color, 0.6, 6); global.Audio2.play('bossSpawn'); }

    if (e.attackTimer <= 0) {
      const pat = e.enraged ? U.rng.int(0, 2) : U.rng.int(0, 1);
      if (pat === 0) {
        // radial burst
        const n = e.enraged ? 28 : 18;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * U.TAU + e.wobble;
          game.spawnEnemyBullet(e.x, e.y, ang, 240, e.dmg * 0.5, e.color);
        }
        game.fx.shockwave(e.x, e.y, 80, e.color, 0.3, 4);
        global.Audio2.play('shootHeavy');
        e.attackTimer = e.enraged ? 1.6 : 2.4;
      } else if (pat === 1) {
        // aimed spread volley
        for (let i = -2; i <= 2; i++) game.spawnEnemyBullet(e.x, e.y, toP + i * 0.18, 360, e.dmg * 0.55, e.color);
        global.Audio2.play('laser');
        e.attackTimer = 1.4;
      } else {
        // summon minions
        for (let i = 0; i < 4; i++) {
          const ang = U.rng.angle();
          game.summonAt(e.x + Math.cos(ang) * 80, e.y + Math.sin(ang) * 80, 'swarm');
        }
        e.attackTimer = 3.2;
      }
    }
  }

  // ---------- drawing enemies ----------
  function drawEnemy(ctx, e, time) {
    ctx.save();
    ctx.translate(e.x, e.y);
    const hit = e.hitTimer > 0;
    const baseCol = e.color;
    const col = hit ? '#ffffff' : baseCol;
    const spawn = e.spawnT > 0 ? U.clamp(1 - e.spawnT / e.spawnDur, 0, 1) : 1;
    ctx.globalAlpha = e.spawnT > 0 ? spawn : 1;
    const scale = e.spawnT > 0 ? U.lerp(0.2, 1, spawn) : 1;
    ctx.scale(scale, scale);

    const r = e.radius;
    ctx.shadowBlur = e.isBoss ? 32 : (e.isElite ? 22 : 12);
    ctx.shadowColor = baseCol;
    ctx.lineWidth = e.isElite || e.isBoss ? 3 : 2;
    ctx.strokeStyle = col;
    ctx.fillStyle = hit ? 'rgba(255,255,255,.9)' : 'rgba(8,12,24,.85)';

    const rot = e.wobble * (e.isBoss ? 0.4 : 0.8);
    ctx.rotate(e.shape === 'square' ? rot * 0.3 : rot);

    drawShape(ctx, e.shape, r);
    ctx.fill(); ctx.stroke();

    // inner core
    ctx.rotate(-rot * 2);
    ctx.shadowBlur = 10; ctx.shadowColor = '#fff';
    ctx.fillStyle = hit ? '#fff' : baseCol;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, U.TAU); ctx.fill();

    if (e.isElite) {
      ctx.rotate(time * 1.5);
      ctx.strokeStyle = baseCol; ctx.lineWidth = 2; ctx.globalAlpha *= 0.7;
      ctx.beginPath(); ctx.arc(0, 0, r + 7, 0, Math.PI * 1.4); ctx.stroke();
    }
    ctx.restore();

    // boss hp ring
    if (e.isBoss) {
      ctx.save(); ctx.translate(e.x, e.y);
      const frac = e.hp / e.maxHp;
      ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, r + 12, 0, U.TAU); ctx.stroke();
      ctx.strokeStyle = e.enraged ? '#ff2a8d' : e.color; ctx.lineWidth = 5;
      ctx.shadowBlur = 14; ctx.shadowColor = ctx.strokeStyle;
      ctx.beginPath(); ctx.arc(0, 0, r + 12, -Math.PI / 2, -Math.PI / 2 + U.TAU * frac); ctx.stroke();
      ctx.restore();
    } else {
      // small hp bar when damaged
      if (e.hp < e.maxHp) {
        ctx.save(); ctx.translate(e.x, e.y - r - 9);
        const w = r * 1.8, frac = e.hp / e.maxHp;
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(-w / 2, 0, w, 3);
        ctx.fillStyle = e.color; ctx.fillRect(-w / 2, 0, w * frac, 3);
        ctx.restore();
      }
    }
  }

  function drawShape(ctx, shape, r) {
    ctx.beginPath();
    switch (shape) {
      case 'diamond':
        ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath(); break;
      case 'tri':
        ctx.moveTo(0, -r); ctx.lineTo(r * 0.9, r * 0.7); ctx.lineTo(-r * 0.9, r * 0.7); ctx.closePath(); break;
      case 'square':
        ctx.rect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6); break;
      case 'hex':
        for (let i = 0; i < 6; i++) { const a = (i / 6) * U.TAU; const fn = i ? 'lineTo' : 'moveTo'; ctx[fn](Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); break;
      case 'star':
        for (let i = 0; i < 10; i++) { const a = (i / 10) * U.TAU - Math.PI / 2; const rr = i % 2 ? r * 0.45 : r; const fn = i ? 'lineTo' : 'moveTo'; ctx[fn](Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); break;
      default:
        ctx.arc(0, 0, r, 0, U.TAU);
    }
  }

  global.Player = Player;
  global.ENEMY_TYPES = ENEMY_TYPES;
  global.EnemyLib = { updateEnemy, drawEnemy, BOSS_TYPES, bomberExplode };
})(window);
