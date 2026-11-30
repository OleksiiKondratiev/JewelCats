/* =========================================================
   💎 Jewel Blast — a colorful match-3 game
   DOM shell: rendering, HUD, input, timers. All match-3 rules
   live in engine.js (single source of truth, unit-tested) —
   see BUG-008. Never re-implement a rule here.
   ========================================================= */

(() => {
  // ---- Config ----
  const SIZE = 8;                 // 8x8 grid
  const GEM_TYPES = 6;            // number of jewel colors
  const START_TIME = 60;
  // FEAT-16: max moves per run — chosen in Options (10 / 20 / 40 / off).
  // `null` = no limit (off). Default 20. Persists across runs (not per-run).
  let maxMoves = 20;
  // ---- Scoring rule (single, documented here; engine.js scoreFor() is the implementation) ----
  // points = clearedCells × MATCH_BASE × (1 + chain × CHAIN_BONUS / 100)
  // `clearedCells` = the size of clearAll (the set actually removed):
  //   matched cells + blast cells, minus the birth cells of newly-created specials.
  // Blast cells are counted at the current chain level — a blast does NOT itself
  // open a new chain; the cascade it causes does (chain advances per cascade).
  const MATCH_BASE = 60;          // points per cell removed
  const CHAIN_BONUS = 25;         // percent per chain level multiplier step

  // ---- High-score persistence (FEAT-08) ----
  // Single localStorage key; read on boot, written in endGame. Null-safe —
  // private-browsing / disabled storage falls back to 0 and never persists.
  const HIGH_SCORE_KEY = 'jewelcats.highscore';

  // ---- Score-to-beat stage ladder (FEAT-08) ----
  // Tunable in one place (not in engine.js — a game-state concern, not a rule).
  // Each stage awards a bonus on top of the matched score; the final stage ends
  // the run with "🎉 You won!".
  const STAGE_LADDER = [
    { threshold: 3000, bonus: 500 },
    { threshold: 6000, bonus: 750 },
    { threshold: 10000, bonus: 1000 },
    { threshold: 15000, bonus: 1500 }
  ];

  const CAT_IMAGES = [
    '1_red_cat.png',
    '1_yellow_cat.png',
    '1_green_cat.png',
    '1_blue_cat.png',
    '1_purple_cat.png',
    '1_orange_cat.png'
  ];         // per chain level multiplier step

  // Per-type neon particle palette (FEAT-01) — one color per cat type.
  const GEM_COLORS = ['#ff4d6d', '#ffd23f', '#4ade80', '#4cc9f0', '#c77dff', '#ff9f45'];

  // ---- DOM ----
  const boardEl = document.getElementById('board');
  const scoreEl = document.getElementById('score');
  const movesEl = document.getElementById('moves');
  const timerEl = document.getElementById('timer');
  const overlay = document.getElementById('overlay');
  const ovTitle = document.getElementById('ov-title');
  const ovText = document.getElementById('ov-text');
  const ovFinal = document.getElementById('final-score');
  const startBtn = document.getElementById('start-btn');
  const startPauseBtn = document.getElementById('start-pause-btn');
  const optionsBtn = document.getElementById('options-btn');
  const helpBtn = document.getElementById('help-btn');
  const menuOverlay = document.getElementById('menu-overlay');
  const optionsPanel = document.getElementById('options-panel');
  const helpPanel = document.getElementById('help-panel');
  const optionsCloseBtn = document.getElementById('options-close-btn');
  const helpCloseBtn = document.getElementById('help-close-btn');
  const timerToggle = document.getElementById('timer-toggle');
  const maxMovesSlider = document.getElementById('max-moves-slider');
  const maxMovesValue = document.getElementById('max-moves-value');
  const soundToggle = document.getElementById('sound-toggle');
  const musicToggle = document.getElementById('music-toggle');
  const muteAllToggle = document.getElementById('mute-all-toggle');
  const musicThemeSelect = document.getElementById('music-theme-select');
  const resetHighScoreBtn = document.getElementById('reset-high-score-btn');
  const highScoreEl = document.getElementById('high-score');
  const stageEl = document.getElementById('stage');

  // ---- State ----
  let grid = [];                 // grid[row][col] = gem object | null
  let selected = null;           // {r, c} of selected gem
  let busy = false;              // true while animating / resolving
  let score = 0;
  let moves = 0;
  let timeLeft = 0;
  let timerId = null;
  // Explicit game state machine: 'idle' (boot) -> 'playing' -> 'paused' -> 'over'
  let state = 'idle';
  // Monotonic run token: every scheduled async step captures it and no-ops
  // once it changes (pause / endGame / new game). BUG-006.
  let runId = 0;
  // Menu session bookkeeping: a modal menu (Options / Help) is the visible
  // surface over the board. While it is open the footer is inert and the run is
  // frozen — the menu open/close path is the single source of state truth.
  let menuOpen = false;
  let menuPausedByUs = false;
  // Live timer toggle (FEAT-06): when off the clock freezes, shows ∞ and never
  // ends the run on timeout. Persists across games (FEAT-10) — never reset by startGame.
  let timerEnabled = true;
  // High score (FEAT-08): lifetime record — read on boot, written in endGame,
  // NOT reset on a new game (only via the Options reset button).
  let highScore = loadHighScore();
  // Unified mute (FEAT-08): silences both audio channels (sound + music) at once.
  // Persists across games (FEAT-10) — never reset by startGame. The individual
  // toggles are untouched and honored again when the mute is turned off.
  let muteAll = false;
  // Prior Sound/Music state saved when mute-all engages (FEAT-11) — restored on
  // release so the individual toggles come back exactly as they were.
  let prevAudio = null;
  // Score-to-beat stage ladder (FEAT-08): 0 = not started; 1..4 = stages reached.
  // Per-run only — reset to 0 on each startGame.
  let stageIndex = 0;

  // ---- High-score persistence (FEAT-08) ----
  // Read on boot; written in endGame. Null-safe — private browsing / disabled
  // storage falls back to 0 and never persists.
  function loadHighScore() {
    try {
      const raw = localStorage.getItem(HIGH_SCORE_KEY);
      const n = raw === null ? 0 : parseInt(raw, 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (e) { return 0; }
  }
  function saveHighScore() {
    try { localStorage.setItem(HIGH_SCORE_KEY, String(highScore)); } catch (e) { /* no persistence */ }
  }

  // A gem: { type: 0..GEM_TYPES-1, special: null | 'line' | 'bomb' | 'cross' | 'diagonal' | 'rainbow', dir: null | 'h' | 'v' | 'd+' | 'd-', id }
  // `dir` records the orientation the gem was created with: 'h' = clears its row,
  // 'v' = clears its column (BUG-002); 'd+' = slope +1 diagonal, 'd-' = slope -1
  // diagonal (FEAT-03). 'cross' and 'rainbow' carry dir: null.
  let gemSeq = 0;

  // ---- Engine binding (single source of truth for the rules) ----
  const E = window.JewelEngine;

  // ---- Shared AudioContext (FEAT-04/05): one context for the whole game ----
  // Lazy — created on the first Start click (autoplay gating) and resumed after
  // a tab switch. Every consumer (sfx, music) goes through this module so the
  // game never holds two contexts.
  const audioCtx = (() => {
    let ctx = null;
    function ensure() {
      if (ctx) {
        if (ctx.state === 'suspended') ctx.resume();   // tab switch / autoplay
        return ctx;
      }
      if (typeof AudioContext === 'undefined') return null;
      try { ctx = new AudioContext(); } catch (e) { ctx = null; }
      return ctx;
    }
    return { ensure, get: () => ctx };
  })();

  // ---- Shared audio bus (FEAT-18): dry + wet (reverb/delay) + compressor ----
  // One chain per page load, shared by the sfx and music modules. Every
  // synthesized note routes dry → compressor → destination, and a small wet
  // send → reverb (generated impulse) + delay → compressor → destination.
  // Zero assets — the impulse response is generated at runtime. The chain is
  // created lazily on the first note (after the first Start click) and cached.
  const audioBus = (() => {
    let bus = null;

    function makeImpulse(c, duration, decay) {
      const length = Math.max(1, Math.floor(c.sampleRate * duration));
      const buffer = c.createBuffer(2, length, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
        }
      }
      return buffer;
    }

    function ensure() {
      const c = audioCtx.ensure();
      if (!c) return null;
      if (bus) return bus;

      const compressor = c.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 6;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.28;
      compressor.connect(c.destination);

      // Dry path: every note hits the compressor directly.
      const dry = c.createGain();
      dry.connect(compressor);

      // Wet path: reverb (generated impulse) + echo, both feeding the same
      // compressor so the tail never clips the dry path.
      const wet = c.createGain();
      const reverb = c.createConvolver();
      reverb.buffer = makeImpulse(c, 1.2, 2.2);
      const reverbGain = c.createGain();
      reverbGain.gain.value = 0.18;
      wet.connect(reverb); reverb.connect(reverbGain); reverbGain.connect(compressor);

      const delay = c.createDelay(1.2);
      delay.delayTime.value = 0.26;
      const delayFb = c.createGain(); delayFb.gain.value = 0.25;
      const delayGain = c.createGain(); delayGain.gain.value = 0.10;
      delay.connect(delayGain); delayGain.connect(compressor);
      delay.connect(delayFb); delayFb.connect(delay);
      wet.connect(delay);

      bus = { dry, wet, compressor };
      return bus;
    }

    return { ensure };
  })();

  // ---- Sound effects (FEAT-04/18): procedural Web Audio, zero assets ----
  // Every sound is synthesized (oscillators + gain envelopes, or a generated
  // noise buffer) — nothing is fetched or loaded. `enabled` is the master toggle
  // from the Options menu. All calls are no-ops when the context is null/unborn
  // (before the first Start, after a hard reload, or in a non-browser context).
  const sfx = (() => {
    let enabled = true;
    let muted = false;

    function ensure() {
      if (muted) return null;              // unified mute (FEAT-08) — silence everything
      const c = audioCtx.ensure();
      if (!c) return null;
      const bus = audioBus.ensure();       // shared dry + wet chain (FEAT-18)
      if (!bus) return null;
      return { c, bus };
    }

    function tone(opts) {
      const t = ensure();
      if (!t || !enabled) return;
      const { c, bus } = t;
      const {
        freq = 440, type = 'sine', duration = 0.1, volume = 0.3,
        attack = 0.005, slideTo = null, when = 0, decayTo = null
      } = opts;
      const t0 = c.currentTime + when;
      const end = decayTo !== null ? t0 + decayTo : t0 + duration;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + attack);
      gain.gain.exponentialRampToValueAtTime(0.001, end);
      osc.connect(gain); gain.connect(bus.dry); gain.connect(bus.wet);
      osc.start(t0); osc.stop(end + 0.05);
    }

    function noise(opts) {
      const t = ensure();
      if (!t || !enabled) return;
      const { c, bus } = t;
      const { duration = 0.2, volume = 0.3, when = 0 } = opts;
      const t0 = c.currentTime + when;
      const size = Math.max(1, Math.floor(c.sampleRate * duration));
      const buffer = c.createBuffer(1, size, c.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = buffer;
      const gain = c.createGain();
      gain.gain.setValueAtTime(volume, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
      src.connect(gain); gain.connect(bus.dry); gain.connect(bus.wet);
      src.start(t0); src.stop(t0 + duration + 0.05);
    }

    return {
      // Unlock the AudioContext — call from the first user gesture (Start click)
      // so the browser autoplay policy lets sounds through. Idempotent. The bus
      // is created eagerly here so the first note never waits on impulse gen.
      unlock() { audioCtx.ensure(); audioBus.ensure(); },
      setEnabled(v) { enabled = v; },
      isEnabled() { return enabled; },
      setMuted(v) { muted = v; },   // FEAT-08: unified mute — silences every channel
      isMuted() { return muted; },
      // Match pop — bright blip layered with a harmonic sparkle and a low
      // sine body for weight, pitch rises slightly with chain depth.
      match(chain) {
        const base = 520;
        const f = base * (1 + chain * 0.08);
        tone({ freq: f, type: 'triangle', duration: 0.08, volume: 0.25 });
        tone({ freq: f * 1.5, type: 'sine', duration: 0.06, volume: 0.10, when: 0.03 });
        tone({ freq: f * 0.5, type: 'sine', duration: 0.14, volume: 0.12, attack: 0.01, decayTo: 0.16 });
      },
      // Movement — soft swish with a tiny sparkle played when the user swaps two
      // gems (attemptSwap, both the tap path and the swipe path). Short and low
      // so it never masks the match pop or the invalid thud.
      move() {
        noise({ duration: 0.07, volume: 0.12 });
        tone({ freq: 300, type: 'triangle', slideTo: 430, duration: 0.09, volume: 0.16, attack: 0.005 });
        tone({ freq: 880, type: 'triangle', duration: 0.05, volume: 0.07, when: 0.03 });
      },
      // Invalid swap — low thud with a dissonant blip on top.
      invalid() {
        tone({ freq: 180, type: 'sine', slideTo: 90, duration: 0.12, volume: 0.3 });
        tone({ freq: 200, type: 'square', duration: 0.06, volume: 0.09, when: 0.02 });
      },
      // Special blast — noise burst + downward sawtooth sweep. Every special
      // type gets its own gain (bomb loudest; cross/diagonal middle; line/
      // rainbow softer); an unrecognized type falls back to the middle gain.
      blast(type) {
        const loudness = type === 'bomb' ? 1.0
          : (type === 'line' ? 0.6
            : (type === 'cross' || type === 'diagonal' ? 0.75
              : (type === 'rainbow' ? 0.6
                : 0.75)));   // unknown specials get the middle gain
        noise({ duration: 0.18, volume: 0.30 * loudness });
        tone({ freq: 320, type: 'sawtooth', slideTo: 80, duration: 0.2, volume: 0.22 * loudness });
        tone({ freq: 1200, type: 'triangle', duration: 0.08, volume: 0.10 * loudness, when: 0.02 });
        tone({ freq: 95, type: 'sine', slideTo: 38, duration: 0.24, volume: 0.34 * loudness, attack: 0.004, decayTo: 0.26 });
      },
      // Chain chime — bright 3-note arpeggio with a sparkle on top; layered on
      // top of the match pop.
      chain(n) {
        const offset = Math.min(n, 5) * 0.06;
        tone({ freq: 620, type: 'triangle', duration: 0.08, volume: 0.2, when: offset });
        tone({ freq: 620 * 1.26, type: 'triangle', duration: 0.08, volume: 0.2, when: offset + 0.07 });
        tone({ freq: 620 * 1.5, type: 'triangle', duration: 0.12, volume: 0.2, when: offset + 0.14 });
        tone({ freq: 620 * 1.8, type: 'sine', duration: 0.07, volume: 0.1, when: offset + 0.2 });
      },
      // Game over — descending two-note phrase with a soft echo and a slow
      // pad tail for a melancholic close.
      gameOver() {
        tone({ freq: 440, type: 'sine', duration: 0.2, volume: 0.3, when: 0 });
        tone({ freq: 330, type: 'sine', duration: 0.4, volume: 0.3, when: 0.2 });
        tone({ freq: 440, type: 'sine', duration: 0.15, volume: 0.15, when: 0.45 });
        tone({ freq: 220, type: 'sine', duration: 0.5, volume: 0.10, attack: 0.02, decayTo: 0.55 });
      },
      // Stage complete — rising fanfare with a bass layer and a sparkle on top
      // (FEAT-15), fired by the stage path on every stage reached.
      stageComplete() {
        tone({ freq: 523.25, type: 'triangle', duration: 0.1, volume: 0.2, when: 0 });
        tone({ freq: 659.25, type: 'triangle', duration: 0.1, volume: 0.2, when: 0.1 });
        tone({ freq: 783.99, type: 'triangle', duration: 0.18, volume: 0.25, when: 0.2 });
        tone({ freq: 1046.50, type: 'sine', duration: 0.12, volume: 0.12, when: 0.2 });
        tone({ freq: 110.00, type: 'triangle', duration: 0.34, volume: 0.20, attack: 0.01, decayTo: 0.36 });
      }
    };
  })();

  // ---- Background music (FEAT-05/14/18): theme-driven procedural loop ----
  // A four-voice generative step-sequencer on the shared audio bus: a square-wave
  // melody, a triangle arpeggio bass (one note per step), a high-triangle sparkle
  // voice on off-beats and a soft chord pad on the bar boundary — every note is an
  // oscillator + gain envelope, no samples, no fetches. Themes pick tempo, rhythm,
  // density, pad and feel from a data table (`THEMES`); the active theme is applied
  // live via `setTheme()`. The loop advances via a pending setTimeout; every
  // start/pause/resume/stop is guarded by `playing` so a stale timer can never
  // fire after endGame or a theme swap. `enabled` persists across games (FEAT-10).
  const music = (() => {
    let enabled = true;
    let muted = false;
    let playing = false;
    let step = 0;
    let timeoutId = null;
    let themeKey = 'bouncy';

    // Frequencies in Hz (equal temperament, A4 = 440). null = silence. All
    // themes share the same C-major progression (C → Am → F → G) across 4 bars;
    // themes differ in tempo, note density, pad softness and feel. Layout of
    // every map: [bar0: steps 0-3] [bar1: steps 4-7] [bar2: steps 8-11] [bar3: steps 12-15].
    const THEMES = {
      bouncy: {
        label: 'Bouncy',
        stepMs: 120,
        melody: [
          523.25, null, 587.33, null,
          659.25, null, 587.33, null,
          523.25, 880.00, 698.46, 880.00,
          1046.50, 880.00, null, null
        ],
        bass: [
          130.81, 196.00, 261.63, 196.00,
          110.00, 164.81, 220.00, 164.81,
          174.61, 261.63, 349.23, 261.63,
          196.00, 293.66, 392.00, 293.66
        ],
        sparkle: [
          null, 1318.51, null, 1567.98,
          null, 1318.51, null, 1760.00,
          null, 1318.51, null, 1567.98,
          null, 1318.51, null, 1567.98
        ],
        pad: [
          [261.63, 329.63, 392.00],    // C
          [220.00, 261.63, 329.63],    // Am
          [174.61, 220.00, 261.63],    // F
          [196.00, 246.94, 293.66]     // G
        ],
        padType: 'triangle',
        padGain: 0.045,
        padAttack: 0.10,
        padTail: 0.25
      },
      dreamy: {
        label: 'Dreamy',
        stepMs: 170,
        melody: [
          440.00, null, 523.25, null,
          587.33, null, 523.25, null,
          659.25, null, 587.33, null,
          523.25, null, 440.00, null
        ],
        bass: [
          110.00, null, 164.81, null,
          87.31, null, 130.81, null,
          130.81, null, 196.00, null,
          98.00, null, 146.83, null
        ],
        sparkle: [
          null, 1318.51, null, null,
          null, 1567.98, null, null,
          null, 1318.51, null, 1760.00,
          null, null, null, null
        ],
        pad: [
          [261.63, 329.63, 392.00],    // C
          [220.00, 261.63, 329.63],    // Am
          [174.61, 220.00, 261.63],    // F
          [196.00, 246.94, 293.66]     // G
        ],
        padType: 'sine',
        padGain: 0.05,
        padAttack: 0.18,
        padTail: 0.45
      },
      energetic: {
        label: 'Energetic',
        stepMs: 95,
        melody: [
          523.25, 587.33, 659.25, 587.33,
          698.46, 659.25, 587.33, 523.25,
          659.25, 783.99, 659.25, 587.33,
          698.46, 880.00, 1046.50, 880.00
        ],
        bass: [
          130.81, 196.00, 261.63, 392.00,
          220.00, 329.63, 440.00, 329.63,
          174.61, 261.63, 349.23, 523.25,
          196.00, 293.66, 392.00, 587.33
        ],
        sparkle: [
          null, null, 1318.51, null,
          null, 1567.98, null, null,
          null, null, 1318.51, null,
          null, 1760.00, null, null
        ],
        pad: [
          [261.63, 329.63, 392.00],    // C
          [220.00, 261.63, 329.63],    // Am
          [174.61, 220.00, 261.63],    // F
          [196.00, 246.94, 293.66]     // G
        ],
        padType: 'triangle',
        padGain: 0.042,
        padAttack: 0.06,
        padTail: 0.20
      }
    };

    function theme() { return THEMES[themeKey] || THEMES.bouncy; }

    function barMs() { return 4 * theme().stepMs; }

    function playNote(freq, type, duration, volume) {
      if (muted) return;   // unified mute (FEAT-08) — silence everything
      const c = audioCtx.ensure();
      if (!c || !enabled) return;
      const bus = audioBus.ensure();
      if (!bus) return;
      const t0 = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
      osc.connect(gain); gain.connect(bus.dry); gain.connect(bus.wet);
      osc.start(t0); osc.stop(t0 + duration + 0.05);
    }

    // Chord pad — 3-note triad on the bar boundary, soft attack, low gain.
    // Spans a bar plus a reverb tail so the chord breathes across the boundary.
    function playPad(chord, gainVal, attack, duration) {
      if (muted) return;
      const c = audioCtx.ensure();
      if (!c || !enabled) return;
      const bus = audioBus.ensure();
      if (!bus) return;
      const t0 = c.currentTime;
      for (const f of chord) {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = theme().padType;
        osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(gainVal, t0 + attack);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
        osc.connect(gain); gain.connect(bus.dry); gain.connect(bus.wet);
        osc.start(t0); osc.stop(t0 + duration + 0.05);
      }
    }

    function scheduleStep() {
      if (!playing) return;
      if (muted) { playing = false; return; }   // unified mute — suspend the loop
      const c = audioCtx.ensure();
      if (!c || !enabled) { playing = false; return; }   // bail — context dead or muted
      const th = theme();
      const i = ((step % 16) + 16) % 16;
      if (i % 4 === 0) {
        const bar = Math.floor(i / 4);
        playPad(th.pad[bar % th.pad.length], th.padGain, th.padAttack, (barMs() / 1000) + th.padTail);
      }
      const b = th.bass[i];
      if (b) playNote(b, 'triangle', 0.13, 0.11);
      const m = th.melody[i];
      if (m) playNote(m, 'square', 0.11, 0.06);
      const s = th.sparkle[i];
      if (s) playNote(s, 'triangle', 0.09, 0.042);
      step = (i + 1) % 16;
      timeoutId = setTimeout(() => {
        if (!playing) return;
        scheduleStep();
      }, th.stepMs);
    }

    function suspendLoop() {
      playing = false;
      if (timeoutId !== null) { clearTimeout(timeoutId); timeoutId = null; }
    }

    return {
      setEnabled(v) { enabled = v; },
      isEnabled() { return enabled; },
      setMuted(v) {
        muted = v;
        if (v) suspendLoop();   // silence immediately — suspend the loop
      },
      isMuted() { return muted; },
      start() {
        if (playing) return;
        if (!enabled || muted) return;
        const c = audioCtx.ensure();
        if (!c) return;                       // context not born yet (pre-Start)
        audioBus.ensure();                    // create the bus eagerly (first note)
        playing = true;
        step = 0;
        scheduleStep();
      },
      pause() { suspendLoop(); },
      resume() {
        if (playing) return;
        if (!enabled || muted) return;
        const c = audioCtx.ensure();
        if (!c) return;
        playing = true;
        scheduleStep();
      },
      stop() { suspendLoop(); },
      // FEAT-18: switch the active theme. Swaps the data table live — the loop
      // is suspended and re-armed from the bar boundary so no stale timer or
      // seam can fire. No-op for an unknown key or the current theme.
      setTheme(key) {
        if (!THEMES[key] || key === themeKey) return;
        themeKey = key;
        const wasPlaying = playing;
        suspendLoop();
        step = 0;
        if (wasPlaying && !muted && enabled) {
          const c = audioCtx.ensure();
          if (c) { playing = true; scheduleStep(); }
        }
      },
      getTheme() { return themeKey; },
      getThemes() { return Object.keys(THEMES).map((k) => ({ key: k, label: THEMES[k].label })); }
    };
  })();

  // ---- Helpers ----
  function makeGem(type, special = null, dir = null) {
    return { type, special, dir, id: gemSeq++ };
  }

  function randomGem() {
    return makeGem(Math.floor(Math.random() * GEM_TYPES));
  }

  // ---- Engine-backed wrappers (single source of truth: engine.js) ----
  const swap = (r1, c1, r2, c2) => E.swap(grid, r1, c1, r2, c2);
  const findMatches = () => E.findMatches(grid, SIZE);
  const hasPossibleMove = () => E.hasPossibleMove(grid, SIZE);
  const collectSpecialClears = (matched) => E.collectSpecialClears(matched, grid, SIZE);
  const resolveSpecials = E.resolveSpecials;
  const inBounds = (r, c) => E.inBounds(r, c, SIZE);

  // Build the starting board via the engine (BUG-009): match-free by construction,
  // guaranteed to have at least one legal move (deterministic verified fallback for
  // the rare no-move case), no attempt cap, never recursion. The engine fills types
  // only — wrap in makeGem() to keep the DOM-side id.
  function buildBoard() {
    const types = E.buildBoard(SIZE, GEM_TYPES, () => Math.random());
    grid = types.map((row) => row.map((gemCell) => makeGem(gemCell.type)));
    renderBoard();
  }

  // ---- Rendering ----
  function renderBoard() {
    boardEl.innerHTML = '';
    boardEl.style.gridTemplateColumns = `repeat(${SIZE}, var(--cell))`;
    boardEl.style.gridTemplateRows = `repeat(${SIZE}, var(--cell))`;

    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.r = r;
        cell.dataset.c = c;
        const gem = grid[r][c];
        if (gem) cell.appendChild(renderGem(gem, r, c));
        boardEl.appendChild(cell);
      }
    }
  }

  // ---- Help menu pictures (FEAT-17) ----
  // The six cat PNGs (what you're playing) and one live-rendered demo per special
  // (same .gem markup the board uses, via renderGem, so the symbols are
  // pixel-identical). Names come from the same CAT_IMAGES order as the board.
  const HELP_CAT_NAMES = ['red', 'yellow', 'green', 'blue', 'purple', 'orange'];
  const HELP_SPECIALS = [
    { special: 'line', dir: 'h', label: 'Line (h)' },
    { special: 'line', dir: 'v', label: 'Line (v)' },
    { special: 'bomb', dir: null, label: 'Bomb' },
    { special: 'diagonal', dir: 'd+', label: 'Diagonal ↘' },
    { special: 'diagonal', dir: 'd-', label: 'Diagonal ↗' },
    { special: 'cross', dir: null, label: 'Cross' },
    { special: 'rainbow', dir: null, label: 'Rainbow' }
  ];
  function renderHelpDemos() {
    const catGrid = document.getElementById('help-cat-grid');
    const demoGrid = document.getElementById('help-demo-grid');
    if (catGrid && !catGrid.dataset.rendered) {
      catGrid.dataset.rendered = '1';
      for (let t = 0; t < CAT_IMAGES.length; t++) {
        const item = document.createElement('div');
        item.className = 'help-cat';
        const img = document.createElement('img');
        img.src = `cats/62px/${CAT_IMAGES[t]}`;
        img.alt = HELP_CAT_NAMES[t];
        const caption = document.createElement('span');
        caption.textContent = HELP_CAT_NAMES[t];
        item.appendChild(img);
        item.appendChild(caption);
        catGrid.appendChild(item);
      }
    }
    if (demoGrid && !demoGrid.dataset.rendered) {
      demoGrid.dataset.rendered = '1';
      for (const spec of HELP_SPECIALS) {
        const item = document.createElement('div');
        item.className = 'help-demo';
        const cell = document.createElement('div');
        cell.className = 'help-demo-cell';
        // Reuse the board's renderGem — the demo is a live gem, not a static image.
        cell.appendChild(renderGem({ type: 0, special: spec.special, dir: spec.dir, id: 0 }, 0, 0));
        const caption = document.createElement('span');
        caption.textContent = spec.label;
        item.appendChild(cell);
        item.appendChild(caption);
        demoGrid.appendChild(item);
      }
    }
  }

  function renderGem(gem, r, c, animate) {
    const el = document.createElement('div');
    el.className = `gem g${gem.type}` + (gem.special ? ' special' : '') + (animate ? ' fall' : '');
    if (gem.special === 'bomb') {
      // Orange ring (see index.html) — the gem's own orientation field is irrelevant for a bomb.
      el.classList.add('bomb-special');
    } else if (gem.special === 'line') {
      // Horizontal vs vertical orientation is visible to the player — the same ring,
      // a different orientation bar inside it (see index.html).
      el.classList.add(gem.dir === 'v' ? 'line-v' : 'line-h');
    } else if (gem.special === 'cross') {
      // Cross — intersection blast, visible as a second ring (see index.html).
      el.classList.add('cross-special');
    } else if (gem.special === 'diagonal') {
      // Diagonal — a slope bar inside the ring shows the slope (d+ NW→SE / d− NE→SW).
      el.classList.add('diagonal-special');
      el.classList.add(gem.dir === 'd-' ? 'd-minus' : 'd-plus');
    } else if (gem.special === 'rainbow') {
      // Rainbow — a rainbow-gradient ring (see index.html).
      el.classList.add('rainbow-special');
    }

    const img = document.createElement('img');
    img.src = `cats/62px/${CAT_IMAGES[gem.type]}`;
    img.alt = `Cat type ${gem.type}`;
    el.appendChild(img);

    el.dataset.id = gem.id;
    return el;
  }

  function cellAt(r, c) {
    return boardEl.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
  }

  function refreshGem(r, c, animate) {
    const cell = cellAt(r, c);
    cell.innerHTML = '';
    if (grid[r][c]) cell.appendChild(renderGem(grid[r][c], r, c, animate));
  }

  // ---- Visual effects (FEAT-01) ----
  // Small colored particles burst outward from a cleared cell's center.
  // Positioned absolutely inside #board's parent (.board-wrap); each is removed
  // after ~400ms — no leak, no new timer beyond the per-particle cleanup.
  function burstParticles(r, c, gemType) {
    const cell = cellAt(r, c);
    if (!cell) return;
    const parent = boardEl.parentElement;
    const parentRect = parent.getBoundingClientRect();
    const cellRect = cell.getBoundingClientRect();
    const centerX = cellRect.left - parentRect.left + cellRect.width / 2;
    const centerY = cellRect.top - parentRect.top + cellRect.height / 2;
    const size = cellRect.width;
    const color = GEM_COLORS[gemType] || '#ffffff';
    const count = 3 + Math.floor(Math.random() * 2);       // 3–4 particles
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = 'particle';
      const angle = Math.random() * Math.PI * 2;
      const distance = size * (0.4 + Math.random() * 0.6); // 0.4–1.0 × cell
      const dx = Math.cos(angle) * distance;
      const dy = Math.sin(angle) * distance;
      const duration = 300 + Math.random() * 80;            // 300–380ms
      const px = 5 + Math.random() * 5;                     // 5–10px
      p.style.left = `${centerX}px`;
      p.style.top = `${centerY}px`;
      p.style.width = `${px}px`;
      p.style.height = `${px}px`;
      p.style.background = color;
      p.style.setProperty('--dx', `${dx}px`);
      p.style.setProperty('--dy', `${dy}px`);
      p.style.setProperty('--dur', `${duration}ms`);
      parent.appendChild(p);
      setTimeout(() => p.remove(), 400);
    }
  }

  // ---- Game flow ----
  function startGame() {
    runId++;                   // cancel any in-flight cascade from a previous run
    sfx.unlock();              // FEAT-04: create/resume the AudioContext on the Start gesture
    stageIndex = 0;               // per-run ladder — resets on every new game (FEAT-08)
    score = 0;
    moves = maxMoves ?? Infinity;
    timeLeft = START_TIME;
    selected = null;
    busy = false;
    state = 'playing';
    gemSeq = 0;
    hideMenu();                  // a fresh run must never inherit a stale menu
    buildBoard();
    renderBoard();
    updateHud();
    overlay.classList.add('hidden');
    music.start();                // FEAT-05: begin the chiptune loop on the Start gesture
    startTimer();
    updateButtons();
  }

  // ---- Modal menu (Options / Help) ----
  // The menu is a modal over the board: while it is open the run is frozen
  // (playing -> paused machinery, WITHOUT the pause overlay — the menu is the
  // visible surface) and the footer is inert. closeMenu() restores the prior
  // surface: the run resumes only when the menu itself paused it.
  function openMenu(kind) {
    if (menuOpen) return;       // a second menu can never open over the first
    menuOpen = true;
    menuPausedByUs = false;

    // Pause machinery — the same freeze the pause button uses, with the pause
    // overlay kept hidden (the menu is the visible surface instead).
    if (state === 'playing') {
      menuPausedByUs = true;
      pauseGame({ overlay: false });
    }

    // Idle / over / already-paused: nothing to resume, the menu is the surface.
    overlay.classList.add('hidden');
    if (kind === 'options') {
      optionsPanel.classList.remove('hidden');
      helpPanel.classList.add('hidden');
      syncTimerToggle();          // reflect the live timer state in the checkbox
    } else {
      helpPanel.classList.remove('hidden');
      optionsPanel.classList.add('hidden');
    }
    menuOverlay.classList.remove('hidden');
    setFooterDisabled(true);
    updateButtons();
  }

  function closeMenu() {
    if (!menuOpen) return;
    const wasPausedByUs = menuPausedByUs;
    hideMenu();
    if (wasPausedByUs) {
      resumeGame();              // the menu paused the run — resuming is its job
      return;
    }
    // Idle / over / already-paused: restore the surface the menu covered.
    overlay.classList.remove('hidden');
    updateButtons();
  }

  function hideMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    menuPausedByUs = false;
    menuOverlay.classList.add('hidden');
    optionsPanel.classList.add('hidden');
    helpPanel.classList.add('hidden');
    setFooterDisabled(false);
  }

  // While a modal menu is open the footer is inert — the menu is the surface.
  function setFooterDisabled(disabled) {
    for (const btn of [startPauseBtn, optionsBtn, helpBtn]) {
      btn.disabled = disabled;
    }
  }

  // Pause the run: freeze the board, stop the clock, cancel the pending cascade.
  // The board and the score are preserved — resumeGame() clears the freeze.
  // Pause the run: freeze the board, stop the clock, cancel the pending cascade.
  // The board and the score are preserved — resumeGame() clears the freeze.
  // `opts.overlay === false` keeps the pause overlay hidden (the modal menu is
  // the visible surface instead) — reused by openMenu() so one machinery does both.
  function pauseGame(opts = {}) {
    if (state !== 'playing') return;
    state = 'paused';
    runId++;                   // every pending callback from this run becomes a no-op
    clearInterval(timerId);
    busy = false;
    deselect();
    music.pause();            // FEAT-05: suspend the loop (the pending note may finish)
    if (opts.overlay !== false) {
      overlay.classList.remove('hidden');
      ovTitle.textContent = 'Paused ⏸';
      ovText.textContent = 'Take a break — your progress is safe. 🐾';
      ovFinal.classList.add('hidden');
    }
    updateButtons();
  }

  // Resume the run: keep the exact board, score, moves and timeLeft — just
  // restart the clock and re-arm the terminal condition (the pending cascade
  // was cancelled on pause, so a finished run must still end).
  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    overlay.classList.add('hidden');
    busy = false;
    startTimer();              // clock continues from timeLeft — never double-counted
    music.resume();             // FEAT-05: re-arm the loop from the current step
    updateButtons();
    if (findMatches().matched.size === 0) {
      if (maxMoves !== null && moves <= 0) {
        setTimeout(() => {
          if (state === 'playing') endGame('🚫 Out of moves!');
        }, 300);
      } else if (!hasPossibleMove()) {
        setTimeout(() => {
          if (state === 'playing') shuffleBoard();
        }, 300);
      }
    }
  }

  // Keep every button label honest for the current state (BUG-005). The
  // footer start-pause button toggles Start / Pause / Resume / Play Again.
  function updateButtons() {
    if (state === 'playing') {
      startBtn.textContent = '▶ Start';
      startPauseBtn.textContent = '⏸ Pause';
    } else if (state === 'paused') {
      startBtn.textContent = '▶ Resume 🐾';
      startPauseBtn.textContent = '▶ Resume 🐾';
    } else if (state === 'over') {
      startBtn.textContent = '↻ Play Again 🐾';
      startPauseBtn.textContent = '↻ Play Again 🐾';
    } else {
      startBtn.textContent = '▶ Start';
      startPauseBtn.textContent = '▶ Start';
    }
  }

  function startTimer() {
    clearInterval(timerId);
    if (!timerEnabled) return;     // clock off — never arm the interval (FEAT-06)
    timerId = setInterval(() => {
      if (state !== 'playing') return;
      timeLeft--;
      timerEl.textContent = timeLeft;
      if (timeLeft <= 0) endGame('⌛ Time\'s up!');
    }, 1000);
  }

  function updateHud() {
    scoreEl.textContent = score;
    movesEl.textContent = moves === Infinity ? '∞' : moves;
    timerEl.textContent = timerEnabled ? timeLeft : '∞';
    highScoreEl.textContent = highScore;
    stageEl.textContent = stageIndex === 0 ? `Stage 1 / ${STAGE_LADDER.length}` : `Stage ${Math.min(stageIndex + 1, STAGE_LADDER.length)} / ${STAGE_LADDER.length}`;
  }

  function endGame(title) {
    if (state === 'over') return;   // idempotent: a second call cannot overwrite the title
    hideMenu();                    // the run is over — never inherit a stale menu
    state = 'over';
    runId++;                        // cancel every pending callback of this run
    clearInterval(timerId);
    busy = true;
    deselect();
    saveHighScore();                // FEAT-08: persist the lifetime high score
    sfx.gameOver();                // FEAT-04: descending phrase on run end
    music.stop();                 // FEAT-05: cancel the loop entirely on run end
    ovTitle.textContent = title;
    ovText.textContent = 'Great game! Ready for another round? 🐾';
    ovFinal.textContent = score;
    ovFinal.classList.remove('hidden');
    updateButtons();
    overlay.classList.remove('hidden');
  }

  // ---- Input ----
  boardEl.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || busy || state !== 'playing') return;
    const r = +cell.dataset.r;
    const c = +cell.dataset.c;
    onCellTap(r, c);
  });

  // Swipe / drag support
  let dragStart = null;
  boardEl.addEventListener('pointerdown', (e) => {
    if (busy || state !== 'playing') return;
    const cell = e.target.closest('.cell');
    if (!cell) return;
    dragStart = { r: +cell.dataset.r, c: +cell.dataset.c, x: e.clientX, y: e.clientY };
  });
  boardEl.addEventListener('pointerup', (e) => {
    if (!dragStart || busy || state !== 'playing') return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) { dragStart = null; return; } // treat as tap
    let dr = 0, dc = 0;
    if (Math.abs(dx) > Math.abs(dy)) dc = dx > 0 ? 1 : -1;
    else dr = dy > 0 ? 1 : -1;
    const sr = dragStart.r, sc = dragStart.c;
    dragStart = null;
    const nr = sr + dr;
    const nc = sc + dc;
    if (inBounds(nr, nc)) attemptSwap(sr, sc, nr, nc);
  });

  function onCellTap(r, c) {
    if (!selected) {
      select(r, c);
      return;
    }
    if (selected.r === r && selected.c === c) {
      deselect();
      return;
    }
    if (isAdjacent(selected.r, selected.c, r, c)) {
      attemptSwap(selected.r, selected.c, r, c);
    } else {
      deselect();
      select(r, c);
    }
  }

  function select(r, c) {
    selected = { r, c };
    const cell = cellAt(r, c);
    const gem = cell.firstChild;
    if (gem) gem.classList.add('selected');
  }

  function deselect() {
    if (!selected) return;
    const cell = cellAt(selected.r, selected.c);
    const gem = cell?.firstChild;
    if (gem) gem.classList.remove('selected');
    selected = null;
  }

  // ---- Swap & resolve ----
  function attemptSwap(r1, c1, r2, c2) {
    deselect();
    busy = true;

    swap(r1, c1, r2, c2);
    sfx.move();                    // FEAT-04: soft swish on every user swap
    refreshGem(r1, c1);
    refreshGem(r2, c2);

    const matches = findMatches();
    if (matches.matched.size === 0) {
      // Invalid move: swap back and don't spend a turn.
      sfx.invalid();                  // FEAT-04: low thud on a no-match swap
      const myRun = runId;
      setTimeout(() => {
        if (myRun !== runId) return;   // paused / overtaken — no-op
        swap(r1, c1, r2, c2);
        refreshGem(r1, c1);
        refreshGem(r2, c2);
        busy = false;
      }, 180);
      return;
    }

    // valid move — consume a move
    moves--;
    updateHud();
    resolveBoard(0);
  }

  // ---- Resolve cascades ----
  function resolveBoard(chain) {
    if (state !== 'playing') return;   // paused / over — never mutate the board
    const { matched, specials } = findMatches();
    if (matched.size === 0) {
      // no more matches
      busy = false;
      const myRun = runId;
      if (maxMoves !== null && moves <= 0) {
        setTimeout(() => {
          if (myRun !== runId) return;   // paused / over — never end the game
          endGame('🚫 Out of moves!');
        }, 300);
      } else if (!hasPossibleMove()) {
        setTimeout(() => {
          if (myRun !== runId) return;   // paused / over — never shuffle
          shuffleBoard();
        }, 300);
      }
      return;
    }

    // Trigger specials' area effects from the PRE-EXISTING specials first —
    // a special created in this step must not detonate in the same step. This
    // reads the board before the placement below mutates it.
    const extraClear = collectSpecialClears(matched);

    // FEAT-04: one blast sound per pre-existing special detonated in this step.
    // Also records whether a special detonated — the FEAT-01 screen shake uses
    // it, read before placement mutates the board (pre-existing specials only).
    let blast = false;
    for (const key of matched) {
      const [r, c] = key.split('-').map(Number);
      const gem = grid[r]?.[c];
      if (gem?.special) {
        blast = true;
        sfx.blast(gem.special);
      }
    }

    // Resolve overlapping/hand-built specials sharing a birth cell (plus / T
    // shapes are now ONE compound shape, so this net is only reachable from
    // hand-built specials): the strongest special wins (bomb > rainbow >
    // cross/diagonal > line, by spawn type); ties fall back to the first run
    // in scan order.
    // Engine-backed via resolveSpecials.
    const placed = resolveSpecials(specials);

    // Place new specials AFTER the blast pass so they stay inert in this step.
    // A created line blaster records its own orientation for later blasts.
    // `placed` entries only exist because the run actually spawns a gem
    // (len >= 4, spawn set) — see findMatches.
    for (const sp of placed) {
      if (sp.spawn === 'bomb') {
        grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'bomb', dir: null };
      } else if (sp.spawn === 'line') {
        grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'line', dir: sp.dir };
      } else if (sp.spawn === 'cross') {
        grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'cross', dir: null };
      } else if (sp.spawn === 'diagonal') {
        grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'diagonal', dir: sp.dir };
      } else if (sp.spawn === 'rainbow') {
        grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'rainbow', dir: null };
      }
      // FEAT-01: birth flash on the newly-placed special's cell — bright ring +
      // scale pulse, removed by the re-render that follows the pop pass.
      const cell = cellAt(sp.r, sp.c);
      if (cell) cell.classList.add('birth-flash');
    }

    // Full clear set: matched + blast cells, keeping the birth cell of any newly
    // created special alive so it survives its own match. Only runs that spawn a
    // gem (len >= 4, spawn set) keep their birth cell — a plain 3-match clears
    // completely. Engine-backed via popSet (all entries in `placed` spawn).
    const clearAll = E.popSet(matched, placed, extraClear);

    // Score from the final clear set — the same set the gems are actually
    // removed from. Blast cells are counted at the current chain level; the
    // popup shows the exact value added to score (never a different number).
    const gained = E.scoreFor(clearAll.size, chain, MATCH_BASE, CHAIN_BONUS);
    score += gained;
    if (score > highScore) highScore = score;   // FEAT-08: live high-score update
    updateHud();
    showPopup(`+${gained}${chain > 0 ? `  x${chain + 1}` : ''}`);

    // FEAT-04: match pop on every cascade; chain chime layered on chained cascades.
    sfx.match(chain);
    if (chain >= 1) sfx.chain(chain);

    // FEAT-08: stage ladder — awards bonuses and ends the run on the final stage.
    // Returns true when the run ended; the caller bails out of the cascade.
    if (checkStages()) return;

    // FEAT-01: glow flash on every matched cell (removed by the re-render below).
    for (const k of matched) {
      const [r, c] = k.split('-').map(Number);
      const cell = cellAt(r, c);
      if (cell) cell.classList.add('matched-glow');
    }

    // FEAT-01: screen shake on a special blast — single burst on .board-wrap,
    // re-armed per blast, removed on the same timer that removes the pop/glow.
    if (blast) {
      const wrap = boardEl.parentElement;
      wrap.classList.remove('shake');
      void wrap.offsetWidth; // re-arm the burst animation
      wrap.classList.add('shake');
    }

    // Animate pop on the cells that will actually be cleared, and burst particles
    // from each cleared cell (same pass).
    clearAll.forEach((k) => {
      const [r, c] = k.split('-').map(Number);
      const cell = cellAt(r, c);
      const gem = cell?.firstChild;
      if (gem) { gem.classList.add('pop'); }
      const type = grid[r]?.[c]?.type;
      if (type !== undefined) burstParticles(r, c, type);
    });

    const myRun = runId;
    setTimeout(() => {
      if (myRun !== runId) return;   // paused / over — never touch the board
      // FEAT-01: remove the board-wrap shake — the same timer that removes the pop/glow
      boardEl.parentElement.classList.remove('shake');
      // remove gems (newly-created specials are kept alive by `keep`)
      for (const k of clearAll) {
        const [r, c] = k.split('-').map(Number);
        grid[r][c] = null;
        refreshGem(r, c, false);
      }

      // gravity + refill (renderBoard re-renders surviving specials too)
      applyGravity();

      // resolve next cascade
      setTimeout(() => {
        if (myRun !== runId) return;   // paused / over — never resolve again
        resolveBoard(chain + 1);
      }, 300);
    }, 240);
  }

  // ---- Score-to-beat stages (FEAT-08) ----
  // Walks the ladder from stageIndex up while the score clears the threshold.
  // Each reached stage awards its bonus on top of the matched score; the final
  // stage ends the run synchronously with "🎉 You won!" — endGame is idempotent,
  // so the win wins over any pending moves-exhaustion / timeout endGame.
  // Returns true when the run ended (caller must bail out of the cascade).
  function checkStages() {
    while (stageIndex < STAGE_LADDER.length && score >= STAGE_LADDER[stageIndex].threshold) {
      const stage = STAGE_LADDER[stageIndex];
      stageIndex++;
      score += stage.bonus;
      updateHud();
      showPopup(`✨ Stage ${stageIndex} complete! +${stage.bonus}`);
      sfx.stageComplete();   // FEAT-15: small rising fanfare on every stage reached
      if (stageIndex === STAGE_LADDER.length) {
        endGame('🎉 You won!');
        return true;
      }
    }
    return false;
  }

  // ---- Gravity ----
  // Engine-backed compaction + refill, then re-render (fall animation on new gems).
  function applyGravity() {
    E.applyGravity(grid, SIZE, randomGem);
    // Re-render whole board with fall animation on new gems
    renderBoard();
  }

  // ---- Possible move detection ----
  // (Engine-backed via the hasPossibleMove wrapper declared near the top.)

  function shuffleBoard() {
    if (state !== 'playing') return;   // never shuffle once the run is over
    // Collect the current gems (not just their types) so specials and their
    // orientation survive — BUG-004.
    const gems = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (grid[r][c]) gems.push(grid[r][c]);
      }
    }
    // A board with holes can't be written back as-is; fall back to a fresh board.
    if (gems.length !== SIZE * SIZE) { buildBoard(); renderBoard(); showPopup('✨ Shuffled!'); busy = false; return; }

    // Try a few times to land on a board with no immediate match and at least one
    // legal move. Cap the attempts so we can never infinite-loop / stack-overflow.
    const MAX_ATTEMPTS = 30;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      // Fisher–Yates shuffle of a copy, then lay it back onto the same cells.
      const pool = gems.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      let idx = 0;
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) grid[r][c] = pool[idx++];
      }
      if (findMatches().matched.size === 0 && hasPossibleMove()) break;
    }

    // If we couldn't find a clean shuffle, fall back to a guaranteed-fresh board.
    if (findMatches().matched.size > 0 || !hasPossibleMove()) buildBoard();

    renderBoard();
    showPopup('✨ Shuffled!');
    busy = false;
  }

  // ---- UI effects ----
  function showPopup(text) {
    const p = document.createElement('div');
    p.className = 'popup';
    p.textContent = text;
    p.style.left = `${10 + Math.random() * 60}%`;
    p.style.top = `${30 + Math.random() * 40}%`;
    boardEl.parentElement.appendChild(p);
    setTimeout(() => p.remove(), 700);
  }

  // (Engine-backed via the inBounds wrapper declared near the top.)
  function isAdjacent(r1, c1, r2, c2) {
    return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1;
  }

  // ---- Wiring ----
  // Overlay CTA (big button): idle/over -> start, paused -> resume (unchanged).
  startBtn.addEventListener('click', () => {
    if (state === 'paused') resumeGame();
    else startGame();
  });

  // Footer Start/Pause toggles the run: idle/over -> start, playing -> pause,
  // paused -> resume (BUG-005).
  startPauseBtn.addEventListener('click', () => {
    if (state === 'paused') resumeGame();
    else if (state === 'playing') pauseGame();
    else startGame();
  });

  // Options / Help open the modal menu — the run pauses if it is playing.
  optionsBtn.addEventListener('click', () => openMenu('options'));
  helpBtn.addEventListener('click', () => openMenu('help'));

  // Timer toggle (FEAT-06): flips the live clock — off freezes the interval and
  // shows ∞ (timeLeft preserved); on resumes from the frozen value. Persists
  // across games (FEAT-10) — never reset by startGame.
  timerToggle.addEventListener('change', () => {
    timerEnabled = timerToggle.checked;
    if (timerEnabled) {
      startTimer();                       // resume from the frozen timeLeft
    } else {
      clearInterval(timerId);
    }
    updateHud();
  });

  // Max-moves slider (FEAT-16): four stops — 10 / 20 / 40 / off (∞). Persists
  // across runs (module-level state, not per-run); applies to the next fresh run.
  const MAX_MOVES_STOPS = [10, 20, 40, null];
  function applyMaxMoves() {
    maxMoves = MAX_MOVES_STOPS[+maxMovesSlider.value];
    maxMovesValue.textContent = maxMoves === null ? '∞' : maxMoves;
  }
  maxMovesSlider.addEventListener('input', applyMaxMoves);
  function syncMaxMoves() {
    maxMovesSlider.value = String(MAX_MOVES_STOPS.indexOf(maxMoves));
    maxMovesValue.textContent = maxMoves === null ? '∞' : maxMoves;
  }
  applyMaxMoves();   // reflect the default stop on boot

  // Sound toggle (FEAT-04): flips the procedural sound layer on/off. Persists
  // across runs (not per-run) — the master sound control alongside the timer.
  soundToggle.addEventListener('change', () => {
    sfx.setEnabled(soundToggle.checked);
    if (soundToggle.checked && muteAll) {
      // Audio intent wins over the silence (FEAT-11): a sound the user explicitly
      // turned on must not stay muted. The other channel keeps its current state.
      muteAll = false;
      muteAllToggle.checked = false;
    }
  });

  // Music toggle (FEAT-05): flips the background-music loop on/off. Persists
  // across games (FEAT-10) — never reset by startGame. On: the loop re-arms via
  // the menu-close / resume path (resumeGame -> music.resume()); off: suspend immediately.
  // Independent of the sound-effect toggle (FEAT-04).
  musicToggle.addEventListener('change', () => {
    music.setEnabled(musicToggle.checked);
    if (!musicToggle.checked) music.pause();
    if (musicToggle.checked && muteAll) {
      // Audio intent wins over the silence (FEAT-11) — see the sound handler.
      muteAll = false;
      muteAllToggle.checked = false;
    }
  });

  // Music theme (FEAT-18): the <select> is rebuilt from the engine's theme table
  // on boot, persisted in localStorage and applied live — the loop suspends and
  // re-arms from the bar boundary. The options carry the theme labels, and the
  // descriptions stay on the rows. No-op for an unknown key or the current theme.
  const THEME_STORAGE_KEY = 'jewelcats.musicTheme';
  function loadTheme() {
    try {
      const raw = localStorage.getItem(THEME_STORAGE_KEY);
      return raw && music.getThemes().some((t) => t.key === raw) ? raw : null;
    } catch (e) { return null; }
  }
  function saveTheme(key) {
    try { localStorage.setItem(THEME_STORAGE_KEY, key); } catch (e) { /* no persistence */ }
  }
  function applyInitialTheme() {
    const saved = loadTheme();
    musicThemeSelect.innerHTML = '';
    for (const t of music.getThemes()) {
      const opt = document.createElement('option');
      opt.value = t.key;
      opt.textContent = t.label;
      musicThemeSelect.appendChild(opt);
    }
    const key = saved || music.getTheme();   // persisted choice, else the default
    musicThemeSelect.value = key;
    music.setTheme(key);                       // no-op when it matches the default
  }
  musicThemeSelect.addEventListener('change', () => {
    saveTheme(musicThemeSelect.value);
    music.setTheme(musicThemeSelect.value);   // live-applied — the loop re-arms
  });

  // Unified mute (FEAT-08 / FEAT-11): silences both channels at once — and, like the
  // other options, unchecks Sound + Music and disables the channels. The prior
  // state is saved and restored when mute is turned off. Persists across games
  // (FEAT-10) — never reset by startGame.
  muteAllToggle.addEventListener('change', () => {
    muteAll = muteAllToggle.checked;
    if (muteAll) {
      prevAudio = { sound: soundToggle.checked, music: musicToggle.checked };
      soundToggle.checked = false;
      musicToggle.checked = false;
      sfx.setEnabled(false);
      music.setEnabled(false);
      music.pause();
    } else {
      const prev = prevAudio || { sound: true, music: true };
      soundToggle.checked = prev.sound;
      musicToggle.checked = prev.music;
      sfx.setEnabled(prev.sound);
      music.setEnabled(prev.music);
      if (prev.music && state === 'playing') music.resume();
    }
  });

  // Reset high score (FEAT-08): clears the persisted record and the display.
  resetHighScoreBtn.addEventListener('click', () => {
    if (!confirm('Reset the high score to 0?')) return;
    try { localStorage.removeItem(HIGH_SCORE_KEY); } catch (e) { /* no persistence */ }
    highScore = 0;
    updateHud();
  });

  // Opening the Options menu reflects the current state — every option toggle
  // persists across runs (FEAT-10); only the stage ladder resets per run.
  function syncTimerToggle() {
    timerToggle.checked = timerEnabled;
    soundToggle.checked = sfx.isEnabled();
    musicToggle.checked = music.isEnabled();
    muteAllToggle.checked = muteAll;
    syncMaxMoves();
    musicThemeSelect.value = music.getTheme();
  }

  // Close via the button inside each panel, via the Esc key, or by clicking the
  // dark backdrop outside the panel — a reliable exit at any viewport.
  optionsCloseBtn.addEventListener('click', () => closeMenu());
  helpCloseBtn.addEventListener('click', () => closeMenu());
  menuOverlay.addEventListener('click', (e) => {
    if (e.target === menuOverlay) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuOpen) closeMenu();
  });

  // Initial board preview behind the start overlay
  gemSeq = 0;
  buildBoard();
  renderBoard();
  renderHelpDemos();
  updateHud();
  moves = maxMoves ?? Infinity;
  timeLeft = START_TIME;
  updateHud();
  updateButtons();

  // Music theme (FEAT-18): rebuild the select from the theme table and apply the
  // persisted choice (or the default) — the select is live-synced on every menu open.
  applyInitialTheme();
})();
