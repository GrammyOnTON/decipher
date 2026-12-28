(() => {
  "use strict";

  const SRC = window.DecipherSource || {};
  const FRIEND_URL = SRC.hardMessage || "audio/friend-sample.mp3";
  const GRAMMY_URL = SRC.hardKey || "audio/grammy-clue.mp3";
  const NORMAL_MSG_URL = SRC.normalMessage || "audio/grammy-message.mp3";
  const NORMAL_KEY_URL = SRC.normalKey || "audio/grammy-key.mp3";
  const DAILY = !!SRC.daily;   // daily round: only today's message, in the main voice slot
  // Live Message 1 round length (message + beat + key + tail), so the daily line keeps the live speed and thickness.
  const LIVE_MSG1_SECS = 1.2 + 28.316735 + 1.0 + 3.343673 + 0.7;
  const CLUE = "Not the sea. Higher.";
  const FRIEND_TEXT = "Hey, it's me. Call me when you hear this.";
  const COUNTDOWN_SECS = 0;   // v5: static starts as soon as the icon play button is tapped
  const FRIEND_AT = 1.2;
  const HARD_WHISPER_AT = 3.6;
  const NORMAL_KEY_BEAT = 1.0;
  const PERFECT = 0.82;
  const CATCH_SECONDS = 1.35;
  const SPEED_START = 22;
  const SPEED_END = 150;
  const SPEED_COUNTDOWN = 16;
  const CROSS_AT = [1.2, 2.7, 4.2, 5.8, 7.4];
  const HOLD_NEED = 0.32;
  const CROSS_WINDOW = 0.55;
  const LETTER_POINTS = 200;
  const BAR_N = 40;

  const intro = document.getElementById("screen-intro");
  const play = document.getElementById("screen-play");
  const end = document.getElementById("screen-end");
  const btnPlay = document.getElementById("btn-play");
  const switchPrompt = document.getElementById("switch-prompt");
  const scope = document.getElementById("scope");
  const staticCanvas = document.getElementById("static");
  const statusEl = document.getElementById("play-status");
  const liveMessage = document.getElementById("live-message");
  const hintEl = document.getElementById("finger-hint");
  const countdownEl = document.getElementById("countdown");
  const shareBtn = document.getElementById("share");
  const againBtn = document.getElementById("again");
  const toast = document.getElementById("share-toast");
  const codeStrip = document.getElementById("code-strip");
  const codeSlots = [...codeStrip.querySelectorAll(".code-slot")];

  const meters = {
    friend: {
      fill: document.getElementById("meter-friend-fill"),
      pct: document.getElementById("meter-friend-pct"),
      el: document.getElementById("meter-friend"),
    },
    grammy: {
      fill: document.getElementById("meter-grammy-fill"),
      pct: document.getElementById("meter-grammy-pct"),
      el: document.getElementById("meter-grammy"),
    },
  };

  let audioCtx = null;
  let friendBuf = null;
  let grammyBuf = null;
  let hardFriendBuf = null;
  let hardGrammyBuf = null;
  let normalMsgBuf = null;
  let normalKeyBuf = null;
  let preloadHardFriend = null;
  let preloadHardGrammy = null;
  let preloadNormalMsg = null;
  let preloadNormalKey = null;

  function startPreload() {
    try {
      if (!preloadHardFriend) preloadHardFriend = fetch(FRIEND_URL).then((r) => r.arrayBuffer());
      if (!preloadHardGrammy) preloadHardGrammy = fetch(GRAMMY_URL).then((r) => r.arrayBuffer());
      if (!preloadNormalMsg) preloadNormalMsg = fetch(NORMAL_MSG_URL).then((r) => r.arrayBuffer());
      if (!preloadNormalKey) preloadNormalKey = fetch(NORMAL_KEY_URL).then((r) => r.arrayBuffer());
    } catch (_) {}
  }

  function whisperAt() {
    const dur = friendBuf ? friendBuf.duration : (normalMsgBuf ? normalMsgBuf.duration : 28.3);
    return FRIEND_AT + dur + NORMAL_KEY_BEAT;
  }

  function selectLevelBuffers() {
    friendBuf = normalMsgBuf;
    grammyBuf = normalKeyBuf;
  }

  // ---- per-message configuration (messages.js) ----
  let msgId = 1;
  function currentMsgId() {
    try {
      if (window.DecipherQuest && DecipherQuest.getCurrentWeek) return DecipherQuest.getCurrentWeek() || 1;
    } catch (_) {}
    return 1;
  }
  function cfg() {
    const all = window.DecipherMessages;
    return all ? all.get(msgId) : { speedStart: 20, speedEnd: 76, erratic: 0, twoLine: false, switches: 0 };
  }
  function twoLine() { return !!cfg().twoLine; }

  // Two-line messages: times (seconds into the round) when the lines touch and the voice jumps.
  let switchAt = [];
  let voiceLine = "blue";
  let switchesDone = 0;
  let switchShownUntil = 0;
  let switchCount = 0;
  function planSwitches() {
    switchAt = [];
    const c = cfg();
    if (!c.twoLine || !c.switches) return;
    const from = Math.max(FRIEND_AT + 3, playDuration * 0.12);
    const to = playDuration * 0.94;
    for (let i = 0; i < c.switches; i++) {
      switchAt.push(from + (to - from) * (i + 0.5) / c.switches);
    }
  }
  function haptic() {
    try {
      const tg = window.Telegram && window.Telegram.WebApp;
      if (tg && tg.HapticFeedback && tg.platform && tg.platform !== "unknown") {
        tg.HapticFeedback.impactOccurred("medium");
        return;
      }
    } catch (_) {}
    try { if (navigator.vibrate) navigator.vibrate(40); } catch (_) {}
  }
  function showSwitchPrompt(now) {
    switchShownUntil = now + 1300;
    switchCount += 1;
    if (switchPrompt) {
      switchPrompt.hidden = false;
      switchPrompt.style.animation = "none";
      void switchPrompt.offsetWidth;
      switchPrompt.style.animation = "";
    }
  }
  function hideSwitchPrompt() {
    if (switchPrompt) switchPrompt.hidden = true;
    switchShownUntil = 0;
  }

  let raf = 0;
  let running = false;
  let level = "normal";
  let startTime = 0;
  let playStart = 0;
  let endAt = 0;
  let playDuration = 9.2;
  let paceDuration = 9.2;   // length used for line speed, thickness and pace; live: same as playDuration
  let pointerDown = false;
  let pointerX = 0;
  let pointerY = 0;
  let cFriend = 0;
  let cGrammy = 0;
  let friendSum = 0;
  let friendN = 0;
  let grammySum = 0;
  let grammyN = 0;
  let perfectSeconds = 0;
  let lastTs = 0;
  let scrollX = 0;
  let friendGain = null;
  let grammyGain = null;
  let noiseGain = null;
  let friendAnalyser = null;
  let grammyAnalyser = null;
  let nodes = [];
  let masterGain = null;
  let mediaDest = null;
  let audioUnlocked = false;
  let lastAudioError = "";
  let audioHooked = false;
  const mediaOut = document.getElementById("media-out");
  const mediaKick = document.getElementById("media-kick");
  const mediaBeep = document.getElementById("media-beep");
  const btnSound = document.getElementById("btn-sound");
  const soundStatus = document.getElementById("sound-status");
  const friendBars = new Float32Array(BAR_N);
  const grammyBars = new Float32Array(BAR_N);
  const friendBins = new Uint8Array(64);
  const grammyBins = new Uint8Array(64);
  friendBars.fill(0.12);
  grammyBars.fill(0.12);
  let lastFriend = 0;
  let lastGrammy = 0;
  let lastCaught = false;
  let lastPoints = 0;
  let lastLetters = [null, null, null, null, null];
  let lastBadge = "";
  let letters = [null, null, null, null, null];
  let holdTime = 0;
  let flashUntil = 0;
  let flashX = 0;
  let flashY = 0;
  let flashLetter = "";
  let autoFollow = null;
  let forcedElapsed = null;
  let lateSum = 0;
  let lateN = 0;
  const hub = document.getElementById("screen-hub");
  const stub = document.getElementById("screen-stub");
  let fadeTimer = 0;
  let endingAudio = false;

  // v5 voice gate: the message only plays and advances while the finger is tracing the line.
  let voiceSrc = null;
  let voiceOffset = 0;
  let voiceStartedAt = 0;
  let voiceRunning = false;
  let tracing = false;
  let lastMoveAt = 0;
  let lastMoveX = 0;
  let lastMoveY = 0;
  let traceDone = false;
  const STOP_MS = 140;
  const MOVE_EPS = 1.6;
  const HIT_CSS = 62;   // invisible touch radius around the thin line, in CSS px

  function show(screen) {
    for (const el of [hub, intro, play, end, stub]) {
      if (!el) continue;
      const on = el === screen;
      el.classList.toggle("active", on);
      el.hidden = !on;
    }
  }

  function showHub() {
    show(hub);
    if (window.DecipherQuest && DecipherQuest.render) DecipherQuest.render();
  }

  function showStub(week) {
    const w = week || (window.DecipherQuest && DecipherQuest.weekById(DecipherQuest.getCurrentWeek()));
    const eye = document.getElementById("stub-eyebrow");
    const title = document.getElementById("stub-title");
    const lede = document.getElementById("stub-lede");
    const hint = document.getElementById("stub-hint");
    if (eye) eye.textContent = w ? ("Message " + w.id + " of 8") : "Message";
    if (title) title.textContent = w ? w.title : "";
    if (lede) lede.textContent = "This week's transmission is not recorded yet. The lock and the key are ready. Grammy's spoken line still needs to be written and recorded.";
    if (hint) hint.textContent = w ? ("Opens " + (window.DecipherQuest ? DecipherQuest.formatOpenDate(w.opens) : "") + ".") : "";
    show(stub);
  }

  function updateLegend() {
    msgId = currentMsgId();
    const single = document.getElementById("legend-single");
    const two = document.getElementById("legend-two");
    if (single) single.hidden = twoLine();
    if (two) two.hidden = !twoLine();
  }

  function openWeek(id) {
    setTimeout(updateLegend, 0);
    if (window.DecipherQuest) DecipherQuest.setCurrentWeek(id);
    const snap = window.DecipherQuest && DecipherQuest.snapshot();
    const week = snap && snap.weeks.find((w) => w.id === id);
    if (!week) return;
    if (week.status === "locked-date" || week.status === "need-key" || week.status === "keyed-wait") return;
    if (!week.hasAudio || week.status === "stub" || week.status === "stub-played") {
      showStub(week);
      return;
    }
    show(intro);
  }

  function nowElapsed(now) {
    if (forcedElapsed != null) return forcedElapsed;
    if (!playStart) return 0;
    return Math.max(0, (now - playStart) / 1000);
  }

  function playElapsed(now) {
    return nowElapsed(now);
  }

  function inCountdown(now) {
    if (forcedElapsed != null) return false;
    return now < playStart;
  }

  function roundProgress(now) {
    if (inCountdown(now)) return 0;
    // v5: the voice only advances while the finger traces, so line speed and thickness
    // follow how much of the message has been heard, not the wall clock.
    if (DAILY && friendBuf) return Math.min(1, voicePos() / Math.max(0.01, friendBuf.duration));
    const elapsed = playElapsed(now);
    return Math.min(1, elapsed / Math.max(0.01, paceDuration));
  }

  function thicknessMul(progress) {
    return 3 - 2 * progress;
  }

  function scrollSpeed(now) {
    if (inCountdown(now)) return SPEED_COUNTDOWN;
    const p = roundProgress(now);
    const eased = p * p * (0.35 + 0.65 * p);
    const c = cfg();
    return c.speedStart + (c.speedEnd - c.speedStart) * eased;
  }

  function paceXFromProgress(p, w) {
    p = Math.min(1, Math.max(0, p));
    const eased = p * p * (0.3 + 0.7 * p);
    return w * (0.16 + 0.70 * eased);
  }

  function paceXFor(elapsed, w) {
    return paceXFromProgress(elapsed / Math.max(0.01, paceDuration), w);
  }

  // Speed match (28 Dec 2026): in the daily round the lit bars cross the screen in step with
  // today's message, so they reach the end of their path exactly when the message ends.
  // The voice only advances while the finger traces, so the bars follow the voice position.
  // Very short clips are capped (bars take at least DAILY_PACE_MIN_SECS), very long clips keep a
  // minimum speed (bars finish within DAILY_PACE_MAX_SECS). Unknown length: old timing.
  const DAILY_PACE_MIN_SECS = 3;
  const DAILY_PACE_MAX_SECS = 45;
  function dailyPaceProgress() {
    const dur = friendBuf ? friendBuf.duration : NaN;
    if (!isFinite(dur) || dur <= 0) return null;
    const span = Math.min(DAILY_PACE_MAX_SECS, Math.max(DAILY_PACE_MIN_SECS, dur));
    return voicePos() / span;
  }

  function currentPaceX(now, w) {
    if (inCountdown(now)) return w * 0.16;
    if (DAILY && forcedElapsed == null) {
      const p = dailyPaceProgress();
      if (p != null) return paceXFromProgress(p, w);
    }
    return paceXFor(playElapsed(now), w);
  }

  function litAmount(barX, pace, w) {
    if (inCountdown(performance.now())) return 0;
    const lead = w * 0.18;
    const rear = w * 0.07;
    if (barX < pace - rear || barX > pace + lead) return 0;
    const peak = pace + lead * 0.32;
    const dist = barX - peak;
    const sigma = lead * 0.42;
    return Math.exp(-(dist * dist) / (2 * sigma * sigma));
  }

  function paceCloseness(sx, pace, w, progress) {
    const window = w * (0.17 - 0.07 * progress);
    const dist = Math.abs(sx - pace);
    return Math.max(0, 1 - dist / (window * 1.35));
  }

  function combine(lineClose, paceClose) {
    return lineClose * (0.4 + 0.6 * paceClose);
  }

  // Shape of the signal path, in canvas pixels. u = x + scroll. More erratic = more layered,
  // time-varying movement (extra frequencies, drifting phases), not just bigger curves.
  function lineShape(u, t, e, ph) {
    let y = 26 * Math.sin(u / 58 + ph);
    y += 8 * Math.sin(u / 23 + 0.4 + ph);
    y += e * 9 * Math.sin(u / 15 + t * (0.6 + 0.8 * e) + ph);
    y += e * 6 * Math.sin(u / 9.5 - t * (0.9 + e) + 1.7 * ph);
    y += e * 7 * Math.sin(t * (0.35 + 0.45 * e) + ph) * Math.sin(u / 12 + ph);
    return y;
  }

  // Half the gap between blue and gold in two-line messages (canvas px). 0 at each switch.
  function halfGap(elapsed, h) {
    if (!twoLine() || !switchAt.length) return 0;
    const first = switchAt[0];
    const gapT = switchAt.length > 1 ? switchAt[1] - switchAt[0] : 6;
    const sepMax = Math.min(h * 0.17, 190);
    return sepMax * Math.abs(Math.sin(Math.PI * (elapsed - first) / gapT));
  }

  // v5: draw the original line, bars and glow bigger, in proportion, so they fill the phone.
  // Same shape, colours and texture as the original; only the size changes.
  const LOOK_BOOST = 1.7;
  function lookScale(w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = w / dpr, cssH = h / dpr;
    return Math.max(1, Math.min(cssW / 354, cssH / 683) * LOOK_BOOST);
  }

  function friendY(x, t, w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const e = cfg().erratic;
    const S = lookScale(w, h);
    if (!twoLine()) {
      return h * 0.5 + dpr * S * lineShape((x + scrollX) / S, t, e, 0);
    }
    const elapsed = playElapsed(performance.now());
    return h * 0.5 + dpr * lineShape(x + scrollX, t, e, 0) - halfGap(elapsed, h);
  }

  function grammyY(x, t, w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const e = cfg().erratic;
    if (!twoLine()) {
      // Not drawn in single-line messages; kept for callers that ask where the key is.
      return friendY(x, t, w, h);
    }
    const elapsed = playElapsed(performance.now());
    return h * 0.5 + dpr * lineShape(x + scrollX, t, e, 0) + halfGap(elapsed, h);
  }

  function closenessFromDist(dist, height, progress) {
    const base = Math.max(72, height * 0.17);
    const scale = base * thicknessMul(progress);
    return Math.max(0, 1 - dist / scale);
  }

  function getAudioSession() {
    try {
      return navigator.audioSession || null;
    } catch (_) {
      return null;
    }
  }

  function setPlaybackSession() {
    try {
      const session = getAudioSession();
      if (session && "type" in session) session.type = "playback";
    } catch (err) {}
  }

  function canUseMediaDest(ctx) {
    try {
      return !!(ctx && typeof ctx.createMediaStreamDestination === "function");
    } catch (_) {
      return false;
    }
  }

  function assignSrcObject(el, stream) {
    if (!el || !stream) return false;
    try {
      if (!("srcObject" in el)) return false;
      el.srcObject = stream;
      return true;
    } catch (err) {
      lastAudioError = (err && err.message) ? err.message : String(err);
      return false;
    }
  }

  function hookAudioState() {
    if (!audioCtx || audioHooked) return;
    audioHooked = true;
    const onState = () => {
      if (!audioCtx) return;
      if (audioCtx.state === "interrupted" || audioCtx.state === "suspended") {
        if (document.visibilityState === "visible") resumeAudio();
      }
    };
    audioCtx.addEventListener("statechange", onState);
    if (typeof audioCtx.onstatechange === "object" || audioCtx.onstatechange == null) {
      const prev = audioCtx.onstatechange;
      audioCtx.onstatechange = function () {
        if (typeof prev === "function") prev.apply(this, arguments);
        onState();
      };
    }
  }

  function playEl(el) {
    if (!el) return;
    try {
      el.muted = false;
      el.volume = el === mediaKick ? 0.02 : 1;
      el.setAttribute("playsinline", "");
      el.setAttribute("webkit-playsinline", "");
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch((err) => {
        lastAudioError = (err && err.message) ? err.message : String(err);
      });
    } catch (err) {
      lastAudioError = (err && err.message) ? err.message : String(err);
    }
  }

  function setupHtmlOutput() {
    if (!audioCtx) return;
    if (!masterGain) {
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 1;
    }
    try {
      if (!mediaDest && canUseMediaDest(audioCtx)) {
        mediaDest = audioCtx.createMediaStreamDestination();
      }
    } catch (err) {
      mediaDest = null;
    }
    try { masterGain.disconnect(); } catch (_) {}
    try { masterGain.connect(audioCtx.destination); } catch (_) {}
    if (mediaDest) {
      try { masterGain.connect(mediaDest); } catch (_) {}
      if (mediaOut && mediaDest.stream) {
        try {
          if (mediaOut.srcObject !== mediaDest.stream) assignSrcObject(mediaOut, mediaDest.stream);
        } catch (_) {}
        playEl(mediaOut);
      }
    }
    playEl(mediaKick);
  }

  function unlockAudioSync() {
    lastAudioError = "";
    setPlaybackSession();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      lastAudioError = "No AudioContext";
      return false;
    }
    try {
      if (!audioCtx || audioCtx.state === "closed") {
        audioCtx = new AC();
        audioHooked = false;
      }
      if (audioCtx.state !== "running") audioCtx.resume();
      hookAudioState();
      setupHtmlOutput();
      audioUnlocked = true;
      return true;
    } catch (err) {
      lastAudioError = (err && err.message) ? err.message : String(err);
      return false;
    }
  }

  function resumeAudio() {
    if (!audioUnlocked && !audioCtx) return;
    setPlaybackSession();
    if (audioCtx && audioCtx.state !== "closed" && audioCtx.state !== "running") {
      try { audioCtx.resume(); } catch (_) {}
    }
    try {
      if (mediaOut && mediaOut.srcObject) playEl(mediaOut);
      if (mediaKick && audioUnlocked) playEl(mediaKick);
    } catch (_) {}
  }

  async function ensureAudio() {
    startPreload();
    unlockAudioSync();
    if (!audioCtx) throw new Error(lastAudioError || "No AudioContext");
    if (audioCtx.state !== "running") {
      try { await audioCtx.resume(); } catch (err) {
        lastAudioError = (err && err.message) ? err.message : String(err);
      }
    }
    const decode = (arr) =>
      new Promise((resolve, reject) => {
        const copy = arr.slice(0);
        const ret = audioCtx.decodeAudioData(copy, resolve, reject);
        if (ret && typeof ret.then === "function") ret.then(resolve, reject);
      });
    startPreload();
    if (!hardFriendBuf) hardFriendBuf = await decode(await preloadHardFriend);
    if (!hardGrammyBuf) hardGrammyBuf = await decode(await preloadHardGrammy);
    if (!normalMsgBuf) normalMsgBuf = await decode(await preloadNormalMsg);
    if (!normalKeyBuf) normalKeyBuf = await decode(await preloadNormalKey);
    selectLevelBuffers();
    setupHtmlOutput();
  }

  function playBeep() {
    unlockAudioSync();
    if (soundStatus) {
      soundStatus.hidden = false;
      soundStatus.textContent = "Playing a test tone…";
    }
    let usedHtmlBeep = false;
    if (mediaBeep) {
      try {
        mediaBeep.currentTime = 0;
      } catch (_) {}
      playEl(mediaBeep);
      usedHtmlBeep = true;
    }
    if (!usedHtmlBeep && audioCtx && masterGain) {
      try {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.value = 523.25;
        const t0 = audioCtx.currentTime;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(t0);
        osc.stop(t0 + 0.34);
      } catch (err) {
        lastAudioError = (err && err.message) ? err.message : String(err);
      }
    }
    if (soundStatus) {
      window.setTimeout(() => {
        soundStatus.textContent = audioCtx && audioCtx.state === "running"
          ? "If you heard a beep, you're set. If not, check the silent switch and volume."
          : "Sound is still starting. Try the button again, and check the silent switch.";
      }, 400);
    }
  }

  function connectOut(node) {
    if (!node) return;
    if (masterGain) node.connect(masterGain);
    else node.connect(audioCtx.destination);
  }

  function makeNoise(ctx) {
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1600;
    filter.Q.value = 0.45;
    const gain = ctx.createGain();
    gain.gain.value = 0.35;
    src.connect(filter).connect(gain);
    src.start();
    return { src, gain };
  }

  function playBuffer(ctx, buffer, when, skip) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    if (!skip) src.start(when);
    return { src, gain };
  }

  function stopNodes() {
    for (const n of nodes) {
      try { n.stop(); } catch (_) {}
      try { n.disconnect(); } catch (_) {}
    }
    nodes = [];
    friendGain = grammyGain = noiseGain = friendAnalyser = grammyAnalyser = null;
  }

  function cancelPendingFade() {
    if (fadeTimer) {
      clearTimeout(fadeTimer);
      fadeTimer = 0;
    }
    endingAudio = false;
  }

  function currentGainValue(node) {
    try {
      if (node && node.gain) return node.gain.value;
    } catch (_) {}
    return 0;
  }

  function restoreMasterGain() {
    if (!masterGain) return;
    try {
      const now = audioCtx ? audioCtx.currentTime : 0;
      const cur = currentGainValue(masterGain);
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(cur > 0 ? cur : 0, now);
      masterGain.gain.linearRampToValueAtTime(1, now + 0.03);
    } catch (_) {
      try { masterGain.gain.value = 1; } catch (__) {}
    }
  }

  function fadeToZero(node, now, dur) {
    if (!node || !node.gain) return;
    try {
      const cur = currentGainValue(node);
      node.gain.cancelScheduledValues(now);
      node.gain.setValueAtTime(Math.max(0, cur), now);
      node.gain.linearRampToValueAtTime(0, now + dur);
    } catch (_) {
      try { node.gain.value = 0; } catch (__) {}
    }
  }

  function fadeOutGameAudio(seconds) {
    const dur = seconds == null ? 0.5 : Math.max(0, seconds);
    endingAudio = true;
    if (fadeTimer) {
      clearTimeout(fadeTimer);
      fadeTimer = 0;
    }
    const now = audioCtx ? audioCtx.currentTime : 0;
    fadeToZero(friendGain, now, dur);
    fadeToZero(grammyGain, now, dur);
    fadeToZero(noiseGain, now, dur);
    fadeToZero(masterGain, now, dur);
    const after = function () {
      fadeTimer = 0;
      stopNodes();
      if (masterGain) {
        try {
          const t = audioCtx ? audioCtx.currentTime : 0;
          masterGain.gain.cancelScheduledValues(t);
          masterGain.gain.setValueAtTime(0, t);
        } catch (_) {
          try { masterGain.gain.value = 0; } catch (__) {}
        }
      }
    };
    if (dur <= 0 || !audioCtx) after();
    else fadeTimer = setTimeout(after, Math.ceil(dur * 1000) + 40);
  }

  function startGraph() {
    cancelPendingFade();
    stopNodes();
    restoreMasterGain();
    const ctx = audioCtx;
    const now = ctx.currentTime;
    const playAt = now + COUNTDOWN_SECS;
    selectLevelBuffers();
    const friendStart = FRIEND_AT;
    const grammyStart = whisperAt();

    const noise = makeNoise(ctx);
    noiseGain = noise.gain;
    nodes.push(noise.src, noise.gain);

    const friend = playBuffer(ctx, friendBuf, playAt + friendStart, DAILY);
    friendGain = friend.gain;
    nodes.push(friend.src, friend.gain);
    voiceSrc = null;
    voiceOffset = 0;
    voiceRunning = false;
    tracing = false;
    traceDone = false;
    lastMoveAt = 0;

    const grammy = playBuffer(ctx, grammyBuf, playAt + grammyStart, DAILY);
    grammyGain = grammy.gain;
    nodes.push(grammy.src, grammy.gain);

    friendAnalyser = ctx.createAnalyser();
    grammyAnalyser = ctx.createAnalyser();
    for (const a of [friendAnalyser, grammyAnalyser]) {
      a.fftSize = 128;
      a.smoothingTimeConstant = 0.62;
    }
    friend.gain.connect(friendAnalyser);
    grammy.gain.connect(grammyAnalyser);
    // Both the message and the key get the same voice clarity boost.
    const voiceBus = ctx.createGain();
    voiceBus.gain.value = 1;
    friend.gain.connect(voiceBus);
    grammy.gain.connect(voiceBus);
    nodes.push(voiceBus);
    try {
      const presence = ctx.createBiquadFilter();
      presence.type = "peaking";
      presence.frequency.value = 2200;
      presence.Q.value = 1;
      presence.gain.value = 2.5;
      const air = ctx.createBiquadFilter();
      air.type = "peaking";
      air.frequency.value = 1400;
      air.Q.value = 0.9;
      air.gain.value = 1.8;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 16;
      comp.ratio.value = 2.4;
      comp.attack.value = 0.008;
      comp.release.value = 0.16;
      voiceBus.connect(presence);
      presence.connect(air);
      air.connect(comp);
      connectOut(comp);
      nodes.push(presence, air, comp);
    } catch (_) {
      connectOut(voiceBus);
    }
    connectOut(noise.gain);
    nodes.push(friendAnalyser, grammyAnalyser);
    resumeAudio();

    startTime = performance.now();
    playStart = startTime + COUNTDOWN_SECS * 1000;
    lastTs = startTime;
    scrollX = 0;
    const friendEnd = friendStart + friendBuf.duration;
    const grammyEnd = grammyStart + grammyBuf.duration;
    let audioEnd = Math.max(friendEnd, grammyEnd) + 0.7;
    const hardEnd = 0;
    audioEnd = (DAILY ? friendEnd : Math.max(friendEnd, grammyEnd)) + 0.7;
    playDuration = Math.max(audioEnd, hardEnd);
    paceDuration = DAILY ? LIVE_MSG1_SECS : playDuration;
    endAt = playStart + playDuration * 1000;
    friendSum = friendN = grammySum = grammyN = 0;
    lateSum = lateN = 0;
    perfectSeconds = 0;
    cFriend = cGrammy = 0;
    letters = [null, null, null, null, null];
    holdTime = 0;
    flashUntil = 0;
    flashLetter = "";
    friendBars.fill(0.12);
    grammyBars.fill(0.12);
  }

  // Voice loudness targets (gain multipliers). The key is levelled to sit just under the message.
  const MSG_PEAK = 0.9 * Math.pow(10, 5.5 / 20);   // about 1.70, as before
  const KEY_PEAK = 2.45;                           // key file is about 5.6 dB quieter than the message file

  function voiceCloseness(cf, cg) {
    if (!twoLine()) return cf;            // single blue line carries everything
    return voiceLine === "gold" ? cg : cf;
  }

  function voicePos() {
    let pos = voiceOffset;
    if (voiceRunning && audioCtx) pos += Math.max(0, audioCtx.currentTime - voiceStartedAt);
    const dur = friendBuf ? friendBuf.duration : 0;
    return Math.min(dur, pos);
  }

  function voiceStart() {
    if (!DAILY || voiceRunning || !audioCtx || !friendBuf || !friendGain) return;
    if (voiceOffset >= friendBuf.duration - 0.02) return;
    const src = audioCtx.createBufferSource();
    src.buffer = friendBuf;
    src.connect(friendGain);
    src.start(0, voiceOffset);
    voiceSrc = src;
    voiceStartedAt = audioCtx.currentTime;
    voiceRunning = true;
    nodes.push(src);
  }

  function voiceStop() {
    if (!voiceRunning) return;
    voiceOffset = voicePos();
    voiceRunning = false;
    if (voiceSrc) {
      try { voiceSrc.stop(); } catch (_) {}
      try { voiceSrc.disconnect(); } catch (_) {}
      voiceSrc = null;
    }
  }

  function setGains(cf, cg, elapsed) {
    if (endingAudio) return;
    const now = audioCtx ? audioCtx.currentTime : 0;
    const set = (node, value) => {
      if (!node) return;
      node.gain.setTargetAtTime(value, now, 0.07);
    };
    if (DAILY) {
      // Pure static unless the finger is tracing. No distance fade.
      if (tracing) {
        voiceStart();
        if (friendGain) friendGain.gain.setTargetAtTime(MSG_PEAK, now, 0.015);
        if (noiseGain) noiseGain.gain.setTargetAtTime(0.035, now, 0.03);
      } else {
        if (friendGain) {
          friendGain.gain.cancelScheduledValues(now);
          friendGain.gain.setValueAtTime(0, now);
        }
        voiceStop();
        if (noiseGain) noiseGain.gain.setTargetAtTime(0.495, now, 0.025);
      }
      if (grammyGain) grammyGain.gain.setValueAtTime(0, now);
      return;
    }
    const inFriend = elapsed >= FRIEND_AT;
    const inGrammy = elapsed >= whisperAt();
    const c = Math.max(0, voiceCloseness(cf, cg));
    set(friendGain, inFriend ? Math.pow(c, 0.72) * MSG_PEAK : 0);
    set(grammyGain, inGrammy ? Math.pow(c, 0.72) * KEY_PEAK : 0);
    // Static ducks under whichever voice is tuned in, including the key.
    set(noiseGain, 0.035 + 0.46 * Math.pow(1 - c, 1.15));
  }

  function resizeScope() {
    const rect = scope.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (scope.width !== w || scope.height !== h) {
      scope.width = w;
      scope.height = h;
    }
    return { w, h, dpr, rect };
  }

  function capsule(ctx, x, cy, bw, bh) {
    const height = Math.max(bw, bh);
    const top = cy - height / 2;
    const r = bw / 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, top, bw, height, r);
    else {
      const y0 = top + r;
      const y1 = top + height - r;
      ctx.moveTo(x, y0);
      ctx.arc(x + r, y0, r, Math.PI, 0);
      ctx.lineTo(x + bw, y1);
      ctx.arc(x + r, y1, r, 0, Math.PI);
      ctx.closePath();
    }
    ctx.fill();
  }

  function barFill(kind, intensity, alphaScale) {
    const t = Math.max(0, Math.min(1, intensity));
    let r, g, b, a;
    if (kind === "friend") {
      if (t < 0.38) {
        const u = t / 0.38;
        r = 32 + (80 - 32) * u;
        g = 120 + (210 - 120) * u;
        b = 210 + (255 - 210) * u;
      } else if (t < 0.68) {
        const u = (t - 0.38) / 0.3;
        r = 80 + (186 - 80) * u;
        g = 210 + (242 - 210) * u;
        b = 255;
      } else {
        const u = (t - 0.68) / 0.32;
        r = 186 + (255 - 186) * u;
        g = 242 + (255 - 242) * u;
        b = 255;
      }
      a = 0.78 + t * 0.22;
    } else {
      if (t < 0.38) {
        const u = t / 0.38;
        r = 150 + (240 - 150) * u;
        g = 100 + (195 - 100) * u;
        b = 36 + (106 - 36) * u;
      } else if (t < 0.68) {
        const u = (t - 0.38) / 0.3;
        r = 240 + (255 - 240) * u;
        g = 195 + (236 - 195) * u;
        b = 106 + (210 - 106) * u;
      } else {
        const u = (t - 0.68) / 0.32;
        r = 255;
        g = 236 + (255 - 236) * u;
        b = 210 + (255 - 210) * u;
      }
      a = 0.78 + t * 0.22;
    }
    a *= alphaScale == null ? 1 : alphaScale;
    return "rgba(" + (r | 0) + "," + (g | 0) + "," + (b | 0) + "," + a.toFixed(3) + ")";
  }

  function updateBarHeights(kind, close, elapsed, nowSec, bins) {
    const arr = kind === "friend" ? friendBars : grammyBars;
    const dur = kind === "friend"
      ? (friendBuf ? friendBuf.duration : 4.4)
      : (grammyBuf ? grammyBuf.duration : 5);
    const at = kind === "friend" ? FRIEND_AT : whisperAt();
    const inVoice = running
      ? elapsed >= at && elapsed <= at + dur
      : close > 0.2;
    const clarity = Math.max(0, Math.min(1, close)) * (inVoice ? 1 : 0.22);
    const seed = kind === "friend" ? 0.15 : 3.7;
    const hasBins = bins && bins.length > 1;
    for (let i = 0; i < BAR_N; i++) {
      const jit =
        0.5 +
        0.5 * Math.abs(Math.sin(nowSec * 33 + i * 1.71 + seed)) *
          Math.abs(Math.sin(nowSec * 19.6 + i * 0.93 + seed * 0.4));
      const staticH = 0.08 + 0.12 * jit;
      const pos = i / (BAR_N - 1);
      const bell = Math.sin(pos * Math.PI);
      const fluc =
        0.42 +
        0.58 *
          Math.abs(Math.sin(nowSec * 5.15 + i * 0.37 + seed)) *
          (0.35 + 0.65 * Math.abs(Math.sin(nowSec * 2.05 + i * 0.13 + seed)));
      const proc = (0.28 + 0.72 * bell) * fluc;
      let voice = proc;
      if (hasBins) {
        const idx = Math.min(bins.length - 1, 1 + Math.floor((i / BAR_N) * (bins.length - 2)));
        voice = proc * 0.62 + (bins[idx] / 255) * 0.55;
      }
      const voiceH = 0.16 + 0.84 * Math.min(1, voice);
      const boost = Math.min(1, clarity * 1.12);
      const target = staticH + (voiceH - staticH) * boost;
      const k = boost > 0.45 ? 0.14 : 0.58;
      arr[i] += (target - arr[i]) * k;
    }
    return arr;
  }

  function drawEq(ctx, fn, t, w, h, close, kind, elapsed, pace) {
    let bins = null;
    const an = kind === "friend" ? friendAnalyser : grammyAnalyser;
    const buf = kind === "friend" ? friendBins : grammyBins;
    if (an) {
      an.getByteFrequencyData(buf);
      bins = buf;
    }
    const levels = updateBarHeights(kind, close, elapsed, t, bins);
    const pad = w * 0.028;
    const inner = w - pad * 2;
    const slot = inner / BAR_N;
    const S = lookScale(w, h);
    const barW = Math.max(2.4, slot * 0.40) * Math.min(S, 1.25);
    const maxHalf = h * 0.14 * S;
    const minH = barW * 1.15;
    for (let i = 0; i < BAR_N; i++) {
      const cx = pad + (i + 0.5) * slot;
      const x = cx - barW / 2;
      const cy = fn(cx, t, w, h);
      const lit = litAmount(cx, pace, w);
      const intensity = Math.min(1, levels[i] * (0.22 + 0.4 * close) + lit * 0.88);
      const bh = minH + intensity * (maxHalf * 2 - minH);
      ctx.fillStyle = barFill(kind, intensity, 0.16 + lit * 0.1);
      capsule(ctx, x - barW * 0.75, cy, barW * 2.5, bh + barW * 2.4);
      ctx.fillStyle = barFill(kind, intensity, 0.32 + lit * 0.15);
      capsule(ctx, x - barW * 0.28, cy, barW * 1.56, bh + barW * 0.9);
      ctx.fillStyle = barFill(kind, intensity, 1);
      capsule(ctx, x, cy, barW, bh);
      if (intensity > 0.7) {
        const iw = Math.max(1.4, barW * 0.42);
        const ia = Math.min(0.92, (intensity - 0.7) / 0.3 * 0.9);
        ctx.fillStyle = kind === "friend"
          ? "rgba(255,255,255," + ia.toFixed(3) + ")"
          : "rgba(255,252,240," + ia.toFixed(3) + ")";
        capsule(ctx, cx - iw / 2, cy, iw, Math.max(iw, bh * 0.62));
      }
    }
  }

  function strokeLine(ctx, fn, t, w, h, color, glowColor, close, progress) {
    ctx.beginPath();
    const steps = Math.ceil(w / 3);
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * w;
      const y = fn(x, t, w, h);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const mul = thicknessMul(progress);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = glowColor;
    const S = lookScale(w, h);
    ctx.lineWidth = (8 + close * 14) * mul * S;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = (2.4 + close * 1.6) * mul * S;
    ctx.stroke();
  }

  function activeCrossingIndex(elapsed) {
    let best = -1;
    let bestD = CROSS_WINDOW;
    for (let i = 0; i < CROSS_AT.length; i++) {
      const d = Math.abs(elapsed - CROSS_AT[i]);
      if (d <= bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function drawCrossingAndFlash(ctx, t, w, h, now, elapsed) {
    return; // old hard-mode letter crossings removed
    const idx = activeCrossingIndex(elapsed);
    if (idx >= 0 && letters[idx] !== true && letters[idx] !== CODE[idx]) {
      const pace = currentPaceX(now, w);
      const fy = friendY(pace, t, w, h);
      const gy = grammyY(pace, t, w, h);
      const midY = (fy + gy) / 2;
      const pulse = 0.45 + 0.55 * Math.abs(Math.sin(now / 180));
      ctx.beginPath();
      ctx.arc(pace, midY, 16 + pulse * 10, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 244, 208, " + (0.45 + pulse * 0.35) + ")";
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pace, midY, 7, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(240, 195, 106, 0.7)";
      ctx.fill();
    }
    if (now < flashUntil) {
      const dur = 520;
      const u = Math.max(0, Math.min(1, 1 - (flashUntil - now) / dur));
      const r = Math.max(1, 12 + u * 48);
      ctx.beginPath();
      ctx.arc(flashX, flashY, r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 255, 255, " + (0.85 * (1 - u)) + ")";
      ctx.lineWidth = Math.max(0.5, 4 * (1 - u));
      ctx.stroke();
      if (flashLetter) {
        ctx.font = "700 " + Math.round(h * 0.08) + "px ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(255, 244, 208, " + (0.95 * (1 - u * 0.4)) + ")";
        ctx.fillText(flashLetter, flashX, flashY - 28 - u * 16);
      }
    }
  }

  function drawScope(t, cf, cg) {
    const { w, h } = resizeScope();
    const ctx = scope.getContext("2d");
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(232, 238, 246, 0.06)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    const now = performance.now();
    const elapsed = playStart ? playElapsed(now) : 0;
    const progress = playStart ? roundProgress(now) : 0;
    const pace = currentPaceX(now, w);

    const two = twoLine();
    // Bars show how clearly the voice on that line is coming through.
    const barBlue = two ? (voiceLine === "blue" ? Math.max(cf, 0) : cf * 0.25) : Math.max(cf, cg);
    const barGold = voiceLine === "gold" ? Math.max(cg, 0) : cg * 0.25;
    drawEq(ctx, friendY, t, w, h, barBlue, "friend", elapsed, pace);
    if (two) drawEq(ctx, grammyY, t, w, h, barGold, "grammy", elapsed, pace);

    const blueHot = two ? (voiceLine === "blue" ? 1 : 0.35) : 1;
    strokeLine(ctx, friendY, t, w, h, "#6ee7ff", "rgba(110, 231, 255, " + ((0.18 + cf * 0.35) * blueHot + 0.05) + ")", cf, progress);
    if (two) {
      const goldHot = voiceLine === "gold" ? 1 : 0.35;
      strokeLine(ctx, grammyY, t, w, h, "#f0c36a", "rgba(240, 195, 106, " + ((0.18 + cg * 0.35) * goldHot + 0.05) + ")", cg, progress);
    }

    drawCrossingAndFlash(ctx, t, w, h, now, elapsed);

    if (pointerDown) {
      const css = scope.getBoundingClientRect();
      const sx = ((pointerX - css.left) / css.width) * w;
      const sy = ((pointerY - css.top) / css.height) * h;
      const hot = Math.max(cf, cg);
      ctx.beginPath();
      ctx.arc(sx, sy, 16 + hot * 8, 0, Math.PI * 2);
      ctx.strokeStyle = cg >= cf && cg > 0.35 ? "rgba(240, 195, 106, 0.95)" : "rgba(110, 231, 255, 0.95)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function updateMeter(kind, close) {
    const pct = Math.round(close * 100);
    const m = meters[kind];
    m.fill.style.width = pct + "%";
    m.fill.classList.toggle("hot", close >= PERFECT);
    m.pct.textContent = pct + "%";
    m.el.setAttribute("aria-valuenow", String(pct));
  }

  function renderCodeStrip() {
    if (true) {
      codeStrip.hidden = true;
      return;
    }
    codeStrip.hidden = false;
    codeSlots.forEach((el, i) => {
      const v = letters[i];
      el.classList.remove("caught", "missed", "empty");
      if (v) {
        el.textContent = v;
        el.classList.add("caught");
      } else if (v === "") {
        el.textContent = "";
        el.classList.add("missed");
      } else {
        el.textContent = "";
        el.classList.add("empty");
      }
    });
  }

  function flashSlot(i) {
    const el = codeSlots[i];
    if (!el) return;
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  }

  function lineYForClientX(fn, clientX, now) {
    const rect = scope.getBoundingClientRect();
    const t = (now - startTime) / 1000;
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * scope.width;
    const y = fn(x, t, scope.width, scope.height);
    return rect.top + (y / Math.max(1, scope.height)) * rect.height;
  }

  function clientXForCanvasX(cx, rect, w) {
    return rect.left + (cx / Math.max(1, w)) * rect.width;
  }

  function updateCrossings(now, elapsed, sx, sy, t, w, h, progress, pointerOk) {
    return; // old hard-mode letter crossings removed
    if (level !== "hard" || inCountdown(now)) return;
    for (let i = 0; i < CROSS_AT.length; i++) {
      if (letters[i] == null && elapsed > CROSS_AT[i] + CROSS_WINDOW) {
        letters[i] = "";
        renderCodeStrip();
      }
    }
    const idx = activeCrossingIndex(elapsed);
    if (idx < 0 || letters[idx] != null) {
      holdTime = 0;
      return;
    }
    const pace = currentPaceX(now, w);
    const fy = friendY(pace, t, w, h);
    const gy = grammyY(pace, t, w, h);
    const midY = (fy + gy) / 2;
    const closeLines = Math.abs(fy - gy) < Math.max(28, h * 0.08);
    const tol = Math.max(36, h * 0.09) * thicknessMul(progress);
    const nearX = Math.abs(sx - pace) < Math.max(36, w * 0.10) * thicknessMul(Math.min(1, progress + 0.15));
    const nearY = Math.abs(sy - midY) < tol;
    if (pointerOk && closeLines && nearX && nearY) {
      holdTime += Math.max(0.008, Math.min(0.05, (now - lastTs) / 1000));
      if (holdTime >= HOLD_NEED) {
        letters[idx] = CODE[idx];
        flashLetter = CODE[idx];
        flashX = pace;
        flashY = midY;
        flashUntil = now + 520;
        holdTime = 0;
        renderCodeStrip();
        flashSlot(idx);
        if (navigator.vibrate) navigator.vibrate(18);
      }
    } else {
      holdTime = 0;
    }
  }

  function letterCount() {
    return letters.filter((v) => v && v.length === 1).length;
  }

  function speedBonus() {
    if (!lateN) return 0;
    return Math.round((lateSum / lateN) * 20);
  }

  function computePoints(friendScore, grammyScore, caught) {
    let pts = friendScore + grammyScore + speedBonus();
    if (false) {
      pts += letterCount() * LETTER_POINTS;
      if (letterCount() === 5) pts += 100;
      if (caught) pts += 50;
    }
    return pts;
  }

  function tick(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    const t = (now - startTime) / 1000;
    const elapsed = playElapsed(now);
    const progress = roundProgress(now);
    {
      const sz = resizeScope();
      scrollX += scrollSpeed(now) * dt * Math.min(window.devicePixelRatio || 1, 2) * 0.9 * lookScale(sz.w, sz.h);
    }

    const { w, h, rect } = resizeScope();
    const pace = currentPaceX(now, w);
    if (autoFollow) {
      pointerDown = true;
      const idx = level === "hard" ? activeCrossingIndex(elapsed) : -1;
      const catchCross = (autoFollow === "crossing" || autoFollow === "hard") && idx >= 0 && letters[idx] == null;
      pointerX = clientXForCanvasX(pace, rect, w);
      if (catchCross) {
        const fy = friendY(pace, t, w, h);
        const gy = grammyY(pace, t, w, h);
        const midY = (fy + gy) / 2;
        pointerY = rect.top + (midY / Math.max(1, h)) * rect.height;
      } else {
        let followFn = (autoFollow === "grammy" || autoFollow === "hard" || autoFollow === "crossing")
          ? grammyY
          : friendY;
        if (autoFollow === "voice") followFn = (twoLine() && voiceLine === "gold") ? grammyY : friendY;
        pointerY = lineYForClientX(followFn, pointerX, now);
      }
    }
    let df = 999;
    let dg = 999;
    let sx = 0;
    let sy = 0;
    if (pointerDown) {
      sx = ((pointerX - rect.left) / rect.width) * w;
      sy = ((pointerY - rect.top) / rect.height) * h;
      df = Math.abs(sy - friendY(sx, t, w, h));
      dg = Math.abs(sy - grammyY(sx, t, w, h));
    }
    const counting = inCountdown(now);
    const dprNow = Math.min(window.devicePixelRatio || 1, 2);
    const hit = HIT_CSS * dprNow;
    const moving = pointerDown && (now - lastMoveAt) <= STOP_MS;
    const onLine = pointerDown && df <= hit;
    tracing = DAILY && !counting && onLine && moving && !traceDone;
    const pClose = pointerDown && !counting ? paceCloseness(sx, pace, w, progress) : 0;
    const rawF = pointerDown && !counting ? closenessFromDist(df, h, progress) : 0;
    const rawG = pointerDown && !counting ? closenessFromDist(dg, h, progress) : 0;
    cFriend = combine(rawF, pClose);
    cGrammy = combine(rawG, pClose);

    // Two-line messages: when the lines touch, the voice jumps to the other line.
    if (twoLine() && !counting && forcedElapsed == null) {
      while (switchesDone < switchAt.length && elapsed >= switchAt[switchesDone]) {
        switchesDone += 1;
        voiceLine = voiceLine === "blue" ? "gold" : "blue";
        showSwitchPrompt(now);
        haptic();
      }
    }
    if (switchShownUntil && now > switchShownUntil) hideSwitchPrompt();
    const vClose = voiceCloseness(cFriend, cGrammy);

    if (!counting) {
      const friendDur = friendBuf ? friendBuf.duration : 4.4;
      const grammyDur = grammyBuf ? grammyBuf.duration : 5.0;
      if (elapsed >= FRIEND_AT && elapsed <= FRIEND_AT + friendDur) {
        friendSum += vClose;
        friendN += 1;
        if (DAILY && vClose >= PERFECT) perfectSeconds += dt;
      }
      if (elapsed >= whisperAt() && elapsed <= whisperAt() + grammyDur) {
        grammySum += vClose;
        grammyN += 1;
        if (vClose >= PERFECT) perfectSeconds += dt;
      }
      if (progress >= 0.8) {
        lateSum += Math.max(cFriend, cGrammy);
        lateN += 1;
      }
      updateCrossings(now, elapsed, sx, sy, t, w, h, progress, pointerDown);
    }

    lastTs = now;
    setGains(cFriend, cGrammy, elapsed);
    updateMeter("friend", cFriend);
    updateMeter("grammy", cGrammy);
    drawScope(t, cFriend, cGrammy);

    if (liveMessage) liveMessage.textContent = "";
    if (countdownEl) {
      countdownEl.hidden = true;
      countdownEl.textContent = "";
    }
    if (DAILY && !counting) {
      if (tracing) statusEl.textContent = "Grammy's voice";
      else if (!pointerDown) statusEl.textContent = "Follow the lit bars";
      else if (!onLine) statusEl.textContent = "Off the line: only static";
      else statusEl.textContent = "Keep moving along the line";
      hintEl.classList.toggle("hidden", pointerDown);
    } else if (counting) {
      statusEl.textContent = "Get ready";
      hintEl.classList.toggle("hidden", pointerDown);
    } else {
      const keyDur = grammyBuf ? grammyBuf.duration : 3.3;
      const keyPlaying = elapsed >= whisperAt() && elapsed <= whisperAt() + keyDur + 0.3;
      const switching = switchShownUntil && now <= switchShownUntil;
      if (switching) statusEl.textContent = "Switch! The voice moved to the " + voiceLine + " line";
      else if (keyPlaying) statusEl.textContent = DAILY ? "Grammy's voice" : "A faint key";
      else if (vClose > 0.35 && elapsed >= FRIEND_AT) statusEl.textContent = "Grammy's message";
      else if (pClose < 0.35 && pointerDown) statusEl.textContent = "Keep up with the bars";
      else if (vClose > 0.2) statusEl.textContent = "Tuning";
      else if (elapsed >= FRIEND_AT) statusEl.textContent = "Losing the signal";
      else statusEl.textContent = pointerDown ? "Hold the line" : "Follow the lit bars";
      hintEl.classList.toggle("hidden", pointerDown);
    }

    if (DAILY && friendBuf && voicePos() >= friendBuf.duration - 0.03) traceDone = true;
    if (DAILY) {
      if (traceDone && forcedElapsed == null) {
        finish();
        return;
      }
    } else if (now >= endAt && forcedElapsed == null) {
      finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  function finish() {
    running = false;
    cancelAnimationFrame(raf);
    autoFollow = null;
    fadeOutGameAudio(0.5);
    if (countdownEl) {
      countdownEl.hidden = true;
      countdownEl.textContent = "";
    }
    if (liveMessage) liveMessage.textContent = "";
    hideSwitchPrompt();
    const friendScore = Math.round((friendN ? friendSum / friendN : 0) * 100);
    const grammyScore = Math.round((grammyN ? grammySum / grammyN : 0) * 100);
    const caught = DAILY ? traceDone : perfectSeconds >= CATCH_SECONDS;
    lastFriend = friendScore;
    lastGrammy = grammyScore;
    lastCaught = caught;
    lastLetters = letters.slice();
    lastPoints = computePoints(friendScore, grammyScore, caught);
    lastBadge = "";
    if (window.DecipherQuest) {
      const saved = DecipherQuest.onRoundEnd({
        weekId: DecipherQuest.getCurrentWeek(),
        level: "normal",
        friendScore,
        grammyScore,
        points: lastPoints,
        caught,
        letters: letterCount(),
        badge: lastBadge
      });
      if (saved && saved.state && saved.state.badges && saved.state.badges.length) {
        if (!lastBadge) lastBadge = saved.state.badges[saved.state.badges.length - 1] || "";
      }
    }
    showEnd(friendScore, grammyScore, caught);
  }

  function abortRound() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    autoFollow = null;
    pointerDown = false;
    try { fadeOutGameAudio(0.2); } catch (_) {}
  }

  function showEnd(friendScore, grammyScore, caught, opts) {
    document.getElementById("end-friend").textContent = friendScore + "%";
    document.getElementById("end-grammy").textContent = grammyScore + "%";
    const endClue = document.getElementById("end-clue");
    const hardBox = document.getElementById("end-hard");
    const endCode = document.getElementById("end-code");
    const endPoints = document.getElementById("end-points");
    const endBadge = document.getElementById("end-badge");
    const displayLetters = (opts && opts.letters) || lastLetters;
    const nCaught = displayLetters.filter((v) => v && v.length === 1).length;
    const points = (opts && opts.points != null) ? opts.points : lastPoints;
    const badge = (opts && "badge" in opts) ? opts.badge : lastBadge;
    const isHard = false;

    if (endClue) {
      endClue.hidden = true;
      endClue.textContent = "";
    }
    if (caught) {
      document.getElementById("end-title").textContent =
        isHard && nCaught === 5 ? "You caught the whisper — and the code" : "You caught the whisper";
    } else if (isHard && nCaught === 5) {
      document.getElementById("end-title").textContent = "You spelled the code";
      endClue.hidden = true;
      endClue.textContent = "";
    } else if (isHard && nCaught > 0) {
      document.getElementById("end-title").textContent = "You pulled letters from the static";
      endClue.hidden = true;
      endClue.textContent = "";
    } else {
      document.getElementById("end-title").textContent =
        twoLine()
          ? "The whisper stayed in the static. Follow the voice when it switches and try again."
          : "The whisper stayed in the static. Stay on the blue line and try again.";
      endClue.hidden = true;
      endClue.textContent = "";
    }

    if (isHard) {
      hardBox.hidden = false;
      endCode.textContent = displayLetters.map((v) => (v ? v : "_")).join(" ");
    } else {
      hardBox.hidden = true;
    }
    if (endPoints) {
      endPoints.hidden = true;
      endPoints.textContent = "";
    }
    if (endBadge) {
      if (badge) {
        endBadge.hidden = false;
        endBadge.textContent = badge;
      } else {
        endBadge.hidden = true;
        endBadge.textContent = "";
      }
    }
    const more = document.getElementById("end-badges");
    if (more) {
      const badges = (window.DecipherQuest && DecipherQuest.loadState().badges) || [];
      if (badges.length) {
        more.hidden = false;
        more.textContent = badges.join(" · ");
      } else {
        more.hidden = true;
        more.textContent = "";
      }
    }
    const clueCount = document.getElementById("clue-count");
    if (clueCount) {
      clueCount.textContent = "Daily transmission";
    }
    toast.hidden = true;
    show(end);
  }

  function applyLevelLabels() {
    const hard = level === "hard";
    const f = DAILY ? "Grammy's voice" : (hard ? "Friend (sample)" : "The message");
    const g = DAILY ? "Today's transmission" : (hard ? "Grammy's clue" : "The faint key");
    const setTxt = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setTxt("label-friend", f);
    setTxt("label-grammy", g);
    setTxt("end-label-friend", f);
    setTxt("end-label-grammy", g);
    const mf = document.getElementById("meter-friend");
    const mg = document.getElementById("meter-grammy");
    if (mf) mf.setAttribute("aria-label", f);
    if (mg) mg.setAttribute("aria-label", g);
  }
  // Daily round plays one message: hide the second meter and score but keep their space,
  // so the play area is exactly the live size.
  if (DAILY) {
    const row = document.getElementById("meter-row-grammy");
    const col = document.getElementById("end-col-grammy");
    if (row) row.style.visibility = "hidden";
    if (col) col.style.visibility = "hidden";
  }

  let starting = false;   // fix-play-arrow: one start per tap, even if several tap events arrive
  async function begin() {
    if (starting) return;
    starting = true;
    try {
      await beginRound();
    } finally {
      starting = false;
    }
  }

  async function beginRound() {
    level = "normal";
    msgId = currentMsgId();
    applyLevelLabels();
    if (btnPlay) btnPlay.disabled = true;
    try {
      await ensureAudio();
    } catch (err) {
      if (btnPlay) btnPlay.disabled = false;
      alert("This phone could not start the sound. Try another browser, and keep the silent switch off.");
      return;
    }
    pointerDown = false;
    autoFollow = null;
    forcedElapsed = null;
    voiceLine = "blue";
    switchesDone = 0;
    switchCount = 0;
    hideSwitchPrompt();
    show(play);
    startGraph();
    planSwitches();
    running = true;
    statusEl.textContent = "Get ready";
    if (liveMessage) liveMessage.textContent = "";
    if (countdownEl) {
      countdownEl.hidden = true;
      countdownEl.textContent = "";
    }
    hintEl.classList.remove("hidden");
    updateMeter("friend", 0);
    updateMeter("grammy", 0);
    renderCodeStrip();
    drawScope(0, 0, 0);
    raf = requestAnimationFrame(tick);
    if (btnPlay) btnPlay.disabled = false;
  }

  function onPointer(e) {
    if (!running) return;
    if (e.pointerType === "mouse" && e.buttons === 0 && e.type !== "pointerdown") return;
    if (e.type === "pointerdown") {
      try { scope.setPointerCapture(e.pointerId); } catch (_) {}
      pointerDown = true;
      lastMoveX = e.clientX;
      lastMoveY = e.clientY;
      lastMoveAt = 0;
      if (navigator.vibrate) navigator.vibrate(8);
    } else if (pointerDown) {
      const md = Math.hypot(e.clientX - lastMoveX, e.clientY - lastMoveY);
      if (md >= MOVE_EPS) {
        lastMoveAt = performance.now();
        lastMoveX = e.clientX;
        lastMoveY = e.clientY;
      }
    }
    pointerX = e.clientX;
    pointerY = e.clientY;
    e.preventDefault();
  }

  function onPointerUp(e) {
    if (!running) return;
    pointerDown = false;
    e.preventDefault();
  }

  function onUnlockGesture() {
    try { unlockAudioSync(); } catch (_) {}
  }
  // fix-play-arrow: on iPhone (Safari / Telegram's WKWebView) a tap sometimes delivers
  // pointerdown, touchstart, pointerup and touchend but no click, so a button that only
  // starts on "click" does nothing. Start on the release of the tap as well, and let
  // startOnce() drop the duplicate when the click does arrive.
  const tapStarts = new WeakMap();
  const TAP_SLOP = 14;   // px the finger may drift and still count as a tap
  function startOnce() {
    try { unlockAudioSync(); } catch (_) {}
    if (starting) return;
    if (running && play && !play.hidden) return;   // a late click after the round began
    begin();
  }
  function onTapDown(e) {
    try { unlockAudioSync(); } catch (_) {}
    tapStarts.set(e.currentTarget, { x: e.clientX, y: e.clientY, id: e.pointerId });
  }
  function onTapUp(e) {
    try { unlockAudioSync(); } catch (_) {}
    const t = tapStarts.get(e.currentTarget);
    tapStarts.delete(e.currentTarget);
    if (!t) return;
    if (e.pointerType === "mouse") return;   // mouse and keyboard keep using click
    if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > TAP_SLOP) return;
    startOnce();
  }
  function onTapCancel(e) {
    tapStarts.delete(e.currentTarget);
  }
  function onStartPlay(e) {
    startOnce();
  }
  function onStartAgain(e) {
    startOnce();
  }

  function wireScope() {
    if (!scope) return;
    scope.addEventListener("pointerdown", onPointer, { passive: false });
    scope.addEventListener("pointermove", onPointer, { passive: false });
    scope.addEventListener("pointerup", onPointerUp, { passive: false });
    scope.addEventListener("pointercancel", onPointerUp, { passive: false });
    scope.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  function wireButtons() {
    ["pointerdown", "touchstart", "touchend", "click"].forEach((type) => {
      const opts = type === "touchstart" || type === "touchend" ? { passive: true } : false;
      if (btnPlay) btnPlay.addEventListener(type, type === "click" ? onStartPlay : onUnlockGesture, opts);
      if (againBtn) againBtn.addEventListener(type, type === "click" ? onStartAgain : onUnlockGesture, opts);
      if (btnSound) btnSound.addEventListener(type, type === "click" ? playBeep : onUnlockGesture, opts);
    });
    [btnPlay, againBtn].forEach((btn) => {
      if (!btn || !window.PointerEvent) return;
      btn.addEventListener("pointerdown", onTapDown);
      btn.addEventListener("pointerup", onTapUp);
      btn.addEventListener("pointercancel", onTapCancel);
    });
    const backQuest = document.getElementById("back-quest");
    const introBack = document.getElementById("intro-back");
    const stubBack = document.getElementById("stub-back");
    if (backQuest) backQuest.addEventListener("click", () => show(intro));
    if (introBack) introBack.addEventListener("click", () => show(intro));
    if (stubBack) stubBack.addEventListener("click", showHub);
  }

  function wireAudioLifecycle() {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") resumeAudio();
    });
    window.addEventListener("pageshow", resumeAudio);
    window.addEventListener("focus", resumeAudio);
    try {
      const session = getAudioSession();
      if (session && typeof session.addEventListener === "function") {
        session.addEventListener("typechange", () => {
          if (document.visibilityState === "visible") resumeAudio();
        });
      }
    } catch (_) {}
  }

  try { wireButtons(); } catch (_) {}
  try { wireScope(); } catch (_) {}
  try { wireAudioLifecycle(); } catch (_) {}
  try {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(startPreload);
    else startPreload();
  } catch (_) {}

  shareBtn.addEventListener("click", async () => {
    const url = location.origin + location.pathname;
    const text = lastCaught
      ? "I tuned in to Grammy and caught the whisper. Can you hear it?"
      : "Tune in to Grammy's transmission.";
    try {
      if (navigator.share) {
        await navigator.share({ title: "Decipher the Message", text, url });
        return;
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.hidden = false;
      toast.textContent = "Link copied";
    } catch (_) {
      toast.hidden = false;
      toast.textContent = url;
    }
  });

  (function animateStatic() {
    const c = staticCanvas;
    const ctx = c.getContext("2d");
    let last = 0;
    function resize() {
      const w = Math.max(1, Math.floor(window.innerWidth / 2));
      const h = Math.max(1, Math.floor(window.innerHeight / 2));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    }
    function frame(now) {
      if (now - last > 60) {
        resize();
        const { width, height } = c;
        const img = ctx.createImageData(width, height);
        const data = img.data;
        for (let i = 0; i < data.length; i += 4) {
          const v = Math.random() * 255;
          data[i] = data[i + 1] = data[i + 2] = v;
          data[i + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        last = now;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  })();

  window.__decipher = {
    state: () => ({
      tracing, pointerDown, voiceRunning,
      voicePos: voicePos(),
      voiceGain: friendGain ? friendGain.gain.value : null,
      noiseGain: noiseGain ? noiseGain.gain.value : null,
      status: statusEl ? statusEl.textContent : "",
      running,
    }),
    lineAtClientX: (x) => lineYForClientX(friendY, x, performance.now()),
    begin,
    finish,
    showEnd,
    showIntro: () => show(intro),
    showHub,
    abortRound,
    showStub,
    openWeek,
    speedBonus,
    holdLine: (which) => {
      autoFollow = which || "friend";
      pointerDown = true;
    },
    releaseHold: () => {
      autoFollow = null;
      pointerDown = false;
    },
    getAudioState: () => ({
      contextState: audioCtx ? audioCtx.state : "none",
      unlocked: audioUnlocked,
      sampleRate: audioCtx ? audioCtx.sampleRate : 0,
      hasMaster: !!masterGain,
      hasMediaDest: !!mediaDest,
      mediaOutPaused: mediaOut ? mediaOut.paused : null,
      mediaKickPaused: mediaKick ? mediaKick.paused : null,
      lastAudioError,
      friendBuf: friendBuf ? friendBuf.duration : 0,
      grammyBuf: grammyBuf ? grammyBuf.duration : 0,
      normalMsgBuf: normalMsgBuf ? normalMsgBuf.duration : 0,
      normalKeyBuf: normalKeyBuf ? normalKeyBuf.duration : 0,
      hardFriendBuf: hardFriendBuf ? hardFriendBuf.duration : 0,
      hardGrammyBuf: hardGrammyBuf ? hardGrammyBuf.duration : 0,
      level,
      whisperAt: whisperAt(),
      noiseGain: noiseGain ? noiseGain.gain.value : 0,
      masterGain: masterGain ? masterGain.gain.value : 0,
      endingAudio,
    }),
    getState: () => ({
      running,
      level,
      cFriend,
      cGrammy,
      perfectSeconds,
      lastFriend,
      lastGrammy,
      lastCaught,
      lastPoints,
      lastBadge,
      letters: letters.slice(),
      startTime,
      playStart,
      playDuration,
      inCountdown: forcedElapsed == null && performance.now() < playStart,
      elapsed: playElapsed(performance.now()),
      audio: (window.__decipher && window.__decipher.getAudioState) ? window.__decipher.getAudioState() : null,
    }),
    paceClientX: () => {
      const rect = scope.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      return clientXForCanvasX(currentPaceX(performance.now(), w), rect, w);
    },
    debug: () => ({
      msgId, cfg: cfg(), voiceLine, switchesDone, switchCount, switchAt: switchAt.slice(),
      switchVisible: !!(switchPrompt && !switchPrompt.hidden),
      status: statusEl.textContent,
      friendGain: friendGain ? friendGain.gain.value : null,
      keyGain: grammyGain ? grammyGain.gain.value : null,
      noiseGain: noiseGain ? noiseGain.gain.value : null,
      cFriend, cGrammy, scrollX,
    }),
    friendYForClientX: (x) => lineYForClientX(friendY, x, performance.now()),
    grammyYForClientX: (x) => lineYForClientX(grammyY, x, performance.now()),
  };

  function startPreview(kind) {
    show(play);
    startTime = performance.now();
    playDuration = 9.2;
    letters = [null, null, null, null, null];
    holdTime = 0;
    flashUntil = 0;
    if (kind === "countdown") {
      playStart = startTime + 3000;
      forcedElapsed = null;
      if (countdownEl) {
        countdownEl.hidden = true;
        countdownEl.textContent = "";
      }
      statusEl.textContent = "Get ready";
      renderCodeStrip();
    } else if (kind === "crossing") {
      letters = [null, null, null, null, null];
      forcedElapsed = 4.2;
      playStart = startTime - forcedElapsed * 1000;
      if (countdownEl) {
        countdownEl.hidden = true;
        countdownEl.textContent = "";
      }
      statusEl.textContent = "Hold the crossing";
      renderCodeStrip();
      const { w, h, rect } = resizeScope();
      const pace = currentPaceX(performance.now(), w);
      const fy = friendY(pace, forcedElapsed, w, h);
      const gy = grammyY(pace, forcedElapsed, w, h);
      flashX = pace;
      flashY = (fy + gy) / 2;
      flashLetter = "";
      flashUntil = performance.now() + 480;
      pointerDown = true;
      pointerX = clientXForCanvasX(pace, rect, w);
      pointerY = rect.top + (flashY / Math.max(1, h)) * rect.height;
      updateMeter("friend", 0.7);
      updateMeter("grammy", 0.7);
    } else {
      forcedElapsed = 3.2;
      playStart = startTime - forcedElapsed * 1000;
      if (countdownEl) {
        countdownEl.hidden = true;
        countdownEl.textContent = "";
      }
      if (liveMessage) liveMessage.textContent = "";
      statusEl.textContent = "Friend's message";
      updateMeter("friend", 0.74);
      updateMeter("grammy", 0.31);
      const { w, rect } = resizeScope();
      const pace = currentPaceX(performance.now(), w);
      pointerDown = true;
      pointerX = clientXForCanvasX(pace, rect, w);
      pointerY = lineYForClientX(friendY, pointerX, performance.now());
    }
    renderCodeStrip();
    const loop = (now) => {
      const dt = 0.016;
      scrollX += (kind === "countdown" ? SPEED_COUNTDOWN : 70) * dt * 1.2;
      const t = (now - startTime) / 1000;
      if (kind === "crossing") {
        drawScope(t, 0.7, 0.7);
      } else if (kind === "countdown") {
        if (countdownEl) {
          countdownEl.hidden = true;
          countdownEl.textContent = "";
        }
        drawScope(t, 0, 0);
      } else {
        drawScope(t, 0.74, 0.31);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  const params = new URLSearchParams(location.search);
  const preview = params.get("preview");
  if (preview === "play" || preview === "countdown" || preview === "crossing") {
    startPreview(preview);
  }
})();
