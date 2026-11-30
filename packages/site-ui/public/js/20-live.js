/*
 * Forms that apply themselves. A GET form marked `data-ui="live-filter"` submits on every change, fetches the page
 * it would have gone to, and swaps in the parts of it marked `data-live-region` (matched by their value), so a list
 * narrows as a filter is ticked and the address bar keeps the address a reload would open. Anything goes wrong, or
 * the page it gets has no such region: the browser simply goes there, as the form would have.
 */
(function () {
  "use strict";
  var ui = window.SiteUI;
  var pending = null;

  function urlOf(form) {
    var params = new URLSearchParams();
    new FormData(form).forEach(function (value, key) {
      if (typeof value === "string" && value !== "") params.append(key, value);
    });
    var q = params.toString();
    return form.getAttribute("action") + (q ? "?" + q : "");
  }

  function swap(url) {
    var regions = document.querySelectorAll("[data-live-region]");
    if (regions.length === 0 || !window.fetch || !window.DOMParser) {
      window.location.assign(url);
      return;
    }
    for (var i = 0; i < regions.length; i++) regions[i].setAttribute("aria-busy", "true");
    if (pending) pending.abort();
    var ctl = (pending = window.AbortController ? new AbortController() : null);
    fetch(url, { credentials: "same-origin", headers: { accept: "text/html" }, signal: ctl ? ctl.signal : undefined })
      .then(function (res) {
        return res.text();
      })
      .then(function (html) {
        var next = new DOMParser().parseFromString(html, "text/html");
        var swapped = 0;
        for (var i = 0; i < regions.length; i++) {
          var name = regions[i].getAttribute("data-live-region");
          var fresh = next.querySelector('[data-live-region="' + name + '"]');
          if (!fresh) continue;
          regions[i].innerHTML = fresh.innerHTML;
          regions[i].removeAttribute("aria-busy");
          ui.init(regions[i]);
          swapped++;
        }
        if (swapped === 0) {
          window.location.assign(url);
          return;
        }
        if (next.title) document.title = next.title;
        window.history.replaceState(null, "", url);
      })
      .catch(function (err) {
        if (err && err.name === "AbortError") return;
        window.location.assign(url);
      });
  }

  ui.register("live-filter", function (form) {
    var timer = null;
    function go() {
      clearTimeout(timer);
      // A number typed digit by digit waits for the typing to stop.
      timer = setTimeout(function () {
        swap(urlOf(form));
      }, 250);
    }
    form.addEventListener("change", go);
    form.addEventListener("submit", function (e) {
      // A button that posts the form (the next step of a flow) is not a filter: it goes where it says.
      if (e.submitter && (e.submitter.getAttribute("formmethod") || "").toLowerCase() === "post") return;
      e.preventDefault();
      clearTimeout(timer);
      swap(urlOf(form));
    });
  });

  /*
   * The filter rail is open beside a list on a wide screen and folded above it on a narrow one: the page is sent
   * open, and folds here. It follows the width afterwards too (a phone turned, a window narrowed).
   */
  ui.register("filters", function (rail) {
    var details = rail.querySelector("details");
    if (!details || !window.matchMedia) return;
    var narrow = window.matchMedia("(max-width: 1023px)");
    function fit() {
      if (narrow.matches) details.removeAttribute("open");
      else details.setAttribute("open", "");
    }
    fit();
    if (narrow.addEventListener) narrow.addEventListener("change", fit);
  });

  /* A small form of one select (sort by): choosing is submitting. */
  ui.register("auto-submit", function (form) {
    form.addEventListener("change", function () {
      if (document.querySelector("[data-live-region]")) swap(urlOf(form));
      else form.submit();
    });
  });

  window.addEventListener("popstate", function () {
    window.location.reload();
  });
})();
