/* ============================================================
   audio.js — fully procedural WebAudio engine (no asset files)
   SFX synthesis + generative cyberpunk music bed.
   Global: window.Audio2  (avoid clobbering window.Audio)
   ============================================================ */
(function (global) {
  'use strict';
  const U = global.U;

  const A = {
    ctx: null,
    master: null,
    sfxGain: null,
    musicGain: null,
    settings: { master: 0.7, sfx: 0.8, music: 0.5 },
    started: false,
    _musicTimer: 0,
    _step: 0,
    _intensity: 0, // 0..1 drives music density
  };

  function ensure() {
    if (A.ctx) return;
    const Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) return;
    A.ctx = new Ctx();
    A.master = A.ctx.createGain();
    A.sfxGain = A.ctx.createGain();
    A.musicGain = A.ctx.createGain();
    A.sfxGain.connect(A.master);
    A.musicGain.connect(A.master);
    A.master.connect(A.ctx.destination);
    applyVolumes();
  }

  function applyVolumes() {
    if (!A.ctx) return;
    A.master.gain.value = A.settings.master;
    A.sfxGain.gain.value = A.settings.sfx;
    A.musicGain.gain.value = A.settings.music * 0.5;
  }

  function resume() {
    ensure();
    if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume();
  }

  const now = () => (A.ctx ? A.ctx.currentTime : 0);

  /* ---------- low-level voice ---------- */
  function tone(opt) {
    if (!A.ctx) return;
    const t = now();
    const {
      type = 'sine', freq = 440, freqEnd = null, dur = 0.15,
      gain = 0.4, attack = 0.005, dest = A.sfxGain, detune = 0,
    } = opt;
    const osc = A.ctx.createOscillator();
    const g = A.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd != null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + dur);
    osc.detune.value = detune;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  // noise burst via buffer
  let _noiseBuf = null;
  function noiseBuffer() {
    if (_noiseBuf) return _noiseBuf;
    const len = A.ctx.sampleRate * 1.0;
    const buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    _noiseBuf = buf; return buf;
  }
  function noise(opt) {
    if (!A.ctx) return;
    const t = now();
    const { dur = 0.2, gain = 0.4, freq = 1200, q = 1, type = 'lowpass', dest = A.sfxGain } = opt;
    const src = A.ctx.createBufferSource();
    src.buffer = noiseBuffer();
    const filt = A.ctx.createBiquadFilter();
    filt.type = type; filt.frequency.value = freq; filt.Q.value = q;
    const g = A.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt); filt.connect(g); g.connect(dest);
    src.start(t); src.stop(t + dur + 0.02);
  }

  /* ---------- SFX library ---------- */
  const SFX = {
    shoot() { tone({ type: 'square', freq: 720, freqEnd: 240, dur: 0.08, gain: 0.12, attack: 0.001 }); },
    shootHeavy() { tone({ type: 'sawtooth', freq: 420, freqEnd: 90, dur: 0.16, gain: 0.2 }); noise({ dur: 0.08, gain: 0.1, freq: 800 }); },
    laser() { tone({ type: 'sawtooth', freq: 1400, freqEnd: 500, dur: 0.18, gain: 0.16, detune: 8 }); },
    railgun() { tone({ type: 'sawtooth', freq: 200, freqEnd: 2600, dur: 0.28, gain: 0.22 }); noise({ dur: 0.18, gain: 0.14, freq: 2400, q: 3 }); },
    hit() { tone({ type: 'square', freq: 320, freqEnd: 160, dur: 0.05, gain: 0.08 }); },
    kill() { tone({ type: 'triangle', freq: 520, freqEnd: 110, dur: 0.18, gain: 0.16 }); noise({ dur: 0.14, gain: 0.12, freq: 1400 }); },
    explode() { noise({ dur: 0.5, gain: 0.4, freq: 600, q: 0.6 }); tone({ type: 'sine', freq: 120, freqEnd: 40, dur: 0.5, gain: 0.3 }); },
    hurt() { tone({ type: 'sawtooth', freq: 240, freqEnd: 70, dur: 0.3, gain: 0.28 }); noise({ dur: 0.18, gain: 0.16, freq: 500 }); },
    dash() { tone({ type: 'sine', freq: 300, freqEnd: 900, dur: 0.18, gain: 0.18 }); noise({ dur: 0.12, gain: 0.1, freq: 3000, type: 'highpass' }); },
    pickup() { tone({ type: 'sine', freq: 880, freqEnd: 1320, dur: 0.08, gain: 0.07 }); },
    levelup() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone({ type: 'triangle', freq: f, dur: 0.25, gain: 0.18 }), i * 70)); },
    select() { tone({ type: 'square', freq: 660, freqEnd: 990, dur: 0.1, gain: 0.14 }); },
    ui() { tone({ type: 'sine', freq: 520, dur: 0.05, gain: 0.08 }); },
    bossSpawn() { tone({ type: 'sawtooth', freq: 70, freqEnd: 200, dur: 1.2, gain: 0.3 }); noise({ dur: 1.0, gain: 0.2, freq: 300, q: 0.5 }); },
    bossDie() { [220, 165, 110, 70].forEach((f, i) => setTimeout(() => { tone({ type: 'sawtooth', freq: f, freqEnd: f * 0.4, dur: 0.5, gain: 0.3 }); noise({ dur: 0.4, gain: 0.2, freq: 800 }); }, i * 140)); },
    combo(level) { const f = 440 + level * 60; tone({ type: 'triangle', freq: f, freqEnd: f * 1.4, dur: 0.1, gain: 0.1 }); },
    gameover() { [330, 247, 196, 147, 110].forEach((f, i) => setTimeout(() => tone({ type: 'sawtooth', freq: f, dur: 0.5, gain: 0.2 }), i * 180)); },
  };

  function play(name, ...args) {
    if (!A.ctx || A.settings.sfx <= 0) return;
    const fn = SFX[name];
    if (fn) fn(...args);
  }

  /* ---------- generative music ---------- */
  // minor-ish scale notes (Hz) — dark synthwave bass + arps
  const BASS = [55, 55, 73.42, 65.41]; // A1 A1 D2 C2
  const ARP = [220, 261.63, 329.63, 392, 329.63, 261.63];
  function musicTick(dt) {
    if (!A.ctx || A.settings.music <= 0) return;
    A._musicTimer -= dt;
    const stepDur = U.lerp(0.42, 0.22, A._intensity); // faster when intense
    if (A._musicTimer > 0) return;
    A._musicTimer = stepDur;
    const s = A._step++;
    // bass every step
    const bf = BASS[(s >> 1) % BASS.length];
    tone({ type: 'sawtooth', freq: bf, dur: stepDur * 1.6, gain: 0.16, attack: 0.02, dest: A.musicGain });
    tone({ type: 'sine', freq: bf / 2, dur: stepDur * 1.6, gain: 0.12, dest: A.musicGain });
    // arp picks up with intensity
    if (A._intensity > 0.15 && (s % 2 === 0 || A._intensity > 0.5)) {
      const af = ARP[s % ARP.length] * (A._intensity > 0.7 ? 2 : 1);
      tone({ type: 'square', freq: af, dur: stepDur * 0.7, gain: 0.05 + 0.05 * A._intensity, dest: A.musicGain });
    }
    // hi-hat-ish noise on offbeats
    if (s % 2 === 1) noise({ dur: 0.05, gain: 0.03 + 0.04 * A._intensity, freq: 8000, type: 'highpass', dest: A.musicGain });
    // kick on beat
    if (s % 2 === 0) tone({ type: 'sine', freq: 110, freqEnd: 40, dur: 0.18, gain: 0.18 + 0.1 * A._intensity, dest: A.musicGain });
  }

  // public API
  global.Audio2 = {
    resume,
    play,
    tick(dt) { musicTick(dt); },
    setIntensity(v) { A._intensity = U.clamp(v, 0, 1); },
    setVolumes(v) { Object.assign(A.settings, v); applyVolumes(); },
    get settings() { return A.settings; },
    get ready() { return !!A.ctx; },
  };
})(window);
