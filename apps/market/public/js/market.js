/*
 * Halden Audio's own scripts, beside the kit's (packages/site-ui/public/js). Progressive enhancement only: every
 * page works without this file. It is loaded before the kit's bundle, so it registers its parts when the document
 * has been parsed, which is after the kit has defined `SiteUI` and before the kit starts the parts of the page.
 *
 *  - `hd-buy`: on a product's page, choosing a colour or size shows its price, its photograph and its name, and the
 *    address follows the choice (so a reload or a shared link opens on it).
 *  - `hd-qty`: in the basket, a quantity changed with − and + is sent on its own, as the Update button would.
 */
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    var ui = window.SiteUI;
    if (!ui) return;

    ui.register("hd-buy", function (form) {
      var radios = form.querySelectorAll('input[type="radio"][name="variantId"]');
      if (radios.length === 0) return;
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
    });

    /* The bar at the foot of a phone's screen: shown once the buy box's own button is out of sight above. */
    ui.register("hd-buy-bar", function (bar) {
      var button = document.querySelector("#buy-form button[data-add]");
      if (!button || !window.IntersectionObserver) {
        bar.classList.add("is-shown");
        return;
      }
      new IntersectionObserver(function (seen) {
        var e = seen[0];
        bar.classList.toggle("is-shown", !e.isIntersecting && e.boundingClientRect.top < 0);
      }).observe(button);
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
