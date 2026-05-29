/* ============================================================
   upgrades.js — augment pool + selection logic
   Global: window.Upgrades
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  // tier: common|rare|epic affects card style + weight
  // applies to player (p) and game (g)
  const POOL = [
    // ---- new weapons (only offered if not owned & under weapon cap) ----
    { id: 'w_shotgun', tier: 'rare', ico: '🔱', name: 'SCATTER GUN', desc: 'Equip a wide buckshot blaster.', weapon: 'shotgun' },
    { id: 'w_smg', tier: 'rare', ico: '⚡', name: 'RIPPER SMG', desc: 'Equip a rapid-fire bullet hose.', weapon: 'smg' },
    { id: 'w_rail', tier: 'epic', ico: '🎯', name: 'RAILGUN', desc: 'Equip a piercing long-range slug.', weapon: 'rail' },
    { id: 'w_orbit', tier: 'rare', ico: '🛰️', name: 'ORBITAL DRONES', desc: 'Spinning drones shred nearby foes.', weapon: 'orbit' },
    { id: 'w_lightning', tier: 'epic', ico: '🌩️', name: 'TESLA ARC', desc: 'Chain lightning to nearby enemies.', weapon: 'lightning' },

    // ---- stat upgrades (repeatable) ----
    { id: 'dmg', tier: 'common', ico: '🔥', name: 'OVERCLOCK', desc: '+18% damage to all weapons.', apply: (p) => { p.stats.damageMul *= 1.18; }, repeat: true, weight: 3 },
    { id: 'firerate', tier: 'common', ico: '💨', name: 'HYPERLOADER', desc: '+15% fire rate.', apply: (p) => { p.stats.fireRateMul *= 1.15; }, repeat: true, weight: 3 },
    { id: 'speed', tier: 'common', ico: '👟', name: 'SERVO LEGS', desc: '+12% move speed.', apply: (p) => { p.stats.moveSpeedMul *= 1.12; }, repeat: true, weight: 2 },
    { id: 'hp', tier: 'common', ico: '❤️', name: 'PLATING', desc: '+30 max HP and heal 30.', apply: (p) => { p.maxHp += 30; p.hp += 30; }, repeat: true, weight: 3 },
    { id: 'magnet', tier: 'common', ico: '🧲', name: 'MAGNETIC CORE', desc: '+45% XP pickup radius.', apply: (p) => { p.stats.pickupRadius *= 1.45; }, repeat: true, weight: 2 },
    { id: 'crit', tier: 'rare', ico: '🎲', name: 'TARGETING AI', desc: '+10% crit chance, +0.4x crit dmg.', apply: (p) => { p.stats.critChance += 0.1; p.stats.critMul += 0.4; }, repeat: true, weight: 2 },
    { id: 'projspeed', tier: 'common', ico: '🚀', name: 'RAIL ACCEL', desc: '+20% projectile speed & range.', apply: (p) => { p.stats.projSpeedMul *= 1.2; }, repeat: true, weight: 1 },
    { id: 'size', tier: 'rare', ico: '🔵', name: 'BIG SHOT', desc: '+25% projectile size & damage.', apply: (p) => { p.stats.sizeMul *= 1.25; p.stats.damageMul *= 1.06; }, repeat: true, weight: 1 },
    { id: 'dash', tier: 'rare', ico: '🌀', name: 'PHASE DRIVE', desc: '-25% dash cooldown.', apply: (p) => { p.stats.dashCdMul *= 0.75; }, repeat: true, weight: 1 },
    { id: 'regen', tier: 'rare', ico: '💚', name: 'NANO REPAIR', desc: '+1.5 HP/sec regeneration.', apply: (p) => { p.stats.regen += 1.5; }, repeat: true, weight: 1 },
    { id: 'lifesteal', tier: 'epic', ico: '🩸', name: 'VAMPIRE PROTOCOL', desc: 'Heal 4% of damage dealt.', apply: (p) => { p.stats.lifesteal += 0.04; }, repeat: true, weight: 1 },
    { id: 'xp', tier: 'rare', ico: '🧠', name: 'NEURAL UPLINK', desc: '+25% XP gain.', apply: (p) => { p.stats.xpMul *= 1.25; }, repeat: true, weight: 1 },
    { id: 'thorns', tier: 'epic', ico: '🛡️', name: 'REACTIVE ARMOR', desc: 'Contact deals 12% enemy max HP back.', apply: (p) => { p.stats.thorns += 0.12; }, repeat: true, weight: 1 },
    { id: 'glasscannon', tier: 'epic', ico: '💥', name: 'GLASS CANNON', desc: '+45% damage, -20 max HP.', apply: (p) => { p.stats.damageMul *= 1.45; p.maxHp = Math.max(20, p.maxHp - 20); p.hp = Math.min(p.hp, p.maxHp); }, repeat: true, weight: 1 },
  ];

  const TIER_WEIGHT = { common: 1, rare: 0.55, epic: 0.28 };
  const WEAPON_CAP = 5;

  function buildChoice(p, game) {
    const ownedWeapons = p.weapons.map((w) => w.id);
    const candidates = [];

    for (const u of POOL) {
      if (u.weapon) {
        if (ownedWeapons.includes(u.weapon)) continue;      // already have it
        if (p.weapons.length >= WEAPON_CAP) continue;        // weapon slots full
        candidates.push({ ...u, kind: 'newweapon' });
      } else {
        candidates.push({ ...u, kind: 'stat' });
      }
    }

    // weapon level-ups for owned weapons (not maxed)
    for (const w of p.weapons) {
      if (w.level < 8) {
        candidates.push({
          id: 'up_' + w.id, tier: w.level >= 5 ? 'epic' : 'rare', kind: 'weaponup', weaponInst: w,
          ico: '⬆️', name: w.def.name + ' LV' + (w.level + 1),
          desc: 'Upgrade your ' + w.def.name + ' weapon.', cardColor: w.def.color,
        });
      }
    }

    return candidates;
  }

  // weighted random pick of `n` distinct cards
  function roll(p, game, n) {
    n = n || 3;
    const candidates = buildChoice(p, game);
    const picks = [];
    const pool = candidates.slice();
    while (picks.length < n && pool.length) {
      let total = 0;
      for (const c of pool) total += (c.weight || 1) * (TIER_WEIGHT[c.tier] || 1);
      let r = U.rng() * total;
      let idx = 0;
      for (let i = 0; i < pool.length; i++) {
        r -= (pool[i].weight || 1) * (TIER_WEIGHT[pool[i].tier] || 1);
        if (r <= 0) { idx = i; break; }
      }
      picks.push(pool.splice(idx, 1)[0]);
    }
    // guarantee at least something
    if (!picks.length) picks.push({ id: 'heal', tier: 'common', kind: 'stat', ico: '❤️', name: 'EMERGENCY REPAIR', desc: 'Restore 50 HP.', apply: (pl) => pl.heal(50) });
    return picks;
  }

  function applyChoice(choice, p, game) {
    if (choice.kind === 'newweapon') {
      const inst = new global.WeaponInstance(choice.weapon);
      p.weapons.push(inst);
      if (choice.weapon === 'orbit') game.initOrbs(inst);
    } else if (choice.kind === 'weaponup') {
      choice.weaponInst.addLevel();
      if (choice.weaponInst.id === 'orbit') game.initOrbs(choice.weaponInst);
    } else if (choice.apply) {
      choice.apply(p, game);
    }
  }

  global.Upgrades = { roll, applyChoice, POOL, WEAPON_CAP };
})(window);
