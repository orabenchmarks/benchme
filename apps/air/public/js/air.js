/*
 * Tallowmere Air's own scripts: the booking widget's calendar and trip-type switch, and the seat map. Progressive
 * enhancement only, as the kit's are: each dresses a form that already posts with scripts off, and registers with
 * the kit by its `data-ui` name. This file is loaded before the kit's bundle, so it waits for the page to be parsed:
 * by then `SiteUI` is there, and the kit starts every registered part right after.
 */
(function () {
  "use strict";

  function start() {
    var ui = window.SiteUI;
    if (!ui) return;
    var D = ui.dates;

    /* ---------- the booking widget: one-way greys the return date and stops it being sent */
    ui.register("tm-search", function (form) {
      var back = form.querySelector('input[name="return"]');
      function sync() {
        var chosen = form.querySelector('input[name="trip"]:checked');
        var oneway = !!chosen && chosen.value === "oneway";
        form.classList.toggle("is-oneway", oneway);
        if (back) back.disabled = oneway;
        form.dispatchEvent(new CustomEvent("tm:trip", { detail: { oneway: oneway } }));
      }
      form.addEventListener("change", function (e) {
        if (e.target && e.target.name === "trip") sync();
      });
      // Leaving from and going to the same place is never a search: choosing one takes it off the other.
      var from = form.querySelector('select[name="from"]');
      var to = form.querySelector('select[name="to"]');
      function apart(changed, other) {
        if (changed && other && changed.value && changed.value === other.value) other.value = "";
      }
      if (from && to) {
        from.addEventListener("change", function () { apart(from, to); });
        to.addEventListener("change", function () { apart(to, from); });
      }
      sync();
    });

    /* ---------- the dates: one calendar over the two date inputs, a single day for a one-way trip */
    ui.register("tm-dates", function (host) {
      var depart = host.querySelector('[data-role="depart"]');
      var back = host.querySelector('[data-role="return"]');
      var form = host.closest("form");
      if (!depart || !back || !form) return;
      var today = ui.today() || D.iso(new Date());
      var min = depart.min || today;
      var max = depart.max || D.add(today, 365);
      var cursor = (depart.value || min).slice(0, 7);
      var picking = null;

      host.classList.add("picker-host", "picker--enhanced");
      var picker = ui.el("div", "picker");
      var trigger = ui.el("button", "picker__trigger");
      trigger.type = "button";
      trigger.setAttribute("aria-expanded", "false");
      var caption = ui.el("span", "search-bar__label", "Dates");
      var value = ui.el("span", "picker__value");
      trigger.appendChild(caption);
      trigger.appendChild(value);
      var panel = ui.el("div", "picker__panel");
      panel.hidden = true;
      picker.appendChild(trigger);
      picker.appendChild(panel);
      host.appendChild(picker);

      function oneway() {
        var chosen = form.querySelector('input[name="trip"]:checked');
        return !!chosen && chosen.value === "oneway";
      }
      function summary() {
        caption.textContent = oneway() ? "Depart" : "Depart and return";
        if (depart.value && !oneway() && back.value) value.textContent = D.short(depart.value) + " → " + D.short(back.value);
        else if (depart.value) value.textContent = D.short(depart.value) + (oneway() ? "" : " → Add return");
        else value.textContent = "Add dates";
        value.classList.toggle("picker__value--empty", !depart.value);
      }
      function close() {
        panel.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
      }
      function open() {
        panel.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
        panel.classList.remove("picker__panel--right");
        draw();
        if (panel.getBoundingClientRect().right > window.innerWidth - 8) panel.classList.add("picker__panel--right");
      }
      function shift(ym, by) {
        var d = D.parse(ym + "-01");
        d.setUTCMonth(d.getUTCMonth() + by);
        return D.iso(d).slice(0, 7);
      }
      function month(ym) {
        var first = D.parse(ym + "-01");
        var wrap = ui.el("div", "cal__month");
        var head = ui.el("div", "cal__head");
        head.appendChild(ui.el("span", "cal__title", D.MONTHS[first.getUTCMonth()] + " " + first.getUTCFullYear()));
        wrap.appendChild(head);
        var grid = ui.el("div", "cal__grid");
        ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].forEach(function (d) { grid.appendChild(ui.el("span", "cal__dow", d)); });
        var lead = (first.getUTCDay() + 6) % 7;
        for (var i = 0; i < lead; i++) grid.appendChild(ui.el("span"));
        var days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
        var start = picking || depart.value;
        var end = picking || oneway() ? "" : back.value;
        for (var d = 1; d <= days; d++) {
          var iso = ym + "-" + (d < 10 ? "0" : "") + d;
          var day = ui.el("button", "cal__day", String(d));
          day.type = "button";
          day.setAttribute("data-date", iso);
          day.setAttribute("aria-label", D.short(iso));
          if (iso < min || iso > max) day.disabled = true;
          if (iso === today) day.classList.add("is-today");
          if (iso === start) day.classList.add("is-start");
          if (end && iso === end) day.classList.add("is-end");
          if (start && end && iso > start && iso < end) day.classList.add("is-between");
          grid.appendChild(day);
        }
        wrap.appendChild(grid);
        return { wrap: wrap, head: head };
      }
      function nav(label, path, disabled, by) {
        var b = ui.el("button", "icon-btn");
        b.type = "button";
        b.setAttribute("aria-label", label);
        b.appendChild(ui.icon(path));
        b.disabled = disabled;
        b.addEventListener("click", function (e) {
          e.stopPropagation();
          cursor = shift(cursor, by);
          draw();
        });
        return b;
      }
      function draw() {
        panel.textContent = "";
        panel.appendChild(ui.el("p", "tm-dates__hint", oneway() ? "Choose the day you fly." : picking ? "Now choose the day you come back." : "Choose the day you fly out, then the day you come back."));
        var cal = ui.el("div", "cal");
        var a = month(cursor);
        var b = month(shift(cursor, 1));
        a.head.insertBefore(nav("Earlier months", "m15 6-6 6 6 6", cursor <= min.slice(0, 7), -1), a.head.firstChild);
        b.head.appendChild(nav("Later months", "m9 6 6 6-6 6", shift(cursor, 1) >= max.slice(0, 7), 1));
        cal.appendChild(a.wrap);
        cal.appendChild(b.wrap);
        panel.appendChild(cal);
      }
      panel.addEventListener("click", function (e) {
        var day = e.target.closest ? e.target.closest(".cal__day") : null;
        if (!day || day.disabled) return;
        var iso = day.getAttribute("data-date");
        if (oneway()) {
          depart.value = iso;
          back.value = "";
        } else if (!picking || iso < picking) {
          picking = iso;
          depart.value = iso;
          if (back.value && back.value < iso) back.value = "";
          summary();
          draw();
          return;
        } else {
          depart.value = picking;
          back.value = iso;
        }
        picking = null;
        ui.changed(depart);
        summary();
        close();
        trigger.focus();
      });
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
      form.addEventListener("tm:trip", function () {
        picking = null;
        summary();
        if (!panel.hidden) draw();
      });
      // A search with no day to fly is stopped here, where the native field (now hidden) cannot say so itself.
      form.addEventListener("submit", function (e) {
        if (depart.value) return;
        e.preventDefault();
        open();
      });
      depart.required = false;
      summary();
    });
  }

  /* ---------- the seat map: a seat chosen without leaving the page, the server's answer swapped in */
  function startSeats() {
    var ui = window.SiteUI;
    if (!ui) return;
    ui.register("tm-seatmap", function (host) {
      var busy = false;
      host.addEventListener("click", function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('button[name="pick"]') : null;
        if (!btn || !btn.form || !host.contains(btn) || !window.fetch || !window.DOMParser) return;
        e.preventDefault();
        if (busy) return;
        busy = true;
        var params = new URLSearchParams();
        new FormData(btn.form).forEach(function (v, k) {
          if (typeof v === "string") params.append(k, v);
        });
        params.set("pick", btn.value);
        var url = btn.form.getAttribute("action") + "?" + params.toString();
        btn.classList.add("is-pending");
        host.setAttribute("aria-busy", "true");
        fetch(url, { credentials: "same-origin", headers: { accept: "text/html" } })
          .then(function (res) {
            return res.text().then(function (html) {
              return { url: res.url, html: html };
            });
          })
          .then(function (r) {
            var next = new DOMParser().parseFromString(r.html, "text/html");
            var swapped = 0;
            ["seats", "summary"].forEach(function (name) {
              var mine = document.querySelector('[data-live-region="' + name + '"]');
              var fresh = next.querySelector('[data-live-region="' + name + '"]');
              if (mine && fresh) {
                mine.innerHTML = fresh.innerHTML;
                ui.init(mine);
                swapped++;
              }
            });
            // The forms and links outside the map carry the booking so far: take the fresh ones.
            ["form.tm-step-actions", ".stepper"].forEach(function (sel) {
              var mine = document.querySelector(sel);
              var fresh = next.querySelector(sel);
              if (mine && fresh) mine.innerHTML = fresh.innerHTML;
            });
            busy = false;
            host.removeAttribute("aria-busy");
            if (!swapped) {
              window.location.assign(url);
              return;
            }
            // The page's own address, without the seat just asked for: a reload asks for nothing again.
            window.history.replaceState(null, "", r.url.replace(/([?&])pick=[^&]*(&|$)/, function (_m, a, b) { return b ? a : ""; }));
            var note = host.querySelector(".notice--error");
            if (note && note.scrollIntoView) note.scrollIntoView({ block: "nearest", behavior: "smooth" });
          })
          .catch(function () {
            window.location.assign(url);
          });
      });
    });

    /* The day strip: the day asked for in view on a narrow screen. */
    ui.register("tm-days", function (strip) {
      var current = strip.querySelector(".is-current");
      var list = strip.querySelector("ul");
      if (current && list && list.scrollWidth > list.clientWidth) list.scrollLeft = current.parentNode.offsetLeft - (list.clientWidth - current.parentNode.offsetWidth) / 2;
    });
  }

  if (window.SiteUI) {
    start();
    startSeats();
  } else
    document.addEventListener("DOMContentLoaded", function () {
      start();
      startSeats();
    });
})();
