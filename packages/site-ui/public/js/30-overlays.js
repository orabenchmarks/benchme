/*
 * What sits over a page: the gallery's viewer, dialogs and drawers, toasts, and the cookie notice answered without
 * a reload. Each keeps the keyboard in mind: Escape closes, focus goes in and comes back.
 */
(function () {
  "use strict";
  var ui = window.SiteUI;
  var CLOSE = "M6 6l12 12M18 6 6 18";

  function trap(panel, onClose) {
    var before = document.activeElement;
    function key(e) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      var items = panel.querySelectorAll('a[href], button:not([disabled]), input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])');
      if (items.length === 0) return;
      var first = items[0];
      var last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", key);
    document.body.classList.add("has-overlay");
    return function release() {
      document.removeEventListener("keydown", key);
      document.body.classList.remove("has-overlay");
      if (before && before.focus) before.focus();
    };
  }

  /* The gallery: its cells are links to the photographs; here they open in a viewer instead. */
  ui.register("gallery", function (root) {
    var cells = Array.prototype.slice.call(root.querySelectorAll(".gallery__cell"));
    if (cells.length === 0) return;
    var shots = cells.map(function (cell) {
      var img = cell.querySelector("img");
      return { src: cell.getAttribute("href"), alt: img ? img.alt : cell.getAttribute("data-alt") || "" };
    });
    function open(at) {
      var box = ui.el("div", "lightbox");
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");
      box.setAttribute("aria-label", root.getAttribute("aria-label") || "Photographs");
      var bar = ui.el("div", "lightbox__bar");
      var count = ui.el("span");
      var close = ui.el("button", "icon-btn");
      close.type = "button";
      close.setAttribute("aria-label", "Close");
      close.appendChild(ui.icon(CLOSE, "icon"));
      bar.appendChild(count);
      bar.appendChild(close);
      var stage = ui.el("div", "lightbox__stage");
      var img = ui.el("img");
      var caption = ui.el("p", "lightbox__caption");
      function nav(cls, label, glyph, by) {
        var b = ui.el("button", "lightbox__nav " + cls);
        b.type = "button";
        b.setAttribute("aria-label", label);
        b.appendChild(ui.icon(glyph, "icon"));
        b.addEventListener("click", function () {
          show(at + by);
        });
        return b;
      }
      function show(i) {
        at = (i + shots.length) % shots.length;
        img.src = shots[at].src;
        img.alt = shots[at].alt;
        caption.textContent = shots[at].alt;
        count.textContent = at + 1 + " / " + shots.length;
      }
      stage.appendChild(nav("lightbox__nav--prev", "Previous photograph", "m15 6-6 6 6 6", -1));
      stage.appendChild(img);
      stage.appendChild(nav("lightbox__nav--next", "Next photograph", "m9 6 6 6-6 6", 1));
      box.appendChild(bar);
      box.appendChild(stage);
      box.appendChild(caption);
      document.body.appendChild(box);
      function arrows(e) {
        if (e.key === "ArrowLeft") show(at - 1);
        if (e.key === "ArrowRight") show(at + 1);
      }
      document.addEventListener("keydown", arrows);
      var release = trap(box, shut);
      function shut() {
        document.removeEventListener("keydown", arrows);
        box.remove();
        release();
      }
      close.addEventListener("click", shut);
      stage.addEventListener("click", function (e) {
        if (e.target === stage) shut();
      });
      show(at);
      close.focus();
    }
    cells.forEach(function (cell, i) {
      cell.addEventListener("click", function (e) {
        // A modified click still opens the photograph itself, as a link does.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        open(i);
      });
    });
  });

  /* Dialogs and drawers: in the page and hidden; `data-open="<id>"` opens one, `data-close` inside it closes it. */
  ui.register("overlay", function (overlay) {
    var release = null;
    function close() {
      overlay.hidden = true;
      if (release) release();
      release = null;
    }
    overlay.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest("[data-close]")) close();
    });
    overlay.open = function () {
      overlay.hidden = false;
      var panel = overlay.querySelector(".overlay__panel");
      release = trap(panel, close);
      panel.focus();
    };
    overlay.close = close;
  });
  document.addEventListener("click", function (e) {
    var opener = e.target.closest ? e.target.closest("[data-open]") : null;
    var overlay = opener && document.getElementById(opener.getAttribute("data-open"));
    if (!overlay || !overlay.open) return;
    e.preventDefault();
    overlay.open();
  });

  /* Toasts. `SiteUI.toast("Saved")` from a site's own script; a page's `toast()` component becomes one on load. */
  ui.toast = function (message, tone) {
    var region = document.querySelector('[data-ui="toasts"]');
    if (!region) return;
    var toast = ui.el("div", "toast" + (tone === "error" ? " toast--error" : ""), message);
    toast.setAttribute("role", tone === "error" ? "alert" : "status");
    region.appendChild(toast);
    setTimeout(function () {
      toast.classList.add("is-leaving");
      setTimeout(function () {
        toast.remove();
      }, 300);
    }, 5000);
  };
  ui.register("toast", function (source) {
    ui.toast(source.textContent, source.getAttribute("data-tone"));
  });

  /* The cookie notice: answered in place, no page load. */
  ui.register("cookie-notice", function (form) {
    form.addEventListener("submit", function (e) {
      if (!window.fetch) return;
      e.preventDefault();
      var data = new URLSearchParams(new FormData(form));
      if (e.submitter && e.submitter.name) data.set(e.submitter.name, e.submitter.value);
      fetch(form.getAttribute("action"), { method: "POST", credentials: "same-origin", headers: { "content-type": "application/x-www-form-urlencoded" }, body: data.toString() })
        .catch(function () {})
        .then(function () {
          form.remove();
        });
    });
  });
})();
