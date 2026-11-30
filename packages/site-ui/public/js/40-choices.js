/*
 * One of several (`choiceCards`): what a choice reveals is needed only while it is the chosen one. The card typed
 * in under "another card" is sent with every payment form, chosen or not, so its fields are never `required` in the
 * markup (a browser refuses to send a form with an empty required field the person did not choose, or cannot see).
 * Here they become required while their choice is chosen, so the browser asks for what is missing before sending,
 * and stop being required the moment another choice is made. Without scripts the server says what a card lacks.
 */
(function () {
  "use strict";
  var ui = window.SiteUI;

  ui.register("choices", function (set) {
    function sync() {
      var choices = set.querySelectorAll(".choice");
      for (var i = 0; i < choices.length; i++) {
        var input = choices[i].querySelector(".choice__card input");
        var chosen = !!(input && input.checked && !input.disabled);
        var fields = choices[i].querySelectorAll("[data-required-when-chosen]");
        for (var j = 0; j < fields.length; j++) fields[j].required = chosen;
      }
    }
    set.addEventListener("change", sync);
    sync();
  });
})();
