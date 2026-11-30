/*
 * Thistlecombe Tables' own script, beside the kit's: progressive enhancement only. A held table counts down the
 * minutes it is still held (`data-countdown`, an ISO instant of the wall clock, which is what a hold lapses on);
 * with scripts off the page says the time it lapses instead.
 */
(function () {
  "use strict";
  function countdown(el) {
    var end = Date.parse(el.getAttribute("data-countdown") || "");
    var out = el.querySelector("[data-countdown-left]");
    if (!out || isNaN(end)) return;
    var timer = null;
    function tick() {
      var left = Math.max(0, Math.round((end - Date.now()) / 1000));
      var m = Math.floor(left / 60);
      var s = left % 60;
      out.textContent = left > 0 ? m + ":" + (s < 10 ? "0" : "") + s + " left to book it" : "The hold has lapsed: hold the table again if it is still free.";
      if (left <= 0) {
        el.classList.add("is-lapsed");
        if (timer) clearInterval(timer);
      }
    }
    tick();
    timer = setInterval(tick, 1000);
  }
  function start() {
    var holds = document.querySelectorAll("[data-countdown]");
    for (var i = 0; i < holds.length; i++) countdown(holds[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
