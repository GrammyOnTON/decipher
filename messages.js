/* Per-message configuration for "Decipher the Message".
   One game, no Normal/Hard choice. Each message sets:
     speedStart / speedEnd : scroll speed at the start / end of the round (ramps up inside the round)
     erratic               : 0..1, how much extra layered, time-varying movement the lines have
     twoLine               : false = blue line only (messages 1-5); true = gold line joins (messages 6-8)
     switches              : how many times the lines touch and the voice jumps (two-line messages)
   Speeds are in the same units as before (scroll px per second, scaled by device pixel ratio).
   The end speeds dip slightly from message 5 to 8 on purpose: the lines get more erratic, so the
   same scroll speed makes the line move up and down faster. What matters is how fast the line
   moves under the finger (see DESIGN notes). */
(function () {
  "use strict";
  var MESSAGES = {
    1: { speedStart: 20, speedEnd: 76, erratic: 0.00, twoLine: false, switches: 0 },
    2: { speedStart: 22, speedEnd: 80, erratic: 0.14, twoLine: false, switches: 0 },
    3: { speedStart: 24, speedEnd: 84, erratic: 0.28, twoLine: false, switches: 0 },
    4: { speedStart: 26, speedEnd: 86, erratic: 0.42, twoLine: false, switches: 0 },
    5: { speedStart: 28, speedEnd: 84, erratic: 0.56, twoLine: false, switches: 0 },
    6: { speedStart: 30, speedEnd: 80, erratic: 0.70, twoLine: true,  switches: 4 },
    7: { speedStart: 32, speedEnd: 76, erratic: 0.85, twoLine: true,  switches: 5 },
    8: { speedStart: 34, speedEnd: 72, erratic: 1.00, twoLine: true,  switches: 6 }
  };
  window.DecipherMessages = {
    all: MESSAGES,
    get: function (id) { return MESSAGES[id] || MESSAGES[1]; }
  };
})();

