/*
 * The two pickers of a search bar. Each keeps the native inputs as the form's own fields and the only source of
 * truth: the picker reads them, writes them, and shows one line in their place.
 */
(function () {
  "use strict";
  var ui = window.SiteUI;
  var D = ui.dates;
  var CHEVRON_LEFT = "m15 6-6 6 6 6";
  var CHEVRON_RIGHT = "m9 6 6 6-6 6";

  /** The shell both pickers share: a button showing the summary, a panel under it, closed by Escape or a click outside. */
  function popover(host, label, panelClass) {
    host.classList.add("picker--enhanced");
    var picker = ui.el("div", "picker");
    var trigger = ui.el("button", "picker__trigger");
    trigger.type = "button";
    trigger.setAttribute("aria-expanded", "false");
    var caption = ui.el("span", "search-bar__label", label);
    var value = ui.el("span", "picker__value");
    trigger.appendChild(caption);
    trigger.appendChild(value);
    var panel = ui.el("div", "picker__panel " + (panelClass || ""));
    panel.hidden = true;
    picker.appendChild(trigger);
    picker.appendChild(panel);
    host.appendChild(picker);
    host.classList.add("picker-host");
    function close() {
      panel.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    }
    function open() {
      panel.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      // Keep the panel on the screen: flip it to hang from the right edge when it would run off.
      panel.classList.remove("picker__panel--right");
      if (panel.getBoundingClientRect().right > window.innerWidth - 8) panel.classList.add("picker__panel--right");
    }
    trigger.addEventListener("click", function () {
      if (panel.hidden) open();
      else close();
    });
    document.addEventListener("click", function (e) {
      if (!picker.contains(e.target)) close();
    });
    picker.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        close();
        trigger.focus();
      }
    });
    return { trigger: trigger, value: value, panel: panel, open: open, close: close };
  }

  ui.register("date-range", function (host) {
    var from = host.querySelector('[data-role="from"]');
    var to = host.querySelector('[data-role="to"]');
    if (!from || !to) return;
    var unit = host.getAttribute("data-unit") || "night";
    var today = ui.today() || D.iso(new Date());
    var min = from.min || today;
    var max = to.max || D.add(today, 365);
    var pop = popover(host, host.getAttribute("data-label") || "Dates");
    var cursor = (from.value || min).slice(0, 7);
    var picking = null; // the first day of a range being chosen

    function summary() {
      if (from.value && to.value) {
        var n = D.between(from.value, to.value);
        pop.value.textContent = D.short(from.value) + " → " + D.short(to.value) + " · " + n + " " + unit + (n === 1 ? "" : "s");
        pop.value.classList.remove("picker__value--empty");
      } else {
        pop.value.textContent = "Add dates";
        pop.value.classList.add("picker__value--empty");
      }
    }

    function month(ym) {
      var first = D.parse(ym + "-01");
      var wrap = ui.el("div", "cal__month");
      var head = ui.el("div", "cal__head");
      head.appendChild(ui.el("span", "cal__title", D.MONTHS[first.getUTCMonth()] + " " + first.getUTCFullYear()));
      wrap.appendChild(head);
      var grid = ui.el("div", "cal__grid");
      ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].forEach(function (d) {
        grid.appendChild(ui.el("span", "cal__dow", d));
      });
      var lead = (first.getUTCDay() + 6) % 7;
      for (var i = 0; i < lead; i++) grid.appendChild(ui.el("span"));
      var days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      for (var d = 1; d <= days; d++) {
        var iso = ym + "-" + (d < 10 ? "0" : "") + d;
        var day = ui.el("button", "cal__day", String(d));
        day.type = "button";
        day.setAttribute("data-date", iso);
        day.setAttribute("aria-label", D.short(iso));
        if (iso < min || iso > max) day.disabled = true;
        if (iso === today) day.classList.add("is-today");
        var start = picking || from.value;
        var end = picking ? "" : to.value;
        if (iso === start) day.classList.add("is-start");
        if (end && iso === end) day.classList.add("is-end");
        if (start && end && iso > start && iso < end) day.classList.add("is-between");
        grid.appendChild(day);
      }
      wrap.appendChild(grid);
      return { wrap: wrap, head: head };
    }

    function shift(ym, by) {
      var d = D.parse(ym + "-01");
      d.setUTCMonth(d.getUTCMonth() + by);
      return D.iso(d).slice(0, 7);
    }

    function draw() {
      pop.panel.textContent = "";
      var cal = ui.el("div", "cal");
      var a = month(cursor);
      var b = month(shift(cursor, 1));
      var prev = ui.el("button", "icon-btn");
      prev.type = "button";
      prev.setAttribute("aria-label", "Earlier months");
      prev.appendChild(ui.icon(CHEVRON_LEFT));
      prev.disabled = cursor <= min.slice(0, 7);
      prev.addEventListener("click", function () {
        cursor = shift(cursor, -1);
        draw();
      });
      var next = ui.el("button", "icon-btn");
      next.type = "button";
      next.setAttribute("aria-label", "Later months");
      next.appendChild(ui.icon(CHEVRON_RIGHT));
      next.disabled = shift(cursor, 1) >= max.slice(0, 7);
      next.addEventListener("click", function () {
        cursor = shift(cursor, 1);
        draw();
      });
      a.head.insertBefore(prev, a.head.firstChild);
      b.head.appendChild(next);
      cal.appendChild(a.wrap);
      cal.appendChild(b.wrap);
      pop.panel.appendChild(cal);
      var foot = ui.el("div", "picker__foot");
      foot.appendChild(ui.el("span", "", picking ? "Now choose the last day" : from.value && to.value ? pop.value.textContent : "Choose the first day"));
      var clear = ui.el("button", "btn btn--link", "Clear dates");
      clear.type = "button";
      clear.addEventListener("click", function () {
        picking = null;
        from.value = "";
        to.value = "";
        ui.changed(to);
        summary();
        draw();
      });
      foot.appendChild(clear);
      pop.panel.appendChild(foot);
    }

    pop.panel.addEventListener("click", function (e) {
      var day = e.target.closest ? e.target.closest(".cal__day") : null;
      if (!day || day.disabled) return;
      var iso = day.getAttribute("data-date");
      if (!picking || iso <= picking) {
        picking = iso;
        draw();
        return;
      }
      from.value = picking;
      to.value = iso;
      picking = null;
      ui.changed(to);
      summary();
      draw();
      pop.close();
      pop.trigger.focus();
    });
    pop.trigger.addEventListener("click", function () {
      if (!pop.panel.hidden) draw();
    });
    summary();
  });

  ui.register("counters", function (host) {
    var inputs = Array.prototype.slice.call(host.querySelectorAll('input[type="number"]'));
    if (inputs.length === 0) return;
    var pop = popover(host, host.getAttribute("data-label") || "Guests");

    function summary() {
      var parts = [];
      inputs.forEach(function (input) {
        var n = Number(input.value) || 0;
        if (n > 0) parts.push(n + " " + (n === 1 ? input.getAttribute("data-one") : input.getAttribute("data-many")));
      });
      pop.value.textContent = parts.join(" · ") || "Add guests";
    }

    inputs.forEach(function (input) {
      var row = ui.el("div", "counter");
      var label = input.closest("label").querySelector(".search-bar__label");
      row.appendChild(ui.el("span", "counter__label", label ? label.textContent.trim() : input.name));
      var control = ui.el("span", "counter__control");
      var shown = ui.el("span", "counter__input", input.value);
      shown.setAttribute("aria-live", "polite");
      function step(by, glyph, name) {
        var b = ui.el("button", "counter__btn");
        b.type = "button";
        b.setAttribute("aria-label", name + " " + (label ? label.textContent.trim().toLowerCase() : ""));
        b.appendChild(ui.icon(glyph));
        b.addEventListener("click", function () {
          var n = Math.max(Number(input.min) || 0, Math.min(Number(input.max) || 99, (Number(input.value) || 0) + by));
          input.value = String(n);
          sync();
          ui.changed(input);
        });
        return b;
      }
      var less = step(-1, "M5 12h14", "Fewer");
      var more = step(1, "M12 5v14M5 12h14", "More");
      function sync() {
        var n = Number(input.value) || 0;
        shown.textContent = String(n);
        less.disabled = n <= (Number(input.min) || 0);
        more.disabled = n >= (Number(input.max) || 99);
        summary();
      }
      control.appendChild(less);
      control.appendChild(shown);
      control.appendChild(more);
      row.appendChild(control);
      pop.panel.appendChild(row);
      sync();
    });
    summary();
  });

  /* A single number with − and + beside it (the `counter` component). */
  ui.register("counter", function (host) {
    var input = host.querySelector("input");
    var control = host.querySelector(".counter__control");
    if (!input || !control) return;
    function step(by, glyph, name) {
      var b = ui.el("button", "counter__btn");
      b.type = "button";
      b.setAttribute("aria-label", name);
      b.appendChild(ui.icon(glyph));
      b.addEventListener("click", function () {
        input.value = String(Math.max(Number(input.min) || 0, Math.min(Number(input.max) || 99, (Number(input.value) || 0) + by)));
        sync();
        ui.changed(input);
      });
      return b;
    }
    var less = step(-1, "M5 12h14", "Fewer");
    var more = step(1, "M12 5v14M5 12h14", "More");
    function sync() {
      var n = Number(input.value) || 0;
      less.disabled = n <= (Number(input.min) || 0);
      more.disabled = n >= (Number(input.max) || 99);
    }
    control.insertBefore(less, input);
    control.appendChild(more);
    input.addEventListener("change", sync);
    sync();
  });
})();
