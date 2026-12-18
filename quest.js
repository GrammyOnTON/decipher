(() => {
  "use strict";

  const STORAGE_KEY = "decipher-quest-v5";
  const SCORE_API = window.DECIPHER_SCORE_API || "";
  const NICK_MIN = 3;
  const NICK_MAX = 16;
  const MAX_NORMAL = 220;
  const MAX_HARD = 1370;
  const SUBMIT_GAP_MS = 20000;

  const BLOCKED_NICKS = [
    "admin", "administrator", "moderator", "official", "grammyontonsupport",
    "nigger", "nigga", "faggot", "retard", "rape", "rapist", "pedo", "paedo",
    "hitler", "nazi", "kike", "spic", "chink", "slut", "whore", "fuck", "shit",
    "asshole", "bitch", "cunt"
  ];

  const WEEKS = [
    { id: 1, title: "The call", opens: "2026-11-16T00:00:00+02:00", hasAudio: true, badge: null, finder: null, trailMark: false, nextHash: "26ad6ace44d950e837e0ac6dd1e00fb217ce4bde5fc15fc3ba16be3861051ba0" },
    { id: 2, title: "The message home", opens: "2026-11-23T00:00:00+02:00", hasAudio: false, badge: "Trail Mark", finder: null, trailMark: true, nextHash: "826029551637881fe67140682f22d739794d277193a4ee8880ecf2e2a0804df4" },
    { id: 3, title: "The split", opens: "2026-11-30T00:00:00+02:00", hasAudio: false, badge: "Tonian Finder", finder: null, trailMark: false, nextHash: "6a9e32e9be79bb5de28f9da2f0c65586b30a1fe2f445e3e2379e0f8b727f5704" },
    { id: 4, title: "The scratched stone", opens: "2026-12-07T00:00:00+02:00", hasAudio: false, badge: "Tonian Finder", finder: null, trailMark: false, nextHash: "1e28b2651a6d1b2486987925a85576dce1f8713e46acab058d9b200e409e4887" },
    { id: 5, title: "The girl who asked", opens: "2026-12-14T00:00:00+02:00", hasAudio: false, badge: "Wren's Friend", finder: null, trailMark: false, nextHash: "9d7dd22a09768305d0a434fae841ed76ceb8f44f1cf731cfc371d1ceddbbcd20" },
    { id: 6, title: "The Blue Mountains", opens: "2026-12-21T00:00:00+02:00", hasAudio: false, badge: "Tonian Finder", finder: null, trailMark: false, nextHash: "27cf72e0cf1af013e24c8a15822b2837e6c4e63b0fdf1f13eedf11ea991c344d" },
    { id: 7, title: "The rhyme", opens: "2026-12-28T00:00:00+02:00", hasAudio: false, badge: "Tonian Finder", finder: null, trailMark: false, nextHash: "e614eeb9bf3ffeb4b810a590eaa518969fb1133118b69ae7839f69807a8c6c4c" },
    { id: 8, title: "The trail home", opens: "2027-01-04T00:00:00+02:00", hasAudio: false, badge: "Tonian Finder", finder: null, trailMark: false, nextHash: null }
  ];

  let testNow = null;
  let lastSubmitAt = 0;
  let currentWeekId = 1;

  function now() {
    return testNow ? new Date(testNow) : new Date();
  }

  function setNow(iso) {
    testNow = iso || null;
  }

  function weekById(id) {
    return WEEKS.find((w) => w.id === id) || WEEKS[0];
  }

  function defaultState() {
    return {
      playerId: "p-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
      nickname: "",
      enteredKeys: {},
      scores: {},
      badges: [],
      updatedAt: new Date().toISOString()
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const data = JSON.parse(raw);
      return Object.assign(defaultState(), data);
    } catch (_) {
      return defaultState();
    }
  }

  function saveState(state) {
    try {
      state.updatedAt = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function dateOpen(week, when) {
    return when.getTime() >= new Date(week.opens).getTime();
  }

  function keyOpen(week, state) {
    if (week.id === 1) return true;
    return !!(state.enteredKeys && state.enteredKeys[week.id]);
  }

  function weekStatus(week, state, when) {
    const opened = dateOpen(week, when);
    const keyed = keyOpen(week, state);
    const played = !!(state.scores && state.scores[week.id]);
    if (!opened && !keyed) return "locked-date";
    if (!opened && keyed) return "keyed-wait";
    if (opened && !keyed) return "need-key";
    if (!week.hasAudio) return played ? "stub-played" : "stub";
    return played ? "played" : "open";
  }

  function formatOpenDate(iso) {
    const d = new Date(iso);
    try {
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" });
    } catch (_) {
      return iso.slice(0, 10);
    }
  }

  function currentWeekNumber(when) {
    let id = 1;
    for (const w of WEEKS) {
      if (dateOpen(w, when)) id = w.id;
    }
    return id;
  }

  function normalizeKey(value) {
    return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function sha256Hex(text) {
    if (window.crypto && crypto.subtle && window.isSecureContext !== false) {
      const bytes = new TextEncoder().encode(text);
      return crypto.subtle.digest("SHA-256", bytes).then((buf) => {
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
      });
    }
    return Promise.resolve("");
  }

  async function keyMatches(hash, input) {
    if (!hash) return false;
    const norm = normalizeKey(input);
    if (!norm) return false;
    const hex = await sha256Hex(norm);
    return hex === hash;
  }

  function nickAllowed(name) {
    const trimmed = String(name || "").trim();
    if (trimmed.length < NICK_MIN || trimmed.length > NICK_MAX) return "Use 3 to 16 letters.";
    if (!/^[A-Za-z0-9][A-Za-z0-9 \-']*[A-Za-z0-9]$/.test(trimmed) && !/^[A-Za-z0-9]{3,16}$/.test(trimmed)) {
      return "Use letters, numbers, spaces or hyphens.";
    }
    const compact = trimmed.toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const bad of BLOCKED_NICKS) {
      if (compact === bad || compact.indexOf(bad) !== -1) return "Please pick another name.";
    }
    return "";
  }

  function setNickname(name) {
    const err = nickAllowed(name);
    if (err) return err;
    const state = loadState();
    state.nickname = String(name).trim();
    saveState(state);
    return "";
  }

  function weeklyScore(state, weekId) {
    const row = state.scores[weekId];
    return row ? row.best : 0;
  }

  function allTimeScore(state) {
    let sum = 0;
    for (const w of WEEKS) sum += weeklyScore(state, w.id);
    return sum;
  }

  function maxPoints(level) {
    return level === "hard" ? MAX_HARD : MAX_NORMAL;
  }

  function isDeciphered(entry) {
    if (!entry) return false;
    if (entry.caught) return true;
    if ((entry.grammyScore || 0) >= 45) return true;
    if (entry.level === "hard" && (entry.letters || 0) >= 3) return true;
    return false;
  }

  function grantBadges(state, week, entry) {
    const badges = state.badges.slice();
    const add = (name) => {
      if (name && badges.indexOf(name) === -1) badges.push(name);
    };
    if (entry && entry.level === "hard" && entry.letters === 5) add("Signal Hunter");
    if (week && isDeciphered(entry)) {
      if (week.badge) add(week.badge);
    }
    state.badges = badges;
    return badges;
  }

  function validateScore(entry) {
    if (!entry || !WEEKS.some((w) => w.id === entry.weekId)) return "Unknown message.";
    const cap = maxPoints(entry.level);
    if (entry.points < 0 || entry.points > cap) return "That score is not possible.";
    if (entry.friendScore < 0 || entry.friendScore > 100 || entry.grammyScore < 0 || entry.grammyScore > 100) return "Bad accuracy.";
    return "";
  }

  function onRoundEnd(entry) {
    const state = loadState();
    const week = weekById(entry.weekId || currentWeekId);
    const packed = {
      weekId: week.id,
      level: entry.level,
      friendScore: entry.friendScore,
      grammyScore: entry.grammyScore,
      points: entry.points,
      caught: !!entry.caught,
      letters: entry.letters || 0,
      badge: entry.badge || "",
      at: new Date().toISOString()
    };
    const err = validateScore(packed);
    if (err) return { ok: false, error: err, state };

    const prev = state.scores[week.id];
    const improved = !prev || packed.points > prev.best;
    if (improved) {
      state.scores[week.id] = {
        best: packed.points,
        level: packed.level,
        friendScore: packed.friendScore,
        grammyScore: packed.grammyScore,
        caught: packed.caught,
        letters: packed.letters,
        at: packed.at
      };
    }
    grantBadges(state, week, packed);
    saveState(state);

    const nowMs = Date.now();
    const canSubmit = nowMs - lastSubmitAt >= SUBMIT_GAP_MS;
    if (canSubmit && improved) {
      lastSubmitAt = nowMs;
      pushRemote(state, packed);
    }
    return { ok: true, improved, state, week, entry: packed };
  }

  async function tryKey(input) {
    const state = loadState();
    const when = now();
    const norm = normalizeKey(input);
    if (!norm) return { ok: false, message: "Type the key you heard." };

    for (let i = 0; i < WEEKS.length; i++) {
      const week = WEEKS[i];
      if (!week.nextHash) continue;
      const next = WEEKS[i + 1];
      if (!next) continue;
      const srcHash = (window.DecipherSource && DecipherSource.custom && DecipherSource.answerHash) || null;
      const match = await keyMatches(srcHash && week.id === 1 ? srcHash : week.nextHash, norm);
      if (match && state.enteredKeys[next.id]) {
        // Right key, but it was already entered earlier: say so instead of "That is not the key."
        return {
          ok: true,
          already: true,
          weekId: week.id,
          nextId: next.id,
          status: "already",
          message: "Correct! You already cracked Message " + week.id + "."
        };
      }
      if (match) {
        state.enteredKeys[next.id] = { at: new Date().toISOString() };
        if (true) {
          // Hearing and typing the key also counts as catching that week's whisper.
          const existing = state.scores[week.id] || { best: 0, level: "normal", friendScore: 0, grammyScore: 0, caught: true, letters: 0, at: new Date().toISOString() };
          existing.caught = true;
          state.scores[week.id] = existing;
          grantBadges(state, week, existing);
        }
        saveState(state);
        if (dateOpen(next, when)) {
          const ready = next.hasAudio ? "open" : "stub";
          return {
            ok: true,
            weekId: next.id,
            crackedId: week.id,
            status: ready,
            message: "Correct! Message " + week.id + " cracked." + (next.hasAudio ? " Message " + next.id + " is open." : "")
          };
        }
        return {
          ok: true,
          weekId: next.id,
          crackedId: week.id,
          status: "keyed-wait",
          message: "Correct! Message " + week.id + " cracked. Message " + next.id + " opens on " + formatOpenDate(next.opens) + "."
        };
      }
    }
    return { ok: false, message: "Not quite, try again." };
  }

  function localBoard(when) {
    const state = loadState();
    const weekId = currentWeekNumber(when || now());
    const nick = state.nickname || "You";
    const weekly = weeklyScore(state, weekId);
    const all = allTimeScore(state);
    const self = {
      name: nick,
      playerId: state.playerId,
      weekly,
      allTime: all,
      badges: state.badges.slice(),
      self: true
    };
    return {
      source: SCORE_API ? "remote" : "local",
      weekId,
      weekly: weekly ? [self] : [],
      allTime: all ? [self] : [],
      self
    };
  }

  async function fetchBoard() {
    const when = now();
    if (SCORE_API) {
      try {
        const res = await fetch(SCORE_API.replace(/\/$/, "") + "/board?week=" + currentWeekNumber(when), { method: "GET" });
        if (res.ok) {
          const data = await res.json();
          data.source = "remote";
          return data;
        }
      } catch (_) {}
    }
    return localBoard(when);
  }

  async function pushRemote(state, packed) {
    if (!SCORE_API || !state.nickname) return;
    try {
      await fetch(SCORE_API.replace(/\/$/, "") + "/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: state.playerId,
          nickname: state.nickname,
          weekId: packed.weekId,
          level: packed.level,
          points: packed.points,
          friendScore: packed.friendScore,
          grammyScore: packed.grammyScore,
          caught: packed.caught,
          letters: packed.letters,
          badges: state.badges
        })
      });
    } catch (_) {}
  }

  function snapshot() {
    const state = loadState();
    const when = now();
    return {
      nickname: state.nickname,
      badges: state.badges.slice(),
      allTime: allTimeScore(state),
      currentWeekId,
      weeks: WEEKS.map((w) => ({
        id: w.id,
        title: w.title,
        opens: w.opens,
        opensLabel: formatOpenDate(w.opens),
        hasAudio: w.hasAudio,
        badge: w.badge,
        status: weekStatus(w, state, when),
        best: weeklyScore(state, w.id)
      })),
      boardSource: SCORE_API ? "remote" : "local"
    };
  }

  let boardMode = "weekly";

  function statusLabel(weekSnap) {
    const st = weekSnap.status;
    if (st === "open") return "Open";
    if (st === "played") return weekSnap.best + " pts";
    if (st === "stub") return "Not recorded yet";
    if (st === "stub-played") return weekSnap.best + " pts · not recorded";
    if (st === "need-key") return "Enter the key";
    if (st === "keyed-wait") return "Opens " + weekSnap.opensLabel;
    return "Opens " + weekSnap.opensLabel;
  }

  function render() {
    const snap = snapshot();
    const nickInput = document.getElementById("nick-input");
    if (nickInput && document.activeElement !== nickInput) nickInput.value = snap.nickname || "";
    const badges = document.getElementById("badge-row");
    if (badges) {
      badges.hidden = snap.badges.length === 0;
      badges.innerHTML = snap.badges.map((b) => '<span class="badge-chip">' + escapeHtml(b) + "</span>").join("");
    }
    const list = document.getElementById("week-list");
    if (list) {
      list.innerHTML = snap.weeks.map((w) => {
        const locked = w.status === "locked-date" || w.status === "need-key" || w.status === "keyed-wait";
        return '<button type="button" class="week-item ' + w.status + '" data-week="' + w.id + '"' + (locked ? " disabled" : "") + ">" +
          '<span class="week-title"><span class="week-num">Message ' + w.id + '</span>' + escapeHtml(w.title) + "</span>" +
          '<span class="week-state">' + escapeHtml(statusLabel(w)) + "</span></button>";
      }).join("");
    }
    const src = document.getElementById("board-source");
    if (src) {
      src.textContent = snap.boardSource === "remote"
        ? "Shared board."
        : "Scores on this phone until a shared board is connected.";
    }
    renderBoard();
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  async function renderBoard() {
    const data = await fetchBoard();
    const rows = (boardMode === "allTime" ? data.allTime : data.weekly) || [];
    const list = document.getElementById("board-list");
    const empty = document.getElementById("board-empty");
    if (!list) return;
    if (!rows.length) {
      list.innerHTML = "";
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    list.innerHTML = rows.map((row, i) => {
      const pts = boardMode === "allTime" ? row.allTime : row.weekly;
      return '<li class="' + (row.self ? "self" : "") + '"><span>' + (i + 1) + ". " + escapeHtml(row.name) +
        '</span><span class="board-pts">' + pts + "</span></li>";
    }).join("");
  }

  function setStatus(id, text, ok) {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || "";
    el.style.color = ok ? "var(--cyan)" : "";
  }

  function bind() {
    const nickBtn = document.getElementById("btn-nick");
    const nickInput = document.getElementById("nick-input");
    const saveNick = () => {
      if (!nickInput) return;
      const err = setNickname(nickInput.value);
      if (err) setStatus("nick-status", err, false);
      else setStatus("nick-status", "Saved as " + loadState().nickname + ".", true);
      render();
    };
    if (nickBtn) nickBtn.addEventListener("click", saveNick);
    if (nickInput) nickInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); saveNick(); }
    });

    const haptic = (kind) => {
      try {
        const h = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback;
        if (h && h.notificationOccurred) h.notificationOccurred(kind);
      } catch (_) {}
    };

    const showKeyResult = (statusId, result) => {
      const el = document.getElementById(statusId);
      if (!el) return;
      el.hidden = !result.message;
      el.classList.remove("key-ok", "key-bad");
      el.classList.add(result.ok ? "key-ok" : "key-bad");
      el.style.color = "";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      const title = document.createElement("strong");
      title.className = "key-result-title";
      title.textContent = result.message || "";
      el.textContent = "";
      el.appendChild(title);
      if (result.ok && !result.already) {
        const sub = document.createElement("span");
        sub.className = "key-result-sub";
        const nextId = result.weekId;
        const next = nextId ? weekById(nextId) : null;
        if (result.status === "stub") sub.textContent = "Message " + nextId + " is not recorded yet. Come back when Grammy posts it.";
        else if (result.status === "keyed-wait" && next) sub.textContent = "Message " + nextId + " opens on " + formatOpenDate(next.opens) + ".";
        else if (result.status === "open") sub.textContent = "Tap Back to the quest to play Message " + nextId + ".";
        if (sub.textContent) el.appendChild(sub);
      }
      try { el.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (_) {}
    };

    const submitKey = async (inputId, statusId) => {
      const input = document.getElementById(inputId);
      const result = await tryKey(input ? input.value : "");
      showKeyResult(statusId, result);
      haptic(result.ok ? "success" : "error");
      if (input) input.blur();
      render();
      return result;
    };
    // Retyping replaces the previous entry instead of adding to it.
    ["key-input", "end-key-input"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("focus", () => { try { el.select(); } catch (_) {} });
    });

    const keyBtn = document.getElementById("btn-key");
    const keyInput = document.getElementById("key-input");
    if (keyBtn) keyBtn.addEventListener("click", () => submitKey("key-input", "key-status"));
    if (keyInput) keyInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submitKey("key-input", "key-status"); }
    });
    const endKeyBtn = document.getElementById("btn-end-key");
    const endKeyInput = document.getElementById("end-key-input");
    if (endKeyBtn) endKeyBtn.addEventListener("click", () => submitKey("end-key-input", "end-key-status"));
    if (endKeyInput) endKeyInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submitKey("end-key-input", "end-key-status"); }
    });

    const list = document.getElementById("week-list");
    if (list) {
      list.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-week]");
        if (!btn || btn.disabled) return;
        const id = Number(btn.getAttribute("data-week"));
        if (window.__decipher && __decipher.openWeek) __decipher.openWeek(id);
        else if (openWeekFallback) openWeekFallback(id);
      });
    }

    const tabWeekly = document.getElementById("tab-weekly");
    const tabAll = document.getElementById("tab-all");
    const setTab = (mode) => {
      boardMode = mode;
      if (tabWeekly) tabWeekly.classList.toggle("on", mode === "weekly");
      if (tabAll) tabAll.classList.toggle("on", mode === "allTime");
      renderBoard();
    };
    if (tabWeekly) tabWeekly.addEventListener("click", () => setTab("weekly"));
    if (tabAll) tabAll.addEventListener("click", () => setTab("allTime"));
    render();
  }

  let openWeekFallback = null;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  window.DecipherQuest = {
    WEEKS,
    MAX_NORMAL,
    MAX_HARD,
    loadState,
    saveState,
    snapshot,
    weekById,
    weekStatus,
    formatOpenDate,
    currentWeekNumber,
    setNow,
    now,
    setCurrentWeek: (id) => { currentWeekId = id; return currentWeekId; },
    getCurrentWeek: () => currentWeekId,
    setNickname,
    nickAllowed,
    tryKey,
    onRoundEnd,
    fetchBoard,
    localBoard,
    allTimeScore,
    weeklyScore,
    isDeciphered,
    normalizeKey,
    render,
    bind
  };
})();
