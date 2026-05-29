/* ============================================================
   ui.js — DOM menus, HUD binding, leaderboard, settings, cards
   Global: window.UI (constructed with game)
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;
  const $ = U.$;

  const LB_KEY = 'neonreaver.leaderboard.v1';
  const SET_KEY = 'neonreaver.settings.v1';

  function UI(game) {
    this.game = game;
    this.el = {
      hud: $('#hud'),
      hpFill: $('#hp-fill'), hpLabel: $('#hp-label'),
      xpFill: $('#xp-fill'), xpLabel: $('#xp-label'),
      timer: $('#timer'), wave: $('#wave-tag'),
      score: $('#score'), combo: $('#combo'),
      dashMeter: $('#dash-meter'), dashFill: $('#dash-fill'),
      weaponList: $('#weapon-list'),
      bossBar: $('#boss-bar'), bossName: $('#boss-name'), bossFill: $('#boss-fill'),
      menu: $('#menu'), levelup: $('#levelup'), pause: $('#pause'),
      gameover: $('#gameover'), howto: $('#howto'), board: $('#board'), settings: $('#settings'),
      cards: $('#upgrade-cards'), lvlNum: $('#lvl-num'),
      rerollBtn: $('#btn-reroll'), rerollCount: $('#reroll-count'),
      loading: $('#loading'),
    };
    this.rerolls = 1;
    this.currentChoices = null;
    this.loadSettings();
    this.bind();
  }

  UI.prototype.loadSettings = function () {
    const s = U.Store.get(SET_KEY, {
      master: 70, sfx: 80, music: 50, shake: 100, particles: 100, lighting: true, autofire: true,
    });
    this.settings = s;
    $('#set-vol').value = s.master; $('#set-sfx').value = s.sfx; $('#set-music').value = s.music;
    $('#set-shake').value = s.shake; $('#set-particles').value = s.particles;
    $('#set-lighting').checked = s.lighting; $('#set-autofire').checked = s.autofire;
    this.applySettings();
  };

  UI.prototype.applySettings = function () {
    const s = this.settings;
    global.Audio2.setVolumes({ master: s.master / 100, sfx: s.sfx / 100, music: s.music / 100 });
    this.game.shakeScale = s.shake / 100;
    this.game.lightingOn = !!s.lighting;
    this.game.autofire = !!s.autofire;
    if (this.game.fx) this.game.fx.density = U.clamp(s.particles / 100, 0.2, 1.5);
  };

  UI.prototype.saveSettings = function () { U.Store.set(SET_KEY, this.settings); };

  UI.prototype.bind = function () {
    const g = this.game, self = this;
    const click = (sel, fn) => U.on($(sel), 'click', () => { global.Audio2.resume(); global.Audio2.play('ui'); fn(); });

    click('#btn-play', () => g.start());
    click('#btn-retry', () => g.start());
    click('#btn-menu', () => self.showMenu());
    click('#btn-how', () => { U.hide(self.el.menu); U.show(self.el.howto); });
    click('#btn-how-back', () => { U.hide(self.el.howto); U.show(self.el.menu); });
    click('#btn-board', () => { U.hide(self.el.menu); self.renderBoard(); U.show(self.el.board); });
    click('#btn-board-back', () => { U.hide(self.el.board); U.show(self.el.menu); });
    click('#btn-settings', () => { self._setReturn = self.el.menu; U.hide(self.el.menu); U.show(self.el.settings); });
    click('#btn-pause-settings', () => { self._setReturn = self.el.pause; U.hide(self.el.pause); U.show(self.el.settings); });
    click('#btn-settings-back', () => { U.hide(self.el.settings); U.show(self._setReturn || self.el.menu); });
    click('#btn-resume', () => g.togglePause());
    click('#btn-quit', () => { g.abandon(); });
    click('#btn-reroll', () => self.doReroll());
    click('#btn-savescore', () => self.saveScore());

    // settings inputs
    const wire = (id, key, transform) => U.on($(id), 'input', (e) => {
      self.settings[key] = transform ? transform(e.target) : Number(e.target.value);
      self.applySettings(); self.saveSettings();
    });
    wire('#set-vol', 'master'); wire('#set-sfx', 'sfx'); wire('#set-music', 'music');
    wire('#set-shake', 'shake'); wire('#set-particles', 'particles');
    wire('#set-lighting', 'lighting', (t) => t.checked);
    wire('#set-autofire', 'autofire', (t) => t.checked);

    U.on($('#name-input'), 'keydown', (e) => { if (e.key === 'Enter') self.saveScore(); });
  };

  UI.prototype.hideLoading = function () { U.hide(this.el.loading); };

  UI.prototype.showMenu = function () {
    ['levelup', 'pause', 'gameover', 'howto', 'board', 'settings'].forEach((k) => U.hide(this.el[k]));
    U.hide(this.el.hud); U.hide(this.el.bossBar);
    // clear field so the menu has a calm animated backdrop
    const g = this.game;
    g.state = 'menu';
    g.enemies.clear(); g.bullets.clear(); g.eBullets.clear(); g.orbs.clear();
    g.fx.reset(); g.boss = null; g.lights.length = 0; g.arcs.length = 0;
    global.Audio2.setIntensity(0.06);
    U.show(this.el.menu);
  };

  UI.prototype.startHUD = function () {
    U.hide(this.el.menu); U.hide(this.el.gameover);
    U.show(this.el.hud);
    this.rerolls = 1;
  };

  // ---- HUD per-frame ----
  UI.prototype.updateHUD = function (g) {
    const p = g.player;
    const hpFrac = U.clamp(p.hp / p.maxHp, 0, 1);
    this.el.hpFill.style.width = (hpFrac * 100) + '%';
    this.el.hpLabel.textContent = Math.ceil(p.hp) + ' / ' + p.maxHp;
    const xpFrac = U.clamp(p.xp / p.xpNext, 0, 1);
    this.el.xpFill.style.width = (xpFrac * 100) + '%';
    this.el.xpLabel.textContent = 'LV ' + p.level;
    this.el.timer.textContent = U.fmtTime(g.spawner.time);
    this.el.wave.textContent = (g.spawner.bossActive ? 'BOSS FIGHT' : 'WAVE ' + g.spawner.wave);
    this.el.score.textContent = U.fmtNum(g.score);

    const cm = g.comboMul();
    this.el.combo.textContent = 'x' + cm.toFixed(1);
    this.el.combo.className = g.combo > 18 ? 'combo-fire' : g.combo > 6 ? 'combo-hot' : 'combo-idle';

    const dashFrac = p.dashCd > 0 ? 1 - p.dashCd / (1.15 * p.stats.dashCdMul) : 1;
    this.el.dashFill.style.width = (dashFrac * 100) + '%';
    this.el.dashMeter.classList.toggle('ready', p.dashCd <= 0);

    if (g.boss && g.boss.alive !== false && !g.boss._dead) {
      U.show(this.el.bossBar);
      this.el.bossName.textContent = g.boss.name + (g.boss.enraged ? ' // ENRAGED' : '');
      this.el.bossFill.style.width = U.clamp(g.boss.hp / g.boss.maxHp, 0, 1) * 100 + '%';
    } else U.hide(this.el.bossBar);
  };

  UI.prototype.renderWeapons = function (p) {
    const html = p.weapons.map((w) =>
      `<div class="weapon-chip"><span class="dot" style="background:${w.def.color};color:${w.def.color}"></span>${w.def.name}<span class="lvl">L${w.level}</span></div>`
    ).join('');
    this.el.weaponList.innerHTML = html;
  };

  // ---- level up ----
  UI.prototype.showLevelUp = function (level) {
    this.rerolls = 1; // one reroll per level-up
    this.el.lvlNum.textContent = level;
    this.currentChoices = global.Upgrades.roll(this.game.player, this.game, 3);
    this.renderCards();
    this.el.rerollCount.textContent = this.rerolls;
    this.el.rerollBtn.style.display = this.rerolls > 0 ? '' : 'none';
    U.show(this.el.levelup);
    global.Audio2.play('levelup');
  };

  UI.prototype.renderCards = function () {
    const self = this;
    this.el.cards.innerHTML = '';
    this.currentChoices.forEach((c) => {
      const card = document.createElement('div');
      card.className = 'card ' + (c.tier || 'common');
      const color = c.cardColor || (c.tier === 'epic' ? '#ffb028' : c.tier === 'rare' ? '#9d4bff' : '#21e6ff');
      card.style.setProperty('--c', color);
      card.innerHTML =
        `<div class="ico">${c.ico}</div>` +
        `<div class="cname">${c.name}</div>` +
        `<div class="cdesc">${c.desc}</div>` +
        `<div class="ctier">${(c.tier || 'common').toUpperCase()}</div>`;
      U.on(card, 'click', () => self.pickCard(c));
      this.el.cards.appendChild(card);
    });
  };

  UI.prototype.pickCard = function (choice) {
    global.Audio2.play('select');
    global.Upgrades.applyChoice(choice, this.game.player, this.game);
    this.renderWeapons(this.game.player);
    U.hide(this.el.levelup);
    this.game.resumeFromLevelUp();
  };

  UI.prototype.doReroll = function () {
    if (this.rerolls <= 0) return;
    this.rerolls--;
    global.Audio2.play('ui');
    this.currentChoices = global.Upgrades.roll(this.game.player, this.game, 3);
    this.renderCards();
    this.el.rerollCount.textContent = this.rerolls;
    if (this.rerolls <= 0) this.el.rerollBtn.style.display = 'none';
  };

  // ---- pause ----
  UI.prototype.showPause = function (show) {
    if (show) U.show(this.el.pause); else U.hide(this.el.pause);
  };

  // ---- game over ----
  UI.prototype.showGameOver = function (stats) {
    this.el.gameover.querySelector('#go-stats').innerHTML =
      `<span>TIME SURVIVED</span><b>${U.fmtTime(stats.time)}</b>` +
      `<span>SCORE</span><b>${U.fmtNum(stats.score)}</b>` +
      `<span>LEVEL</span><b>${stats.level}</b>` +
      `<span>KILLS</span><b>${stats.kills}</b>` +
      `<span>BEST COMBO</span><b>x${stats.bestCombo.toFixed(1)}</b>` +
      `<span>BOSSES SLAIN</span><b>${stats.bosses}</b>`;
    this._pendingScore = stats;
    const board = this.getBoard();
    const isHigh = board.length < 10 || stats.score > (board[board.length - 1] ? board[board.length - 1].score : 0);
    const newhigh = $('#go-newhigh'), namerow = $('#namerow');
    if (isHigh && stats.score > 0) { U.show(newhigh); U.show(namerow); $('#name-input').focus(); }
    else { U.hide(newhigh); U.hide(namerow); }
    U.hide(this.el.hud); U.hide(this.el.bossBar);
    U.show(this.el.gameover);
    global.Audio2.play('gameover');
  };

  UI.prototype.saveScore = function () {
    if (!this._pendingScore) return;
    let name = ($('#name-input').value || 'REAVER').toUpperCase().slice(0, 10).replace(/[^A-Z0-9 _-]/g, '');
    if (!name) name = 'REAVER';
    const board = this.getBoard();
    const entry = { name, score: this._pendingScore.score, time: this._pendingScore.time, level: this._pendingScore.level, ts: this.game.time };
    board.push(entry);
    board.sort((a, b) => b.score - a.score);
    const top = board.slice(0, 10);
    U.Store.set(LB_KEY, top);
    this._lastEntry = entry;
    U.hide($('#namerow')); U.hide($('#go-newhigh'));
    global.Audio2.play('select');
    this._pendingScore = null;
  };

  UI.prototype.getBoard = function () { return U.Store.get(LB_KEY, []); };

  UI.prototype.renderBoard = function () {
    const board = this.getBoard();
    const list = $('#board-list');
    if (!board.length) { list.innerHTML = '<div class="board-empty">NO RUNS LOGGED YET // BE THE FIRST</div>'; return; }
    list.innerHTML = board.map((e) => {
      const me = this._lastEntry && e.name === this._lastEntry.name && e.score === this._lastEntry.score ? ' me' : '';
      return `<li class="${me}"><span class="bname">${e.name}</span><span class="bscore">${U.fmtNum(e.score)}</span></li>`;
    }).join('');
  };

  global.UI = UI;
})(window);
