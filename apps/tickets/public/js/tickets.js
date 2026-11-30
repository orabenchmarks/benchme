/*
 * Orrowen's own scripts, on the kit's SiteUI (progressive enhancement only: every page works without them).
 *
 *   carousel   the home page's hero: the slides turn, the dots choose one (scripts off: the first slide stands)
 *   countdown  a hold's minutes and seconds left (scripts off: the time it runs out)
 *   seat-form  the seats page: a recliner chosen with its partner, tickets kept in step with the seats picked,
 *              and a running total (scripts off: the checkboxes post, and the next page prices it)
 *
 * This file is loaded before the kit's; it registers once the kit's SiteUI exists, before the kit starts the page.
 */
(function () {
  "use strict";
  var TYPES = ["adult", "child", "student", "senior", "family"];

  function money(n) {
    return "$" + (Math.round(n * 100) / 100).toFixed(2);
  }

  function boot() {
    var ui = window.SiteUI;
    if (!ui) return;

    ui.register("carousel", function (root) {
      var slides = root.querySelectorAll(".tk-slide");
      var dots = root.querySelectorAll(".tk-dot");
      if (slides.length < 2) return;
      var at = 0;
      var timer = null;
      var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      function show(i) {
        at = (i + slides.length) % slides.length;
        for (var k = 0; k < slides.length; k++) {
          slides[k].classList.toggle("is-active", k === at);
          slides[k].setAttribute("aria-hidden", k === at ? "false" : "true");
          if (dots[k]) dots[k].classList.toggle("is-active", k === at);
        }
        var img = slides[at].querySelector("img[loading=lazy]");
        if (img) img.loading = "eager";
      }
      function play() {
        stop();
        if (!still) timer = setTimeout(function () { show(at + 1); play(); }, 7000);
      }
      function stop() {
        if (timer) clearTimeout(timer);
        timer = null;
      }
      for (var d = 0; d < dots.length; d++) {
        (function (i) {
          dots[i].addEventListener("click", function (e) {
            e.preventDefault();
            show(i);
            play();
          });
        })(d);
      }
      root.addEventListener("mouseenter", stop);
      root.addEventListener("mouseleave", play);
      root.addEventListener("focusin", stop);
      show(0);
      play();
    });

    ui.register("countdown", function (el) {
      var until = Date.parse(el.getAttribute("data-until") || "");
      var out = el.querySelector('[data-role="left"]');
      if (!out || isNaN(until)) return;
      function tick() {
        var left = Math.max(0, Math.round((until - Date.now()) / 1000));
        if (left === 0) {
          out.textContent = "now";
          el.classList.add("is-over");
          return;
        }
        var m = Math.floor(left / 60);
        var s = left % 60;
        out.textContent = m + ":" + (s < 10 ? "0" : "") + s;
        el.setAttribute("aria-label", "Seats held for " + m + " minutes " + s + " seconds more");
        setTimeout(tick, 1000);
      }
      var lead = el.querySelector("span");
      if (lead) lead.innerHTML = 'Your seats are held for <strong data-role="left"></strong> more. After that they go back on sale.';
      out = el.querySelector('[data-role="left"]');
      tick();
    });

    ui.register("seat-form", function (form) {
      var summary = form.querySelector('[data-role="summary"]');
      if (!summary) return;
      var cfg = JSON.parse(summary.getAttribute("data-config") || "{}");

      function input(name) {
        return form.querySelector('[name="' + name + '"]');
      }
      function counts() {
        var c = {};
        TYPES.forEach(function (t) {
          var el = input(t);
          c[t] = el ? parseInt(el.value, 10) || 0 : 0;
        });
        return c;
      }
      function picked() {
        return Array.prototype.slice.call(form.querySelectorAll('input[name="seat"]:checked'));
      }
      function typesOf(c, n) {
        var out = [];
        TYPES.forEach(function (t) {
          for (var i = 0; i < c[t]; i++) out.push(t);
        });
        while (out.length < n) out.push("adult");
        return out;
      }
      function priceOf(tier, type) {
        var t = cfg.tiers[tier];
        return t && t.prices[type] !== undefined ? t.prices[type] : null;
      }
      function cheapest(type) {
        var best = null;
        Object.keys(cfg.tiers).forEach(function (k) {
          var p = cfg.tiers[k].prices[type];
          if (p !== undefined && (best === null || p < best)) best = p;
        });
        return best;
      }

      function render() {
        var seats = picked();
        var c = counts();
        var wanted = TYPES.reduce(function (n, t) { return n + c[t]; }, 0);
        var n = seats.length || wanted;
        if (n === 0) {
          summary.innerHTML = '<p class="tk-rail__empty">' + (cfg.exchange ? "Choose " + cfg.exchange + " seats for the exchange." : "Choose your tickets, then your seats.") + " Every price is confirmed on the next page, before you pay.</p>";
          return;
        }
        var types = typesOf(c, n);
        var lines = [];
        var tickets = 0;
        var chips = "";
        if (seats.length) {
          seats.forEach(function (box, i) {
            var label = box.parentNode;
            var tier = label.getAttribute("data-tier");
            var price = priceOf(tier, types[i]);
            tickets += price || 0;
            chips += '<span class="tk-sum__seat"><strong>' + box.value + "</strong> " + (cfg.labels[types[i]] || types[i]) + (price !== null ? " · " + money(price) : "") + "</span>";
          });
        } else {
          types.forEach(function (t) { tickets += cheapest(t) || 0; });
        }
        lines.push(["Tickets (" + n + ")" + (seats.length ? "" : ", best available from"), tickets]);
        var fare = form.querySelector('input[name="fare"]:checked');
        if (fare && fare.value === "flex" && cfg.flex) lines.push(["Flexible fare", cfg.flex * n]);
        if (!cfg.exchange) lines.push([cfg.member ? "Booking fee (Reel Club: none)" : "Booking fee", Math.min(cfg.fee.cap, cfg.fee.perTicket * n)]);
        var extras = 0;
        (cfg.extras || []).forEach(function (x) {
          var el = form.querySelector('[data-extra="' + x.code + '"]');
          if (!el) return;
          var q = el.type === "checkbox" ? (el.checked ? 1 : 0) : parseInt(el.value, 10) || 0;
          if (!q) return;
          var amount = x.per === "each" ? x.price * q : x.per === "ticket" ? x.price * n : x.price;
          extras += amount;
          lines.push([x.name + (x.per === "each" && q > 1 ? " × " + q : ""), amount]);
        });
        var total = lines.reduce(function (s, l) { return s + l[1]; }, 0);
        var warn = "";
        if (seats.length && wanted && seats.length !== wanted) warn = '<p class="tk-sum__warn">' + seats.length + " seats for " + wanted + " tickets: choose one seat for each ticket.</p>";
        if (cfg.exchange && seats.length && seats.length !== cfg.exchange) warn = '<p class="tk-sum__warn">An exchange keeps ' + cfg.exchange + " tickets: choose " + cfg.exchange + " seats.</p>";
        summary.innerHTML =
          '<div class="tk-sum">' +
          (chips ? '<div class="tk-sum__seats">' + chips + "</div>" : "") +
          '<dl class="tk-sum__lines">' +
          lines.map(function (l) { return "<div><dt>" + l[0] + "</dt><dd>" + money(l[1]) + "</dd></div>"; }).join("") +
          "</dl>" +
          '<p class="tk-sum__total"><span>' + (cfg.exchange ? "New tickets" : "Total") + "</span><strong>" + money(cfg.exchange ? tickets : total) + "</strong></p>" +
          warn +
          "</div>";
      }

      form.addEventListener("change", function (e) {
        var t = e.target;
        if (t && t.name === "seat") {
          var partner = t.parentNode.getAttribute("data-partner");
          if (partner) {
            var other = form.querySelector('input[name="seat"][value="' + partner + '"]');
            if (other) other.checked = t.checked;
          }
          // More seats than tickets: adult tickets for the rest, which the buyer can change above.
          var c = counts();
          var wanted = TYPES.reduce(function (n, k) { return n + c[k]; }, 0);
          var seats = picked().length;
          if (seats > wanted && (!cfg.exchange || wanted === 0)) {
            var adult = input("adult");
            if (adult) adult.value = (parseInt(adult.value, 10) || 0) + (seats - wanted);
          }
        }
        render();
      });
      form.addEventListener("input", function () {
        render();
      });

      // On a narrow screen: the map opens at its middle, and the total and the way on stay at the foot of the screen.
      var scroller = form.querySelector(".tk-map__scroll");
      if (scroller && scroller.scrollWidth > scroller.clientWidth) scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2;
      var bar = ui.el("div", "tk-mbar");
      var barText = ui.el("p", "tk-mbar__text");
      var barGo = ui.el("button", "btn btn--primary tk-mbar__go", cfg.exchange ? "Hold seats" : "Continue");
      barGo.type = "submit";
      barGo.name = "how";
      barGo.value = "auto";
      bar.appendChild(barText);
      bar.appendChild(barGo);
      form.appendChild(bar);
      var renderAll = render;
      render = function () {
        renderAll();
        var total = summary.querySelector(".tk-sum__total strong");
        var seats = picked().length;
        barText.innerHTML = total ? "<span>" + (seats ? seats + (seats === 1 ? " seat" : " seats") : "Best available") + "</span><strong>" + total.textContent + "</strong>" : "<span>Choose tickets and seats</span>";
      };
      render();
    });
  }

  if (window.SiteUI) boot();
  else document.addEventListener("DOMContentLoaded", boot);
})();
