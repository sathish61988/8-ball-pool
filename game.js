(function (global) {
  "use strict";

  try { window.Telegram?.WebApp?.ready(); } catch (_) {}

  /* ==================== Table & Physics Constants ==================== */
  const RAIL = 32;
  const TABLE_W = 360;
  const TABLE_H = 720;
  const CANVAS_W = TABLE_W + RAIL * 2; // 424
  const CANVAS_H = TABLE_H + RAIL * 2; // 784

  const BALL_R = 10.5;
  const POCKET_CORNER_R = 20.5;
  const POCKET_SIDE_R = 18.5;

  const SUBSTEPS = 8;
  const MAX_SHOT_SPEED = 24.5;
  const MIN_PULL_PX = 12;
  const MAX_PULL_PX = 145;
  const FRICTION_MUL = 0.9885;
  const FRICTION_LINEAR = 0.0075;
  const STOP_SPEED = 0.045;
  const BALL_RESTITUTION = 0.95;
  const RAIL_RESTITUTION = 0.82;
  const SHOT_CLOCK_SECONDS = 20;

  const POCKETS = [
    { x: RAIL + 5, y: RAIL + 5, r: POCKET_CORNER_R, corner: true },
    { x: RAIL + TABLE_W - 5, y: RAIL + 5, r: POCKET_CORNER_R, corner: true },
    { x: RAIL - 2, y: RAIL + TABLE_H / 2, r: POCKET_SIDE_R, corner: false },
    { x: RAIL + TABLE_W + 2, y: RAIL + TABLE_H / 2, r: POCKET_SIDE_R, corner: false },
    { x: RAIL + 5, y: RAIL + TABLE_H - 5, r: POCKET_CORNER_R, corner: true },
    { x: RAIL + TABLE_W - 5, y: RAIL + TABLE_H - 5, r: POCKET_CORNER_R, corner: true },
  ];

  const BALL_COLORS = {
    0: "#f8fafc",
    1: "#facc15",
    2: "#2563eb",
    3: "#dc2626",
    4: "#7c3aed",
    5: "#f97316",
    6: "#16a34a",
    7: "#991b1b",
    8: "#111827",
    9: "#facc15",
    10: "#2563eb",
    11: "#dc2626",
    12: "#7c3aed",
    13: "#f97316",
    14: "#16a34a",
    15: "#991b1b",
  };

  /* ==================== Web Audio Procedural SFX ==================== */
  class PoolAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.adPaused = false;
      this.bgmStarted = false;
      this.bgmStep = 0;
      this.bgmTimer = null;
      try {
        this.muted = localStorage.getItem("pool_muted") === "1";
      } catch (_) {}
      ["pointerdown", "touchstart", "keydown"].forEach((evt) => {
        global.addEventListener(evt, () => this.unlock(), { once: true, passive: true });
      });
    }

    ensure() {
      if (this.muted || this.adPaused) return null;
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    unlock() {
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (!this.muted && !this.adPaused && this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.bgmStarted) {
        this.bgmStarted = true;
        this.scheduleBgm();
      }
    }

    setMuted(val) {
      this.muted = Boolean(val);
      try {
        localStorage.setItem("pool_muted", this.muted ? "1" : "0");
      } catch (_) {}
      if (this.ctx) {
        if (this.muted && this.ctx.state === "running") {
          this.ctx.suspend().catch(() => {});
        } else if (!this.muted && !this.adPaused && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
      }
    }

    scheduleBgm() {
      if (this.bgmTimer) clearTimeout(this.bgmTimer);
      // Chill lounge/jazz billiards groove: warm electric-piano chords + soft bass pulse
      const JAZZ_CHORDS = [
        [174.61, 220.0, 261.63, 329.63], // Fmaj7
        [164.81, 196.0, 246.94, 293.66], // Em7
        [146.83, 174.61, 220.0, 261.63], // Dm7
        [130.81, 164.81, 196.0, 246.94], // Cmaj7
      ];
      this.bgmTimer = setTimeout(() => {
        if (!this.muted && !this.adPaused && this.ctx && this.ctx.state === "running") {
          const now = this.ctx.currentTime;
          const chordIdx = Math.floor(this.bgmStep / 4) % JAZZ_CHORDS.length;
          const chord = JAZZ_CHORDS[chordIdx];

          if (this.bgmStep % 4 === 0) {
            chord.forEach((f, idx) => {
              const osc = this.ctx.createOscillator();
              const g = this.ctx.createGain();
              osc.type = idx === 0 ? "triangle" : "sine";
              osc.frequency.setValueAtTime(f, now);
              const pk = idx === 0 ? 0.026 : 0.015;
              g.gain.setValueAtTime(0.0001, now);
              g.gain.linearRampToValueAtTime(pk, now + 0.08);
              g.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
              osc.connect(g);
              g.connect(this.ctx.destination);
              osc.start(now);
              osc.stop(now + 2.15);
            });
          }

          // Soft walking bass pulse on beats 0 & 2
          if (this.bgmStep % 2 === 0) {
            const bassFreq = chord[0] * (this.bgmStep % 4 === 0 ? 0.5 : 0.75);
            const bOsc = this.ctx.createOscillator();
            const bGain = this.ctx.createGain();
            bOsc.type = "sine";
            bOsc.frequency.setValueAtTime(bassFreq, now);
            bGain.gain.setValueAtTime(0.0001, now);
            bGain.gain.linearRampToValueAtTime(0.032, now + 0.03);
            bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
            bOsc.connect(bGain);
            bGain.connect(this.ctx.destination);
            bOsc.start(now);
            bOsc.stop(now + 0.45);
          }
          this.bgmStep++;
        }
        this.scheduleBgm();
      }, 560);
    }

    pauseForAd() {
      this.adPaused = true;
      if (this.ctx && this.ctx.state === "running") {
        this.ctx.suspend().catch(() => {});
      }
    }

    resumeAfterAd() {
      this.adPaused = false;
      if (!this.muted && this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    cueStrike(power) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = 0.14 + power * 0.24;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(190 + power * 110, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.085);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    }

    ballClack(intensity) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const clamped = Math.min(1, Math.max(0.08, intensity));
      const vol = clamped * 0.28;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1650 + clamped * 600, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.032);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    }

    cushionThud(intensity) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const clamped = Math.min(1, Math.max(0.1, intensity));
      const vol = clamped * 0.18;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.075);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.085);
    }

    pocketDrop() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.16);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    foulTone() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      [220, 165].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now + i * 0.11);
        gain.gain.setValueAtTime(0.08, now + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.13);
      });
    }

    winFanfare() {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + i * 0.09);
        gain.gain.setValueAtTime(0.16, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.36);
      });
    }
  }

  /* ==================== AdsGram Ad Wrappers ==================== */
  const ADSGRAM_BLOCK_ID = "63871";

  function getAdsgramBlockId() {
    try {
      const qBlock = new URLSearchParams(window.location.search).get("blockId");
      if (qBlock && qBlock.trim()) return String(qBlock.trim());
    } catch (_) {}
    return String(ADSGRAM_BLOCK_ID);
  }

  function showInterstitialAd(audio) {
    const initData = window.Telegram?.WebApp?.initData;
    if (!initData || typeof initData !== "string" || !initData.trim()) {
      return Promise.resolve(false);
    }
    if (!window.Adsgram || typeof window.Adsgram.init !== "function") {
      return Promise.resolve(false);
    }
    if (audio) audio.pauseForAd();
    try {
      const adController = window.Adsgram.init({ blockId: getAdsgramBlockId() });
      if (!adController || typeof adController.show !== "function") {
        if (audio) audio.resumeAfterAd();
        return Promise.resolve(false);
      }
      const adPromise = adController.show();
      const timeout = new Promise((resolve) => setTimeout(resolve, 10000));
      return Promise.race([adPromise, timeout])
        .then(() => {
          if (audio) audio.resumeAfterAd();
          return true;
        })
        .catch(() => {
          if (audio) audio.resumeAfterAd();
          return false;
        });
    } catch (_) {
      if (audio) audio.resumeAfterAd();
      return Promise.resolve(false);
    }
  }

  function showRewardedAd(onReward, onError, audio, onToast) {
    const initData = window.Telegram?.WebApp?.initData;
    if (!initData || typeof initData !== "string" || !initData.trim()) {
      if (onToast) onToast("Ads are only available inside Telegram.");
      if (typeof onError === "function") onError(new Error("missing_init_data"));
      return Promise.resolve(false);
    }
    if (!window.Adsgram || typeof window.Adsgram.init !== "function") {
      if (onToast) onToast("Ads are currently unavailable. Try again in a moment.");
      if (typeof onError === "function") onError(new Error("adsgram_unavailable"));
      return Promise.resolve(false);
    }
    if (audio) audio.pauseForAd();
    try {
      const adController = window.Adsgram.init({ blockId: getAdsgramBlockId() });
      if (!adController || typeof adController.show !== "function") {
        throw new Error("adsgram_controller_invalid");
      }
      return Promise.resolve(adController.show())
        .then((result) => {
          if (audio) audio.resumeAfterAd();
          if (result && result.done === false) {
            if (typeof onError === "function") onError(new Error("ad_skipped"));
            return false;
          }
          if (typeof onReward === "function") onReward(result);
          return true;
        })
        .catch((err) => {
          console.error(err);
          if (audio) audio.resumeAfterAd();
          const msg = err?.description
            ? `⏳ ${err.description}`
            : "Ads are currently unavailable. Try again in a moment.";
          if (onToast) onToast(msg);
          if (typeof onError === "function") onError(err);
          return false;
        });
    } catch (err) {
      console.error(err);
      if (audio) audio.resumeAfterAd();
      if (onToast) onToast("Ads are currently unavailable. Try again in a moment.");
      if (typeof onError === "function") onError(err);
      return Promise.resolve(false);
    }
  }

  /* ==================== Game State & DOM ==================== */
  const canvas = document.getElementById("poolCanvas");
  const ctx = canvas.getContext("2d");
  const tableWrap = document.getElementById("tableWrap");

  const ui = {
    modeBadge: document.getElementById("modeBadge"),
    hudCoins: document.getElementById("hudCoins"),
    hudWallet: document.getElementById("hudWallet"),
    modalBalanceLine: document.getElementById("modalBalanceLine"),
    soloLimitSub: document.getElementById("soloLimitSub"),
    tourneyLimitSub: document.getElementById("tourneyLimitSub"),
    friendIdInput: document.getElementById("friendIdInput"),
    btnShareChallenge: document.getElementById("btnShareChallenge"),
    onlinePill: document.getElementById("onlinePill"),
    onlineCount: document.getElementById("onlineCount"),
    btnSfxToggle: document.getElementById("btnSfxToggle"),
    sfxIcon: document.getElementById("sfxIcon"),
    btnPauseGame: document.getElementById("btnPauseGame"),
    btnMenu: document.getElementById("btnMenu"),
    p1Card: document.getElementById("p1Card"),
    p2Card: document.getElementById("p2Card"),
    p1Name: document.getElementById("p1Name"),
    p2Name: document.getElementById("p2Name"),
    p1Group: document.getElementById("p1Group"),
    p2Group: document.getElementById("p2Group"),
    p1Pips: document.getElementById("p1Pips"),
    p2Pips: document.getElementById("p2Pips"),
    shotClock: document.getElementById("shotClock"),
    shotClockVal: document.getElementById("shotClockVal"),
    matchTimer: document.getElementById("matchTimer"),
    turnIndicator: document.getElementById("turnIndicator"),
    powerFill: document.getElementById("powerFill"),
    powerPct: document.getElementById("powerPct"),
    btnProAim: document.getElementById("btnProAim"),
    startModal: document.getElementById("startModal"),
    diffRow: document.getElementById("diffRow"),
    btnStartFree: document.getElementById("btnStartFree"),
    btnStartSolo: document.getElementById("btnStartSolo"),
    btnStartFriend: document.getElementById("btnStartFriend"),
    btnStartTourney: document.getElementById("btnStartTourney"),
    gameOverModal: document.getElementById("gameOverModal"),
    resultTrophy: document.getElementById("resultTrophy"),
    gameOverTitle: document.getElementById("gameOverTitle"),
    gameOverReason: document.getElementById("gameOverReason"),
    statTime: document.getElementById("statTime"),
    statShots: document.getElementById("statShots"),
    statPotted: document.getElementById("statPotted"),
    btnPlayAgain: document.getElementById("btnPlayAgain"),
    btnBackToModes: document.getElementById("btnBackToModes"),
    toast: document.getElementById("toast"),
  };

  const audio = new PoolAudio();

  const state = {
    mode: "free", // "free" | "solo" | "friend" | "tournament"
    difficulty: "medium", // "easy" | "medium" | "hard"
    tournamentRound: 1, // 1 = Semifinal, 2 = Final
    friendId: "",
    matchActive: false,
    paused: false,
    gameOver: false,
    phase: "aim", // "aim" | "rolling" | "ballInHand" | "aiThinking"
    currentPlayer: 1, // 1 or 2
    groups: { 1: null, 2: null }, // null | "solids" | "stripes"
    isBreakShot: true,
    firstMoveStarted: false, // First-move timer rule: timers start after first valid break
    shotClock: SHOT_CLOCK_SECONDS,
    matchElapsed: 0,
    totalShots: 0,
    totalPotted: 0,
    proAimUnlocked: false,
    balls: [],
    pocketAnims: [],
    sparks: [],
    shotRecord: {
      firstHitId: null,
      pottedIds: [],
      scratched: false,
      railHit: false,
    },
    aim: {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      angle: -Math.PI / 2,
      power: 0,
    },
    ballInHand: {
      dragging: false,
    },
    aiTimer: null,
    lastFrameMs: 0,
    toastTimer: null,
  };

  /* ==================== Toast & HUD Helpers ==================== */
  function showToast(msg) {
    if (!ui.toast) return;
    ui.toast.textContent = msg;
    ui.toast.classList.remove("hidden");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      ui.toast.classList.add("hidden");
    }, 2400);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? "0" : ""}${r}`;
  }

  function setStatus(text) {
    if (ui.turnIndicator) ui.turnIndicator.textContent = text;
  }

  function getGroupOfBall(id) {
    if (id >= 1 && id <= 7) return "solids";
    if (id >= 9 && id <= 15) return "stripes";
    if (id === 8) return "eight";
    return "cue";
  }

  function getRemainingBallsForGroup(group) {
    return state.balls.filter((b) => !b.pocketed && getGroupOfBall(b.id) === group);
  }

  function isAIMode() {
    return state.mode !== "2p";
  }

  function getPlayerLabel(p) {
    if (p === 1) return "You";
    if (state.mode === "tournament") {
      return state.tournamentRound === 1 ? "Semi Bot" : "Master Bot";
    }
    if (state.mode === "friend" && state.friendId) {
      return `Rival (${state.friendId.slice(0, 6)})`;
    }
    return state.difficulty === "easy" ? "Casual Bot" : state.difficulty === "hard" ? "Master Bot" : "Pro Bot";
  }

  function renderPips(container, group) {
    container.innerHTML = "";
    if (!group) return;
    const start = group === "solids" ? 1 : 9;
    const end = group === "solids" ? 7 : 15;
    let remaining = 0;
    for (let id = start; id <= end; id++) {
      const ball = state.balls.find((b) => b.id === id);
      if (ball && !ball.pocketed) {
        remaining++;
        const pip = document.createElement("span");
        pip.className = "pip" + (group === "stripes" ? " stripe" : "");
        pip.style.color = BALL_COLORS[id];
        if (group === "solids") pip.style.background = BALL_COLORS[id];
        container.appendChild(pip);
      }
    }
    if (remaining === 0) {
      const pip8 = document.createElement("span");
      pip8.className = "pip eight";
      container.appendChild(pip8);
    }
  }

  function updateHUD() {
    ui.p1Name.textContent = getPlayerLabel(1);
    ui.p2Name.textContent = getPlayerLabel(2);

    ui.p1Card.classList.toggle("active", state.matchActive && state.currentPlayer === 1);
    ui.p2Card.classList.toggle("active", state.matchActive && state.currentPlayer === 2);

    const g1 = state.groups[1];
    const g2 = state.groups[2];
    ui.p1Group.textContent = g1 ? (g1 === "solids" ? "Solids" : "Stripes") : "Open";
    ui.p1Group.className = "group-badge " + (g1 || "open");
    ui.p2Group.textContent = g2 ? (g2 === "solids" ? "Solids" : "Stripes") : "Open";
    ui.p2Group.className = "group-badge " + (g2 || "open");

    renderPips(ui.p1Pips, g1);
    renderPips(ui.p2Pips, g2);

    const sc = Math.ceil(state.shotClock);
    ui.shotClockVal.textContent = String(sc);
    ui.shotClock.classList.toggle("warn", state.firstMoveStarted && sc <= 8 && sc > 4);
    ui.shotClock.classList.toggle("danger", state.firstMoveStarted && sc <= 4);
    ui.matchTimer.textContent = formatTime(state.matchElapsed);

    const pct = Math.round(state.aim.power * 100);
    ui.powerFill.style.width = `${pct}%`;
    ui.powerPct.textContent = `${pct}%`;

    if (state.proAimUnlocked) {
      ui.btnProAim.classList.add("unlocked");
      ui.btnProAim.innerHTML = "<span>🎯 Pro Aim Active</span>";
    } else {
      ui.btnProAim.classList.remove("unlocked");
      ui.btnProAim.innerHTML = "<span>🎯 Unlock Pro Aim Line</span>";
    }
    ui.btnProAim.classList.toggle("hidden", state.mode !== "free");
  }

  /* ==================== Rack Setup ==================== */
  function createBall(id, x, y) {
    return {
      id,
      x,
      y,
      vx: 0,
      vy: 0,
      pocketed: false,
      color: BALL_COLORS[id],
      stripe: id >= 9 && id <= 15,
      rollAngle: Math.random() * Math.PI * 2,
      rollPhase: 0,
    };
  }

  function setupRack() {
    const balls = [];
    // Cue ball at head spot (bottom quarter)
    const cueX = RAIL + TABLE_W / 2;
    const cueY = RAIL + TABLE_H * 0.75;
    balls.push(createBall(0, cueX, cueY));

    // Standard 15-ball triangle rack at foot spot (top quarter), 8-ball in center,
    // one solid and one stripe in the two back corners.
    const apexX = RAIL + TABLE_W / 2;
    const apexY = RAIL + TABLE_H * 0.25;
    const dx = BALL_R * 2 + 0.6;
    const dy = Math.sqrt(3) * (BALL_R + 0.3);

    const solids = [1, 2, 3, 4, 5, 6, 7];
    const stripes = [9, 10, 11, 12, 13, 14, 15];
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };
    shuffle(solids);
    shuffle(stripes);

    // Rack order: 5 rows (1, 2, 3, 4, 5 balls)
    // Row 2 middle (index 4) = 8-ball
    // Row 4 corners (index 10 and 14) = one solid, one stripe
    const backSolid = solids.pop();
    const backStripe = stripes.pop();
    const poolRest = shuffle([...solids, ...stripes]);

    let idx = 0;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        const x = apexX + (col - row / 2) * dx;
        const y = apexY - row * dy;
        let id;
        if (idx === 4) {
          id = 8;
        } else if (idx === 10) {
          id = backSolid;
        } else if (idx === 14) {
          id = backStripe;
        } else {
          id = poolRest.pop();
        }
        balls.push(createBall(id, x, y));
        idx++;
      }
    }
    state.balls = balls;
  }

  function startMatch(mode, opts = {}) {
    clearTimeout(state.aiTimer);
    state.mode = mode;
    if (!opts.keepRound) {
      state.tournamentRound = 1;
    }
    if (opts.friendId !== undefined) {
      state.friendId = opts.friendId;
    }
    state.matchActive = true;
    state.paused = false;
    state.gameOver = false;
    state.phase = "aim";
    state.currentPlayer = 1;
    state.groups = { 1: null, 2: null };
    state.isBreakShot = true;
    state.firstMoveStarted = false;
    state.shotClock = SHOT_CLOCK_SECONDS;
    state.matchElapsed = 0;
    state.totalShots = 0;
    state.totalPotted = 0;
    state.proAimUnlocked = false;
    state.pocketAnims = [];
    state.sparks = [];
    state.aim.active = false;
    state.aim.power = 0;
    state.aim.angle = -Math.PI / 2;

    setupRack();

    ui.startModal.classList.add("hidden");
    ui.gameOverModal.classList.add("hidden");
    ui.btnPauseGame.classList.remove("hidden");

    const modeTitle =
      mode === "free"
        ? "Free Play (AI)"
        : mode === "solo"
        ? "Solo Prize (-100 🪙)"
        : mode === "friend"
        ? "1v1 Friend Challenge"
        : `Tournament • ${state.tournamentRound === 1 ? "Semifinal" : "Final"}`;
    ui.modeBadge.textContent = modeTitle;
    setStatus(
      mode === "tournament"
        ? `${state.tournamentRound === 1 ? "Semifinal" : "Championship Final"}: Pull back to break!`
        : "Drag to aim & pull back to break"
    );
    updateHUD();
  }

  async function tryEnterAndStart(mode) {
    if (global.TapZonePoolEconomy) {
      const friendId = ui.friendIdInput ? ui.friendIdInput.value.trim() : "";
      const res = await global.TapZonePoolEconomy.enterMatch(mode, friendId);
      if (!res || !res.ok) {
        showToast((res && res.error) || "Cannot enter match right now");
        return;
      }
      startMatch(mode, { friendId: res.friendId || friendId });
    } else {
      startMatch(mode);
    }
  }

  /* ==================== Physics Engine ==================== */
  function isPocketNear(x, y) {
    for (let i = 0; i < POCKETS.length; i++) {
      const p = POCKETS[i];
      const dx = x - p.x;
      const dy = y - p.y;
      if (dx * dx + dy * dy < p.r * p.r) {
        return p;
      }
    }
    return null;
  }

  function isNearPocketMouth(x, y) {
    for (let i = 0; i < POCKETS.length; i++) {
      const p = POCKETS[i];
      const dx = x - p.x;
      const dy = y - p.y;
      if (dx * dx + dy * dy < (p.r + 3) * (p.r + 3)) {
        return true;
      }
    }
    return false;
  }

  function spawnSparks(x, y, color) {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.5;
      state.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 1,
        color,
      });
    }
  }

  function stepPhysics() {
    const minX = RAIL + BALL_R;
    const maxX = RAIL + TABLE_W - BALL_R;
    const minY = RAIL + BALL_R;
    const maxY = RAIL + TABLE_H - BALL_R;
    const minDist = BALL_R * 2;
    const minDistSq = minDist * minDist;

    let maxClack = 0;
    let maxCushion = 0;

    for (let step = 0; step < SUBSTEPS; step++) {
      const dtFrac = 1 / SUBSTEPS;

      // Move balls
      for (let i = 0; i < state.balls.length; i++) {
        const b = state.balls[i];
        if (b.pocketed) continue;
        b.x += b.vx * dtFrac;
        b.y += b.vy * dtFrac;
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 0.04) {
          b.rollAngle = Math.atan2(b.vy, b.vx);
          b.rollPhase += (spd * dtFrac) / BALL_R;
        }

        // Check pocket capture
        const pocket = isPocketNear(b.x, b.y);
        if (pocket) {
          b.pocketed = true;
          b.vx = 0;
          b.vy = 0;
          state.pocketAnims.push({
            id: b.id,
            x: b.x,
            y: b.y,
            tx: pocket.x,
            ty: pocket.y,
            color: b.color,
            stripe: b.stripe,
            progress: 0,
          });
          audio.pocketDrop();
          spawnSparks(pocket.x, pocket.y, b.color);

          if (b.id === 0) {
            state.shotRecord.scratched = true;
          } else {
            state.shotRecord.pottedIds.push(b.id);
            state.totalPotted++;
          }
          continue;
        }

        // Cushion collisions (skip if rolling directly into a pocket mouth)
        if (!isNearPocketMouth(b.x, b.y)) {
          let hitRail = false;
          if (b.x < minX) {
            b.x = minX;
            b.vx = Math.abs(b.vx) * RAIL_RESTITUTION;
            hitRail = true;
          } else if (b.x > maxX) {
            b.x = maxX;
            b.vx = -Math.abs(b.vx) * RAIL_RESTITUTION;
            hitRail = true;
          }
          if (b.y < minY) {
            b.y = minY;
            b.vy = Math.abs(b.vy) * RAIL_RESTITUTION;
            hitRail = true;
          } else if (b.y > maxY) {
            b.y = maxY;
            b.vy = -Math.abs(b.vy) * RAIL_RESTITUTION;
            hitRail = true;
          }
          if (hitRail) {
            state.shotRecord.railHit = true;
            const spd = Math.hypot(b.vx, b.vy);
            if (spd > maxCushion) maxCushion = spd;
          }
        }
      }

      // Ball-to-ball elastic collisions
      for (let i = 0; i < state.balls.length; i++) {
        const a = state.balls[i];
        if (a.pocketed) continue;
        for (let j = i + 1; j < state.balls.length; j++) {
          const b = state.balls[j];
          if (b.pocketed) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDistSq || distSq === 0) continue;

          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;

          // Positional correction
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          // Track first hit by cue ball
          if (state.shotRecord.firstHitId === null) {
            if (a.id === 0) state.shotRecord.firstHitId = b.id;
            else if (b.id === 0) state.shotRecord.firstHitId = a.id;
          }

          // Relative velocity along normal
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal > 0) continue;

          const impulse = -(1 + BALL_RESTITUTION) * velAlongNormal * 0.5;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;

          const impact = Math.abs(velAlongNormal);
          if (impact > maxClack) maxClack = impact;
        }
      }
    }

    if (maxClack > 0.35) audio.ballClack(maxClack / 14);
    if (maxCushion > 0.6) audio.cushionThud(maxCushion / 12);

    // Apply rolling friction once per frame
    let moving = false;
    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.pocketed) continue;
      b.vx *= FRICTION_MUL;
      b.vy *= FRICTION_MUL;
      const spd = Math.hypot(b.vx, b.vy);
      if (spd <= STOP_SPEED) {
        b.vx = 0;
        b.vy = 0;
      } else {
        const nextSpd = Math.max(0, spd - FRICTION_LINEAR);
        const scale = nextSpd / spd;
        b.vx *= scale;
        b.vy *= scale;
        if (nextSpd > STOP_SPEED) moving = true;
      }
    }

    return moving;
  }

  /* ==================== Official 8-Ball Rules ==================== */
  function finishMatch(winner, reason) {
    // Handle 4-Player Quick Tournament Semifinal -> Final progression
    if (state.mode === "tournament" && state.tournamentRound === 1 && winner === 1) {
      audio.winFanfare();
      showToast("🏆 Semifinal Won! Advancing to Final...");
      state.matchActive = false;
      clearTimeout(state.aiTimer);
      setTimeout(() => {
        state.tournamentRound = 2;
        startMatch("tournament", { keepRound: true });
      }, 1500);
      return;
    }

    state.gameOver = true;
    state.matchActive = false;
    state.phase = "aim";
    clearTimeout(state.aiTimer);

    const humanWon = winner === 1;
    if (humanWon) audio.winFanfare();
    else audio.foulTone();

    ui.resultTrophy.textContent = humanWon ? "🏆" : "🤖";
    ui.gameOverTitle.textContent =
      state.mode === "tournament" && humanWon
        ? "🏆 Tournament Champion!"
        : humanWon
        ? "You Win!"
        : `${getPlayerLabel(2)} Wins`;
    ui.gameOverReason.textContent = reason;
    ui.statTime.textContent = formatTime(state.matchElapsed);
    ui.statShots.textContent = String(state.totalShots);
    ui.statPotted.textContent = String(state.totalPotted);
    ui.gameOverModal.classList.remove("hidden");
    updateHUD();

    if (global.TapZonePoolEconomy) {
      global.TapZonePoolEconomy.recordMatchEnd(state.mode, humanWon).then((prizeText) => {
        if (prizeText) {
          showToast(prizeText);
          ui.gameOverReason.textContent = `${reason} • ${prizeText}`;
        }
      });
    }
  }

  function respawnCueBallDefault() {
    const cue = state.balls[0];
    cue.pocketed = false;
    cue.vx = 0;
    cue.vy = 0;
    let x = RAIL + TABLE_W / 2;
    let y = RAIL + TABLE_H * 0.75;
    // Nudge if overlapping
    for (let attempt = 0; attempt < 25; attempt++) {
      if (isValidCueSpot(x, y)) break;
      y = Math.min(RAIL + TABLE_H - BALL_R * 2, y + BALL_R * 2.2);
      if (!isValidCueSpot(x, y)) {
        x = RAIL + BALL_R * 3 + Math.random() * (TABLE_W - BALL_R * 6);
        y = RAIL + TABLE_H * 0.65 + Math.random() * (TABLE_H * 0.25);
      }
    }
    cue.x = x;
    cue.y = y;
  }

  function isValidCueSpot(x, y) {
    if (x < RAIL + BALL_R + 2 || x > RAIL + TABLE_W - BALL_R - 2) return false;
    if (y < RAIL + BALL_R + 2 || y > RAIL + TABLE_H - BALL_R - 2) return false;
    const minSq = (BALL_R * 2 + 1.5) ** 2;
    for (let i = 1; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.pocketed) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      if (dx * dx + dy * dy < minSq) return false;
    }
    return true;
  }

  function evaluateShotOutcome() {
    const rec = state.shotRecord;
    const p = state.currentPlayer;
    const opp = p === 1 ? 2 : 1;
    const myGroup = state.groups[p];
    const potted = rec.pottedIds;
    const potted8 = potted.includes(8);

    // Check 8-ball potted
    if (potted8) {
      const remainingMine = myGroup ? getRemainingBallsForGroup(myGroup).length : 7;
      if (rec.scratched || !myGroup || remainingMine > 0) {
        finishMatch(opp, `${getPlayerLabel(p)} potted the 8-Ball early or scratched!`);
      } else {
        finishMatch(p, `${getPlayerLabel(p)} legally pocketed the 8-Ball!`);
      }
      return;
    }

    // Check fouls
    let foulReason = null;
    if (rec.scratched) {
      foulReason = "Scratch! Cue ball pocketed.";
    } else if (rec.firstHitId === null) {
      foulReason = "Foul! Failed to hit any ball.";
    } else if (myGroup) {
      const hitGroup = getGroupOfBall(rec.firstHitId);
      const remainingMine = getRemainingBallsForGroup(myGroup).length;
      if (remainingMine > 0 && hitGroup !== myGroup) {
        foulReason = `Foul! Hit ${hitGroup === "eight" ? "8-Ball" : "opponent's ball"} first.`;
      } else if (remainingMine === 0 && hitGroup !== "eight") {
        foulReason = "Foul! Must hit the 8-Ball first.";
      }
    } else if (rec.firstHitId === 8 && !state.isBreakShot) {
      foulReason = "Foul! Hit 8-Ball on an Open table.";
    }

    if (foulReason) {
      audio.foulTone();
      showToast(foulReason);
      respawnCueBallDefault();
      state.currentPlayer = opp;
      state.isBreakShot = false;
      state.shotClock = SHOT_CLOCK_SECONDS;
      beginTurnWithBallInHand(foulReason);
      return;
    }

    // Auto-assign Solids vs Stripes on first legal post-break pot
    const nonEightPotted = potted.filter((id) => id !== 8);
    if (!state.isBreakShot && !state.groups[1] && nonEightPotted.length > 0) {
      const firstPotGroup = getGroupOfBall(nonEightPotted[0]);
      if (firstPotGroup === "solids" || firstPotGroup === "stripes") {
        state.groups[p] = firstPotGroup;
        state.groups[opp] = firstPotGroup === "solids" ? "stripes" : "solids";
        const label = firstPotGroup === "solids" ? "Solids (1–7)" : "Stripes (9–15)";
        showToast(`${getPlayerLabel(p)} assigned ${label}!`);
      }
    }

    // Determine if shooter keeps turn
    let keepTurn = false;
    if (state.isBreakShot) {
      keepTurn = nonEightPotted.length > 0;
    } else if (myGroup) {
      keepTurn = nonEightPotted.some((id) => getGroupOfBall(id) === myGroup);
    } else {
      keepTurn = nonEightPotted.length > 0;
    }

    state.isBreakShot = false;
    state.shotClock = SHOT_CLOCK_SECONDS;

    if (keepTurn) {
      state.phase = "aim";
      if (isAIMode() && state.currentPlayer === 2) {
        scheduleAI();
      } else {
        setStatus(`${getPlayerLabel(p)} potted a ball — shoot again!`);
      }
    } else {
      state.currentPlayer = opp;
      state.phase = "aim";
      if (isAIMode() && state.currentPlayer === 2) {
        scheduleAI();
      } else {
        setStatus(`${getPlayerLabel(opp)}'s turn`);
      }
    }
    updateHUD();
  }

  function beginTurnWithBallInHand(reason) {
    if (isAIMode() && state.currentPlayer === 2) {
      state.phase = "aiThinking";
      setStatus(`${reason} AI placing cue ball...`);
      updateHUD();
      clearTimeout(state.aiTimer);
      state.aiTimer = setTimeout(() => {
        if (!state.matchActive || state.paused || state.gameOver) return;
        placeCueBallForAI();
        executeAIShot();
      }, 900);
    } else {
      state.phase = "ballInHand";
      setStatus(`${reason} Tap table to place cue ball`);
      updateHUD();
    }
  }

  /* ==================== Strike & Raycast Helpers ==================== */
  function strikeCueBall(angle, power) {
    const cue = state.balls[0];
    if (!cue || cue.pocketed) return;

    const speed = Math.max(1.2, power * MAX_SHOT_SPEED);
    cue.vx = Math.cos(angle) * speed;
    cue.vy = Math.sin(angle) * speed;

    state.shotRecord = {
      firstHitId: null,
      pottedIds: [],
      scratched: false,
      railHit: false,
    };
    state.totalShots++;
    state.aim.power = 0;

    // First-move timer rule: start match & shot timers on first valid break shot
    if (!state.firstMoveStarted) {
      state.firstMoveStarted = true;
    }

    audio.cueStrike(power);
    state.phase = "rolling";
    setStatus("Shot in progress...");
    updateHUD();
  }

  function raycastCue(originX, originY, dx, dy) {
    // Intersect ray with table inner walls and with all active object balls
    const minX = RAIL + BALL_R;
    const maxX = RAIL + TABLE_W - BALL_R;
    const minY = RAIL + BALL_R;
    const maxY = RAIL + TABLE_H - BALL_R;

    let bestT = Infinity;
    let hitBall = null;
    let wallNormal = null;

    if (dx > 1e-6) {
      const t = (maxX - originX) / dx;
      if (t > 0 && t < bestT) {
        bestT = t;
        wallNormal = { x: -1, y: 0 };
      }
    } else if (dx < -1e-6) {
      const t = (minX - originX) / dx;
      if (t > 0 && t < bestT) {
        bestT = t;
        wallNormal = { x: 1, y: 0 };
      }
    }
    if (dy > 1e-6) {
      const t = (maxY - originY) / dy;
      if (t > 0 && t < bestT) {
        bestT = t;
        wallNormal = { x: 0, y: -1 };
      }
    } else if (dy < -1e-6) {
      const t = (minY - originY) / dy;
      if (t > 0 && t < bestT) {
        bestT = t;
        wallNormal = { x: 0, y: 1 };
      }
    }

    const rSum = BALL_R * 2;
    const rSumSq = rSum * rSum;

    for (let i = 1; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.pocketed) continue;
      const ox = originX - b.x;
      const oy = originY - b.y;
      const proj = ox * dx + oy * dy;
      if (proj > 0) continue; // Ball is behind ray
      const distSq = ox * ox + oy * oy - proj * proj;
      if (distSq >= rSumSq) continue;
      const thc = Math.sqrt(rSumSq - distSq);
      const t = -proj - thc;
      if (t > 0 && t < bestT) {
        bestT = t;
        hitBall = b;
        wallNormal = null;
      }
    }

    return {
      t: bestT,
      x: originX + dx * bestT,
      y: originY + dy * bestT,
      hitBall,
      wallNormal,
    };
  }

  /* ==================== Smart AI Opponent ==================== */
  function isSegmentClear(x1, y1, x2, y2, ignoreIdA, ignoreIdB) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const lenSq = vx * vx + vy * vy;
    if (lenSq < 1e-4) return true;
    const minClearSq = (BALL_R * 2 - 1) ** 2;

    for (let i = 1; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.pocketed || b.id === ignoreIdA || b.id === ignoreIdB) continue;
      const wx = b.x - x1;
      const wy = b.y - y1;
      const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
      const px = x1 + vx * t;
      const py = y1 + vy * t;
      const dSq = (b.x - px) ** 2 + (b.y - py) ** 2;
      if (dSq < minClearSq) return false;
    }
    return true;
  }

  function getLegalAITargets() {
    const aiGroup = state.groups[2];
    if (aiGroup) {
      const mine = getRemainingBallsForGroup(aiGroup);
      if (mine.length > 0) return mine;
      return state.balls.filter((b) => !b.pocketed && b.id === 8);
    }
    return state.balls.filter((b) => !b.pocketed && b.id !== 0 && b.id !== 8);
  }

  function computeBestAIShot() {
    const cue = state.balls[0];
    const targets = getLegalAITargets();
    let best = null;

    for (const ball of targets) {
      for (const pocket of POCKETS) {
        const toPocketX = pocket.x - ball.x;
        const toPocketY = pocket.y - ball.y;
        const distToPocket = Math.hypot(toPocketX, toPocketY);
        if (distToPocket < 1) continue;
        const pDirX = toPocketX / distToPocket;
        const pDirY = toPocketY / distToPocket;

        const ghostX = ball.x - pDirX * (BALL_R * 2);
        const ghostY = ball.y - pDirY * (BALL_R * 2);

        const toGhostX = ghostX - cue.x;
        const toGhostY = ghostY - cue.y;
        const distToGhost = Math.hypot(toGhostX, toGhostY);
        if (distToGhost < 1) continue;
        const cDirX = toGhostX / distToGhost;
        const cDirY = toGhostY / distToGhost;

        const alignment = cDirX * pDirX + cDirY * pDirY;
        if (alignment <= 0.22) continue; // Impossible or extreme thin cut

        const cueClear = isSegmentClear(cue.x, cue.y, ghostX, ghostY, 0, ball.id);
        const objClear = isSegmentClear(ball.x, ball.y, pocket.x, pocket.y, 0, ball.id);
        if (!cueClear || !objClear) continue;

        const score = alignment * 120 - distToPocket * 0.08 - distToGhost * 0.05;
        if (!best || score > best.score) {
          best = {
            score,
            angle: Math.atan2(cDirY, cDirX),
            power: Math.min(0.86, Math.max(0.36, (distToGhost + distToPocket) / 760)),
          };
        }
      }
    }

    if (best) return best;

    // Fallback: hit closest legal ball cleanly
    let closest = targets[0];
    let minD = Infinity;
    for (const ball of targets) {
      const d = Math.hypot(ball.x - cue.x, ball.y - cue.y);
      if (d < minD) {
        minD = d;
        closest = ball;
      }
    }
    const angle = closest ? Math.atan2(closest.y - cue.y, closest.x - cue.x) : -Math.PI / 2;
    return { angle, power: 0.55 };
  }

  function placeCueBallForAI() {
    const cue = state.balls[0];
    const targets = getLegalAITargets();
    for (const t of targets) {
      for (const p of POCKETS) {
        const dx = p.x - t.x;
        const dy = p.y - t.y;
        const d = Math.hypot(dx, dy);
        if (d < 1) continue;
        const px = t.x - (dx / d) * 95;
        const py = t.y - (dy / d) * 95;
        if (isValidCueSpot(px, py)) {
          cue.x = px;
          cue.y = py;
          return;
        }
      }
    }
    respawnCueBallDefault();
  }

  function scheduleAI() {
    state.phase = "aiThinking";
    setStatus(`${getPlayerLabel(2)} is aiming...`);
    updateHUD();
    clearTimeout(state.aiTimer);
    const delay = state.difficulty === "easy" ? 1100 : state.difficulty === "hard" ? 850 : 950;
    state.aiTimer = setTimeout(() => {
      if (!state.matchActive || state.paused || state.gameOver) return;
      executeAIShot();
    }, delay);
  }

  function executeAIShot() {
    const shot = computeBestAIShot();
    const jitterDeg = state.difficulty === "easy" ? 4.5 : state.difficulty === "hard" ? 0.55 : 1.75;
    const jitterRad = ((Math.random() * 2 - 1) * jitterDeg * Math.PI) / 180;
    strikeCueBall(shot.angle + jitterRad, shot.power);
  }

  /* ==================== Pointer / Touch Controls ==================== */
  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H,
    };
  }

  function isHumanTurn() {
    if (!state.matchActive || state.paused || state.gameOver) return false;
    if (isAIMode() && state.currentPlayer === 2) return false;
    return state.phase === "aim" || state.phase === "ballInHand";
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!isHumanTurn()) return;
    audio.ensure();
    const pt = clientToLogical(e.clientX, e.clientY);

    if (state.phase === "ballInHand") {
      state.ballInHand.dragging = true;
      canvas.setPointerCapture(e.pointerId);
      if (isValidCueSpot(pt.x, pt.y)) {
        state.balls[0].x = pt.x;
        state.balls[0].y = pt.y;
      }
      return;
    }

    if (state.phase === "aim") {
      state.aim.active = true;
      state.aim.pointerId = e.pointerId;
      state.aim.startX = pt.x;
      state.aim.startY = pt.y;
      state.aim.power = 0;
      canvas.setPointerCapture(e.pointerId);
      updateHUD();
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!isHumanTurn()) return;
    const pt = clientToLogical(e.clientX, e.clientY);

    if (state.phase === "ballInHand" && state.ballInHand.dragging) {
      if (isValidCueSpot(pt.x, pt.y)) {
        state.balls[0].x = pt.x;
        state.balls[0].y = pt.y;
      }
      return;
    }

    if (state.phase === "aim" && state.aim.active && e.pointerId === state.aim.pointerId) {
      const dx = state.aim.startX - pt.x;
      const dy = state.aim.startY - pt.y;
      const pull = Math.hypot(dx, dy);
      if (pull >= MIN_PULL_PX) {
        state.aim.angle = Math.atan2(dy, dx);
        state.aim.power = Math.min(1, (pull - MIN_PULL_PX) / (MAX_PULL_PX - MIN_PULL_PX));
      } else {
        state.aim.power = 0;
      }
      updateHUD();
    }
  });

  function releasePointer(e) {
    if (state.phase === "ballInHand" && state.ballInHand.dragging) {
      state.ballInHand.dragging = false;
      state.phase = "aim";
      setStatus("Cue ball placed — drag to aim & shoot");
      return;
    }

    if (state.phase === "aim" && state.aim.active && e.pointerId === state.aim.pointerId) {
      const power = state.aim.power;
      const angle = state.aim.angle;
      state.aim.active = false;
      state.aim.pointerId = null;
      state.aim.power = 0;
      updateHUD();

      if (power >= 0.04) {
        strikeCueBall(angle, power);
      }
    }
  }

  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);

  /* ==================== Canvas Rendering ==================== */
  function resizeCanvas() {
    const rect = tableWrap.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const aspect = CANVAS_W / CANVAS_H;
    let drawW = rect.width;
    let drawH = drawW / aspect;
    if (drawH > rect.height) {
      drawH = rect.height;
      drawW = drawH * aspect;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.style.width = `${Math.floor(drawW)}px`;
    canvas.style.height = `${Math.floor(drawH)}px`;
    canvas.width = Math.round(CANVAS_W * dpr);
    canvas.height = Math.round(CANVAS_H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawTable() {
    // Rich mahogany wood rails with 3D bevel
    const woodGrad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
    woodGrad.addColorStop(0, "#6e2c15");
    woodGrad.addColorStop(0.35, "#4a1b0c");
    woodGrad.addColorStop(0.7, "#3a1408");
    woodGrad.addColorStop(1, "#240b04");
    ctx.fillStyle = woodGrad;
    ctx.beginPath();
    ctx.roundRect(0, 0, CANVAS_W, CANVAS_H, 18);
    ctx.fill();

    // Outer rail specular bevel
    ctx.strokeStyle = "rgba(253, 230, 138, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(1, 1, CANVAS_W - 2, CANVAS_H - 2, 17);
    ctx.stroke();

    // Metallic gold corner castings
    const corners = [
      [0, 0],
      [CANVAS_W - 24, 0],
      [0, CANVAS_H - 24],
      [CANVAS_W - 24, CANVAS_H - 24],
    ];
    for (const [cx, cy] of corners) {
      const goldGrad = ctx.createLinearGradient(cx, cy, cx + 24, cy + 24);
      goldGrad.addColorStop(0, "#fef08a");
      goldGrad.addColorStop(0.45, "#d4a64a");
      goldGrad.addColorStop(1, "#855e18");
      ctx.fillStyle = goldGrad;
      ctx.beginPath();
      ctx.roundRect(cx, cy, 24, 24, 7);
      ctx.fill();
    }

    // Inlaid mother-of-pearl diamond sights along rails
    for (let i = 1; i <= 3; i++) {
      const x = RAIL + (TABLE_W * i) / 4;
      drawDiamondSight(x, RAIL * 0.48);
      drawDiamondSight(x, CANVAS_H - RAIL * 0.48);
    }
    for (let i = 1; i <= 7; i++) {
      if (i === 4) continue;
      const y = RAIL + (TABLE_H * i) / 8;
      drawDiamondSight(RAIL * 0.48, y);
      drawDiamondSight(CANVAS_W - RAIL * 0.48, y);
    }

    // Cushion lip shadow
    ctx.fillStyle = "#042b1d";
    ctx.fillRect(RAIL - 5, RAIL - 5, TABLE_W + 10, TABLE_H + 10);

    // Tournament felt with overhead volumetric pool-lamp lighting
    const feltGrad = ctx.createRadialGradient(
      CANVAS_W / 2,
      CANVAS_H * 0.42,
      24,
      CANVAS_W / 2,
      CANVAS_H / 2,
      TABLE_H * 0.68
    );
    feltGrad.addColorStop(0, "#179466");
    feltGrad.addColorStop(0.55, "#0d6947");
    feltGrad.addColorStop(1, "#063b27");
    ctx.fillStyle = feltGrad;
    ctx.fillRect(RAIL, RAIL, TABLE_W, TABLE_H);

    // Subtle felt weave micro-texture & inner rail shadow
    ctx.save();
    ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
    ctx.lineWidth = 6;
    ctx.strokeRect(RAIL + 2, RAIL + 2, TABLE_W - 4, TABLE_H - 4);
    ctx.restore();

    // Head string & foot spot
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(RAIL, RAIL + TABLE_H * 0.75);
    ctx.lineTo(RAIL + TABLE_W, RAIL + TABLE_H * 0.75);
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.26)";
    ctx.beginPath();
    ctx.arc(RAIL + TABLE_W / 2, RAIL + TABLE_H * 0.25, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // 6 Pockets with gold-trimmed leather collars
    for (const p of POCKETS) {
      ctx.fillStyle = "#4a250d";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(212, 166, 74, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 2.6, 0, Math.PI * 2);
      ctx.stroke();

      const pGrad = ctx.createRadialGradient(p.x, p.y, p.r * 0.2, p.x, p.y, p.r);
      pGrad.addColorStop(0, "#010308");
      pGrad.addColorStop(1, "#090f1d");
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawDiamondSight(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    const g = ctx.createLinearGradient(-3, -3, 3, 3);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.5, "#e2e8f0");
    g.addColorStop(1, "#cbd5e1");
    ctx.fillStyle = g;
    ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
    ctx.restore();
  }

  function drawBall(b, scale = 1, alpha = 1) {
    const r = BALL_R * scale;
    ctx.save();
    ctx.globalAlpha = alpha;

    // Soft directional table shadow away from overhead center lamp
    const lx = (b.x - CANVAS_W * 0.5) * 0.018;
    const ly = (b.y - CANVAS_H * 0.45) * 0.018 + 2.6;
    const shGrad = ctx.createRadialGradient(b.x + lx, b.y + ly, r * 0.3, b.x + lx, b.y + ly, r * 1.18);
    shGrad.addColorStop(0, "rgba(0, 0, 0, 0.48)");
    shGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(b.x + lx, b.y + ly, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // Base sphere
    ctx.fillStyle = b.stripe ? "#f8fafc" : b.color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
    ctx.fill();

    const rollAng = b.rollAngle || 0;
    const rollShift = Math.sin(b.rollPhase || 0) * r * 0.28;

    // Rotating stripe band
    if (b.stripe) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(b.x, b.y);
      ctx.rotate(rollAng);
      ctx.fillStyle = b.color;
      ctx.fillRect(-r, -r * 0.5 + rollShift * 0.35, r * 2, r);
      ctx.restore();
    }

    // Rotating number disc on object balls
    if (b.id > 0) {
      const nx = b.x + Math.cos(rollAng) * rollShift * 0.45;
      const ny = b.y + Math.sin(rollAng) * rollShift * 0.45;
      ctx.save();
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.arc(nx, ny, r * 0.44, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#09090b";
      ctx.font = `800 ${Math.max(7, Math.round(r * 0.66))}px Outfit, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(b.id), nx, ny + 0.5);
      ctx.restore();
    } else {
      // Cue ball rotating red spin dot
      const dx = Math.cos(rollAng + (b.rollPhase || 0)) * r * 0.34;
      const dy = Math.sin(rollAng + (b.rollPhase || 0)) * r * 0.34;
      ctx.fillStyle = "rgba(220, 38, 38, 0.72)";
      ctx.beginPath();
      ctx.arc(b.x + dx, b.y + dy, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3D spherical shading & dual glossy specular reflections
    const hl = ctx.createRadialGradient(b.x - r * 0.34, b.y - r * 0.36, 0.4, b.x, b.y, r);
    hl.addColorStop(0, "rgba(255, 255, 255, 0.75)");
    hl.addColorStop(0.24, "rgba(255, 255, 255, 0.16)");
    hl.addColorStop(0.68, "rgba(0, 0, 0, 0)");
    hl.addColorStop(1, "rgba(0, 0, 0, 0.36)");
    ctx.fillStyle = hl;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Crisp rim catchlight
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r - 0.35, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawAimAndCue() {
    if (!isHumanTurn() || state.phase !== "aim") return;
    const cue = state.balls[0];
    if (!cue || cue.pocketed) return;

    const angle = state.aim.angle;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const hit = raycastCue(cue.x, cue.y, dx, dy);

    // Subtle aim guideline (extended when Pro Aim Line is unlocked)
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = state.proAimUnlocked ? 2 : 1.5;
    ctx.strokeStyle = state.proAimUnlocked ? "rgba(250, 204, 21, 0.85)" : "rgba(255, 255, 255, 0.5)";

    const maxGuide = state.proAimUnlocked ? hit.t : Math.min(hit.t, 130);
    ctx.beginPath();
    ctx.moveTo(cue.x, cue.y);
    ctx.lineTo(cue.x + dx * maxGuide, cue.y + dy * maxGuide);
    ctx.stroke();

    if (hit.hitBall) {
      // Ghost ball circle
      ctx.setLineDash([]);
      ctx.strokeStyle = state.proAimUnlocked ? "rgba(250, 204, 21, 0.85)" : "rgba(255, 255, 255, 0.45)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, BALL_R, 0, Math.PI * 2);
      ctx.stroke();

      // Object ball direction preview
      const obx = hit.hitBall.x - hit.x;
      const oby = hit.hitBall.y - hit.y;
      const obLen = Math.hypot(obx, oby) || 1;
      const stubLen = state.proAimUnlocked ? 120 : 38;
      ctx.strokeStyle = state.proAimUnlocked ? "rgba(52, 211, 153, 0.9)" : "rgba(255, 255, 255, 0.5)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hit.hitBall.x, hit.hitBall.y);
      ctx.lineTo(hit.hitBall.x + (obx / obLen) * stubLen, hit.hitBall.y + (oby / obLen) * stubLen);
      ctx.stroke();
    } else if (state.proAimUnlocked && hit.wallNormal) {
      // Cushion bounce preview in Pro Aim mode
      const rdx = hit.wallNormal.x !== 0 ? -dx : dx;
      const rdy = hit.wallNormal.y !== 0 ? -dy : dy;
      ctx.strokeStyle = "rgba(250, 204, 21, 0.5)";
      ctx.beginPath();
      ctx.moveTo(hit.x, hit.y);
      ctx.lineTo(hit.x + rdx * 90, hit.y + rdy * 90);
      ctx.stroke();
    }
    ctx.restore();

    // 3D Carved Cue Stick with Power-Tension Glow
    const pullback = 14 + state.aim.power * 52;
    const stickLen = 175;
    const tipX = cue.x - dx * pullback;
    const tipY = cue.y - dy * pullback;
    const buttX = tipX - dx * stickLen;
    const buttY = tipY - dy * stickLen;

    ctx.save();
    ctx.lineCap = "round";

    if (state.aim.power > 0.04) {
      ctx.shadowColor = state.aim.power > 0.7 ? "rgba(245, 158, 11, 0.85)" : "rgba(0, 240, 255, 0.7)";
      ctx.shadowBlur = 8 + state.aim.power * 14;
    }

    // Shadow
    ctx.strokeStyle = "rgba(0, 0, 0, 0.42)";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(tipX + 2.5, tipY + 4.5);
    ctx.lineTo(buttX + 2.5, buttY + 4.5);
    ctx.stroke();

    // Maple shaft, brushed-gold collar & dark mahogany butt
    const cueGrad = ctx.createLinearGradient(tipX, tipY, buttX, buttY);
    cueGrad.addColorStop(0, "#38bdf8");
    cueGrad.addColorStop(0.03, "#f8fafc");
    cueGrad.addColorStop(0.06, "#fde68a");
    cueGrad.addColorStop(0.54, "#d97706");
    cueGrad.addColorStop(0.56, "#f5b942");
    cueGrad.addColorStop(0.58, "#1e293b");
    cueGrad.addColorStop(1, "#090d16");
    ctx.strokeStyle = cueGrad;
    ctx.lineWidth = 5.8;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(buttX, buttY);
    ctx.stroke();
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    drawTable();

    // Pocket drop animations + glowing ripple shockwaves
    for (let i = state.pocketAnims.length - 1; i >= 0; i--) {
      const a = state.pocketAnims[i];
      a.progress += 0.08;
      if (a.progress >= 1) {
        state.pocketAnims.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.strokeStyle = `rgba(245, 185, 66, ${(1 - a.progress) * 0.75})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(a.tx, a.ty, BALL_R + a.progress * 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const bx = a.x + (a.tx - a.x) * a.progress;
      const by = a.y + (a.ty - a.y) * a.progress;
      drawBall({ id: a.id, x: bx, y: by, color: a.color, stripe: a.stripe }, 1 - a.progress * 0.6, 1 - a.progress);
    }

    // Active balls
    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (!b.pocketed) drawBall(b);
    }

    // Ball-in-hand pulse ring
    if (state.phase === "ballInHand" && isHumanTurn()) {
      const cue = state.balls[0];
      ctx.save();
      ctx.strokeStyle = "rgba(0, 240, 255, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cue.x, cue.y, BALL_R + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Sparks
    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const s = state.sparks[i];
      s.x += s.vx;
      s.y += s.vy;
      s.life -= 0.05;
      if (s.life <= 0) {
        state.sparks.splice(i, 1);
        continue;
      }
      ctx.fillStyle = s.color;
      ctx.globalAlpha = s.life;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    drawAimAndCue();
  }

  /* ==================== Main 60fps Loop ==================== */
  function loop(nowMs) {
    const dt = state.lastFrameMs ? Math.min(0.05, (nowMs - state.lastFrameMs) / 1000) : 0.016;
    state.lastFrameMs = nowMs;

    if (state.matchActive && !state.paused && !state.gameOver) {
      // Timers only run after first valid break shot (first-move timer rule)
      if (state.firstMoveStarted) {
        state.matchElapsed += dt;
        if (state.phase === "aim" || state.phase === "ballInHand") {
          state.shotClock = Math.max(0, state.shotClock - dt);
          if (state.shotClock <= 0) {
            // 20-second shot clock expired -> Foul
            audio.foulTone();
            const opp = state.currentPlayer === 1 ? 2 : 1;
            showToast("⏱ Shot clock expired! Foul.");
            state.currentPlayer = opp;
            state.shotClock = SHOT_CLOCK_SECONDS;
            state.aim.active = false;
            state.aim.power = 0;
            beginTurnWithBallInHand("Shot clock expired!");
          }
        }
        updateHUD();
      }

      if (state.phase === "rolling") {
        const stillMoving = stepPhysics();
        if (!stillMoving) {
          evaluateShotOutcome();
        }
      }
    }

    render();
    requestAnimationFrame(loop);
  }

  /* ==================== UI Event Bindings ==================== */
  ui.diffRow.addEventListener("click", (e) => {
    const btn = e.target.closest(".diff-btn");
    if (!btn) return;
    state.difficulty = btn.dataset.diff || "medium";
    ui.diffRow.querySelectorAll(".diff-btn").forEach((el) => el.classList.toggle("active", el === btn));
  });

  ui.btnStartFree.addEventListener("click", () => tryEnterAndStart("free"));
  ui.btnStartSolo.addEventListener("click", () => tryEnterAndStart("solo"));
  ui.btnStartFriend.addEventListener("click", () => tryEnterAndStart("friend"));
  ui.btnStartTourney.addEventListener("click", () => tryEnterAndStart("tournament"));

  if (ui.btnShareChallenge) {
    ui.btnShareChallenge.addEventListener("click", () => {
      const shareUrl = global.TapZonePoolEconomy
        ? global.TapZonePoolEconomy.buildChallengeShareUrl()
        : "https://t.me/share/url?url=" + encodeURIComponent(global.location.href);
      try {
        if (global.Telegram?.WebApp?.openTelegramLink) {
          global.Telegram.WebApp.openTelegramLink(shareUrl);
          return;
        }
      } catch (_) {}
      global.open(shareUrl, "_blank");
    });
  }

  try {
    const qParams = new URLSearchParams(global.location.search);
    const qFriend = qParams.get("friend");
    if (qFriend && ui.friendIdInput) {
      ui.friendIdInput.value = qFriend;
    }
  } catch (_) {}

  ui.btnMenu.addEventListener("click", () => {
    state.paused = true;
    ui.startModal.classList.remove("hidden");
  });

  ui.btnSfxToggle.addEventListener("click", () => {
    audio.setMuted(!audio.muted);
    ui.sfxIcon.textContent = audio.muted ? "🔇" : "🔊";
    showToast(audio.muted ? "Sound muted" : "Sound enabled");
  });
  if (ui.sfxIcon) ui.sfxIcon.textContent = audio.muted ? "🔇" : "🔊";

  ui.btnProAim.addEventListener("click", () => {
    if (state.proAimUnlocked || !state.matchActive) return;
    ui.btnProAim.disabled = true;
    showRewardedAd(
      () => {
        ui.btnProAim.disabled = false;
        state.proAimUnlocked = true;
        showToast("🎯 Pro Aim Line unlocked for this match!");
        updateHUD();
      },
      () => {
        ui.btnProAim.disabled = false;
      },
      audio,
      showToast
    );
  });

  ui.btnPlayAgain.addEventListener("click", () => {
    ui.gameOverModal.classList.add("hidden");
    showInterstitialAd(audio).then(() => {
      tryEnterAndStart(state.mode);
    });
  });

  ui.btnBackToModes.addEventListener("click", () => {
    ui.gameOverModal.classList.add("hidden");
    ui.startModal.classList.remove("hidden");
  });

  /* ==================== TapZone Arcade Integrations ==================== */
  global.TapZonePauseHooks = {
    isActive() {
      return state.matchActive && !state.gameOver;
    },
    onPause() {
      state.paused = true;
      clearTimeout(state.aiTimer);
    },
    onResume() {
      state.paused = false;
      if (state.matchActive && !state.gameOver && isAIMode() && state.currentPlayer === 2 && state.phase === "aiThinking") {
        scheduleAI();
      }
    },
    onUnlock() {
      state.aim.active = false;
      state.aim.pointerId = null;
      state.ballInHand.dragging = false;
    },
    onRestart() {
      startMatch(state.mode);
    },
  };

  if (global.TapZonePoolEconomy && typeof global.TapZonePoolEconomy.subscribe === "function") {
    global.TapZonePoolEconomy.subscribe((econ) => {
      if (!econ) return;
      if (ui.hudCoins) ui.hudCoins.textContent = econ.coins.toLocaleString("en-IN");
      if (ui.hudWallet) ui.hudWallet.textContent = econ.wallet.toFixed(2);
      if (ui.modalBalanceLine) {
        ui.modalBalanceLine.textContent = `🪙 ${econ.coins.toLocaleString("en-IN")} Coins • ₹${econ.wallet.toFixed(2)} Wallet`;
      }
      if (ui.soloLimitSub) {
        ui.soloLimitSub.textContent = `Win +₹0.25 Wallet • ${econ.soloWinsToday}/${econ.soloMaxWins} wins today`;
      }
      if (ui.tourneyLimitSub) {
        ui.tourneyLimitSub.textContent = `Semifinal + Final • Win +₹0.75 • ${econ.tourneyWinsToday}/${econ.tourneyMaxWins} today`;
      }
    });
  }

  if (global.TapZonePresence && typeof global.TapZonePresence.subscribeOnline === "function") {
    global.TapZonePresence.subscribeOnline((summary) => {
      if (!summary || !ui.onlinePill) return;
      ui.onlinePill.classList.remove("hidden");
      ui.onlineCount.textContent = String(Math.max(1, summary.total || 1));
    });
  }

  try {
    const tg = global.Telegram && global.Telegram.WebApp;
    if (tg) {
      tg.ready?.();
      tg.expand?.();
    }
  } catch (_) {}

  /* ==================== Animated 3D Billiards Hero Banner ==================== */
  (function initPoolHero() {
    const canvas = document.getElementById("poolHeroCanvas");
    if (!canvas) return;
    const c = canvas.getContext("2d");
    if (!c) return;
    const W = canvas.width;
    const H = canvas.height;

    function drawHeroBall(bx, by, r, color, stripe, num) {
      c.save();
      c.fillStyle = "rgba(0,0,0,0.45)";
      c.beginPath();
      c.ellipse(bx + 2, by + 3, r, r * 0.85, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = stripe ? "#f8fafc" : color;
      c.beginPath();
      c.arc(bx, by, r, 0, Math.PI * 2);
      c.fill();
      if (stripe) {
        c.save();
        c.beginPath();
        c.arc(bx, by, r, 0, Math.PI * 2);
        c.clip();
        c.fillStyle = color;
        c.fillRect(bx - r, by - r * 0.48, r * 2, r * 0.96);
        c.restore();
      }
      if (num > 0) {
        c.fillStyle = "#f8fafc";
        c.beginPath();
        c.arc(bx, by, r * 0.45, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#09090b";
        c.font = `900 ${Math.round(r * 0.68)}px Outfit, sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(String(num), bx, by + 0.5);
      }
      const hl = c.createRadialGradient(bx - r * 0.34, by - r * 0.34, 0.5, bx, by, r);
      hl.addColorStop(0, "rgba(255,255,255,0.8)");
      hl.addColorStop(0.32, "rgba(255,255,255,0.12)");
      hl.addColorStop(1, "rgba(0,0,0,0.36)");
      c.fillStyle = hl;
      c.beginPath();
      c.arc(bx, by, r, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    function renderHero(now) {
      if (!ui.startModal || !ui.startModal.classList.contains("hidden")) {
        const t = now * 0.001;
        c.clearRect(0, 0, W, H);

        // Lit 3D pool table backdrop
        const bg = c.createRadialGradient(W * 0.28, H * 0.45, 8, W * 0.4, H * 0.5, W * 0.78);
        bg.addColorStop(0, "#179466");
        bg.addColorStop(0.45, "#0a4c34");
        bg.addColorStop(1, "#050b12");
        c.fillStyle = bg;
        c.fillRect(0, 0, W, H);

        // Top mahogany rail & gold trim
        c.fillStyle = "#4a1b0c";
        c.fillRect(0, 0, W, 10);
        c.fillStyle = "#d4a64a";
        c.fillRect(0, 10, W, 2);

        // Racked glossy balls on left
        const rack = [
          [74, 58, "#eab308", false, 1],
          [94, 48, "#2563eb", false, 2],
          [94, 68, "#dc2626", false, 3],
          [114, 38, "#7c3aed", true, 12],
          [114, 58, "#111827", false, 8],
          [114, 78, "#f59e0b", true, 9],
        ];
        for (const [bx, by, col, str, num] of rack) {
          drawHeroBall(bx, by, 10.5, col, str, num);
        }

        // Animated cue ball & 3D cue stick
        const pull = (Math.sin(t * 2.2) * 0.5 + 0.5) * 9;
        drawHeroBall(42, 84, 10.5, "#f8fafc", false, 0);
        c.save();
        c.lineCap = "round";
        const cueG = c.createLinearGradient(28 - pull, 92 + pull * 0.4, 2, 108);
        cueG.addColorStop(0, "#38bdf8");
        cueG.addColorStop(0.12, "#fde68a");
        cueG.addColorStop(0.7, "#b45309");
        cueG.addColorStop(1, "#1e293b");
        c.strokeStyle = cueG;
        c.lineWidth = 5.5;
        c.beginPath();
        c.moveTo(28 - pull, 92 + pull * 0.4);
        c.lineTo(0, 108);
        c.stroke();
        c.restore();

        // Metallic 3D "8-BALL POOL" Emblem on right
        c.save();
        const tx = W * 0.69;
        c.textAlign = "center";
        c.fillStyle = "#34d399";
        c.font = "800 10px Outfit, sans-serif";
        c.fillText("3D BILLIARDS STUDIO", tx, H * 0.34);

        const titleG = c.createLinearGradient(tx, H * 0.4, tx, H * 0.66);
        titleG.addColorStop(0, "#fef9c3");
        titleG.addColorStop(0.5, "#f5b942");
        titleG.addColorStop(1, "#b45309");
        c.fillStyle = titleG;
        c.font = "900 25px Outfit, sans-serif";
        c.shadowColor = "rgba(0,0,0,0.75)";
        c.shadowBlur = 8;
        c.fillText("8-BALL POOL", tx, H * 0.58);

        c.shadowBlur = 0;
        c.fillStyle = "#cbd5e1";
        c.font = "700 11px Outfit, sans-serif";
        c.fillText("🎱 TAPZONE TOURNAMENT", tx, H * 0.77);
        c.restore();
      }
      requestAnimationFrame(renderHero);
    }
    requestAnimationFrame(renderHero);
  })();

  /* ==================== Init ==================== */
  setupRack();
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
  updateHUD();
  requestAnimationFrame(loop);
})(window);
