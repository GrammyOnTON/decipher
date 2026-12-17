/* Decipher source configuration.
   Picks which audio the static hides and which answer (key) unlocks the next message.
   Default: the built-in Grammy week-1 files and hashed keys (unchanged behaviour).

   Future hook (NOT built yet): a personal voice message could be passed in as
     ?msg=<https audio url>&key=<https audio url>&answer=<sha256 hex of the normalised key>
   or inside Telegram's startapp payload (tgWebAppStartParam / initDataUnsafe.start_param),
   e.g. startapp=m_<id> which a later resolver would turn into those URLs.
   Only https URLs are accepted; anything else falls back to the built-in files. */
(function () {
  "use strict";
  var DEFAULTS = {
    id: "grammy-week1",
    normalMessage: "audio/grammy-message.mp3",
    normalKey: "audio/grammy-key.mp3",
    hardMessage: "audio/friend-sample.mp3",
    hardKey: "audio/grammy-clue.mp3",
    answerHash: null,   // null = use the built-in per-week hashes in quest.js
    custom: false
  };

  function safeUrl(v) {
    if (!v) return null;
    try {
      var u = new URL(v, location.href);
      if (u.protocol === "https:" || u.origin === location.origin) return u.href;
    } catch (_) {}
    return null;
  }

  function readParams() {
    var p = new URLSearchParams(location.search);
    var sp = p.get("tgWebAppStartParam");
    try {
      var tg = window.Telegram && window.Telegram.WebApp;
      if (!sp && tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) sp = tg.initDataUnsafe.start_param;
    } catch (_) {}
    return { p: p, startParam: sp || null };
  }

  function resolve() {
    var cfg = Object.assign({}, DEFAULTS);
    var r = readParams();
    cfg.startParam = r.startParam;
    var msg = safeUrl(r.p.get("msg"));
    var key = safeUrl(r.p.get("key"));
    var ans = r.p.get("answer");
    if (msg) { cfg.normalMessage = msg; cfg.hardMessage = msg; cfg.custom = true; }
    if (key) { cfg.normalKey = key; cfg.hardKey = key; cfg.custom = true; }
    if (ans && /^[a-f0-9]{64}$/i.test(ans)) { cfg.answerHash = ans.toLowerCase(); cfg.custom = true; }
    // startParam is recorded for a future resolver (e.g. "m_<id>"); built-in source stays the default.
    return cfg;
  }

  window.DecipherSource = resolve();
})();

