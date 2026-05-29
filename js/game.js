/* ============================================================
   game.js — core engine: loop, camera, pools, collisions,
   weapons, lighting, rendering, state machine
   Global: window.Game
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  const GRID_CELL = 72;

  function Game(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.viewW = 0; this.viewH = 0;
    this.zoom = 1;
    this.arena = 1500; // half-extent of square arena

    this.state = 'menu';
    this.time = 0;          // real wall time
    this.lastT = 0;

    // camera / juice
    this.cam = { x: 0, y: 0 };
    this.shakeAmt = 0; this.shakeT = 0; this.shakeScale = 1;
    this.hitStopTimer = 0;
    this.lightingOn = true;
    this.autofire = true;

    // gameplay state
    this.score = 0;
    this.combo = 0; this.comboTimer = 0; this.bestCombo = 1;
    this.kills = 0; this.bosses = 0;
    this.pendingLevelUps = 0;
    this.boss = null;
    this.activeWeaponColor = '#21e6ff';
    this.lights = [];
    this.arcs = [];

    // subsystems
    this.fx = new global.FX(this);
    this.player = new global.Player(this);
    this.spawner = new global.Spawner(this);

    // pools
    this.enemies = new U.Pool(() => blankEnemy(), null);
    this.bullets = new U.Pool(() => blankBullet(), null);
    this.eBullets = new U.Pool(() => blankEBullet(), null);
    this.orbs = new U.Pool(() => blankOrb(), null); // xp + heal pickups

    this.grid = new Map();

    this.resize();
    global.addEventListener('resize', () => this.resize());
  }

  /* ---------- blank pool objects ---------- */
  function blankEnemy() {
    return { x: 0, y: 0, vx: 0, vy: 0, hp: 1, maxHp: 1, radius: 12, speed: 80, dmg: 10,
      xp: 1, score: 10, color: '#fff', shape: 'diamond', behavior: 'chase',
      isElite: false, isBoss: false, fireTimer: 0, fireRate: 1.5, bulletSpeed: 300, bulletDmg: 8,
      wobble: 0, knockX: 0, knockY: 0, hitTimer: 0, boost: 1, spawnT: 0, spawnDur: 0.4,
      name: '', enraged: false, bossTimer: 0, attackTimer: 2, _orbCd: 0, _dead: false, killedByPlayer: true };
  }
  function blankBullet() {
    return { x: 0, y: 0, vx: 0, vy: 0, speed: 600, angle: 0, dmg: 10, life: 1, maxLife: 1,
      pierce: 0, size: 4, color: '#21e6ff', crit: false, trail: false, _hit: [], _dead: false };
  }
  function blankEBullet() {
    return { x: 0, y: 0, vx: 0, vy: 0, dmg: 8, life: 4, size: 5, color: '#ff2a8d', _dead: false };
  }
  function blankOrb() {
    return { x: 0, y: 0, vx: 0, vy: 0, value: 1, type: 'xp', pulse: 0, magnet: false, _dead: false };
  }

  /* ---------- sizing ---------- */
  Game.prototype.resize = function () {
    this.viewW = global.innerWidth;
    this.viewH = global.innerHeight;
    this.dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
    this.canvas.style.width = this.viewW + 'px';
    this.canvas.style.height = this.viewH + 'px';
    // zoom: scale down a touch on tiny screens so you see more
    this.zoom = U.clamp(Math.min(this.viewW, this.viewH) / 720, 0.62, 1.1);
  };

  Game.prototype.screenToWorld = function (sx, sy) {
    return {
      x: (sx - this.viewW / 2) / this.zoom + this.cam.x,
      y: (sy - this.viewH / 2) / this.zoom + this.cam.y,
    };
  };

  /* ---------- state control ---------- */
  Game.prototype.setUI = function (ui) { this.ui = ui; };

  Game.prototype.start = function () {
    U.reseed((Date.now() & 0xffffffff) >>> 0);
    this.player.reset();
    this.player.weapons.push(new global.WeaponInstance('pulse'));
    this.spawner.reset();
    this.fx.reset();
    this.enemies.clear(); this.bullets.clear(); this.eBullets.clear(); this.orbs.clear();
    this.lights.length = 0; this.arcs.length = 0;
    this.score = 0; this.combo = 0; this.comboTimer = 0; this.bestCombo = 1;
    this.kills = 0; this.bosses = 0; this.pendingLevelUps = 0; this.boss = null;
    this.cam.x = 0; this.cam.y = 0; this.shakeAmt = 0; this.hitStopTimer = 0;
    this.state = 'playing';
    global.Audio2.resume();
    global.Audio2.setIntensity(0.1);
    this.ui.startHUD();
    this.ui.renderWeapons(this.player);
  };

  Game.prototype.togglePause = function () {
    if (this.state === 'playing') { this.state = 'paused'; this.ui.showPause(true); }
    else if (this.state === 'paused') { this.state = 'playing'; this.ui.showPause(false); }
  };

  Game.prototype.abandon = function () {
    this.ui.showPause(false);
    this.state = 'menu';
    this.ui.showMenu();
  };

  Game.prototype.onLevelUp = function () {
    this.pendingLevelUps++;
    if (this.state === 'playing') this.enterLevelUp();
  };
  Game.prototype.enterLevelUp = function () {
    this.state = 'levelup';
    this.ui.showLevelUp(this.player.level);
  };
  Game.prototype.resumeFromLevelUp = function () {
    this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
    if (this.pendingLevelUps > 0) this.enterLevelUp();
    else this.state = 'playing';
  };

  Game.prototype.onPlayerDeath = function () {
    this.shake(28, 0.7);
    this.fx.shockwave(this.player.x, this.player.y, 260, '#ff2a8d', 0.7, 6);
    this.fx.burst(this.player.x, this.player.y, 70, { color: ['#ff2a8d', '#21e6ff', '#fff'], speedMin: 80, speedMax: 460, glow: 18, lifeMin: 0.4, lifeMax: 1.0 });
    this.addLight(this.player.x, this.player.y, 320, '#ff2a8d', 1);
    this.hitStop(0.18);
    this.state = 'dead';
    if (this.bestCombo < this.comboMul()) this.bestCombo = this.comboMul();
    const stats = { time: this.spawner.time, score: this.score, level: this.player.level, kills: this.kills, bestCombo: this.bestCombo, bosses: this.bosses };
    setTimeout(() => this.ui.showGameOver(stats), 700);
  };

  /* ---------- combo ---------- */
  Game.prototype.comboMul = function () { return 1 + Math.min(this.combo, 60) * 0.05; };
  Game.prototype.resetCombo = function () { this.combo = 0; this.comboTimer = 0; };
  Game.prototype.addCombo = function () {
    this.combo++; this.comboTimer = 2.6;
    const m = this.comboMul();
    if (m > this.bestCombo) this.bestCombo = m;
    if (this.combo % 5 === 0) global.Audio2.play('combo', this.combo / 5);
  };

  /* ---------- camera & juice ---------- */
  Game.prototype.shake = function (amt, time) {
    this.shakeAmt = Math.max(this.shakeAmt, amt);
    this.shakeT = Math.max(this.shakeT, time);
  };
  Game.prototype.hitStop = function (t) { this.hitStopTimer = Math.max(this.hitStopTimer, t); };
  Game.prototype.addLight = function (x, y, r, color, intensity) {
    if (!this.lightingOn || this.lights.length > 240) return;
    this.lights.push({ x, y, r, color, intensity });
  };

  /* ---------- spawning ---------- */
  Game.prototype.spawnEnemy = function (type, x, y, diff, isElite) {
    const def = global.ENEMY_TYPES[type];
    const e = this.enemies.get();
    e.isBoss = false; e.isElite = !!isElite; e._dead = false; e.killedByPlayer = true;
    e.x = x; e.y = y; e.vx = 0; e.vy = 0;
    const em = isElite ? 3.2 : 1;
    e.maxHp = def.hp * diff * em;
    e.hp = e.maxHp;
    e.radius = def.radius * (isElite ? 1.5 : 1);
    e.speed = def.speed * (isElite ? 0.88 : 1);
    e.dmg = def.dmg * (1 + (diff - 1) * 0.32);
    e.xp = def.xp * (isElite ? 4 : 1);
    e.score = Math.round(def.score * (isElite ? 4 : 1));
    e.color = def.color; e.shape = def.shape; e.behavior = def.behavior;
    e.fireRate = def.fireRate || 1.5; e.fireTimer = e.fireRate * U.rng.range(0.5, 1);
    e.bulletSpeed = def.bulletSpeed || 300; e.bulletDmg = (def.bulletDmg || 8) * (1 + (diff - 1) * 0.3);
    e.wobble = U.rng.angle(); e.knockX = 0; e.knockY = 0; e.hitTimer = 0; e.boost = 1; e._orbCd = 0;
    e.spawnDur = 0.4; e.spawnT = 0.4;
    if (isElite) {
      this.fx.shockwave(x, y, 60, def.color, 0.4, 3);
      this.fx.burst(x, y, 18, { color: def.color, speedMin: 40, speedMax: 200, glow: 14 });
    }
    return e;
  };
  Game.prototype.summonAt = function (x, y, type) {
    return this.spawnEnemy(type, x, y, this.spawner.diff(), false);
  };

  Game.prototype.spawnBoss = function (def, x, y, diff) {
    const e = this.enemies.get();
    e.isBoss = true; e.isElite = false; e._dead = false; e.killedByPlayer = true;
    e.x = x; e.y = y; e.vx = 0; e.vy = 0;
    e.maxHp = def.hp * Math.max(1, diff * 0.55);
    e.hp = e.maxHp;
    e.radius = def.radius; e.speed = def.speed; e.dmg = def.dmg * (1 + (diff - 1) * 0.2);
    e.xp = def.xp; e.score = def.score; e.color = def.color; e.shape = 'hex'; e.behavior = 'boss';
    e.name = def.name; e.enraged = false; e.bossTimer = 0; e.attackTimer = 2.5;
    e.wobble = 0; e.knockX = 0; e.knockY = 0; e.hitTimer = 0; e.spawnDur = 0.5; e.spawnT = 0.5;
    this.boss = e;
    this.shake(18, 0.6);
    this.fx.shockwave(x, y, 200, def.color, 0.7, 6);
    this.addLight(x, y, 360, def.color, 1);
    global.Audio2.play('bossSpawn');
    global.Audio2.setIntensity(1);
    return e;
  };

  Game.prototype.spawnEnemyBullet = function (x, y, ang, speed, dmg, color) {
    const b = this.eBullets.get();
    b._dead = false;
    b.x = x; b.y = y; b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed;
    b.dmg = dmg; b.life = 4.5; b.size = 5; b.color = color || '#ff2a8d';
    return b;
  };

  Game.prototype.spawnBullet = function (ox, oy, angle, stats) {
    const p = this.player;
    const b = this.bullets.get();
    b._dead = false; b._hit.length = 0;
    b.x = ox; b.y = oy; b.angle = angle;
    b.speed = stats.speed * p.stats.projSpeedMul;
    b.vx = Math.cos(angle) * b.speed; b.vy = Math.sin(angle) * b.speed;
    b.maxLife = b.life = stats.life;
    b.size = stats.size * p.stats.sizeMul;
    b.pierce = stats.pierce;
    b.color = this.activeWeaponColor;
    b.trail = false;
    // crit
    let dmg = stats.dmg * p.stats.damageMul * this.comboMul();
    b.crit = U.rng() < p.stats.critChance;
    if (b.crit) dmg *= p.stats.critMul;
    b.dmg = dmg;
    return b;
  };

  Game.prototype.initOrbs = function (inst) {
    inst.orbs = [];
    for (let i = 0; i < inst.stats.count; i++) inst.orbs.push({ x: 0, y: 0 });
  };

  /* ---------- damage / death ---------- */
  Game.prototype.damageEnemy = function (e, dmg, fromX, fromY, byProjectile, crit) {
    if (e._dead || e.spawnT > 0) return;
    e.hp -= dmg;
    e.hitTimer = 1;
    const big = crit || dmg > 40;
    this.fx.text(e.x, e.y - e.radius - 4, Math.round(dmg) + (crit ? '!' : ''), crit ? '#ffb028' : '#fff', crit ? 20 : 14);
    this.fx.burst(e.x, e.y, crit ? 8 : 4, { color: e.color, speedMin: 30, speedMax: 140, glow: 8, lifeMin: 0.12, lifeMax: 0.3, rMin: 1, rMax: 2.5 });
    if (byProjectile && fromX != null) {
      const a = U.angle(fromX, fromY, e.x, e.y);
      const k = e.isBoss ? 0 : (e.isElite ? 60 : 150);
      e.knockX += Math.cos(a) * k; e.knockY += Math.sin(a) * k;
    }
    if (this.player.stats.lifesteal > 0) this.player.heal(dmg * this.player.stats.lifesteal);
    global.Audio2.play('hit');
    if (e.hp <= 0) this.killEnemy(e);
  };

  Game.prototype.killEnemy = function (e) {
    if (e._dead) return;
    e._dead = true;
    this.kills++;
    this.addCombo();
    const gained = Math.round(e.score * this.comboMul());
    this.score += gained;

    if (e.isBoss) {
      this.bosses++;
      this.score += 500;
      this.shake(26, 0.8);
      this.hitStop(0.12);
      this.fx.shockwave(e.x, e.y, 320, e.color, 0.9, 8);
      this.fx.burst(e.x, e.y, 110, { color: [e.color, '#fff', '#21e6ff'], speedMin: 100, speedMax: 560, glow: 20, lifeMin: 0.5, lifeMax: 1.2, shape: 'spark' });
      this.addLight(e.x, e.y, 420, e.color, 1);
      global.Audio2.play('bossDie');
      // xp explosion + heal
      for (let i = 0; i < 24; i++) this.dropOrb(e.x, e.y, 'xp', e.xp / 24, true);
      this.dropOrb(e.x, e.y, 'heal', 40, true);
      this.boss = null;
      this.spawner.onBossDead();
      global.Audio2.setIntensity(0.4);
      this.fx.text(e.x, e.y - 40, 'BOSS DOWN +500', '#ffb028', 26);
    } else {
      this.shake(e.isElite ? 8 : 3, 0.18);
      this.fx.burst(e.x, e.y, e.isElite ? 30 : 14, { color: [e.color, '#fff'], speedMin: 60, speedMax: e.isElite ? 340 : 240, glow: 14, lifeMin: 0.25, lifeMax: 0.6, shape: 'spark' });
      this.fx.shockwave(e.x, e.y, e.isElite ? 70 : 34, e.color, 0.3, 2);
      this.addLight(e.x, e.y, e.radius * 5, e.color, 0.7);
      global.Audio2.play('kill');
      // xp orbs
      const orbCount = e.isElite ? 5 : (e.xp > 4 ? 3 : 1);
      for (let i = 0; i < orbCount; i++) this.dropOrb(e.x, e.y, 'xp', e.xp / orbCount);
      if (e.isElite || U.rng() < 0.015) this.dropOrb(e.x, e.y, 'heal', e.isElite ? 18 : 12);
    }
    if (gained) this.fx.text(e.x, e.y + e.radius, '+' + gained, '#a6ff3d', 13);
  };

  Game.prototype.dropOrb = function (x, y, type, value, scatter) {
    const o = this.orbs.get();
    o._dead = false; o.type = type; o.value = value; o.magnet = false; o.pulse = U.rng();
    o.x = x; o.y = y;
    const a = U.rng.angle(); const sp = scatter ? U.rng.range(60, 260) : U.rng.range(30, 130);
    o.vx = Math.cos(a) * sp; o.vy = Math.sin(a) * sp;
    return o;
  };

  /* ---------- spatial grid ---------- */
  Game.prototype.cellKey = function (cx, cy) { return cx * 100000 + cy; };
  Game.prototype.buildGrid = function () {
    this.grid.clear();
    const a = this.enemies.active;
    for (let i = 0; i < a.length; i++) {
      const e = a[i];
      const cx = Math.floor(e.x / GRID_CELL), cy = Math.floor(e.y / GRID_CELL);
      const k = this.cellKey(cx, cy);
      let arr = this.grid.get(k);
      if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(e);
    }
  };
  // call fn for each enemy near (x,y)
  Game.prototype.forNear = function (x, y, fn) {
    const cx = Math.floor(x / GRID_CELL), cy = Math.floor(y / GRID_CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const arr = this.grid.get(this.cellKey(gx, gy));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) fn(arr[i]);
      }
    }
  };

  /* ---------- weapons update ---------- */
  Game.prototype.updateWeapons = function (dt) {
    const p = this.player;
    const aim = p.aim;
    const muzzle = 18;
    const ox = p.x + Math.cos(aim) * muzzle, oy = p.y + Math.sin(aim) * muzzle;

    for (let i = 0; i < p.weapons.length; i++) {
      const w = p.weapons[i];
      const s = w.stats;

      if (w.id === 'orbit') { this.updateOrbit(w, dt); continue; }
      if (w.id === 'lightning') { this.updateLightning(w, dt); continue; }

      w.timer -= dt;
      const cd = s.cooldown / p.stats.fireRateMul;
      const wantFire = this.autofire || global.Input.mouse.down;
      if (w.timer <= 0 && wantFire) {
        w.timer = cd;
        this.activeWeaponColor = w.def.color;
        w.def.fire(this, s, ox, oy, aim);
        if (w.def.sfx) global.Audio2.play(w.def.sfx);
        // muzzle flash
        this.fx.burst(ox, oy, 4, { color: w.def.color, angle: aim, spread: 0.5, speedMin: 60, speedMax: 180, lifeMin: 0.06, lifeMax: 0.14, glow: 10, shape: 'spark' });
        this.addLight(ox, oy, 90, w.def.color, 0.6);
      }
    }
  };

  Game.prototype.updateOrbit = function (w, dt) {
    const p = this.player;
    const s = w.stats;
    if (!w.orbs || w.orbs.length !== s.count) this.initOrbs(w);
    w.orbAngle += dt * s.rate;
    for (let i = 0; i < w.orbs.length; i++) {
      const a = w.orbAngle + (i / w.orbs.length) * U.TAU;
      const ox = p.x + Math.cos(a) * s.radius;
      const oy = p.y + Math.sin(a) * s.radius;
      w.orbs[i].x = ox; w.orbs[i].y = oy;
      this.addLight(ox, oy, 60, w.def.color, 0.4);
      // damage enemies overlapping
      this.forNear(ox, oy, (e) => {
        if (e._dead || e.spawnT > 0) return;
        if (U.dist2(ox, oy, e.x, e.y) < (e.radius + s.size) * (e.radius + s.size)) {
          if (!e._orbCd || e._orbCd <= 0) {
            e._orbCd = 0.35;
            const dmg = s.dmg * p.stats.damageMul * this.comboMul();
            this.damageEnemy(e, dmg, ox, oy, true, false);
          }
        }
      });
    }
  };

  Game.prototype.updateLightning = function (w, dt) {
    const p = this.player;
    const s = w.stats;
    w.timer -= dt;
    const cd = s.cooldown / p.stats.fireRateMul;
    if (w.timer > 0) return;
    // find nearest enemy in range
    let first = null, bestD = s.range * s.range;
    const a = this.enemies.active;
    for (let i = 0; i < a.length; i++) {
      const e = a[i];
      if (e._dead || e.spawnT > 0) continue;
      const d = U.dist2(p.x, p.y, e.x, e.y);
      if (d < bestD) { bestD = d; first = e; }
    }
    if (!first) return;
    w.timer = cd;
    global.Audio2.play(w.def.sfx);
    let cx = p.x, cy = p.y;
    const chained = [];
    let target = first;
    const dmg = s.dmg * p.stats.damageMul * this.comboMul();
    for (let c = 0; c < s.chains && target; c++) {
      this.arcs.push({ x1: cx, y1: cy, x2: target.x, y2: target.y, life: 0.16, color: w.def.color });
      this.addLight(target.x, target.y, 80, w.def.color, 0.8);
      this.damageEnemy(target, dmg * Math.pow(0.85, c), cx, cy, false, false);
      chained.push(target);
      cx = target.x; cy = target.y;
      // next nearest not chained within 220
      let next = null, nd = 220 * 220;
      for (let i = 0; i < a.length; i++) {
        const e = a[i];
        if (e._dead || e.spawnT > 0 || chained.indexOf(e) >= 0) continue;
        const d = U.dist2(cx, cy, e.x, e.y);
        if (d < nd) { nd = d; next = e; }
      }
      target = next;
    }
  };

  /* ---------- main update ---------- */
  Game.prototype.update = function (dt) {
    if (this.state !== 'playing') return;

    // hit-stop: freeze sim briefly but keep it short
    if (this.hitStopTimer > 0) { this.hitStopTimer -= dt; return; }

    this.lights.length = 0;
    global.Input.update();

    // dash input
    if (global.Input.consumeDash()) this.player.tryDash();

    this.player.update(dt);
    this.spawner.update(dt);
    this.updateWeapons(dt);

    this.buildGrid();
    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updateEnemyBullets(dt);
    this.updateOrbsPickups(dt);

    // combo decay
    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) this.combo = 0; }

    // music intensity from pressure
    if (!this.spawner.bossActive) {
      const pressure = U.clamp(this.enemyCount() / 70 + this.spawner.time / 300, 0.1, 0.95);
      global.Audio2.setIntensity(pressure);
    }

    // arcs decay
    for (let i = this.arcs.length - 1; i >= 0; i--) { this.arcs[i].life -= dt; if (this.arcs[i].life <= 0) this.arcs.splice(i, 1); }

    this.fx.update(dt);

    // camera follow + slight lead toward aim
    const lead = 60;
    const tx = this.player.x + Math.cos(this.player.aim) * lead * 0.5;
    const ty = this.player.y + Math.sin(this.player.aim) * lead * 0.5;
    this.cam.x = U.damp(this.cam.x, tx, 7, dt);
    this.cam.y = U.damp(this.cam.y, ty, 7, dt);

    // shake decay
    if (this.shakeT > 0) { this.shakeT -= dt; this.shakeAmt = U.damp(this.shakeAmt, 0, 8, dt); }
    else this.shakeAmt = 0;

    global.Audio2.tick(dt);
  };

  Game.prototype.enemyCount = function () { return this.enemies.active.length; };

  Game.prototype.updateEnemies = function (dt) {
    const a = this.enemies.active;
    const lib = global.EnemyLib;
    for (let i = 0; i < a.length; i++) {
      const e = a[i];
      if (e._dead) continue;
      if (e._orbCd > 0) e._orbCd -= dt;
      lib.updateEnemy(e, this, dt);
      // separation (cheap, neighbors only, skip boss)
      if (!e.isBoss) {
        this.forNear(e.x, e.y, (o) => {
          if (o === e || o._dead) return;
          const dx = e.x - o.x, dy = e.y - o.y;
          const d2 = dx * dx + dy * dy;
          const min = e.radius + o.radius;
          if (d2 < min * min && d2 > 0.01) {
            const d = Math.sqrt(d2); const push = (min - d) / d * 0.5;
            e.x += dx * push; e.y += dy * push;
          }
        });
      }
    }
    this.enemies.sweep();
  };

  Game.prototype.updateBullets = function (dt) {
    const a = this.bullets.active;
    const aMax = this.arena + 60;
    for (let i = 0; i < a.length; i++) {
      const b = a[i];
      b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.life <= 0 || b.x < -aMax || b.x > aMax || b.y < -aMax || b.y > aMax) { b._dead = true; continue; }
      // trail
      if (b.trail) this.fx.burst(b.x, b.y, 1, { color: b.color, speedMin: 0, speedMax: 10, lifeMin: 0.1, lifeMax: 0.2, glow: 8, rMin: 2, rMax: 3.5 });
      // light for big bullets
      // collisions
      let hitSomething = false;
      this.forNear(b.x, b.y, (e) => {
        if (b._dead || e._dead || e.spawnT > 0) return;
        if (b._hit.indexOf(e) >= 0) return;
        const rr = e.radius + b.size;
        if (U.dist2(b.x, b.y, e.x, e.y) < rr * rr) {
          this.damageEnemy(e, b.dmg, b.x - b.vx * 0.01, b.y - b.vy * 0.01, true, b.crit);
          b._hit.push(e);
          hitSomething = true;
          if (b.pierce > 0) b.pierce--;
          else b._dead = true;
        }
      });
      if (hitSomething) {
        this.fx.burst(b.x, b.y, 3, { color: ['#fff', b.color], speedMin: 40, speedMax: 160, lifeMin: 0.08, lifeMax: 0.18, glow: 10, shape: 'spark' });
      }
    }
    this.bullets.sweep();
  };

  Game.prototype.updateEnemyBullets = function (dt) {
    const a = this.eBullets.active;
    const p = this.player;
    const aMax = this.arena + 40;
    for (let i = 0; i < a.length; i++) {
      const b = a[i];
      b.life -= dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.life <= 0 || b.x < -aMax || b.x > aMax || b.y < -aMax || b.y > aMax) { b._dead = true; continue; }
      if (U.dist2(b.x, b.y, p.x, p.y) < (p.radius + b.size) * (p.radius + b.size)) {
        p.takeDamage(b.dmg, b.x, b.y);
        this.fx.burst(b.x, b.y, 8, { color: b.color, speedMin: 40, speedMax: 160, glow: 10 });
        b._dead = true;
      }
    }
    this.eBullets.sweep();
  };

  Game.prototype.updateOrbsPickups = function (dt) {
    const a = this.orbs.active;
    const p = this.player;
    const pr = p.stats.pickupRadius;
    let collectedXP = 0, pickupSound = false;
    for (let i = 0; i < a.length; i++) {
      const o = a[i];
      o.pulse += dt * 4;
      const d2 = U.dist2(o.x, o.y, p.x, p.y);
      if (o.magnet || d2 < pr * pr) {
        o.magnet = true;
        const a2 = U.angle(o.x, o.y, p.x, p.y);
        const pull = U.lerp(420, 900, U.clamp(1 - Math.sqrt(d2) / pr, 0, 1));
        o.vx = U.damp(o.vx, Math.cos(a2) * pull, 12, dt);
        o.vy = U.damp(o.vy, Math.sin(a2) * pull, 12, dt);
      } else {
        o.vx *= Math.pow(0.9, dt * 60); o.vy *= Math.pow(0.9, dt * 60);
      }
      o.x += o.vx * dt; o.y += o.vy * dt;
      if (d2 < (p.radius + 8) * (p.radius + 8)) {
        o._dead = true;
        if (o.type === 'xp') { collectedXP += o.value; pickupSound = true; }
        else { p.heal(o.value); global.Audio2.play('pickup'); this.fx.burst(p.x, p.y, 10, { color: '#a6ff3d', speedMin: 30, speedMax: 120, glow: 12 }); }
      }
    }
    if (collectedXP > 0) {
      this.player.gainXP(collectedXP);
      if (pickupSound) global.Audio2.play('pickup');
      this.fx.burst(p.x, p.y, 3, { color: '#21e6ff', speedMin: 20, speedMax: 90, lifeMin: 0.1, lifeMax: 0.25, glow: 8 });
    }
    this.orbs.sweep();
  };

  /* ====================== RENDER ====================== */
  Game.prototype.render = function () {
    const ctx = this.ctx;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // background fill
    ctx.fillStyle = '#04050a';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.save();
    // shake
    let sx = 0, sy = 0;
    if (this.shakeAmt > 0.2) {
      const s = this.shakeAmt * this.shakeScale;
      sx = (U.rng() - 0.5) * s; sy = (U.rng() - 0.5) * s;
    }
    ctx.translate(this.viewW / 2 + sx, this.viewH / 2 + sy);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    this.drawBackground(ctx);
    this.drawArenaBorder(ctx);
    this.drawOrbs(ctx);
    this.drawArcs(ctx);
    this.drawEnemyBullets(ctx);
    this.drawBullets(ctx);
    this.drawEnemies(ctx);
    if (this.state !== 'dead' && this.state !== 'menu') this.player.draw(ctx);
    this.fx.draw(ctx);
    if (this.lightingOn) this.drawLights(ctx);
    this.fx.drawText(ctx);

    ctx.restore();
    this.drawVignette(ctx);
  };

  Game.prototype.drawBackground = function (ctx) {
    const view = this.visibleBounds();
    const step = 80;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(33,230,255,0.05)';
    ctx.beginPath();
    const x0 = Math.floor(view.l / step) * step, x1 = view.r;
    for (let x = x0; x <= x1; x += step) { ctx.moveTo(x, view.t); ctx.lineTo(x, view.b); }
    const y0 = Math.floor(view.t / step) * step, y1 = view.b;
    for (let y = y0; y <= y1; y += step) { ctx.moveTo(view.l, y); ctx.lineTo(view.r, y); }
    ctx.stroke();
    // brighter major lines
    ctx.strokeStyle = 'rgba(157,75,255,0.07)';
    ctx.beginPath();
    const big = 400;
    for (let x = Math.floor(view.l / big) * big; x <= view.r; x += big) { ctx.moveTo(x, view.t); ctx.lineTo(x, view.b); }
    for (let y = Math.floor(view.t / big) * big; y <= view.b; y += big) { ctx.moveTo(view.l, y); ctx.lineTo(view.r, y); }
    ctx.stroke();
  };

  Game.prototype.visibleBounds = function () {
    const hw = this.viewW / 2 / this.zoom, hh = this.viewH / 2 / this.zoom;
    return { l: this.cam.x - hw, r: this.cam.x + hw, t: this.cam.y - hh, b: this.cam.y + hh };
  };

  Game.prototype.drawArenaBorder = function (ctx) {
    const a = this.arena;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,42,141,0.6)';
    ctx.lineWidth = 3; ctx.shadowBlur = 22; ctx.shadowColor = '#ff2a8d';
    ctx.strokeRect(-a, -a, a * 2, a * 2);
    // hazard hatching corners
    ctx.restore();
  };

  Game.prototype.drawOrbs = function (ctx) {
    const a = this.orbs.active;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < a.length; i++) {
      const o = a[i];
      const col = o.type === 'xp' ? '#21e6ff' : '#a6ff3d';
      const r = (o.type === 'xp' ? 3.4 : 5) + Math.sin(o.pulse) * 0.8;
      ctx.shadowBlur = 12; ctx.shadowColor = col; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, U.TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
  };

  Game.prototype.drawArcs = function (ctx) {
    if (!this.arcs.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const arc of this.arcs) {
      const a = U.clamp(arc.life / 0.16, 0, 1);
      ctx.globalAlpha = a;
      ctx.strokeStyle = arc.color; ctx.lineWidth = 2.5; ctx.shadowBlur = 14; ctx.shadowColor = arc.color;
      // jagged lightning
      ctx.beginPath();
      const segs = 6;
      ctx.moveTo(arc.x1, arc.y1);
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        const mx = U.lerp(arc.x1, arc.x2, t) + (U.rng() - 0.5) * 18;
        const my = U.lerp(arc.y1, arc.y2, t) + (U.rng() - 0.5) * 18;
        ctx.lineTo(mx, my);
      }
      ctx.lineTo(arc.x2, arc.y2); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = 'source-over';
  };

  Game.prototype.drawBullets = function (ctx) {
    const a = this.bullets.active;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < a.length; i++) {
      const b = a[i];
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(b.angle);
      ctx.shadowBlur = 12; ctx.shadowColor = b.color; ctx.fillStyle = b.crit ? '#fff' : b.color;
      const len = U.clamp(b.speed * 0.012, b.size, b.size * 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, len, b.size, 0, 0, U.TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
  };

  Game.prototype.drawEnemyBullets = function (ctx) {
    const a = this.eBullets.active;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < a.length; i++) {
      const b = a[i];
      ctx.shadowBlur = 12; ctx.shadowColor = b.color; ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.size, 0, U.TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y, b.size * 0.4, 0, U.TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
  };

  Game.prototype.drawEnemies = function (ctx) {
    const a = this.enemies.active;
    const lib = global.EnemyLib;
    // orbit weapons render orbs here for layering
    for (let i = 0; i < a.length; i++) lib.drawEnemy(ctx, a[i], this.time);
    // draw orbit orbs
    for (const w of this.player.weapons) {
      if (w.id === 'orbit' && w.orbs) {
        ctx.globalCompositeOperation = 'lighter';
        for (const orb of w.orbs) {
          ctx.shadowBlur = 16; ctx.shadowColor = w.def.color; ctx.fillStyle = w.def.color;
          ctx.beginPath(); ctx.arc(orb.x, orb.y, w.stats.size, 0, U.TAU); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(orb.x, orb.y, w.stats.size * 0.4, 0, U.TAU); ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
      }
    }
  };

  Game.prototype.drawLights = function (ctx) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.lights.length; i++) {
      const L = this.lights[i];
      const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
      const c = U.hexRGB(L.color);
      g.addColorStop(0, U.rgba(c, 0.22 * L.intensity));
      g.addColorStop(0.5, U.rgba(c, 0.08 * L.intensity));
      g.addColorStop(1, U.rgba(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  Game.prototype.drawVignette = function (ctx) {
    const g = ctx.createRadialGradient(this.viewW / 2, this.viewH / 2, this.viewH * 0.35, this.viewW / 2, this.viewH / 2, this.viewH * 0.85);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    // low-hp red pulse
    const p = this.player;
    if (this.state === 'playing' && p.hp / p.maxHp < 0.3) {
      const a = (0.2 + Math.sin(this.time * 6) * 0.12) * (1 - p.hp / p.maxHp / 0.3);
      ctx.fillStyle = 'rgba(255,42,141,' + U.clamp(a, 0, 0.4) + ')';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
  };

  /* ---------- loop ---------- */
  Game.prototype.frame = function (t) {
    const now = t / 1000;
    let dt = now - this.lastT;
    this.lastT = now;
    if (dt > 0.05) dt = 0.05; // clamp big gaps
    if (dt < 0) dt = 0;
    this.time += dt;

    this.update(dt);
    this.render();
    if (this.state === 'playing' || this.state === 'dead') this.ui.updateHUD(this);

    requestAnimationFrame((tt) => this.frame(tt));
  };

  Game.prototype.run = function () {
    this.lastT = performance.now() / 1000;
    requestAnimationFrame((t) => this.frame(t));
  };

  global.Game = Game;
})(window);
