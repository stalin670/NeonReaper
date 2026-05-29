/* ============================================================
   main.js — bootstrap. Wires everything and starts the loop.
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  function boot() {
    const canvas = U.$('#game');
    const game = new global.Game(canvas);
    const ui = new global.UI(game);
    game.setUI(ui);

    // re-apply settings now that fx exists
    ui.applySettings();

    global.Input.init(canvas);
    global.Input.onPause = () => {
      if (game.state === 'playing' || game.state === 'paused') {
        global.Audio2.play('ui');
        game.togglePause();
      }
    };

    // resume audio on first interaction (autoplay policy)
    const kick = () => { global.Audio2.resume(); global.removeEventListener('pointerdown', kick); global.removeEventListener('keydown', kick); };
    global.addEventListener('pointerdown', kick);
    global.addEventListener('keydown', kick);

    game.run();
    setTimeout(() => ui.hideLoading(), 650);
    ui.showMenu();

    // expose for debugging
    global.__NR = game;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
