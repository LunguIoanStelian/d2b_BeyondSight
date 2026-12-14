/* sensor.js - legatura cu senzorii BeyondSight (ESP32-C6).
 * Citeste /api/sensor/state la 3 s. Cand datele sunt proaspete (live=true),
 * suprascrie ecranul "Acum" cu valorile reale si opreste simularea demo
 * (window.BS_LIVE). Cand nu, revine onest la "date demo". */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function set(id, txt) { var e = $(id); if (e) e.textContent = txt; }
  var ZONE = { living: "Living", dormitor: "Dormitor", bucatarie: "Bucătărie",
               pat: "Dormitor · pat", scaun: "Living · fotoliu", baie: "Baie" };

  function badge(live, age) {
    var b = $("live-badge");
    if (!b) return;
    if (live) {
      b.className = "badge badge-ok";
      b.innerHTML = '<span class="pulse-dot"></span>LIVE din senzori · '
        + Math.round(age) + ' s';
    } else {
      b.className = "badge";
      b.textContent = "date demo";
    }
  }

  function apply(st) {
    var chip = $("hero-chip");
    var zone = st.zone ? (ZONE[st.zone] || st.zone) : "";
    if (st.presence === "present") {
      var moving = st.motion === "moving";
      set("hero-title", "Ana e acasă");
      if (chip) { chip.className = "chip chip-ok";
        chip.textContent = moving ? "✓ Se mișcă prin casă" : "✓ Stă liniștită"; }
      set("hero-sub", (moving ? "Mișcare acum" : "În repaus")
        + (zone ? " · " + zone : ""));
    } else if (st.presence === "empty") {
      set("hero-title", "Nimeni în cameră");
      if (chip) { chip.className = "chip chip-warn";
        chip.textContent = "↗ Camera e goală acum"; }
      set("hero-sub", "Senzorii nu detectează pe nimeni în zona monitorizată");
    } else {
      set("hero-title", "Se calibrează…");
      if (chip) { chip.className = "chip"; chip.textContent = "… stare necunoscută"; }
      set("hero-sub", st.note || "Așteptăm prima analiză de la senzori");
    }
    var br = st.breathing_bpm;
    var brTxt = (br && st.presence === "present") ? String(Math.round(br)) : "—";
    set("tile-br", brTxt); set("br-ana", brTxt);
    var pb = st.pulse_bpm;
    set("bpm-ana", (pb && st.presence === "present") ? String(Math.round(pb)) : "—");
    set("bpm-ana-state", pb ? "estimat · " + (st.pulse_status || "experimental")
      : (st.motion === "moving" ? "se mișcă — pulsul se citește în repaus"
         : "în așteptarea unei citiri stabile"));
  }

  function poll() {
    fetch("/api/sensor/state", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var live = !!(d && d.live && d.state);
        window.BS_LIVE = live;
        badge(live, d ? d.age_s : 0);
        if (live) apply(d.state);
      })
      .catch(function () { window.BS_LIVE = false; badge(false, 0); });
  }
  poll();
  setInterval(poll, 3000);
})();
