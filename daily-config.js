/* Daily Decipher message picker.
   daily.json names today's message audio. Change the "message" file there for a new day.
   The daily message plays on its own in the main voice slot, on the same moving
   blue line, with the same static and clarity rules. The weekly Message 1 and the
   faint key are not played in the daily round.
   Only audio file names live here. The words are never written on the page. */
(function () {
  "use strict";
  try {
    var x = new XMLHttpRequest();
    x.open("GET", "daily.json?t=" + Date.now(), false);  // cache-buster: always fetch the newest day
    x.send(null);
    if (x.status === 200 || x.status === 0) {
      var cfg = JSON.parse(x.responseText);
      var src = window.DecipherSource || {};
      if (cfg && cfg.message) src.normalMessage = cfg.message;
      src.daily = true;
      window.DecipherSource = src;
    }
  } catch (_) {}
})();
