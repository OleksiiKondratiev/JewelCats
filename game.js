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
  // ---- Scoring rule (single, documented here; engine.js scoreFor() is the implementation) ----
  // points = clearedCells × MATCH_BASE × (1 + chain × CHAIN_BONUS / 100)
  // `clearedCells` = the size of clearAll (the set actually removed):
  //   matched cells + blast cells, minus the birth cells of newly-created specials.
  // Blast cells are counted at the current chain level — a blast does NOT itself
  // open a new chain; the cascade it causes does (chain advances per cascade).
  const MATCH_BASE = 60;          // points per cell removed
  const CHAIN_BONUS = 25;         // percent per chain level multiplier step

  // ---- High-score persistence (FEAT-08) ----
  // Single localStorage key; read on boot, written in failStage/winStage. Null-safe —
  // private-browsing / disabled storage falls back to 0 and never persists.
  const HIGH_SCORE_KEY = 'jewelcats.highscore';

  // ---- 10-stage ladder (FEAT-19 / FEAT-21) ----
  // Each stage has a gate (matches + optional points scored in the stage), a
  // per-stage move budget, a rock count and a Time Attack budget. Rocks are
  // derived deterministically from (runSeed, stageIndex) via the engine's
  // placeRocks. A stage clears only when EVERY gate condition is met when the
  // board settles.
  // FEAT-21 retune: the ladder is progressively harder so a full run takes
  // ~45–60 minutes instead of ~4–5. Match gates grow superlinearly while move
  // budgets grow slower — the matches-per-move the player needs rises from
  // 0.6 (stage 1, forgiving) to ~1.6 (stage 10, demands chains + specials).
  // Points gates (from stage 2) push scoring efficiency; rocks (from stage 3)
  // shrink the playable board. A plain 3-swap scores ~180 pts and counts as
  // 1 match (floor(clearedCells / 3)), so the point gates track ~160–260 pts
  // per required match — reachable, but only with chains, big matches and
  // special detonations.
  const STAGES = [
    { matches: 18,  points: 0,     rocks: 0,  moves: 30, timeAttack: 200 },  // stage 1
    { matches: 26,  points: 4500,  rocks: 0,  moves: 34, timeAttack: 225 },  // stage 2
    { matches: 34,  points: 6000,  rocks: 2,  moves: 38, timeAttack: 250 },  // stage 3
    { matches: 44,  points: 8500,  rocks: 3,  moves: 44, timeAttack: 290 },  // stage 4
    { matches: 55,  points: 11000, rocks: 4,  moves: 50, timeAttack: 330 },  // stage 5
    { matches: 67,  points: 14500, rocks: 5,  moves: 56, timeAttack: 370 },  // stage 6
    { matches: 81,  points: 18500, rocks: 6,  moves: 62, timeAttack: 410 },  // stage 7
    { matches: 98,  points: 23000, rocks: 8,  moves: 70, timeAttack: 460 },  // stage 8
    { matches: 117, points: 29000, rocks: 10, moves: 78, timeAttack: 510 },  // stage 9
    { matches: 141, points: 36000, rocks: 12, moves: 88, timeAttack: 580 },  // stage 10
  ];

  // ---- Time Attack persistence (FEAT-19) ----
  // Persisted in localStorage; default off. Toggling mid-stage does NOT restart
  // the clock — it applies from the next stage entry.
  const TIME_ATTACK_KEY = 'jewelcats.timeAttack';

  // ---- Run persistence (FEAT-19) — Continue ----
  // The saved run lives in one key: { stageIndex, runSeed, board, stageScore,
  // stageMatches, moves, timeLeft, runTotal }. Written on advance / settle /
  // pause / pagehide; kept on fail (so Continue can restore the failed stage);
  // cleared on win.
  const RUN_KEY = 'jewelcats.run';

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
  const timeAttackToggle = document.getElementById('time-attack-toggle');
  const creditsBlock = document.getElementById('credits-block');
  const stageScoresBlock = document.getElementById('stage-scores');
  const congratsStageScoreEl = document.getElementById('congrats-stage-score');
  const congratsTotalScoreEl = document.getElementById('congrats-total-score');
  const overlaySecondary = document.getElementById('overlay-secondary');
  const continueBtn = document.getElementById('continue-btn');
  const newGameBtn = document.getElementById('new-game-btn');
  const soundToggle = document.getElementById('sound-toggle');
  const musicToggle = document.getElementById('music-toggle');
  const muteAllToggle = document.getElementById('mute-all-toggle');
  const musicThemeSelect = document.getElementById('music-theme-select');
  const resetHighScoreBtn = document.getElementById('reset-high-score-btn');
  const highScoreEl = document.getElementById('high-score');
  const stageEl = document.getElementById('stage');
  const hintEl = document.getElementById('hint-msg');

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
  // What put the overlay on screen — drives the overlay's primary CTA.
  // 'idle' (start / continue), 'paused' (resume), 'cleared' (next stage),
  // 'failed' (retry), 'won' (new game).
  let lastResult = 'idle';
  // Monotonic run token: every scheduled async step captures it and no-ops
  // once it changes (pause / stage fail / advance / new game). BUG-006.
  let runId = 0;
  // Menu session bookkeeping: a modal menu (Options / Help) is the visible
  // surface over the board. While it is open the footer is inert and the run is
  // frozen — the menu open/close path is the single source of state truth.
  let menuOpen = false;
  let menuPausedByUs = false;
  // Time Attack (FEAT-19): persisted in localStorage (default off). Toggling
  // mid-stage does NOT restart the clock — it applies from the next stage entry.
  let timeAttack = loadTimeAttack();
  // Whether THIS stage's clock is running (set at stage entry). When off, the
  // HUD shows ∞ and the run never ends on timeout.
  let timeAttackRunning = false;
  // High score (FEAT-08): lifetime record — read on boot, written in failStage/winStage,
  // NOT reset on a new game (only via the Options reset button).
  let highScore = loadHighScore();
  // Unified mute (FEAT-08): silences both audio channels (sound + music) at once.
  // Persists across games (FEAT-10) — never reset by startGame. The individual
  // toggles are untouched and honored again when the mute is turned off.
  let muteAll = false;
  // Prior Sound/Music state saved when mute-all engages (FEAT-11) — restored on
  // release so the individual toggles come back exactly as they were.
  let prevAudio = null;
  // 10-stage ladder (FEAT-19): 0 = stage 1; advances on gate-met.
  let stageIndex = 0;
  // Per-stage runtime state (FEAT-19): resets on every stage entry.
  let stageScore = 0;          // points earned in the current stage
  let stageMatches = 0;        // matches accumulated in the current stage
  let runSeed = 0;             // run-level seed for deterministic rock placement
  let blockedSet = new Set();  // rock cells for the current stage
  // Saved run snapshot (FEAT-19 Continue): set on saveRun; null = no saved run.
  let savedRun = null;

  // ---- High-score persistence (FEAT-08) ----
  // Read on boot; written in failStage/winStage. Null-safe — private browsing / disabled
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

  // ---- Time Attack persistence (FEAT-19) ----
  // Read on boot; written on toggle. Default off. Toggling mid-stage does NOT
  // restart the clock — it applies from the next stage entry.
  function loadTimeAttack() {
    try {
      const raw = localStorage.getItem(TIME_ATTACK_KEY);
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      return false;
    } catch (e) { return false; }
  }
  function saveTimeAttack() {
    try { localStorage.setItem(TIME_ATTACK_KEY, String(timeAttack)); } catch (e) { /* no persistence */ }
  }

  // ---- Run persistence (FEAT-19 Continue) ----
  // The saved run lives in one key. Written on advance / settle / pause /
  // pagehide; kept on fail (so Continue can restore the failed stage); cleared on win.
  function loadRun() {
    try {
      const raw = localStorage.getItem(RUN_KEY);
      if (!raw) return null;
      const run = JSON.parse(raw);
      if (!run || typeof run !== 'object') return null;
      if (!Number.isInteger(run.stageIndex) || run.stageIndex < 0 || run.stageIndex >= STAGES.length) return null;
      return run;
    } catch (e) { return null; }
  }
  function saveRun() {
    // Only persist a stage that is actually in progress (playing or paused).
    if (state !== 'playing' && state !== 'paused') { clearRun(); return; }
    try {
      // Serialize the grid: each cell is null (rock or empty) or a gem.
      const board = grid.map((row) => row.map((cell) => {
        if (!cell) return null;
        return { type: cell.type, special: cell.special, dir: cell.dir };
      }));
      const run = {
        stageIndex,
        runSeed,
        board,
        stageScore,
        stageMatches,
        moves,
        timeLeft,
        timeAttackRunning,
        runTotal: score,
      };
      localStorage.setItem(RUN_KEY, JSON.stringify(run));
      savedRun = run;
    } catch (e) { /* no persistence */ }
  }
  function clearRun() {
    try { localStorage.removeItem(RUN_KEY); } catch (e) { /* no persistence */ }
    savedRun = null;
  }

  // ---- 10-stage ladder helpers (FEAT-19) ----
  function currentStage() {
    return STAGES[stageIndex];
  }
  // A stage clears when EVERY gate condition is met when the board settles.
  function stageGateMet() {
    const s = currentStage();
    if (stageMatches < s.matches) return false;
    if (s.points > 0 && stageScore < s.points) return false;
    return true;
  }
  // FEAT-21: the hint line doubles as the stage-rules readout — it shows the
  // gate progress (matches and points made vs. required) after every settle,
  // so the player always knows what is left. The move budget lives in the HUD
  // Moves cell; the congrats / fail overlays restate the full rules.
  function stageGoalLabel() {
    const s = currentStage();
    const parts = [`${stageMatches}/${s.matches} matches`];
    if (s.points > 0) parts.push(`${stageScore}/${s.points} pts`);
    return `Goal: ${parts.join(' · ')}`;
  }

  // The NEXT stage's rules in one line — shown on the congrats window.
  function nextStageGoalLabel() {
    const s = STAGES[stageIndex + 1];
    const parts = [`${s.matches} matches`];
    if (s.points > 0) parts.push(`${s.points} pts`);
    return `${parts.join(' + ')} in ${s.moves} moves`;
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

  // ---- Shared audio bus (FEAT-20): music/sparkle/deep channels + ambient sends ----
  // One chain per page load, shared by the sfx and music modules. Every note
  // routes to a filtered dry channel (music / sparkle / deep / dry), and a small
  // wet send -> reverb (generated impulse) + staggered echo -> compressor ->
  // destination. Zero assets — the impulse response is generated at runtime.
  const audioBus = (() => {
    let bus = null;

    function createImpulse(c, seconds = 3.6, decay = 3.0) {
      const length = Math.floor(c.sampleRate * seconds);
      const impulse = c.createBuffer(2, length, c.sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const data = impulse.getChannelData(channel);
        for (let i = 0; i < length; i++) {
          const progress = i / length;
          const envelope = Math.pow(1 - progress, decay);
          const noise = Math.random() * 2 - 1;
          const modulation =
            0.82 +
            0.10 * Math.sin(i * 0.0007 + channel * 1.7) +
            0.08 * Math.sin(i * 0.0019 + channel * 0.8);
          data[i] = noise * envelope * modulation;
        }
      }
      return impulse;
    }

    function ensure() {
      if (bus) return bus;
      const c = audioCtx.ensure();
      if (!c) return null;

      const dry = c.createGain();
      const wet = c.createGain();
      const music = c.createGain();
      const sparkle = c.createGain();
      const deep = c.createGain();
      const ambientWet = c.createGain();

      const dryMix = c.createGain();
      const wetMix = c.createGain();
      const master = c.createGain();
      const compressor = c.createDynamicsCompressor();

      const musicHighPass = c.createBiquadFilter();
      musicHighPass.type = 'highpass';
      musicHighPass.frequency.value = 55;
      musicHighPass.Q.value = 0.5;

      const musicLowPass = c.createBiquadFilter();
      musicLowPass.type = 'lowpass';
      musicLowPass.frequency.value = 4100;
      musicLowPass.Q.value = 0.55;

      const sparkleHighPass = c.createBiquadFilter();
      sparkleHighPass.type = 'highpass';
      sparkleHighPass.frequency.value = 700;
      sparkleHighPass.Q.value = 0.45;

      const sparkleLowPass = c.createBiquadFilter();
      sparkleLowPass.type = 'lowpass';
      sparkleLowPass.frequency.value = 7200;
      sparkleLowPass.Q.value = 0.4;

      const deepHighPass = c.createBiquadFilter();
      deepHighPass.type = 'highpass';
      deepHighPass.frequency.value = 30;
      deepHighPass.Q.value = 0.5;

      const deepLowPass = c.createBiquadFilter();
      deepLowPass.type = 'lowpass';
      deepLowPass.frequency.value = 600;
      deepLowPass.Q.value = 0.7;

      const reverbHighPass = c.createBiquadFilter();
      reverbHighPass.type = 'highpass';
      reverbHighPass.frequency.value = 180;
      reverbHighPass.Q.value = 0.5;

      const reverbLowPass = c.createBiquadFilter();
      reverbLowPass.type = 'lowpass';
      reverbLowPass.frequency.value = 5000;
      reverbLowPass.Q.value = 0.45;

      const convolver = c.createConvolver();
      convolver.buffer = createImpulse(c);

      const delayA = c.createDelay(1);
      const delayB = c.createDelay(1);
      delayA.delayTime.value = 0.23;
      delayB.delayTime.value = 0.31;

      const delayGainA = c.createGain();
      const delayGainB = c.createGain();
      delayGainA.gain.value = 0.06;
      delayGainB.gain.value = 0.045;

      const deepRoomSend = c.createGain();
      deepRoomSend.gain.value = 0.07;

      dryMix.gain.value = 0.76;
      wetMix.gain.value = 0.20;
      master.gain.value = 0.82;

      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 2.2;
      compressor.attack.value = 0.012;
      compressor.release.value = 0.32;

      // Existing compatibility paths (effects connect through dry/wet).
      dry.connect(dryMix);
      wet.connect(reverbHighPass);

      // Warm music path.
      music.connect(musicHighPass);
      musicHighPass.connect(musicLowPass);
      musicLowPass.connect(dryMix);

      // Bright but controlled sparkle path.
      sparkle.connect(sparkleHighPass);
      sparkleHighPass.connect(sparkleLowPass);
      sparkleLowPass.connect(dryMix);

      // Deep, mostly dry bass path.
      deep.connect(deepHighPass);
      deepHighPass.connect(deepLowPass);
      deepLowPass.connect(dryMix);
      deepLowPass.connect(deepRoomSend);
      deepRoomSend.connect(reverbHighPass);

      // Ambient send, including two subtle staggered echoes.
      ambientWet.connect(reverbHighPass);
      ambientWet.connect(delayA);
      ambientWet.connect(delayB);
      delayA.connect(delayGainA);
      delayB.connect(delayGainB);
      delayGainA.connect(reverbHighPass);
      delayGainB.connect(reverbHighPass);

      // Reverb path.
      reverbHighPass.connect(reverbLowPass);
      reverbLowPass.connect(convolver);
      convolver.connect(wetMix);

      // One final output path only.
      dryMix.connect(master);
      wetMix.connect(master);
      master.connect(compressor);
      compressor.connect(c.destination);

      bus = {
        dry,
        wet,
        music,
        sparkle,
        deep,
        ambientWet,
        dryMix,
        wetMix,
        master,
        musicLowPass,
        sparkleLowPass,
        deepLowPass
      };
      return bus;
    }

    function setAmbience(amount) {
      const b = ensure();
      const c = audioCtx.ensure();
      if (!b || !c) return;

      const value = Math.max(0, Math.min(1, Number(amount) || 0));
      const now = c.currentTime;

      b.wetMix.gain.setTargetAtTime(0.08 + value * 0.24, now, 0.08);
      b.dryMix.gain.setTargetAtTime(0.90 - value * 0.20, now, 0.08);
      b.musicLowPass.frequency.setTargetAtTime(
        5600 - value * 2200,
        now,
        0.12
      );
    }

    function setMasterVolume(volume) {
      const b = ensure();
      const c = audioCtx.ensure();
      if (!b || !c) return;

      const value = Math.max(0, Math.min(1, Number(volume) || 0));
      b.master.gain.setTargetAtTime(value, c.currentTime, 0.04);
    }

    return { ensure, setAmbience, setMasterVolume };
  })();

  // ---- Sound effects (FEAT-04/18/20): procedural Web Audio, zero assets ----
  // Every sound is synthesized (oscillators + gain envelopes, or a cached noise
  // buffer) — nothing is fetched or loaded. `enabled` is the master toggle from
  // the Options menu. All calls are no-ops when the context is null/unborn
  // (before the first Start, after a hard reload, or in a non-browser context).
  const sfx = (() => {
    let enabled = true;
    let muted = false;
    let sharedNoise = null;
    let activeVoices = 0;
    const MAX_VOICES = 52;

    // Per-color profile (6 jewel types): a base tone + a sparkle + a soft body
    // body for weight. 8th-step frequency offsets keep the six tones distinct.
    const PROFILE_BY_TYPE = [
      { tone: 'triangle', freq: 520,    body: 0.50, sparkleFreq: 1560,    sparkleGain: 0.10, sparkleMs: 70, gain: 0.26 },
      { tone: 'sine',     freq: 587.33, body: 0.48, sparkleFreq: 1760,    sparkleGain: 0.09, sparkleMs: 75, gain: 0.25 },
      { tone: 'triangle', freq: 659.25, body: 0.46, sparkleFreq: 1977,    sparkleGain: 0.10, sparkleMs: 70, gain: 0.24 },
      { tone: 'sine',     freq: 440,    body: 0.50, sparkleFreq: 1320,    sparkleGain: 0.11, sparkleMs: 80, gain: 0.28 },
      { tone: 'triangle', freq: 493.88, body: 0.44, sparkleFreq: 1482,    sparkleGain: 0.10, sparkleMs: 75, gain: 0.25 },
      { tone: 'sine',     freq: 523.25, body: 0.49, sparkleFreq: 1569.75, sparkleGain: 0.10, sparkleMs: 75, gain: 0.27 }
    ];

    function ensure() {
      if (muted) return null;              // unified mute (FEAT-08) — silence everything
      const c = audioCtx.ensure();
      if (!c) return null;
      const bus = audioBus.ensure();       // shared dry + wet chain (FEAT-20)
      if (!bus) return null;
      return { c, bus };
    }

    function tryVoice() {
      if (activeVoices >= MAX_VOICES) return false;
      activeVoices++;
      return true;
    }
    function releaseVoice() {
      activeVoices = Math.max(0, activeVoices - 1);
    }

    function getNoise(c, duration) {
      if (!sharedNoise || sharedNoise.duration < duration) {
        const length = Math.max(1, Math.floor(c.sampleRate * duration));
        sharedNoise = c.createBuffer(1, length, c.sampleRate);
        const data = sharedNoise.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      return sharedNoise;
    }

    function tone(opts) {
      const t = ensure();
      if (!t || !enabled) return;
      if (!tryVoice()) return;
      const { c, bus } = t;
      const {
        freq = 440, type = 'sine', duration = 0.1, volume = 0.3,
        attack = 0.005, slideTo = null, when = 0, decayTo = null,
        busKey = 'dry', bodyGain = 0.0
      } = opts;
      const target = bus[busKey] || bus.dry;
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
      osc.connect(gain); gain.connect(target); gain.connect(bus.wet);
      osc.start(t0); osc.stop(end + 0.05);
      if (bodyGain > 0 && bus.deep) {
        const bOsc = c.createOscillator();
        const bGain = c.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(freq * 0.5, t0);
        bGain.gain.setValueAtTime(0, t0);
        bGain.gain.linearRampToValueAtTime(bodyGain, t0 + attack);
        bGain.gain.exponentialRampToValueAtTime(0.001, end);
        bOsc.connect(bGain); bGain.connect(bus.deep);
        bOsc.start(t0); bOsc.stop(end + 0.05);
      }
      const ms = Math.max(0, (end - t0) * 1000 + 60);
      setTimeout(releaseVoice, ms);
    }

    function noise(opts) {
      const t = ensure();
      if (!t || !enabled) return;
      if (!tryVoice()) return;
      const { c, bus } = t;
      const {
        duration = 0.2, volume = 0.3, when = 0, busKey = 'sparkle', decay = 1.6
      } = opts;
      const target = bus[busKey] || bus.dry;
      const t0 = c.currentTime + when;
      const size = Math.max(1, Math.floor(c.sampleRate * duration));
      const buffer = getNoise(c, duration);
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = c.createGain();
      gain.gain.setValueAtTime(volume, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
      src.connect(gain); gain.connect(target); gain.connect(bus.wet);
      src.start(t0); src.stop(t0 + duration + 0.05);
      const ms = Math.max(0, duration * 1000 + 60);
      setTimeout(releaseVoice, ms);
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
      // Match pop — layered transient + tone + sparkle + soft body, routed
      // through the color profile. Gain scales with cell count; pitch rises
      // slightly with chain depth. Callers pass the predominant matched color,
      // the cell count and the chain index.
      match(color, count, chain) {
        const i = Math.max(0, Math.min(5, Number(color) || 0));
        const p = PROFILE_BY_TYPE[i];
        const n = Math.max(1, Math.min(12, Number(count) || 3));
        const scale = 1 + chain * 0.06;
        const loudness = Math.min(1.4, 0.7 + n * 0.06);
        const f = p.freq * scale;
        noise({ duration: 0.05, volume: 0.18 * loudness, busKey: 'sparkle' });
        tone({ freq: f, type: p.tone, duration: 0.08, volume: p.gain * loudness, busKey: 'music', bodyGain: p.body * 0.14 * loudness });
        tone({ freq: p.sparkleFreq * scale, type: 'sine', duration: 0.06, volume: p.sparkleGain * loudness, when: 0.03, busKey: 'sparkle' });
      },
      // Movement — quiet soft swish with a tiny sparkle (attemptSwap, tap + swipe).
      move() {
        noise({ duration: 0.06, volume: 0.09, busKey: 'sparkle' });
        tone({ freq: 320, type: 'triangle', slideTo: 470, duration: 0.08, volume: 0.12, attack: 0.005, busKey: 'music' });
      },
      // Invalid swap — low quiet thud with a dissonant blip on top.
      invalid() {
        tone({ freq: 170, type: 'sine', slideTo: 85, duration: 0.11, volume: 0.22, busKey: 'deep', bodyGain: 0.20 });
        tone({ freq: 205, type: 'square', duration: 0.05, volume: 0.07, when: 0.02, busKey: 'music' });
      },
      // Special blast — per-type directional sound on the shared bus.
      // opts: { color, isColumn, direction }. Bomb loudest; rainbow sparkles;
      // line sweeps (h/v); diagonal two-sweep; cross a row+column thud; unknown
      // fall back to a soft sweep. Quiet body thump under every blast.
      blast(special, opts) {
        const o = opts || {};
        const type = special || 'line';
        const isColumn = o.isColumn === true;
        const color = Math.max(0, Math.min(5, Number(o.color) || 0));
        const p = PROFILE_BY_TYPE[color];
        const nap = type === 'bomb' ? 1.05
          : (type === 'rainbow' ? 0.55
            : (type === 'cross' ? 0.8
              : (type === 'diagonal' ? 0.75
                : 0.6)));
        noise({ duration: 0.16, volume: 0.30 * nap, busKey: 'sparkle' });
        tone({ freq: 95, type: 'sine', slideTo: 40, duration: 0.22, volume: 0.32 * nap, attack: 0.004, decayTo: 0.25, busKey: 'deep' });
        if (type === 'line') {
          const from = isColumn ? 220 : 320;
          const to = isColumn ? 90 : 80;
          tone({ freq: from, type: 'sawtooth', slideTo: to, duration: 0.18, volume: 0.22 * nap, busKey: 'music' });
        } else if (type === 'diagonal') {
          tone({ freq: 300, type: 'sawtooth', slideTo: 75, duration: 0.18, volume: 0.20 * nap, busKey: 'music' });
          tone({ freq: 420, type: 'triangle', slideTo: 95, duration: 0.16, volume: 0.14 * nap, when: 0.02, busKey: 'music' });
        } else if (type === 'cross') {
          tone({ freq: 340, type: 'sawtooth', slideTo: 80, duration: 0.20, volume: 0.22 * nap, busKey: 'music' });
          tone({ freq: 440, type: 'triangle', slideTo: 95, duration: 0.18, volume: 0.16 * nap, when: 0.02, busKey: 'music' });
        } else if (type === 'bomb') {
          tone({ freq: 180, type: 'sawtooth', slideTo: 60, duration: 0.26, volume: 0.30, busKey: 'music' });
          tone({ freq: 1200, type: 'triangle', duration: 0.09, volume: 0.12, when: 0.02, busKey: 'sparkle' });
          tone({ freq: 95, type: 'sine', slideTo: 38, duration: 0.26, volume: 0.38, attack: 0.004, decayTo: 0.28, busKey: 'deep' });
        } else if (type === 'rainbow') {
          tone({ freq: 523.25, type: 'triangle', duration: 0.09, volume: 0.20, busKey: 'sparkle' });
          tone({ freq: 659.25, type: 'triangle', duration: 0.09, volume: 0.20, when: 0.05, busKey: 'sparkle' });
          tone({ freq: 783.99, type: 'triangle', duration: 0.12, volume: 0.22, when: 0.10, busKey: 'sparkle' });
          tone({ freq: 1046.5, type: 'sine', duration: 0.14, volume: 0.14, when: 0.13, busKey: 'sparkle' });
        } else {
          tone({ freq: 320, type: 'sawtooth', slideTo: 80, duration: 0.20, volume: 0.20 * nap, busKey: 'music' });
        }
      },
      // Chain chime — bright 3-note arpeggio rising with chain depth; layered
      // on top of the match pop.
      chain(n) {
        const offset = Math.min(n, 5) * 0.06;
        tone({ freq: 620, type: 'triangle', duration: 0.08, volume: 0.20, when: offset, busKey: 'sparkle' });
        tone({ freq: 620 * 1.26, type: 'triangle', duration: 0.08, volume: 0.20, when: offset + 0.07, busKey: 'sparkle' });
        tone({ freq: 620 * 1.5, type: 'triangle', duration: 0.13, volume: 0.20, when: offset + 0.14, busKey: 'sparkle' });
        tone({ freq: 620 * 1.8, type: 'sine', duration: 0.07, volume: 0.10, when: offset + 0.20, busKey: 'sparkle' });
      },
      // Game over — descending two-note phrase with a slow pad tail and a soft
      // breath for a melancholic close.
      gameOver() {
        tone({ freq: 349.23, type: 'sine', duration: 0.22, volume: 0.26, when: 0, busKey: 'music', bodyGain: 0.12 });
        tone({ freq: 261.63, type: 'sine', duration: 0.42, volume: 0.26, when: 0.22, busKey: 'music', bodyGain: 0.12 });
        tone({ freq: 349.23, type: 'sine', duration: 0.16, volume: 0.12, when: 0.50, busKey: 'music' });
        tone({ freq: 130.81, type: 'sine', duration: 0.6, volume: 0.10, attack: 0.03, decayTo: 0.62, busKey: 'deep' });
      },
      // Stage complete — rising fanfare with a deep bass layer and a sparkle
      // on top (FEAT-15), fired by the stage path on every stage reached.
      stageComplete() {
        tone({ freq: 523.25, type: 'triangle', duration: 0.10, volume: 0.22, when: 0, busKey: 'music' });
        tone({ freq: 659.25, type: 'triangle', duration: 0.10, volume: 0.22, when: 0.10, busKey: 'music' });
        tone({ freq: 783.99, type: 'triangle', duration: 0.18, volume: 0.26, when: 0.20, busKey: 'music' });
        tone({ freq: 1046.50, type: 'sine', duration: 0.13, volume: 0.13, when: 0.20, busKey: 'sparkle' });
        tone({ freq: 220.00, type: 'sine', duration: 0.36, volume: 0.18, attack: 0.012, decayTo: 0.38, busKey: 'deep' });
      }
    };
  })();

  // ---- Background music (FEAT-05/14/18/20): theme-driven procedural loop ----
  // A 128-step generative sequencer on the shared audio bus (8 bars x 16 steps):
  // a square-wave melody, a triangle bass (one note per beat), a high-triangle
  // sparkle voice on off-beats and a chord pad on the bar boundary. Every note is
  // an oscillator + gain envelope — nothing is fetched or loaded. Themes pick
  // tempo, rhythm, pad and feel from a data table; a theme-driven wet level and
  // per-stage ambience scale the wet/dry balance. The loop advances via a pending
  // setTimeout; every start/pause/resume/stop is guarded by `playing` so a stale
  // timer can never fire after a stage end or a theme swap.
  const music = (() => {
    let enabled = true;
    let muted = false;
    let playing = false;
    let step = 0;
    let timeoutId = null;
    let themeKey = 'calmJewel';
    let volume = 1;
    const BARS = 8;
    const STEPS_PER_BAR = 16;
    const TOTAL_STEPS = BARS * STEPS_PER_BAR;

    // Frequencies in Hz (equal temperament, A4 = 440). null = silence. Each
    // theme is an 8-bar, 128-step composition: a composed melody line (one
    // frequency per step across 8 bars x 16 steps), a chord-aware bass and a
    // sparse sparkle. Pads are 8 chords (one per bar) — buildSteps() assembles
    // the 128-step arrays at play time.
    // Every melody is diatonic to C major and written as a real tune: phrase A
    // (bars 0-3) builds up, phrase B (bars 4-7) answers and cadences back to
    // the tonic. Motion is mostly stepwise with deliberate small leaps, and
    // each theme has its own density, register and rhythm — no two themes
    // share a line. Every chord is a proper triad (root/third/fifth) so the
    // pad and bass carry real major/minor identity.
    const PROG = [
      [130.81, 164.81, 196.00],  // bar0 C   (C3 E3 G3)
      [110.00, 130.81, 164.81],  // bar1 Am  (A2 C3 E3)
      [87.31, 110.00, 130.81],   // bar2 F   (F2 A2 C3)
      [98.00, 123.47, 146.83],   // bar3 G   (G2 B2 D3)
      [82.41, 98.00, 123.47],    // bar4 Em  (E2 G2 B2)
      [73.42, 87.31, 110.00],    // bar5 Dm  (D2 F2 A2)
      [130.81, 164.81, 196.00],  // bar6 C   (C3 E3 G3)
      [98.00, 123.47, 146.83]    // bar7 G   (G2 B2 D3)
    ];
    const THEMES = {
      calmJewel: {
        label: 'Calm Jewel',
        stepMs: 118,
        swing: 0.12,
        wet: 0.34,
        ambience: 0.35,
        padType: 'triangle',
        padGain: 0.045,
        padAttack: 0.14,
        padTail: 0.40,
        prog: PROG,
        // Phrase A (bars 0-3): C5-E5-G5 arch, each bar rising a step higher.
        // Phrase B (bars 4-7): descending answer, cadences on G5 -> loops to C5.
        melody: [
          523.25, null, null, null, 659.25, null, null, null, 783.99, null, null, null, 659.25, null, null, null,
          440.00, null, null, null, 523.25, null, null, null, 659.25, null, null, null, 523.25, null, null, null,
          349.23, null, null, null, 440.00, null, null, null, 523.25, null, null, null, 440.00, null, null, null,
          392.00, null, null, null, 493.88, null, null, null, 587.33, null, null, null, 783.99, null, null, null,
          659.25, null, null, null, 587.33, null, null, null, 493.88, null, null, null, 587.33, null, null, null,
          523.25, null, null, null, 440.00, null, null, null, 587.33, null, null, null, 523.25, null, null, null,
          659.25, null, null, null, 783.99, null, null, null, 659.25, null, null, null, 523.25, null, null, null,
          493.88, null, null, null, 587.33, null, null, null, 783.99, null, null, null, null, null, null, null
        ],
        baseSparkle: [
          null, null, null, 1318.51, null, null, 1567.98, null,
          null, null, 1318.51, null, 1760.00, null, null, null
        ]
      },
      calmTechnoTrance: {
        label: 'Calm Techno-Trance',
        stepMs: 92,
        swing: 0.0,
        wet: 0.45,
        ambience: 0.40,
        padType: 'sine',
        padGain: 0.045,
        padAttack: 0.20,
        padTail: 0.55,
        prog: PROG,
        // Hypnotic flowing 8ths: smooth contour arcs, narrow register, gentle
        // repetition. Phrase B drifts down and cadences on B4 -> loops to E5.
        melody: [
          659.25, null, 783.99, null, 698.46, null, 659.25, null, 587.33, null, 523.25, null, 587.33, null, 659.25, null,
          659.25, null, 587.33, null, 523.25, null, 440.00, null, 523.25, null, 587.33, null, 659.25, null, null, null,
          523.25, null, 587.33, null, 698.46, null, 523.25, null, 440.00, null, 523.25, null, 698.46, null, null, null,
          587.33, null, 659.25, null, 783.99, null, 587.33, null, 493.88, null, 587.33, null, 783.99, null, null, null,
          659.25, null, 783.99, null, 659.25, null, 587.33, null, 493.88, null, 587.33, null, 659.25, null, null, null,
          587.33, null, 523.25, null, 440.00, null, 523.25, null, 587.33, null, 698.46, null, 587.33, null, null, null,
          523.25, null, 587.33, null, 659.25, null, 783.99, null, 659.25, null, 587.33, null, 523.25, null, null, null,
          587.33, null, 493.88, null, 587.33, null, 783.99, null, 659.25, null, 587.33, null, 493.88, null, null, null
        ],
        baseSparkle: [
          null, 1567.98, null, 2093.00, null, 1567.98, null, 1760.00,
          null, 1567.98, null, 2093.00, null, 1567.98, null, 1760.00
        ]
      },
      energeticRock: {
        label: 'Energetic Rock',
        stepMs: 78,
        swing: 0.10,
        wet: 0.25,
        ambience: 0.30,
        padType: 'sawtooth',
        padGain: 0.035,
        padAttack: 0.05,
        padTail: 0.22,
        prog: PROG,
        // Driving 8th-feel line: syncopated pushes, wide leaps, peak D6 in bar 3.
        // Phrase B descends and cadences G-B-G-D-B-D-G -> loops back up to E5.
        melody: [
          659.25, 783.99, null, 880.00, null, 783.99, null, 659.25, 587.33, null, 523.25, null, 659.25, null, null, null,
          880.00, null, 783.99, null, 659.25, 587.33, null, 523.25, null, 440.00, 523.25, null, 659.25, null, null, null,
          698.46, null, 880.00, null, 698.46, null, 523.25, null, 587.33, null, 698.46, null, 523.25, null, null, null,
          783.99, null, 987.77, null, 1174.66, null, 987.77, null, 783.99, null, 587.33, null, 783.99, null, null, null,
          659.25, null, 783.99, null, 987.77, null, 783.99, null, 659.25, null, 587.33, null, 659.25, null, null, null,
          587.33, null, 698.46, null, 880.00, null, 698.46, null, 587.33, null, 523.25, null, 587.33, null, null, null,
          659.25, null, 783.99, null, 659.25, null, 523.25, null, 587.33, null, 659.25, null, 523.25, null, null, null,
          783.99, null, 987.77, null, 783.99, null, 587.33, null, 493.88, null, 587.33, null, 783.99, null, null, null
        ],
        baseSparkle: [
          null, null, 1318.51, null, null, 1760.00, null, null,
          null, 1318.51, null, null, 1567.98, null, null, null
        ]
      },
      lovelyEasyPop: {
        label: 'Lovely Easy-Listening Pop',
        stepMs: 110,
        swing: 0.18,
        wet: 0.42,
        ambience: 0.45,
        padType: 'triangle',
        padGain: 0.045,
        padAttack: 0.12,
        padTail: 0.48,
        prog: PROG,
        // Warm bouncy quarters with a swing feel: stepwise motion, small leaps,
        // an A5 peak in bar 5. Phrase B answers and cadences D5 -> G5 pickup.
        melody: [
          null, null, 783.99, null, 523.25, null, 659.25, null, 783.99, null, 880.00, null, 783.99, null, null, null,
          523.25, null, 659.25, null, 440.00, null, 523.25, null, 659.25, null, 587.33, null, 523.25, null, null, null,
          440.00, null, 523.25, null, 698.46, null, 523.25, null, 440.00, null, 523.25, null, 587.33, null, null, null,
          493.88, null, 587.33, null, 783.99, null, 587.33, null, 493.88, null, 587.33, null, 783.99, null, null, null,
          783.99, null, 659.25, null, 783.99, null, 493.88, null, 783.99, null, 659.25, null, 783.99, null, null, null,
          698.46, null, 587.33, null, 698.46, null, 880.00, null, 698.46, null, 587.33, null, 698.46, null, null, null,
          783.99, null, 659.25, null, 783.99, null, 880.00, null, 783.99, null, 659.25, null, 587.33, null, null, null,
          493.88, null, 587.33, null, 493.88, null, 587.33, null, 783.99, null, 493.88, null, 587.33, null, null, null
        ],
        baseSparkle: [
          null, 1318.51, null, 1760.00, null, 1318.51, null, null,
          null, 1567.98, null, 1318.51, null, null, null, null
        ]
      }
    };
    const stepsCache = {};
    function theme() { return THEMES[themeKey] || THEMES.calmJewel; }
    function barMs() { return STEPS_PER_BAR * theme().stepMs; }
    function validateTheme(key) { return typeof key === 'string' && Object.prototype.hasOwnProperty.call(THEMES, key); }
    function buildSteps(t) {
      if (stepsCache[t.label]) return stepsCache[t.label];
      const sparkle = [], bass = [];
      for (let bar = 0; bar < BARS; bar++) {
        const root = t.prog[bar][0];
        for (let s = 0; s < STEPS_PER_BAR; s++) {
          const sp = t.baseSparkle[s];
          sparkle.push(sp == null ? null : sp);
          if (s === 0) bass.push(root);
          else if (s === 8) bass.push(root * 1.5);
          else if (s === 12) bass.push(root * 2);
          else bass.push(null);
        }
      }
      const steps = { melody: t.melody, bass, sparkle, pad: t.prog, stepMs: t.stepMs, swing: t.swing, wet: t.wet, ambience: t.ambience, padType: t.padType, padGain: t.padGain, padAttack: t.padAttack, padTail: t.padTail };
      stepsCache[t.label] = steps;
      return steps;
    }

    function playNote(freq, type, duration, volume, when, wetMix) {
      if (muted) return;   // unified mute (FEAT-08) — silence everything
      const c = audioCtx.ensure();
      if (!c || !enabled) return;
      const bus = audioBus.ensure();
      if (!bus) return;
      const t0 = c.currentTime + (when || 0);
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
      osc.connect(gain);
      gain.connect(bus.dry);
      if (wetMix > 0) {
        const wetGain = c.createGain();
        wetGain.gain.setValueAtTime(wetMix, t0);
        gain.connect(wetGain);
        wetGain.connect(bus.wet);
      }
      osc.start(t0); osc.stop(t0 + duration + 0.05);
    }

    // Chord pad — 3-note triad on the bar boundary, soft attack, low gain.
    // Spans a bar plus a reverb tail so the chord breathes across the boundary.
    function playPad(chord, gainVal, attack, duration, when, wetMix) {
      if (muted) return;
      const c = audioCtx.ensure();
      if (!c || !enabled) return;
      const bus = audioBus.ensure();
      if (!bus) return;
      const t0 = c.currentTime + (when || 0);
      for (const f of chord) {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = theme().padType;
        osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(gainVal, t0 + attack);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
        osc.connect(gain);
        gain.connect(bus.dry);
        if (wetMix > 0) {
          const wetGain = c.createGain();
          wetGain.gain.setValueAtTime(wetMix, t0);
          gain.connect(wetGain);
          wetGain.connect(bus.wet);
        }
        osc.start(t0); osc.stop(t0 + duration + 0.05);
      }
    }

    function scheduleStep() {
      if (!playing) return;
      if (muted) { playing = false; return; }   // unified mute — suspend the loop
      const c = audioCtx.ensure();
      if (!c || !enabled) { playing = false; return; }   // bail — context dead or muted
      const t = theme();
      const steps = buildSteps(t);
      const i = ((step % TOTAL_STEPS) + TOTAL_STEPS) % TOTAL_STEPS;
      const bar = Math.floor(i / STEPS_PER_BAR);
      const stepInBar = i % STEPS_PER_BAR;
      const swingDelay = (stepInBar % 4 === 2) ? t.swing * t.stepMs : 0;
      const wet = t.wet;
      if (stepInBar === 0) {
        playPad(steps.pad[bar], t.padGain * volume, t.padAttack, (barMs() / 1000) + t.padTail, swingDelay, wet);
      }
      const b = steps.bass[i];
      if (b) playNote(b, 'triangle', 0.13, 0.09 * volume, swingDelay, wet);
      const m = steps.melody[i];
      if (m) playNote(m, 'square', 0.11, 0.08 * volume, swingDelay, wet);
      const s = steps.sparkle[i];
      if (s) playNote(s, 'triangle', 0.09, 0.042 * volume, swingDelay, wet);
      step = (i + 1) % TOTAL_STEPS;
      timeoutId = setTimeout(() => {
        if (!playing) return;
        scheduleStep();
      }, t.stepMs);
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
      // Validate a theme key (used by the picker) — true/false.
      validateTheme(key) { return validateTheme(key); },
      // FEAT-18: switch the active theme. Suspends the loop, swaps the table,
      // re-arms from the bar boundary so no stale timer or seam can fire.
      // No-op for an unknown key or the current theme.
      setTheme(key) {
        if (!validateTheme(key) || key === themeKey) return;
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
      getThemes() { return Object.keys(THEMES).map((k) => ({ key: k, label: THEMES[k].label })); },
      // Scale the overall music volume (0-1). Applied to every note.
      setVolume(v) { volume = Math.max(0, Math.min(1, Number(v) || 1)); },
      getVolume() { return volume; }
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
  const collectSpecialClears = (matched) => E.collectSpecialClears(matched, grid, SIZE, blockedSet);
  const resolveSpecials = E.resolveSpecials;
  const inBounds = (r, c) => E.inBounds(r, c, SIZE);

  // Build the starting board via the engine (BUG-009): match-free by construction,
  // guaranteed to have at least one legal move (deterministic verified fallback for
  // the rare no-move case), no attempt cap, never recursion. The engine fills types
  // only — wrap in makeGem() to keep the DOM-side id.
  function buildBoard() {
    // Rocks (FEAT-19): deterministic cells from (runSeed, stageIndex), placed
    // BEFORE board construction so the engine excludes them from placement.
    blockedSet = E.placeRocks(SIZE, currentStage().rocks, rockSeed());
    const types = E.buildBoard(SIZE, GEM_TYPES, () => Math.random(), blockedSet);
    grid = types.map((row) => row.map((gemCell) => (gemCell ? makeGem(gemCell.type) : null)));
    renderBoard();
  }

  // Derive the deterministic rock seed for the current stage from the run seed
  // and stage index. Same (runSeed, stageIndex) always yields the same rocks.
  function rockSeed() {
    return (runSeed ^ (stageIndex * 0x9E3779B1)) >>> 0;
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
        if (blockedSet.has(`${r}-${c}`)) {
          // Rock cells (FEAT-19) never contain gems — render the rock glyph.
          cell.classList.add('rock');
        } else {
          const gem = grid[r][c];
          if (gem) cell.appendChild(renderGem(gem, r, c));
        }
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
    clearRun();                // a fresh run never inherits a stale saved run
    stageIndex = 0;
    runSeed = (Date.now() ^ Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0;
    score = 0;
    state = 'playing';
    hideMenu();                  // a fresh run must never inherit a stale menu
    startStage();
    overlay.classList.add('hidden');
    music.start();                // FEAT-05: begin the chiptune loop on the Start gesture
    updateButtons();
  }

  // ---- 10-stage ladder (FEAT-19) ----
  // Enter the current stage fresh: reset per-stage runtime state, derive rocks,
  // build the board, arm or stop the Time Attack clock, and persist the run.
  function startStage() {
    stageScore = 0;
    stageMatches = 0;
    moves = currentStage().moves;   // FEAT-21: per-stage move budget
    // Time Attack (FEAT-19): the clock resets fresh on every stage entry. When
    // Time Attack is off the run never ends on timeout and the HUD shows ∞.
    if (timeAttack) {
      timeAttackRunning = true;
      timeLeft = currentStage().timeAttack;
      startTimer();
    } else {
      timeAttackRunning = false;
      timeLeft = Infinity;
      stopTimer();
    }
    selected = null;
    busy = false;
    gemSeq = 0;
    buildBoard();
    renderBoard();
    updateHud();
    saveRun();
  }

  // Restore a saved run (FEAT-19 Continue): re-hydrate the per-stage state,
  // the board (from the serialized cells — rocks are re-derived deterministically
  // from (runSeed, stageIndex)), and the clock. Continue is the default idle
  // CTA when a saved run exists; New game starts a fresh run instead.
  function continueRun() {
    const run = loadRun();
    if (!run) { startGame(); return; }
    runId++;
    sfx.unlock();
    stageIndex = run.stageIndex;
    runSeed = run.runSeed;
    score = run.runTotal ?? 0;
    stageScore = run.stageScore ?? 0;
    stageMatches = run.stageMatches ?? 0;
    moves = run.moves ?? currentStage().moves;
    timeLeft = run.timeLeft ?? Infinity;
    timeAttackRunning = !!run.timeAttackRunning;
    blockedSet = E.placeRocks(SIZE, currentStage().rocks, rockSeed());
    // Rebuild the grid from the serialized cells (rocks are re-derived, so empty
    // cells stay null; gems get fresh DOM-side ids via makeGem).
    grid = run.board.map((row) => row.map((cell) => {
      if (!cell) return null;
      return makeGem(cell.type, cell.special, cell.dir);
    }));
    state = 'playing';
    selected = null;
    busy = false;
    gemSeq = 0;
    hideMenu();
    if (timeAttackRunning) {
      startTimer();
    } else {
      stopTimer();
    }
    renderBoard();
    updateHud();
    overlay.classList.add('hidden');
    music.start();
    updateButtons();
    // A saved run whose gate was already met (the tab closed on a congrats
    // window) re-shows the congrats instead of replaying a cleared stage.
    if (stageGateMet()) onStageCleared();
  }

  // Retry the failed stage fresh (same stage index, fresh clock, fresh board) —
  // the primary CTA on the fail overlay. Score persists across the retry (the
  // run total is the player's record); only the stage runtime resets.
  function retryStage() {
    runId++;                   // cancel any in-flight cascade from this stage
    sfx.unlock();
    state = 'playing';
    lastResult = 'idle';
    selected = null;
    busy = false;
    hideMenu();
    startStage();
    overlay.classList.add('hidden');
    music.start();
    updateButtons();
  }

  // A stage cleared — advance to the next stage, or win on the final stage.
  // Called by the congrats window's Continue CTA (FEAT-21).
  function advanceStage() {
    if (stageIndex + 1 >= STAGES.length) {
      winStage();
      return;
    }
    stageIndex++;
    runId++;                    // cancel any in-flight cascade for this stage
    // The congrats window put us in state 'over' / busy — a fresh stage must
    // be playable. Every other stage entry (startGame / retryStage) sets
    // state = 'playing' before startStage(); startStage() alone only resets
    // busy, so without this the next stage built a board the input guard
    // (state !== 'playing') rejected forever (BUG-020).
    state = 'playing';
    lastResult = 'idle';
    selected = null;
    hideMenu();
    startStage();
    overlay.classList.add('hidden');
    updateButtons();
  }

  // FEAT-21: the gate was met — celebrate. Stages 1–9 get a congrats window
  // (fanfare + stage score + run total + Continue CTA); the final stage goes
  // straight to the win overlay. Replaces the FEAT-19 ~1.2s auto-advance beat.
  function onStageCleared() {
    if (stageIndex + 1 >= STAGES.length) {
      winStage();
      return;
    }
    showStageCleared();
  }

  // The congrats window (FEAT-21): fanfare, this stage's score, the run total,
  // the next stage's rules, and a Continue CTA. The cleared stage stays saved,
  // so Continue after a tab restore re-shows this window instead of replaying
  // the cleared board. The Time Attack clock stops here — the stage is over.
  function showStageCleared() {
    if (state === 'over') return;
    hideMenu();
    // Keep the saved run FIRST — saveRun() only persists in-progress stages,
    // so it must run before the state machine flips to 'over'.
    saveRun();
    state = 'over';
    lastResult = 'cleared';
    runId++;                    // cancel any in-flight cascade / pending step
    clearInterval(timerId);
    timeAttackRunning = false;  // the clock never runs on a cleared stage
    busy = true;
    deselect();
    sfx.stageComplete();        // FEAT-15 fanfare on every stage clear
    ovTitle.textContent = `🎉 Stage ${stageIndex + 1} cleared!`;
    ovText.textContent = `Next: Stage ${stageIndex + 2} — ${nextStageGoalLabel()}`;
    congratsStageScoreEl.textContent = stageScore;
    congratsTotalScoreEl.textContent = score;
    stageScoresBlock.classList.remove('hidden');
    ovFinal.classList.add('hidden');
    creditsBlock.classList.add('hidden');
    overlaySecondary.classList.add('hidden');
    startBtn.textContent = 'Continue →';
    updateButtons();
    overlay.classList.remove('hidden');
  }

  // A stage failed — moves ran out, Time Attack elapsed, or no swap remains.
  // The run keeps its save (so Continue can retry the failed stage) but is no
  // longer in progress.
  function failStage(title) {
    if (state === 'over') return;
    hideMenu();
    // Keep the saved run FIRST — Continue must restore the failed stage.
    // saveRun() only persists in-progress stages, so it must run before the
    // state machine flips to 'over' (otherwise it clears the run).
    saveRun();
    state = 'over';
    lastResult = 'failed';
    runId++;
    clearInterval(timerId);
    busy = true;
    deselect();
    sfx.gameOver();
    music.stop();
    if (score > highScore) highScore = score;
    saveHighScore();
    ovTitle.textContent = title;
    // FEAT-21: restate the stage rules and how far the player got — the fail
    // overlay doubles as the rules readout.
    const s = currentStage();
    const goal = `${s.matches} matches${s.points > 0 ? ` + ${s.points} pts` : ''} in ${s.moves} moves`;
    const made = `${stageMatches} matches${s.points > 0 ? ` and ${stageScore} pts` : ''}`;
    ovText.textContent = `Stage not cleared — the goal was ${goal}; you made ${made}. Retry, restore a run, or start a fresh one. 🐾`;
    ovFinal.textContent = score;
    ovFinal.classList.remove('hidden');
    stageScoresBlock.classList.add('hidden');
    creditsBlock.classList.add('hidden');
    overlaySecondary.classList.remove('hidden');
    continueBtn.classList.toggle('hidden', !savedRun);
    newGameBtn.classList.remove('hidden');
    startBtn.textContent = '↻ Retry';
    updateButtons();
    overlay.classList.remove('hidden');
  }

  // The final stage cleared — win celebration with credits and a fresh music track.
  function winStage() {
    if (state === 'over') return;
    hideMenu();
    state = 'over';
    lastResult = 'won';
    runId++;
    clearInterval(timerId);
    busy = true;
    deselect();
    if (score > highScore) highScore = score;
    saveHighScore();
    clearRun();                  // win clears the saved run
    sfx.stageComplete();
    music.stop();
    music.start();               // FEAT-05/19: fresh music track on the win celebration
    ovTitle.textContent = '🎉 You won!';
    ovText.textContent = 'All 10 stages cleared — nice run.';
    // FEAT-21: the win overlay is the final congrats window — it shows the
    // final stage's score and the run total (same block as the stage congrats).
    congratsStageScoreEl.textContent = stageScore;
    congratsTotalScoreEl.textContent = score;
    stageScoresBlock.classList.remove('hidden');
    ovFinal.classList.add('hidden');
    creditsBlock.classList.remove('hidden');
    overlaySecondary.classList.add('hidden');
    continueBtn.classList.add('hidden');
    newGameBtn.classList.add('hidden');
    startBtn.textContent = '✨ New game';
    updateButtons();
    overlay.classList.remove('hidden');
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
      syncTimeAttackToggle();     // reflect the live time-attack state in the checkbox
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
    lastResult = 'paused';
    runId++;                   // every pending callback from this run becomes a no-op
    clearInterval(timerId);
    busy = false;
    deselect();
    music.pause();            // FEAT-05: suspend the loop (the pending note may finish)
    saveRun();                // FEAT-19: persist the in-progress stage (Continue)
    if (opts.overlay !== false) {
      overlay.classList.remove('hidden');
      ovTitle.textContent = 'Paused ⏸';
      ovText.textContent = 'Take a break — your progress is safe. 🐾';
      ovFinal.classList.add('hidden');
      stageScoresBlock.classList.add('hidden');
    }
    updateButtons();
  }

  // Resume the run: keep the exact board, score, moves, timeLeft and per-stage
  // state — just restart the clock and re-arm the terminal conditions that can
  // genuinely end a paused stage (time-out, gate, moves). Pausing mid-stage
  // never fails the stage by itself: resumed into an in-progress stage the
  // run continues normally. The pending cascade was cancelled on pause, so a
  // finished stage must still end.
  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    overlay.classList.add('hidden');
    busy = false;
    startTimer();              // clock continues from timeLeft — never double-counted
    music.resume();             // FEAT-05: re-arm the loop from the current step
    updateButtons();
    if (findMatches().matched.size === 0) {
      // Time-out, gate, or moves — the same terminal checks the settle path uses.
      if (timeAttackRunning && timeLeft <= 0) {
        setTimeout(() => {
          if (state === 'playing') failStage('⌛ Time\'s up!');
        }, 300);
      } else if (stageGateMet()) {
        setTimeout(() => {
          if (state === 'playing') onStageCleared();
        }, 300);
      } else if (moves <= 0) {
        setTimeout(() => {
          if (state === 'playing') failStage('🚫 Out of moves!');
        }, 300);
      }
    }
  }

  // Keep every button label honest for the current state (BUG-005). The footer
  // start-pause button toggles Start / Pause / Resume / Play Again. The overlay
  // start-btn is set explicitly by the flows (Start / Continue / Retry / New game).
  function updateButtons() {
    if (state === 'playing') {
      startPauseBtn.textContent = '⏸ Pause';
    } else if (state === 'paused') {
      startPauseBtn.textContent = '▶ Resume 🐾';
    } else if (state === 'over') {
      startPauseBtn.textContent = '↻ Play Again 🐾';
    } else {
      startPauseBtn.textContent = '▶ Start';
    }
  }

  // Time Attack clock (FEAT-19): arms only when the current stage runs the
  // clock. Time-out ALWAYS fails the level (wins over gate/moves) — checked here
  // at the tick and again at settle. When Time Attack is off, this is a no-op.
  function startTimer() {
    clearInterval(timerId);
    if (!timeAttackRunning) return;     // clock off — never arm the interval
    timerId = setInterval(() => {
      if (state !== 'playing') return;
      timeLeft--;
      timerEl.textContent = timeLeft;
      if (timeLeft <= 0) failStage('⌛ Time\'s up!');
    }, 1000);
  }
  function stopTimer() {
    clearInterval(timerId);
  }

  function updateHud() {
    scoreEl.textContent = score;
    movesEl.textContent = moves === Infinity ? '∞' : moves;
    timerEl.textContent = timeAttackRunning ? timeLeft : '∞';
    highScoreEl.textContent = highScore;
    stageEl.textContent = `Stage ${stageIndex + 1} / ${STAGES.length}`;
    if (hintEl) hintEl.textContent = stageGoalLabel();
  }

  // ---- Input ----
  // Rock cells (FEAT-19) never contain gems and can never be selected, tapped
  // or swapped — guard every entry point so a rock is inert.
  function isRock(r, c) {
    return blockedSet.has(`${r}-${c}`);
  }
  boardEl.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || busy || state !== 'playing') return;
    const r = +cell.dataset.r;
    const c = +cell.dataset.c;
    if (isRock(r, c)) return;
    onCellTap(r, c);
  });

  // Swipe / drag support
  let dragStart = null;
  boardEl.addEventListener('pointerdown', (e) => {
    if (busy || state !== 'playing') return;
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const r = +cell.dataset.r;
    const c = +cell.dataset.c;
    if (isRock(r, c)) return;
    dragStart = { r, c, x: e.clientX, y: e.clientY };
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
    if (inBounds(nr, nc) && !isRock(nr, nc)) attemptSwap(sr, sc, nr, nc);
  });

  function onCellTap(r, c) {
    if (isRock(r, c)) return;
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
    if (isRock(r, c)) return;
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
    if (isRock(r1, c1) || isRock(r2, c2)) return;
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
      // no more matches — the cascade settles; the gate is checked HERE.
      busy = false;
      const myRun = runId;
      // Time-out ALWAYS fails the level (wins over gate / moves).
      if (timeAttackRunning && timeLeft <= 0) {
        setTimeout(() => {
          if (myRun !== runId) return;   // paused / over — no-op
          failStage('⌛ Time\'s up!');
        }, 300);
        return;
      }
      // Gate met — FEAT-21 congrats window: fanfare + stage score + run total
      // + Continue CTA (the final stage goes straight to the win overlay).
      // Replaces the FEAT-19 ~1.2s auto-advance beat. resumeGame re-checks the
      // gate on resume, so a pause can never swallow the celebration.
      if (stageGateMet()) {
        busy = true;   // no swaps on a stage that just cleared
        onStageCleared();
        return;
      }
      // Moves exhausted — fail the level.
      if (moves <= 0) {
        setTimeout(() => {
          if (myRun !== runId) return;   // paused / over — no-op
          failStage('🚫 Out of moves!');
        }, 300);
        return;
      }
      // Board settled and the run cannot continue — no swap remains. This is
      // the only settle-time fail besides time-out and moves: the player has
      // nothing left to play, so the stage must end.
      if (!E.hasPossibleMove(grid, SIZE, blockedSet)) {
        setTimeout(() => {
          if (myRun !== runId) return;   // paused / over — no-op
          failStage('✕ Stage not cleared');
        }, 300);
        return;
      }
      // Stage continues — persist the settled run (Continue).
      saveRun();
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
        // color tone + orientation (vertical line) drive the blast sound
        sfx.blast(gem.special, { color: gem.type, isColumn: gem.dir === 'v' });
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
    stageScore += gained;                       // per-stage score for the gate
    stageMatches += Math.floor(clearAll.size / 3);   // per-stage match count (1 match = 3 cells)
    updateHud();
    showPopup(`+${gained}${chain > 0 ? `  x${chain + 1}` : ''}`);

    // FEAT-04: match pop on every cascade; chain chime layered on chained cascades.
    // The sound is colored by the predominant matched cell; gain scales with the
    // matched count; pitch rises with chain depth.
    const colorCounts = new Map();
    for (const key of matched) {
      const [r, c] = key.split('-').map(Number);
      const gem = grid[r]?.[c];
      if (!gem) continue;
      colorCounts.set(gem.type, (colorCounts.get(gem.type) || 0) + 1);
    }
    let matchColor = 0, matchBest = 0;
    for (const [type, n] of colorCounts) {
      if (n > matchBest) { matchBest = n; matchColor = type; }
    }
    sfx.match(matchColor, matched.size, chain);
    if (chain >= 1) sfx.chain(chain);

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

  // ---- Gravity ----
  // Engine-backed compaction + refill, then re-render (fall animation on new gems).
  function applyGravity() {
    E.applyGravity(grid, SIZE, randomGem, blockedSet);
    // Re-render whole board with fall animation on new gems
    renderBoard();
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
  // Overlay CTA (big button): dispatch by what put the overlay on screen.
  // idle -> continue a saved run (default when one exists) else a fresh run;
  // paused -> resume; cleared -> next stage (FEAT-21); failed -> retry this
  // stage fresh; won -> fresh run.
  startBtn.addEventListener('click', () => {
    if (state === 'paused') { resumeGame(); return; }
    if (lastResult === 'cleared') { advanceStage(); return; }
    if (lastResult === 'failed') { retryStage(); return; }
    if (lastResult === 'won') { startGame(); return; }
    // idle (or any other over state without a failed/won flag):
    // continue a saved run if one exists, else start fresh.
    if (loadRun()) continueRun();
    else startGame();
  });

  // Continue (secondary row) — restore a saved run (failed or paused).
  continueBtn.addEventListener('click', () => {
    continueRun();
  });

  // New game (secondary row / win) — fresh run from stage 1.
  newGameBtn.addEventListener('click', () => {
    startGame();
  });

  // Persist the in-progress stage on pagehide/unload — the run survives a tab close.
  window.addEventListener('pagehide', () => {
    if (state === 'playing' || state === 'paused') saveRun();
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

  // Time Attack toggle (FEAT-19): flips the real-time countdown. Default off.
  // Toggling mid-stage does NOT restart the clock — it applies from the next
  // stage entry (startStage re-reads `timeAttack`). Persists across games.
  timeAttackToggle.addEventListener('change', () => {
    timeAttack = timeAttackToggle.checked;
    saveTimeAttack();
    // Do NOT touch the live clock here — the current stage keeps its budget.
    // The new value takes effect on the next stage entry (startStage).
    updateHud();
  });

  // FEAT-16 max-moves slider removed (FEAT-21): per-stage move budgets in the
  // STAGES table replace the global Options cap — a single global limit cannot
  // express a progressively harder ladder.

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
  function syncTimeAttackToggle() {
    timeAttackToggle.checked = timeAttack;
    soundToggle.checked = sfx.isEnabled();
    musicToggle.checked = music.isEnabled();
    muteAllToggle.checked = muteAll;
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

  // Initial board preview behind the start overlay. The idle overlay CTA is
  // Continue when a saved run exists (a failed/paused stage), otherwise Start.
  gemSeq = 0;
  buildBoard();
  renderBoard();
  renderHelpDemos();
  moves = STAGES[0].moves;   // FEAT-21: per-stage move budget (preview HUD)
  timeAttackRunning = false;
  timeLeft = Infinity;
  updateHud();
  updateButtons();
  const idleRun = loadRun();
  startBtn.textContent = idleRun ? '▶ Continue' : '▶ Start';
  overlaySecondary.classList.toggle('hidden', !idleRun);
  continueBtn.classList.toggle('hidden', !idleRun);
  newGameBtn.classList.toggle('hidden', !idleRun);

  // Music theme (FEAT-18): rebuild the select from the theme table and apply the
  // persisted choice (or the default) — the select is live-synced on every menu open.
  applyInitialTheme();
})();
