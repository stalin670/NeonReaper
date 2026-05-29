/* ============================================================
   spawner.js — procedural wave director + difficulty scaling
   Global: window.Spawner
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  function Spawner(game) {
    this.game = game;
    this.reset();
  }

  Spawner.prototype.reset = function () {
    this.time = 0;
    this.spawnTimer = 0;
    this.wave = 1;
    this.waveTimer = 0;
    this.bossActive = false;
    this.bossCount = 0;
    this.nextBossTime = 75; // first boss
    this.eliteTimer = 22;
  };

  // difficulty multiplier on hp/dmg grows with time + boss kills
  Spawner.prototype.diff = function () {
    return 1 + this.time / 70 + this.bossCount * 0.6;
  };

  Spawner.prototype.availableTypes = function () {
    const list = [];
    for (const k in global.ENEMY_TYPES) {
      if (this.time >= global.ENEMY_TYPES[k].minTime) list.push(k);
    }
    return list;
  };

  // weighting: more swarm/grunt early, shift toward tank/shooter later
  Spawner.prototype.pickType = function () {
    const types = this.availableTypes();
    const rng = U.rng;
    const weights = types.map((t) => {
      switch (t) {
        case 'grunt': return 5;
        case 'swarm': return this.time > 30 ? 4 : 2;
        case 'shooter': return 2.5;
        case 'tank': return this.time > 80 ? 2.5 : 1.2;
        case 'bomber': return 2;
        default: return 1;
      }
    });
    let total = weights.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    for (let i = 0; i < types.length; i++) { r -= weights[i]; if (r <= 0) return types[i]; }
    return types[0];
  };

  Spawner.prototype.spawnInterval = function () {
    // faster spawns over time, floor at 0.18s
    return Math.max(0.18, 1.25 - this.time * 0.011);
  };

  // how many enemies to drop per spawn tick
  Spawner.prototype.batchSize = function () {
    return 1 + Math.floor(this.time / 45) + (U.rng() < 0.3 ? 1 : 0);
  };

  Spawner.prototype.update = function (dt) {
    const g = this.game;
    this.time += dt;
    this.wave = 1 + Math.floor(this.time / 30);

    // boss scheduling
    if (!this.bossActive && this.time >= this.nextBossTime) {
      this.spawnBoss();
    }

    if (!this.bossActive) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && g.enemyCount() < this.maxEnemies()) {
        this.spawnTimer = this.spawnInterval();
        const n = this.batchSize();
        for (let i = 0; i < n; i++) this.spawnNormal();
      }
      // elite timer
      this.eliteTimer -= dt;
      if (this.eliteTimer <= 0) {
        this.eliteTimer = U.rng.range(18, 30);
        this.spawnNormal(true);
      }
    } else {
      // during boss, light trickle of minions
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && g.enemyCount() < 40) {
        this.spawnTimer = 2.2;
        this.spawnNormal();
      }
    }
  };

  Spawner.prototype.maxEnemies = function () {
    return Math.min(180, 40 + Math.floor(this.time));
  };

  // spawn position: at ring around player, just off-screen-ish but inside arena
  Spawner.prototype.spawnPos = function () {
    const p = this.game.player;
    const ang = U.rng.angle();
    const r = U.rng.range(420, 620);
    const a = this.game.arena - 30;
    return {
      x: U.clamp(p.x + Math.cos(ang) * r, -a, a),
      y: U.clamp(p.y + Math.sin(ang) * r, -a, a),
    };
  };

  Spawner.prototype.spawnNormal = function (forceElite) {
    const type = this.pickType();
    const pos = this.spawnPos();
    const isElite = forceElite || (this.time > 40 && U.rng() < 0.04);
    this.game.spawnEnemy(type, pos.x, pos.y, this.diff(), isElite);
  };

  Spawner.prototype.spawnBoss = function () {
    this.bossActive = true;
    const idx = Math.min(this.bossCount, global.EnemyLib.BOSS_TYPES.length - 1);
    const def = global.EnemyLib.BOSS_TYPES[idx];
    const cycle = Math.floor(this.bossCount / global.EnemyLib.BOSS_TYPES.length);
    const pos = this.spawnPos();
    this.game.spawnBoss(def, pos.x, pos.y, this.diff() * (1 + cycle * 0.5));
  };

  Spawner.prototype.onBossDead = function () {
    this.bossActive = false;
    this.bossCount++;
    // next boss sooner as run progresses, min 50s
    this.nextBossTime = this.time + Math.max(50, 80 - this.bossCount * 5);
  };

  global.Spawner = Spawner;
})(window);
