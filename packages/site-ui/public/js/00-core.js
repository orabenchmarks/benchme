/*
 * The kit's scripts, in parts joined in name order into /assets/kit/kit.js. Progressive enhancement only: every
 * page works with none of this, and each part dresses markup that already does its job (a form, a link, a
 * <details>). A part registers itself by the `data-ui` name of the element it enhances; a site adds its own the
 * same way (`SiteUI.register`).
 *
 * "Today" is the page's (`<body data-today>`, the scenario's clock), never the browser's.
 */
(function () {
  "use strict";
  var inits = {};
  var done = new WeakSet();
  var ui = {
    register: function (name, init) {
      inits[name] = init;
    },
    /** Enhances every `[data-ui]` under `root` once: called on load, and again for markup swapped in later. */
    init: function (root) {
      var nodes = (root || document).querySelectorAll("[data-ui]");
      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        var init = inits[node.getAttribute("data-ui")];
        if (!init || done.has(node)) continue;
        done.add(node);
        try {
          init(node);
        } catch (err) {
          if (window.console) console.warn("site-ui: " + node.getAttribute("data-ui") + " did not start: " + err);
        }
      }
    },
    today: function () {
      return document.body.getAttribute("data-today") || "";
    },
    el: function (tag, cls, text) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    },
    icon: function (path, cls) {
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("class", cls || "icon icon--sm");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.8");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("aria-hidden", "true");
      var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", path);
      svg.appendChild(p);
      return svg;
    },
    /** Tells whoever listens that a control's value changed: forms that submit themselves, summaries that follow. */
    changed: function (input) {
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    },
  };
  window.SiteUI = ui;

  /* Dates as the calendar days they are: "2027-03-08", worked in UTC so no time zone moves one. */
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  ui.dates = {
    MONTHS: MONTHS,
    parse: function (iso) {
      return /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? new Date(iso + "T00:00:00Z") : null;
    },
    iso: function (d) {
      return d.toISOString().slice(0, 10);
    },
    add: function (iso, days) {
      var d = ui.dates.parse(iso);
      d.setUTCDate(d.getUTCDate() + days);
      return ui.dates.iso(d);
    },
    between: function (a, b) {
      return Math.round((ui.dates.parse(b) - ui.dates.parse(a)) / 86400000);
    },
    short: function (iso) {
      var d = ui.dates.parse(iso);
      return d ? DAYS[d.getUTCDay()] + " " + d.getUTCDate() + " " + MONTHS[d.getUTCMonth()].slice(0, 3) : "";
    },
  };

  /* A <details> used as a menu closes when something else is clicked, and on Escape. */
  document.addEventListener("click", function (e) {
    var open = document.querySelectorAll("details.account-menu[open], details.mobile-menu[open]");
    for (var i = 0; i < open.length; i++) if (!open[i].contains(e.target)) open[i].removeAttribute("open");
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var open = document.querySelectorAll("details.account-menu[open], details.mobile-menu[open]");
    for (var i = 0; i < open.length; i++) open[i].removeAttribute("open");
  });

  // Not now: the parts that follow this one in the bundle have not registered yet. A deferred script runs before
  // DOMContentLoaded, so that is when everything is known; a page already complete (the bundle injected late) starts at once.
  if (document.readyState === "complete") setTimeout(function () { ui.init(document); }, 0);
  else document.addEventListener("DOMContentLoaded", function () { ui.init(document); });
})();
