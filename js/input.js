/* ============================================================
   input.js — keyboard, mouse, touch (virtual stick + dash)
   Global: window.Input
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  const Input = {
    keys: {},
    mouse: { x: 0, y: 0, down: false, rdown: false },
    // movement axis -1..1 (merged kbd + stick)
    moveX: 0, moveY: 0,
    aimX: 0, aimY: 0,        // world-space aim, set by game each frame fallback
    dashQueued: false,
    fireHeld: false,
    isTouch: false,
    _stick: { active: false, id: -1, ox: 0, oy: 0, dx: 0, dy: 0 },
    _canvas: null,
    onPause: null,
  };

  function init(canvas) {
    Input._canvas = canvas;

    global.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (Input.keys[k]) return; // ignore autorepeat for edge actions
      Input.keys[k] = true;
      if (k === ' ' || k === 'shift') Input.dashQueued = true;
      if (k === 'p' || k === 'escape') { if (Input.onPause) Input.onPause(); }
    });
    global.addEventListener('keyup', (e) => { Input.keys[e.key.toLowerCase()] = false; });
    global.addEventListener('blur', () => { Input.keys = {}; Input.mouse.down = false; });

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      Input.mouse.x = e.clientX - r.left;
      Input.mouse.y = e.clientY - r.top;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { Input.mouse.down = true; }
      if (e.button === 2) { Input.mouse.rdown = true; Input.dashQueued = true; }
    });
    global.addEventListener('mouseup', (e) => {
      if (e.button === 0) Input.mouse.down = false;
      if (e.button === 2) Input.mouse.rdown = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    setupTouch(canvas);
  }

  function setupTouch(canvas) {
    const stick = U.$('#touch-stick');
    const knob = U.$('#touch-knob');
    const dashBtn = U.$('#touch-dash');
    const touchUI = U.$('#touch-ui');
    if (!stick) return;

    const markTouch = () => {
      if (!Input.isTouch) { Input.isTouch = true; U.show(touchUI); }
    };
    global.addEventListener('touchstart', markTouch, { once: true });

    const stickStart = (e) => {
      markTouch();
      const t = e.changedTouches[0];
      const r = stick.getBoundingClientRect();
      Input._stick.active = true; Input._stick.id = t.identifier;
      Input._stick.ox = r.left + r.width / 2;
      Input._stick.oy = r.top + r.height / 2;
      e.preventDefault();
    };
    const stickMove = (e) => {
      if (!Input._stick.active) return;
      for (const t of e.changedTouches) {
        if (t.identifier !== Input._stick.id) continue;
        let dx = t.clientX - Input._stick.ox;
        let dy = t.clientY - Input._stick.oy;
        const max = 55;
        const len = Math.hypot(dx, dy) || 1;
        if (len > max) { dx = dx / len * max; dy = dy / len * max; }
        Input._stick.dx = dx / max; Input._stick.dy = dy / max;
        knob.style.transform = `translate(${dx}px,${dy}px)`;
      }
      e.preventDefault();
    };
    const stickEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === Input._stick.id) {
          Input._stick.active = false; Input._stick.dx = 0; Input._stick.dy = 0;
          knob.style.transform = 'translate(0,0)';
        }
      }
    };
    stick.addEventListener('touchstart', stickStart, { passive: false });
    stick.addEventListener('touchmove', stickMove, { passive: false });
    stick.addEventListener('touchend', stickEnd);
    stick.addEventListener('touchcancel', stickEnd);

    dashBtn.addEventListener('touchstart', (e) => { markTouch(); Input.dashQueued = true; e.preventDefault(); }, { passive: false });

    // touch aim: any touch on canvas not on controls aims & fires toward it
    canvas.addEventListener('touchstart', (e) => {
      markTouch();
      const t = e.changedTouches[0];
      const r = canvas.getBoundingClientRect();
      Input.mouse.x = t.clientX - r.left;
      Input.mouse.y = t.clientY - r.top;
      Input.mouse.down = true;
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      const t = e.changedTouches[0];
      const r = canvas.getBoundingClientRect();
      Input.mouse.x = t.clientX - r.left;
      Input.mouse.y = t.clientY - r.top;
    }, { passive: true });
    canvas.addEventListener('touchend', () => { Input.mouse.down = false; }, { passive: true });
  }

  // call each frame to merge inputs into move axis
  function update() {
    let mx = 0, my = 0;
    if (Input.keys['w'] || Input.keys['arrowup']) my -= 1;
    if (Input.keys['s'] || Input.keys['arrowdown']) my += 1;
    if (Input.keys['a'] || Input.keys['arrowleft']) mx -= 1;
    if (Input.keys['d'] || Input.keys['arrowright']) mx += 1;
    // normalize diagonal
    if (mx && my) { const k = 0.7071; mx *= k; my *= k; }
    // touch stick overrides if active
    if (Input._stick.active) { mx = Input._stick.dx; my = Input._stick.dy; }
    Input.moveX = mx; Input.moveY = my;
  }

  function consumeDash() { const d = Input.dashQueued; Input.dashQueued = false; return d; }

  Input.init = init;
  Input.update = update;
  Input.consumeDash = consumeDash;
  global.Input = Input;
})(window);
