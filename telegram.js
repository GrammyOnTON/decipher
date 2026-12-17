/* Telegram Mini App glue for "Decipher the Message".
   Works inside Telegram (window.Telegram.WebApp) and does nothing special in a normal browser. */
(function () {
  "use strict";
  var tg = window.Telegram && window.Telegram.WebApp;
  var inTelegram = !!(tg && tg.platform && tg.platform !== "unknown");
  var screens = ["screen-hub", "screen-intro", "screen-play", "screen-stub", "screen-end"];

  function activeScreen() {
    for (var i = 0; i < screens.length; i++) {
      var el = document.getElementById(screens[i]);
      if (el && !el.hidden) return screens[i];
    }
    return "screen-hub";
  }

  function applyTheme() {
    if (!inTelegram) return;
    var p = tg.themeParams || {};
    var root = document.documentElement;
    var set = function (k, v) { if (v) root.style.setProperty(k, v); };
    set("--bg", p.bg_color);
    set("--text", p.text_color);
    set("--muted", p.hint_color);
    set("--accent-btn", p.button_color);
    set("--accent-btn-text", p.button_text_color);
    document.body.classList.toggle("tg-light", tg.colorScheme === "light");
    try { if (p.bg_color) tg.setHeaderColor(p.bg_color); } catch (_) {}
    try { if (p.bg_color && tg.setBackgroundColor) tg.setBackgroundColor(p.bg_color); } catch (_) {}
  }

  function goHub() {
    var d = window.__decipher;
    if (activeScreen() === "screen-play" && d && d.abortRound) d.abortRound();
    if (d && d.showHub) d.showHub();
    updateBack();
  }

  function updateBack() {
    if (!inTelegram || !tg.BackButton) return;
    try {
      if (activeScreen() === "screen-hub") tg.BackButton.hide();
      else tg.BackButton.show();
    } catch (_) {}
  }

  function telegramName() {
    try {
      var u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
      return u && u.first_name ? String(u.first_name).trim() : "";
    } catch (_) { return ""; }
  }

  function showName(name) {
    var greet = document.getElementById("tg-greeting");
    if (greet && name) {
      greet.textContent = "Welcome, " + name + ". Grammy can hear you.";
      greet.hidden = false;
    }
    var Q = window.DecipherQuest;
    if (!Q || !name) return;
    try {
      var st = Q.loadState();
      if (!st.nickname) {
        var clean = name.replace(/[^A-Za-z0-9 \-']/g, "").replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "").slice(0, 16).trim();
        if (clean.length >= 1 && clean.length < 3) clean = (clean + " TG").slice(0, 16);
        if (clean && !Q.setNickname(clean)) Q.render();
      }
    } catch (_) {}
  }

  function unlockOnGesture() {
    // iOS: audio must start inside a user gesture. Resume any audio context on first touches.
    try {
      document.querySelectorAll("audio").forEach(function (a) {
        if (a.id === "media-kick" && a.paused) { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); }
      });
    } catch (_) {}
  }

  function touchFallback() {
    // Older Android WebViews without Pointer Events: translate touches into pointer-like handling.
    if (window.PointerEvent) return;
    var scope = document.getElementById("scope");
    if (!scope) return;
    var send = function (type, t) {
      var ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: t.clientX, clientY: t.clientY, buttons: 1 });
      scope.dispatchEvent(ev);
    };
    scope.addEventListener("touchstart", function (e) { if (e.touches[0]) send("pointerdown", e.touches[0]); e.preventDefault(); }, { passive: false });
    scope.addEventListener("touchmove", function (e) { if (e.touches[0]) send("pointermove", e.touches[0]); e.preventDefault(); }, { passive: false });
    scope.addEventListener("touchend", function (e) { send("pointerup", (e.changedTouches && e.changedTouches[0]) || { clientX: 0, clientY: 0 }); }, { passive: false });
    scope.addEventListener("touchcancel", function () { send("pointercancel", { clientX: 0, clientY: 0 }); }, { passive: false });
  }

  function init() {
    document.documentElement.classList.add(inTelegram ? "in-telegram" : "in-browser");
    if (inTelegram) {
      try { tg.ready(); } catch (_) {}
      try { tg.expand(); } catch (_) {}
      try { if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); } catch (_) {}
      applyTheme();
      try { tg.onEvent("themeChanged", applyTheme); } catch (_) {}
      if (tg.BackButton) {
        try { tg.BackButton.onClick(goHub); } catch (_) {}
      }
      var mo = new MutationObserver(updateBack);
      screens.forEach(function (id) {
        var el = document.getElementById(id);
        if (el) mo.observe(el, { attributes: true, attributeFilter: ["hidden", "class"] });
      });
      updateBack();
      showName(telegramName());
    }
    ["touchstart", "pointerdown"].forEach(function (t) {
      document.addEventListener(t, unlockOnGesture, { passive: true, capture: true });
    });
    touchFallback();
    // Stop the long-press callout / text selection on the scope on iOS.
    var scope = document.getElementById("scope");
    if (scope) {
      scope.addEventListener("touchstart", function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
      scope.addEventListener("touchmove", function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
