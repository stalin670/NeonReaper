# NEON REAVER

A cyberpunk roguelike survival arena. Built with vanilla HTML, CSS, and Canvas 2D — **no build step, no dependencies, no backend**. Everything (graphics, sound, music) is generated procedurally in code.

## Play

Double-click **`index.html`** (or serve the folder). That's it. Runs from `file://` directly because it uses classic scripts, not ES modules.

## Controls

| Action | Keys |
|---|---|
| Move | `WASD` / Arrow keys |
| Aim | Mouse (weapons auto-fire toward the cursor) |
| Dash (i-frames) | `Space` / `Shift` / Right-click |
| Pause | `P` / `Esc` |
| Manual fire | Hold Left-click (or enable/disable auto-fire in Settings) |

Touch devices get a virtual stick + dash button automatically.

## Features

- **6 weapons** — Pulse, Scatter, Ripper SMG, Railgun, Orbital Drones, Tesla Arc — all stack and level up independently.
- **20+ augments** across common/rare/epic tiers, with one reroll per level-up.
- **Procedural waves** — difficulty scales with time, enemy mix shifts, elites and **bosses** (3 unique, with enrage phases) escalate every run.
- **Juice** — screen shake, hit-stop, additive neon glow, dynamic lights, particle bursts, shockwaves, floating damage numbers, combo multiplier, screen-space vignette + low-HP pulse.
- **Procedural audio** — WebAudio synthesis for every SFX plus an adaptive generative music bed that intensifies with on-screen pressure and bosses.
- **Local leaderboard**, pause menu, full settings (volumes, shake, particle density, lighting, auto-fire), how-to, game-over flow.
- **Performance** — object pooling for every entity, a spatial hash grid for collisions/separation, capped particle/light budgets, DPR-aware rendering, frame-time clamping.

## Architecture

Modular classic scripts, each a self-contained IIFE attaching to one global:

```
js/utils.js      math · seeded RNG · object pool · storage · DOM helpers
js/audio.js      procedural WebAudio SFX + generative music  (Audio2)
js/input.js      keyboard · mouse · touch virtual stick       (Input)
js/particles.js  pooled particles · floating text · shockwaves (FX)
js/weapons.js    weapon defs + per-weapon fire behavior        (WEAPONS)
js/entities.js   Player + enemy archetypes + AI + drawing      (Player, EnemyLib)
js/upgrades.js   augment pool + weighted roll/apply            (Upgrades)
js/spawner.js    procedural wave director + difficulty curve   (Spawner)
js/ui.js         menus · HUD · leaderboard · settings · cards  (UI)
js/game.js       core engine: loop · camera · pools · collisions · render (Game)
js/main.js       bootstrap
```

## Tests

Headless logic verification with stubbed DOM/canvas (no browser needed):

```
node test/smoke.js     # boots, runs a full session, all weapons, boss, death, leaderboard
node test/combat.js    # asserts damage/kill/xp/score/level/enemy-bullet paths
```
