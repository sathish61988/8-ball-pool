(function (global) {
  "use strict";

  const FIREBASE_DB_URL = "https://tapzone-arcade-default-rtdb.asia-southeast1.firebasedatabase.app";
  const FIREBASE_APP_CDN = "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js";
  const FIREBASE_DB_CDN = "https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js";
  const APP_NAME = "tapzone-economy";

  const SOLO_ENTRY_COINS = 100;
  const SOLO_PRIZE_INR = 0.25;
  const SOLO_MAX_WINS_DAY = 5;

  const FRIEND_ENTRY_COINS = 200;
  const FRIEND_PRIZE_INR = 0.45;
  const FRIEND_MAX_MATCHES_DAY = 2;

  const TOURNEY_ENTRY_COINS = 250;
  const TOURNEY_PRIZE_INR = 0.75;
  const TOURNEY_MAX_WINS_DAY = 2;

  function resolveUid() {
    try {
      const tgUser = global.Telegram && global.Telegram.WebApp && global.Telegram.WebApp.initDataUnsafe
        ? global.Telegram.WebApp.initDataUnsafe.user
        : null;
      if (tgUser && tgUser.id) return String(tgUser.id);

      const params = new URLSearchParams(global.location.search);
      const qUid = params.get("uid");
      if (qUid && qUid !== "guest_browser" && /^[a-zA-Z0-9_-]{2,64}$/.test(qUid)) {
        try { localStorage.setItem("tz_uid", qUid); } catch (_) {}
        return qUid;
      }

      const verified = localStorage.getItem("tz_verified_uid");
      if (verified && verified !== "guest_browser" && /^[a-zA-Z0-9_-]{2,64}$/.test(verified)) return verified;

      const saved = localStorage.getItem("tz_uid");
      if (saved && saved !== "guest_browser" && /^[a-zA-Z0-9_-]{2,64}$/.test(saved)) return saved;

      const guest = "web_" + Math.random().toString(36).slice(2, 10);
      localStorage.setItem("tz_uid", guest);
      return guest;
    } catch (_) {
      return "web_" + Math.random().toString(36).slice(2, 10);
    }
  }

  function getTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = Array.from(document.scripts).find((s) => s.src === src);
      if (existing) {
        if (existing.dataset.loaded === "1") { resolve(); return; }
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)), { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => { s.dataset.loaded = "1"; resolve(); };
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }

  let dbPromise = null;
  function getDb() {
    if (dbPromise) return dbPromise;
    dbPromise = (async () => {
      if (!global.firebase || !global.firebase.initializeApp) await loadScript(FIREBASE_APP_CDN);
      if (!global.firebase || !global.firebase.database) await loadScript(FIREBASE_DB_CDN);
      const fb = global.firebase;
      if (!fb || !fb.database) throw new Error("Firebase database unavailable");
      let app = fb.apps.find((a) => a.name === APP_NAME);
      if (!app) app = fb.initializeApp({ databaseURL: FIREBASE_DB_URL }, APP_NAME);
      return app.database();
    })();
    return dbPromise;
  }

  const uid = resolveUid();
  let userData = {
    coins: 100,
    wallet: 0,
    referredBy: null,
    matchesPlayed: 0,
    referralRewarded: false,
    poolSoloDate: "",
    poolSoloWins: 0,
    poolFriendLog: {},
    poolTourneyDate: "",
    poolTourneyWins: 0,
  };

  const listeners = new Set();
  function notify() {
    const snapshot = getSummary();
    listeners.forEach((cb) => {
      try { cb(snapshot); } catch (_) {}
    });
  }

  function getSummary() {
    const today = getTodayStr();
    const soloWinsToday = userData.poolSoloDate === today ? Number(userData.poolSoloWins || 0) : 0;
    const tourneyWinsToday = userData.poolTourneyDate === today ? Number(userData.poolTourneyWins || 0) : 0;
    return {
      uid,
      coins: Math.max(0, Math.floor(Number(userData.coins || 0))),
      wallet: Math.max(0, Number(userData.wallet || 0)),
      soloWinsToday,
      soloMaxWins: SOLO_MAX_WINS_DAY,
      tourneyWinsToday,
      tourneyMaxWins: TOURNEY_MAX_WINS_DAY,
      friendLog: userData.poolFriendLog || {},
    };
  }

  let isFirebaseCoinsLoaded = false;
  let serverCoins = 0;

  function writeLastCoinSource(targetUid, delta, before, after) {
    try {
      if (!targetUid) return;
      fetch(`${FIREBASE_DB_URL}/users/${encodeURIComponent(targetUid)}/lastCoinSource.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo: "8-ball-pool", delta, before, after, ts: Date.now() }),
        keepalive: true,
      }).catch(() => {});
    } catch (_) {}
  }

  async function init() {
    try {
      const db = await getDb();
      const ref = db.ref("users/" + uid);
      ref.on("value", (snap) => {
        const val = snap.val();
        if (!val) {
          const initial = {
            coins: 100,
            wallet: 0,
            referredBy: null,
            matchesPlayed: 0,
            referralRewarded: false,
          };
          serverCoins = initial.coins;
          isFirebaseCoinsLoaded = true;
          ref.set(initial).catch(() => {});
          userData = Object.assign({}, userData, initial);
        } else {
          serverCoins = typeof val.coins === "number" ? Math.max(0, Math.floor(val.coins)) : 0;
          userData.coins = serverCoins;
          isFirebaseCoinsLoaded = true;
          userData.wallet = typeof val.wallet === "number" ? val.wallet : 0;
          userData.referredBy = val.referredBy || null;
          userData.matchesPlayed = typeof val.matchesPlayed === "number" ? val.matchesPlayed : 0;
          userData.referralRewarded = Boolean(val.referralRewarded);
          userData.poolSoloDate = val.poolSoloDate || "";
          userData.poolSoloWins = typeof val.poolSoloWins === "number" ? val.poolSoloWins : 0;
          userData.poolFriendLog = val.poolFriendLog || {};
          userData.poolTourneyDate = val.poolTourneyDate || "";
          userData.poolTourneyWins = typeof val.poolTourneyWins === "number" ? val.poolTourneyWins : 0;
        }
        notify();
      });
    } catch (_) {}
  }

  async function deductCoinsTx(cost) {
    if (!isFirebaseCoinsLoaded) return false;
    const db = await getDb();
    const ref = db.ref("users/" + uid + "/coins");
    let beforeVal = serverCoins;
    const res = await ref.transaction((curr) => {
      const val = typeof curr === "number" ? curr : serverCoins;
      beforeVal = val;
      if (val < cost) return;
      return val - cost;
    });
    if (res.committed) {
      const afterVal = Math.max(0, Math.floor(Number(res.snapshot.val() || 0)));
      serverCoins = afterVal;
      writeLastCoinSource(uid, -cost, beforeVal, afterVal);
    }
    return Boolean(res.committed);
  }

  async function addWalletTx(amount) {
    const db = await getDb();
    await db.ref("users/" + uid + "/wallet").transaction((w) => {
      const curr = typeof w === "number" ? w : 0;
      return Math.round((curr + amount) * 100) / 100;
    });
  }

  async function enterMatch(mode, friendId) {
    const today = getTodayStr();
    if (mode === "free") {
      return { ok: true };
    }

    if (mode === "solo") {
      const winsToday = userData.poolSoloDate === today ? Number(userData.poolSoloWins || 0) : 0;
      if (winsToday >= SOLO_MAX_WINS_DAY) {
        return { ok: false, error: `Daily limit reached (${SOLO_MAX_WINS_DAY}/${SOLO_MAX_WINS_DAY} Solo Prize wins today)` };
      }
      const ok = await deductCoinsTx(SOLO_ENTRY_COINS);
      if (!ok) return { ok: false, error: `Need ${SOLO_ENTRY_COINS} Coins for Solo Prize Match!` };
      return { ok: true };
    }

    if (mode === "friend") {
      const cleanFriend = String(friendId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
      if (!cleanFriend) return { ok: false, error: "Enter a Friend ID or invite a friend first!" };
      if (cleanFriend === uid) return { ok: false, error: "You cannot challenge your own ID!" };
      const key = `${today}_${cleanFriend}`;
      const count = Number((userData.poolFriendLog && userData.poolFriendLog[key]) || 0);
      if (count >= FRIEND_MAX_MATCHES_DAY) {
        return { ok: false, error: `Max ${FRIEND_MAX_MATCHES_DAY} matches/day with this friend reached!` };
      }
      const ok = await deductCoinsTx(FRIEND_ENTRY_COINS);
      if (!ok) return { ok: false, error: `Need ${FRIEND_ENTRY_COINS} Coins for 1v1 Friend Challenge!` };
      try {
        const db = await getDb();
        await db.ref(`users/${uid}/poolFriendLog/${key}`).transaction((c) => (typeof c === "number" ? c : 0) + 1);
      } catch (_) {}
      return { ok: true, friendId: cleanFriend };
    }

    if (mode === "tournament") {
      const winsToday = userData.poolTourneyDate === today ? Number(userData.poolTourneyWins || 0) : 0;
      if (winsToday >= TOURNEY_MAX_WINS_DAY) {
        return { ok: false, error: `Daily limit reached (${TOURNEY_MAX_WINS_DAY}/${TOURNEY_MAX_WINS_DAY} Tournament wins today)` };
      }
      const ok = await deductCoinsTx(TOURNEY_ENTRY_COINS);
      if (!ok) return { ok: false, error: `Need ${TOURNEY_ENTRY_COINS} Coins for 4-Player Tournament!` };
      return { ok: true };
    }

    return { ok: true };
  }

  const WINNERS_RTDB_URL = FIREBASE_DB_URL + "/winners.json";
  const _reportedWinKeys = new Set();
  function getPlayerDisplayName() {
    try {
      const q = new URLSearchParams(global.location.search).get("uname");
      if (q && q.trim()) {
        const clean = q.trim().slice(0, 24);
        try { localStorage.setItem("tz_verified_name", clean); } catch (_) {}
        return clean;
      }
    } catch (_) {}
    try {
      const tgFirst = tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.first_name;
      if (tgFirst && String(tgFirst).trim()) return String(tgFirst).trim().slice(0, 24);
    } catch (_) {}
    try {
      const lsName = localStorage.getItem("tz_verified_name");
      if (lsName && lsName.trim() && lsName.trim() !== "Explorer") return lsName.trim().slice(0, 24);
    } catch (_) {}
    return "Player";
  }
  function reportLiveWinner(gameTitle, rewardText, eventKey) {
    try {
      if (!rewardText) return;
      if (eventKey) {
        if (_reportedWinKeys.has(eventKey)) return;
        _reportedWinKeys.add(eventKey);
      }
      fetch(WINNERS_RTDB_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: getPlayerDisplayName(),
          game: gameTitle,
          reward: String(rewardText).trim(),
          uid: uid,
          ts: Date.now(),
        }),
        keepalive: true,
      }).catch(() => {});
    } catch (_) {}
  }

  async function recordMatchEnd(mode, won) {
    const today = getTodayStr();
    let prizeText = "";

    try {
      const db = await getDb();

      if (won && mode === "solo") {
        const winsToday = userData.poolSoloDate === today ? Number(userData.poolSoloWins || 0) : 0;
        if (winsToday < SOLO_MAX_WINS_DAY) {
          await db.ref("users/" + uid).update({
            poolSoloDate: today,
            poolSoloWins: winsToday + 1,
          });
          await addWalletTx(SOLO_PRIZE_INR);
          prizeText = `🏆 +₹${SOLO_PRIZE_INR.toFixed(2)} Wallet credited!`;
          reportLiveWinner("8-Ball Pool", `₹${SOLO_PRIZE_INR.toFixed(2)}`, `pool_solo_${today}_${winsToday + 1}`);
        }
      } else if (won && mode === "friend") {
        await addWalletTx(FRIEND_PRIZE_INR);
        prizeText = `⚔️ 1v1 Victory! +₹${FRIEND_PRIZE_INR.toFixed(2)} Wallet credited!`;
        reportLiveWinner("8-Ball Pool", `₹${FRIEND_PRIZE_INR.toFixed(2)}`, `pool_friend_${Date.now()}`);
      } else if (won && mode === "tournament") {
        const winsToday = userData.poolTourneyDate === today ? Number(userData.poolTourneyWins || 0) : 0;
        if (winsToday < TOURNEY_MAX_WINS_DAY) {
          await db.ref("users/" + uid).update({
            poolTourneyDate: today,
            poolTourneyWins: winsToday + 1,
          });
          await addWalletTx(TOURNEY_PRIZE_INR);
          prizeText = `🏆 Champion! +₹${TOURNEY_PRIZE_INR.toFixed(2)} Wallet credited!`;
          reportLiveWinner("8-Ball Pool", `₹${TOURNEY_PRIZE_INR.toFixed(2)}`, `pool_tourney_${today}_${winsToday + 1}`);
        }
      } else if (won) {
        reportLiveWinner("8-Ball Pool", "Match Win", `pool_free_${Date.now()}`);
      }

      // Standard Referral Reward Trigger: matchesPlayed +1; if referredBy exists, !referralRewarded, matchesPlayed >= 2 -> +250 Coins
      const mpTx = await db.ref(`users/${uid}/matchesPlayed`).transaction((m) => (typeof m === "number" ? m : 0) + 1);
      const newMatches = mpTx.snapshot.val() || 0;

      const userSnap = await db.ref(`users/${uid}`).once("value");
      const u = userSnap.val() || {};
      if (u.referredBy && u.referredBy !== uid && u.referralRewarded !== true && newMatches >= 2) {
        const refTx = await db.ref(`users/${uid}/referralRewarded`).transaction((flag) => {
          if (flag === true) return;
          return true;
        });
        if (refTx.committed) {
          const refCoinTx = await db.ref(`users/${u.referredBy}/coins`).transaction((c) => (typeof c === "number" ? c : 0) + 250);
          if (refCoinTx && refCoinTx.committed) {
            const afterRef = Math.max(0, Math.floor(Number(refCoinTx.snapshot.val() || 0)));
            writeLastCoinSource(u.referredBy, 250, Math.max(0, afterRef - 250), afterRef);
          }
        }
      }
    } catch (_) {}

    return prizeText;
  }

  function buildChallengeShareUrl() {
    const base = global.location.href.split("#")[0].split("?")[0];
    const inviteUrl = `${base}?mode=friend&friend=${encodeURIComponent(uid)}`;
    const text = `🎱 Challenge me in 8-Ball Pool on TapZone Arcade! Win +₹0.45 Wallet!`;
    return `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
  }

  init();

  global.TapZonePoolEconomy = {
    uid,
    subscribe(cb) {
      if (typeof cb === "function") {
        listeners.add(cb);
        cb(getSummary());
      }
      return () => listeners.delete(cb);
    },
    getSummary,
    enterMatch,
    recordMatchEnd,
    buildChallengeShareUrl,
  };
})(window);
