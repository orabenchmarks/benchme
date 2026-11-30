/*
 * Halden Audio's own scripts, beside the kit's (packages/site-ui/public/js). Progressive enhancement only: every
 * page works without this file. It is loaded before the kit's bundle, so it registers its parts when the document
 * has been parsed, which is after the kit has defined `SiteUI` and before the kit starts the parts of the page.
 *
 *  - `hd-buy`: on a product's page, choosing a colour or size shows its price, its photograph and its name, and the
 *    address follows the choice (so a reload or a shared link opens on it); adding to the basket posts the same form
 *    and stays on the page, a drawer saying what was added and the header's count following.
 *  - `hd-qty`: in the basket, a quantity changed with − and + is sent on its own, as the Update button would.
 */
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    var ui = window.SiteUI;
    if (!ui) return;

    /* The header's count of what the basket holds. */
    function setCount(n) {
      var bag = document.querySelector(".hd-bag");
      if (!bag) return;
      bag.setAttribute("data-basket-count", String(n));
      bag.setAttribute("aria-label", "Basket, " + n + (n === 1 ? " item" : " items"));
      var badge = bag.querySelector(".hd-bag__count");
      if (!badge && n > 0) {
        badge = ui.el("span", "hd-bag__count");
        badge.setAttribute("aria-hidden", "true");
        bag.appendChild(badge);
      }
      if (badge) badge.textContent = n > 99 ? "99+" : String(n);
    }

    ui.register("hd-buy", function (form) {
      var radios = form.querySelectorAll('input[type="radio"][name="variantId"]');
      var gallery = document.querySelector(".hd-pdp .gallery");
      var first = gallery ? gallery.querySelector(".gallery__cell") : null;
      var prefix = document.body.getAttribute("data-prefix") || "";
      function chosen() {
        for (var i = 0; i < radios.length; i++) if (radios[i].checked) return radios[i];
        return null;
      }
      function show() {
        var r = chosen();
        if (!r) return;
        var price = r.getAttribute("data-price");
        var label = r.getAttribute("data-label");
        var image = r.getAttribute("data-image");
        var now = document.querySelector("[data-price] .hd-price__now");
        if (now && price) now.textContent = price;
        var bar = document.querySelector("[data-price-text]");
        if (bar && price) bar.textContent = price;
        var named = form.querySelector("[data-chosen]");
        if (named && label) named.textContent = label;
        if (first && image) {
          var img = first.querySelector("img");
          var src = prefix + "/assets/" + image;
          if (img && img.getAttribute("src") !== src) {
            img.setAttribute("src", src);
            first.setAttribute("href", src);
          }
        }
        try {
          var url = new URL(window.location.href);
          url.searchParams.set("variant", r.value);
          url.searchParams.delete("back");
          window.history.replaceState(null, "", url.pathname + url.search + url.hash);
        } catch (e) {
          /* an old browser keeps the address it has */
        }
      }
      for (var i = 0; i < radios.length; i++) radios[i].addEventListener("change", show);
      // With scripts on, adding stays on the page: the form is posted as it would be, and a drawer says what was added.
      var drawer = document.getElementById("added");
      if (window.fetch && window.URLSearchParams && drawer) {
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var data = new URLSearchParams(new FormData(form));
          var button = form.querySelector("button[data-add]");
          if (button) button.disabled = true;
          fetch(form.getAttribute("action"), { method: "POST", credentials: "same-origin", headers: { "content-type": "application/x-www-form-urlencoded" }, body: data.toString() })
            .then(function (res) {
              return res.text().then(function (html) {
                return { res: res, html: html };
              });
            })
            .then(function (got) {
              if (button) button.disabled = false;
              var at = new URL(got.res.url);
              // Signed out: the sign-in page, which comes back here.
              if (/\/login$/.test(at.pathname)) return window.location.assign(got.res.url);
              if (!got.res.ok || !/\/basket$/.test(at.pathname)) {
                var refused = new DOMParser().parseFromString(got.html, "text/html").querySelector("[data-refused] .notice__body");
                ui.toast(refused ? refused.textContent.replace(/\s+/g, " ").trim() : "That could not be added. Try again.", "error");
                return;
              }
              var count = /data-basket-count="(\d+)"/.exec(got.html);
              if (count) setCount(Number(count[1]));
              var r = chosen();
              var meta = drawer.querySelector("[data-added-meta]");
              var qty = form.querySelector('input[name="qty"]');
              if (meta) meta.textContent = [r ? r.getAttribute("data-label") : "", qty && Number(qty.value) > 1 ? "Qty " + qty.value : ""].filter(Boolean).join(" · ");
              var price = drawer.querySelector("[data-added-price]");
              if (price && r) price.textContent = r.getAttribute("data-price");
              var line = drawer.querySelector("[data-added-count]");
              if (line && count) line.textContent = "Your basket holds " + count[1] + (count[1] === "1" ? " item." : " items.");
              if (drawer.open) drawer.open();
            })
            .catch(function () {
              if (button) button.disabled = false;
              ui.toast("That could not be added. Try again.", "error");
            });
        });
      }
    });

    /*
     * The bar at the foot of a phone's screen: shown while the buy box's own button is out of sight above, and only
     * then. Read on every scroll (once a frame), not from an intersection observer: a jump back to the top passes the
     * button without ever crossing it, and would leave the bar up over the buy box.
     */
    ui.register("hd-buy-bar", function (bar) {
      var button = document.querySelector("#buy-form button[data-add]");
      if (!button) {
        bar.classList.add("is-shown");
        return;
      }
      var queued = false;
      function fit() {
        queued = false;
        if (button.getBoundingClientRect().bottom < 0) bar.classList.add("is-shown");
        else bar.classList.remove("is-shown");
      }
      function later() {
        if (queued) return;
        queued = true;
        window.requestAnimationFrame(fit);
      }
      window.addEventListener("scroll", later, { passive: true });
      window.addEventListener("resize", later);
      fit();
    });

    /* The checkout's summary: folded on a phone, where it comes before the form; a line with the total opens it. */
    ui.register("hd-rail", function (details) {
      if (window.matchMedia && window.matchMedia("(max-width: 979px)").matches) details.removeAttribute("open");
    });

    ui.register("hd-qty", function (form) {
      var input = form.querySelector('input[name="qty"]');
      if (!input) return;
      var timer = null;
      var sent = input.value;
      input.addEventListener("change", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          if (input.value === sent || input.value === "") return;
          sent = input.value;
          form.classList.add("is-sending");
          if (form.requestSubmit) form.requestSubmit();
          else form.submit();
        }, 450);
      });
    });
  });
})();
