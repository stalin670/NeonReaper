/* ============================================================
   weapons.js — weapon definitions + per-weapon fire behavior
   Weapons fire by spawning bullets via game.spawnBullet(...)
   Global: window.WEAPONS (map) + window.WeaponInstance
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  // Each weapon def:
  //  id,name,color,dot(hud color)
  //  base: {dmg, cooldown, speed, life, count, spread, pierce, size}
  //  fire(game, inst, ox, oy, aimAngle): spawn bullets
  //  levelUp(inst): mutate stats per level
  const WEAPONS = {
    pulse: {
      id: 'pulse', name: 'PULSE', color: '#21e6ff',
      base: { dmg: 11, cooldown: 0.34, speed: 720, life: 0.9, count: 1, spread: 0.05, pierce: 0, size: 4 },
      sfx: 'shoot',
      fire(game, s, ox, oy, aim) {
        const spread = s.count > 1 ? 0.16 : s.spread;
        for (let i = 0; i < s.count; i++) {
          const off = s.count > 1 ? U.lerp(-spread, spread, i / (s.count - 1)) : (Math.random() - 0.5) * s.spread;
          game.spawnBullet(ox, oy, aim + off, s);
        }
      },
      levelUp(s, lvl) {
        s.dmg += 5; s.cooldown = Math.max(0.12, s.cooldown - 0.025);
        if (lvl % 2 === 0) s.count += 1;
        if (lvl === 5) s.pierce += 1;
      },
    },

    shotgun: {
      id: 'shotgun', name: 'SCATTER', color: '#ffb028',
      base: { dmg: 8, cooldown: 0.62, speed: 640, life: 0.4, count: 6, spread: 0.55, pierce: 0, size: 3.4 },
      sfx: 'shootHeavy',
      fire(game, s, ox, oy, aim) {
        for (let i = 0; i < s.count; i++) {
          const off = (Math.random() - 0.5) * s.spread + U.lerp(-s.spread / 2, s.spread / 2, i / s.count);
          const b = game.spawnBullet(ox, oy, aim + off, s);
          b.speed = s.speed * U.lerp(0.8, 1.15, Math.random());
        }
      },
      levelUp(s, lvl) { s.dmg += 3; s.count += 2; s.cooldown = Math.max(0.3, s.cooldown - 0.03); },
    },

    smg: {
      id: 'smg', name: 'RIPPER', color: '#a6ff3d',
      base: { dmg: 6, cooldown: 0.09, speed: 820, life: 0.7, count: 1, spread: 0.12, pierce: 0, size: 2.6 },
      sfx: 'shoot',
      fire(game, s, ox, oy, aim) {
        const off = (Math.random() - 0.5) * s.spread;
        game.spawnBullet(ox, oy, aim + off, s);
      },
      levelUp(s, lvl) { s.dmg += 2; s.cooldown = Math.max(0.04, s.cooldown - 0.008); s.spread = Math.max(0.04, s.spread - 0.01); },
    },

    rail: {
      id: 'rail', name: 'RAILGUN', color: '#ff2a8d',
      base: { dmg: 46, cooldown: 1.15, speed: 1500, life: 0.7, count: 1, spread: 0, pierce: 6, size: 6 },
      sfx: 'railgun',
      fire(game, s, ox, oy, aim) {
        const b = game.spawnBullet(ox, oy, aim, s);
        b.trail = true; b.color = '#ff2a8d';
        game.fx.shockwave(ox, oy, 40, '#ff2a8d', 0.25, 2);
      },
      levelUp(s, lvl) { s.dmg += 22; s.pierce += 2; s.cooldown = Math.max(0.55, s.cooldown - 0.08); },
    },

    orbit: {
      id: 'orbit', name: 'DRONES', color: '#9d4bff',
      base: { dmg: 10, cooldown: 999, speed: 0, life: 999, count: 2, spread: 0, pierce: 9999, size: 9, radius: 78, rate: 2.4 },
      sfx: null,
      // orbit weapon doesn't spawn projectiles; game handles via inst.orbs
      fire() {},
      levelUp(s, lvl) { s.count += 1; s.dmg += 6; s.radius += 8; s.rate += 0.3; },
    },

    lightning: {
      id: 'lightning', name: 'TESLA', color: '#21e6ff',
      base: { dmg: 18, cooldown: 0.85, speed: 0, life: 0, count: 1, spread: 0, pierce: 0, size: 0, range: 300, chains: 3 },
      sfx: 'laser',
      // handled specially in game.updateWeapons (instant hitscan chain)
      fire() {},
      levelUp(s, lvl) { s.dmg += 9; s.chains += 1; s.cooldown = Math.max(0.4, s.cooldown - 0.06); s.range += 20; },
    },
  };

  // instance wraps a weapon def with mutable stats + cooldown timer
  function WeaponInstance(defId) {
    const def = WEAPONS[defId];
    this.def = def;
    this.id = defId;
    this.level = 1;
    this.timer = 0;
    this.stats = Object.assign({}, def.base);
    this.orbs = []; // for orbit
    this.orbAngle = 0;
  }
  WeaponInstance.prototype.addLevel = function () {
    this.level++;
    this.def.levelUp(this.stats, this.level);
  };

  global.WEAPONS = WEAPONS;
  global.WeaponInstance = WeaponInstance;
})(window);
