/* d2b BeyondSight - harta, GPS, PWA.
 * Locatie reala: Aleea Rasinari nr 4, Cluj-Napoca
 *   (46.7613443, 23.6152365 = 'apartaments' in OSM)
 * Persoane: Ana (pensionara, acasa) + Ioana (40 ani, serviciu 09-17).
 * Datele se genereaza RANDOM la fiecare incarcare (fara sabloane fixe).
 */
(function () {
  "use strict";

  var HOME = [46.7613443, 23.6152365];          // bloc Aleea Rasinari 4
  // RAZA DE DETECTIE = apartamentul (blocul). NU se detecteaza in afara.
  var DETECT_RADIUS_M = 40;
  var HOUSE_LABEL = "Apartament Ana & Ioana";

  function $(id) { return document.getElementById(id); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function hourFloat() {
    var d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  }

  /* -------- programul real al Ioanei (ora locala) --------
   * 22:00-07:30 somn | 07:30-08:45 in drum spre serviciu |
   * 08:45-17:00 la serviciu | 17:00-18:15 in drum acasa |
   * 18:15-22:00 acasa
   */
  // Ioana lucreaza de acasa 1 zi pe saptamana (miercurea)
  function wfhIoana() {
    return new Date().getDay() === 3;
  }

  function ioanaState(h) {
    var wfh = wfhIoana();
    if (h >= 22 || h < 7.5) {
      return { s: "somn", inside: true };
    }
    if (h < 8.75) {
      return wfh
        ? { s: "acasa - se pregatește de biroul de acasă", inside: true }
        : { s: "în drum spre serviciu (a plecat din apartament)",
            inside: false };
    }
    if (h < 17) {
      return wfh
        ? { s: "lucrează de acasă (1 zi/săptămână)", inside: true }
        : { s: "la serviciu 09:00-17:00 (plecată din apartament)",
            inside: false };
    }
    if (h < 18.25) {
      return wfh
        ? { s: "s-a încheiat programul de acasă", inside: true }
        : { s: "în drum spre casă (a plecat din apartament)",
            inside: false };
    }
    return { s: "acasă", inside: true };
  }

  /* -------- Ana: pensionara - plimbari scurte, aproape de bloc ------- */
  // Ana are ore fixe dimineata / amiaza / seara -> pulsul CRESTE
  function anaStress(h) {
    return (h >= 7.75 && h < 8.25)    // dimineata
      || (h >= 13 && h < 14)          // amiaza
      || (h >= 19 && h < 22);         // programul de seara
  }

  // Ana = pensionara: APARTAMENT MIC + se misca PUTIN.
  // Maxim o plimbare scurta pe zi; restul timpului e inauntru.
  function anaState(h) {
    if (h >= 22.5 || h < 7) {
      return { s: "somn", inside: true, stress: false };
    }
    if (h >= 10.5 && h < 11) {
      // singura iesire scurta: in afara razei (senzorii n-o vad)
      return { s: "plimbare scurtă (30 min) — în afara razei",
        inside: false, stress: false };
    }
    if (anaStress(h)) {
      var lbl = h < 12 ? "activitate ușoară, dimineața"
        : (h < 17 ? "activitate ușoară, la prânz"
          : "activitate ușoară, seara");
      return { s: lbl, inside: true, stress: true };
    }
    return { s: "acasă", inside: true, stress: false };
  }

  function posAt(center, radius, angleSeed) {
    return [
      center[0] + Math.cos(angleSeed) * radius,
      center[1] + Math.sin(angleSeed) * radius
    ];
  }

  /* -------- Stare pentru UI (fara marcaje inca) -------- */
  function refreshStatus() {
    var h = hourFloat();
    var io = ioanaState(h);
    var an = anaState(h);

    var el;
    if ((el = $("status-ioana"))) {
      el.textContent = io.inside
        ? (io.s.indexOf("lucrează de acasă") === 0 ? "lucrează de acasă"
          : io.s === "somn" ? "doarme" : "acasă")
        : "plecată";
      el.className = "badge " + (io.inside ? "badge-ok" : "badge-warn");
    }
    // Ioana apare DOAR cand e acasa (fara "plecata"): randul se ascunde
    var rowI = $("bpm-ioana") && $("bpm-ioana").closest(".person-row");
    if (rowI) rowI.hidden = !io.inside;
    var liI = $("status-ioana2") && $("status-ioana2").closest("li");
    if (liI) liI.hidden = !io.inside;
    if ((el = $("status-ioana2"))) {
      el.textContent = io.inside
        ? (io.s.indexOf("lucrează de acasă") === 0
          ? "acasă, lucrează de acasă" : io.s === "somn" ? "doarme" : "acasă")
        : "plecată";
    }
    if ((el = $("status-ana"))) {
      if (!an.inside) {
        el.textContent = "nu e detectată — " + an.s;
        el.className = "badge badge-warn";
      } else if (an.stress) {
        el.textContent = "detectată — " + anaState(hourFloat()).s;
        el.className = "badge badge-warn";
      } else {
        el.textContent = "detectată în apartament";
        el.className = "badge badge-ok";
      }
    }
    if ((el = $("now-line"))) {
      el.textContent = "Acum, ora locală: "
        + String(new Date().getHours()).padStart(2, "0") + ":"
        + String(new Date().getMinutes()).padStart(2, "0")
        + " · Raza: doar în apartament"
        + " · Ana: " + (an.inside ? "detectată înăuntru" : "afară, ne-detectată")
        + " · Ioana: " + (io.inside ? "detectată înăuntru" : "afară, ne-detectată");
    }
    return { io: io, an: an };
  }

  /* -------- GPS (permisiune browser) -------- */
  function initGeo() {
    var btn = $("gps-btn"), badge = $("geo-badge"), status = $("geo-status");
    if (!btn || !navigator.geolocation) {
      if (badge) badge.textContent = "localizare: nu e disponibilă";
      return;
    }
    if (badge) badge.textContent = "localizare: în așteptare";
    btn.addEventListener("click", function () {
      if (badge) badge.textContent = "localizare: se cere...";
      if (status) status.textContent = "Browserul cere permisiunea de"
        + " geolocalizare. Alegeți Permite pentru check-in.";
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          var p = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy || 0),
            device: navigator.userAgent.slice(0, 40)
          };
          if (badge) badge.textContent = "localizare: acordată";
          if (status) status.textContent = "Check-in trimis: "
            + p.lat.toFixed(5) + ", " + p.lng.toFixed(5)
            + " (±" + p.accuracy + " m).";
          fetch("/api/gps", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(p)
          }).then(function (r) {
            if (r.ok) setTimeout(refreshPoints, 300);
            else if (status) status.textContent = "Nu s-a putut trimite"
              + " check-in-ul. Reîncercați.";
          }).catch(function () {
            if (status) status.textContent = "Eroare de rețea la check-in.";
          });
        },
        function () {
          if (badge) badge.textContent = "localizare: respinsă";
          if (status) status.textContent = "Permisiunea a fost respinsă."
            + " O puteți acorda din setările browserului.";
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }

  /* -------- Puls demo, DOUA persoane (fara smartwatch) -------- */
  var bpmAna = [], bpmIoana = [];
  function pushDraw(arr, cv, lo, hi) {
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext("2d");
    var w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    arr.forEach(function (v, i) {
      var x = (i / 39) * (w - 4) + 2;
      var y = h - 4 - ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * (h - 8);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = getComputedStyle(document.documentElement)
      .getPropertyValue("--accent-2").trim() || "#2e7f86";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function seedBpm() {
    var t = Date.now();
    for (var i = 40; i > 0; i--) {
      bpmAna.push(59 + Math.round(Math.sin((t - i * 2500) / 19000) * 3)
        + Math.round((Math.random() - 0.5) * 2));
      bpmIoana.push(66 + Math.round(Math.sin((t - i * 2500) / 15000) * 5)
        + Math.round((Math.random() - 0.5) * 4));
    }
  }

  function tickBpm() {
    var ea = $("bpm-ana");
    if (!ea) return;
    var h = hourFloat();
    var io = ioanaState(h);
    var an = anaState(h);
    // Ana: citire VIZIBILA doar cand e IN APARTAMENT (in raza)
    var na = $("bpm-ana-state");
    if (an.inside) {
      var va;
      if (an.stress) {
        // pulsul CRESTE - 78..93 bpm
        va = 78 + Math.round(Math.random() * 15);
        var rs = $("br-ana");
        if (rs) rs.textContent = String(18 + Math.round(Math.random() * 4));
        if (na) na.textContent = "📺 puls ușor crescut";
      } else {
        va = 59 + Math.round(Math.sin(Date.now() / 19000) * 3)
          + Math.round((Math.random() - 0.5) * 2);
        var ra = $("br-ana");
        if (ra) ra.textContent = String(13 + Math.round(Math.random() * 3));
        if (na) na.textContent = "citire calmă, în repaus";
      }
      ea.textContent = String(va);
      var tb = $("tile-br"), brs = $("br-ana");
      if (tb && brs) tb.textContent = brs.textContent;
      bpmAna.push(va);
      if (bpmAna.length > 40) bpmAna.shift();
      pushDraw(bpmAna, $("bpm-spark-ana"), 50, 95);
    } else {
      ea.textContent = "—";
      var ra2 = $("br-ana");
      if (ra2) ra2.textContent = "—";
      if (na) na.textContent = "a ieșit la plimbare — în afara razei";
    }

    // Ioana (40 ani): 64-78; cand e la serviciu/somn = ultima citire etichetata
    var eb = $("bpm-ioana");
    if (eb) {
      var nb = $("bpm-ioana-state");
      if (io.inside) {
        var vi = 66 + Math.round(Math.sin(Date.now() / 15000) * 5)
          + Math.round((Math.random() - 0.5) * 4);
        eb.textContent = String(vi);
        var rb = $("br-ioana");
        if (rb) rb.textContent = String(15 + Math.round(Math.random() * 3));
        if (nb) {
          nb.textContent = (io.s === "somn")
            ? "doarme — citire continuă din dormitor"
            : "citire în repaus";
        }
        bpmIoana.push(vi);
        if (bpmIoana.length > 40) bpmIoana.shift();
        pushDraw(bpmIoana, $("bpm-spark-ioana"), 55, 90);
      } else {
        eb.textContent = "—";
        var rb2 = $("br-ioana");
        if (rb2) rb2.textContent = "—";
        if (nb) {
          nb.textContent = "nu e în apartament acum";
        }
      }
    }
  }

  /* -------- Istoric check-in (reîmprospătare rânduri) -------- */
  function refreshPoints() {
    fetch("/api/gps", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var body = $("points-body");
        if (body) {
          var empty = document.getElementById("points-empty");
          if (empty) empty.remove();
          body.innerHTML = "";
          (d.points || []).forEach(function (p) {
            var tr = document.createElement("tr");
            function td(t, cls) {
              var c = document.createElement("td");
              c.textContent = t;
              if (cls) c.className = cls;
              tr.appendChild(c);
            }
            var when = "";
            try {
              when = new Date(p.created_at).toLocaleString("ro-RO", {
                year: "numeric", month: "2-digit", day: "2-digit",
                hour: "2-digit", minute: "2-digit", hour12: false
              });
            } catch (e) {
              when = (p.created_at || "").slice(0, 19).replace("T", " ");
            }
            td(when || p.local || "-", "muted");
            td(p.lat.toFixed(5), "mono");
            td(p.lng.toFixed(5), "mono");
            td(p.accuracy ? Math.round(p.accuracy) + " m" : "-", "mono");
            td(p.device || "-");
            td(p.email || "-", "muted");
            body.appendChild(tr);
          });
        }
        var kp = $("kpi-points");
        if (kp) kp.textContent = String((d.points || []).length);
      })
      .catch(function () { /* pastreaza ce e in pagina */ });
  }

  /* -------- Harta (Esri dark, zoom adanc pe bloc) -------- */
  var map = null, markers = {};

  function initMap() {
    if (typeof L === "undefined" || !$("map")) return;
    map = L.map("map", { zoomControl: true }).setView(HOME, 19);
    // tile Esri = fara cheie, politica permisa; dark = filtru CSS (.dark-map)
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/"
      + "World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri, HERE, Garmin, FAO, NOAA, USGS, "
        + "OpenStreetMap contributors",
      maxZoom: 20,
      className: "dark-map"
    }).addTo(map);

    function chip(color, text) {
      return L.divIcon({
        className: "",
        html: "<div style='display:inline-block;transform:translate(-50%,-50%);"
          + "background:" + color + ";color:#fff;font-weight:700;"
          + "font-size:12px;padding:4px 10px;border-radius:999px;"
          + "box-shadow:0 3px 10px rgba(0,0,0,.25);white-space:nowrap'>"
          + text + "</div>",
        iconSize: null
      });
    }

    // BLOCUL (apartament)
    markers.home = L.marker(HOME, { icon: chip("#1b5c6e", "🏢 " + HOUSE_LABEL) })
      .addTo(map)
      .bindPopup("<b>" + HOUSE_LABEL + "</b><br>Aleea Rășinari nr. 4,"
        + " Cluj-Napoca<br>4 senzori conectați");

    // RAZA DE DETECTIE: cercul apartamentului - senzorii "vad" DOAR
    // in interior (cainele nu urmareste oameni in afara blocului)
    L.circle(HOME, {
      radius: DETECT_RADIUS_M,
      color: "#2e7f86",
      weight: 2,
      dashArray: "6 7",
      fillColor: "#2e7f86",
      fillOpacity: 0.10
    }).addTo(map).bindPopup(
      "<b>Raza de detecție</b><br>circa " + DETECT_RADIUS_M
      + " m = apartamentul<br>Senzorii nu detectează oamenii "
      + "în afara blocului");

    // Ana - se plimba doar putin, langa bloc (random, alta la fiecare
    // incarcare - nu se repeta)
    // markerele persoanelor = DOAR inauntru razei; daca au iesit,
    // markerul dispare de pe harta (senzorii nu le vad in afara)
    markers.ana = L.marker(posInApartment(0.00003),
      { icon: chip("#2e7f86", "Ana") })
      .bindPopup("<b>Ana</b> — pensionară<br>"
        + anaState(hourFloat()).s);
    markers.ioana = L.marker(posInApartment(),
      { icon: chip("#8a6fb0", "Ioana") })
      .bindPopup("<b>Ioana</b> — 40 ani<br>"
        + ioanaState(hourFloat()).s);

    setInterval(tickDemo, 4200);
  }

  // APARTAMENT MIC: miscarile interioare sunt de cativa metri.
  // maxDeg default 0.00006 (~6.6 m); Ana = pensionara, si mai putin.
  function posInApartment(maxDeg) {
    var m = (typeof maxDeg === "number") ? maxDeg : 0.00006;
    return posAt(HOME, rnd(m * 0.1, m), rnd(0, Math.PI * 2));
  }

  // marker prezent pe harta DOAR daca persoana e in raza
  function setVisible(mk, on) {
    if (!mk) return;
    if (on && !map.hasLayer(mk)) mk.addTo(map);
    if (!on && map.hasLayer(mk)) map.removeLayer(mk);
  }

  function tickDemo() {
    if (!map) return;
    var st = refreshStatus();
    // vizibile DOAR inauntru razei; daca au iesit, markerul dispare
    setVisible(markers.ana, st.an.inside);
    if (markers.ana && st.an.inside) {
      markers.ana.setLatLng(posInApartment(0.00003));
      markers.ana.setPopupContent("<b>Ana</b> — pensionară<br>"
        + st.an.s);
    }
    setVisible(markers.ioana, st.io.inside);
    if (markers.ioana && st.io.inside) {
      markers.ioana.setLatLng(posInApartment());
      markers.ioana.setPopupContent("<b>Ioana</b> — 40 ani<br>"
        + st.io.s);
    }
  }

  /* -------- PWA -------- */
  var deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    ["install-btn", "install-btn2"].forEach(function (id) {
      var b = $(id);
      if (b) b.hidden = false;
    });
  });
  ["install-btn", "install-btn2"].forEach(function (id) {
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (t && t.id === id && deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function () { deferredPrompt = null; });
      }
    });
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/static/sw.js").catch(function () {});
    });
  }

  /* -------- ACUM: hero "Ana e acasa" + activitate (pitch slide 4) ------- */
  function pad(n) { return String(n).padStart(2, "0"); }
  function roomAt(h) {
    if (h >= 22.5 || h < 7) return "Dormitor";
    if ((h >= 7 && h < 9) || (h >= 12.5 && h < 13) || (h >= 18 && h < 19)) {
      return "Bucătărie";
    }
    return "Living";
  }

  function refreshHero() {
    var t = $("hero-title");
    if (!t) return;
    var h = hourFloat();
    var an = anaState(h);
    var chip = $("hero-chip"), sub = $("hero-sub");
    var mins = 1 + Math.floor(Math.random() * 5);
    if (!an.inside) {
      t.textContent = "Ana e la plimbare";
      chip.className = "chip chip-warn";
      chip.textContent = "↗ A ieșit din casă";
      sub.textContent = "A ieșit la 10:30 · revine de obicei în ~30 min";
    } else if (an.s === "somn") {
      t.textContent = "Ana doarme";
      chip.className = "chip chip-ok";
      chip.textContent = "✓ Somn liniștit";
      sub.textContent = "Respirație regulată · Dormitor";
    } else {
      t.textContent = "Ana e acasă";
      chip.className = "chip chip-ok";
      chip.textContent = "✓ Totul pare în regulă";
      sub.textContent = "Ultima mișcare acum " + mins + " min · "
        + roomAt(h);
    }
    // ora trezirii: estimata, stabila pe zi (07:00-07:19)
    var w = $("tile-wake");
    if (w) w.textContent = "07:" + pad(new Date().getDate() % 20);
    drawActivity(h);
  }

  // bare pe sferturi de ora, de la 06:00 pana acum (max 48 bare)
  function drawActivity(h) {
    var box = $("activity");
    if (!box) return;
    var start = 6, step = 0.25, bars = [];
    var end = h < start ? start + step : h;
    var n = Math.min(48, Math.ceil((end - start) / step));
    var from = end - n * step;
    for (var i = 0; i < n; i++) {
      var hh = from + i * step;
      var st = anaState(hh);
      var v = !st.inside ? 0.04 : st.s === "somn" ? rnd(0.04, 0.12)
        : st.stress ? rnd(0.35, 0.6) : rnd(0.3, 0.95);
      bars.push({ v: v, stress: st.stress });
    }
    box.innerHTML = "";
    bars.forEach(function (b, i) {
      var s = document.createElement("span");
      s.style.height = Math.round(b.v * 100) + "%";
      if (i === bars.length - 1) s.className = "is-now";
      box.appendChild(s);
    });
    var note = $("activity-note");
    if (note) note.textContent = h < 6 ? "Noaptea · liniște"
      : "Activitate azi · ca de obicei";
  }

  /* -------- alerta de cadere (demo, pitch slide 4) -------- */
  function initAlert() {
    var sheet = $("alert-sheet"), open = $("alert-demo");
    if (!sheet || !open) return;
    var last = null;
    function show() {
      var d = new Date(Date.now() - 60000);
      var b = new Date(d.getTime() - 3 * 60000);
      $("alert-desc").textContent = pad(d.getHours()) + ":"
        + pad(d.getMinutes()) + " · Mișcare bruscă, apoi nicio mișcare"
        + " timp de 45 de secunde.";
      $("alert-before").textContent = roomAt(hourFloat()).toLowerCase()
        + ", " + pad(b.getHours()) + ":" + pad(b.getMinutes());
      last = document.activeElement;
      sheet.hidden = false;
      var first = sheet.querySelector("a,button");
      if (first) first.focus();
    }
    function hide(msg) {
      sheet.hidden = true;
      if (msg) {
        var ev = $("event-title");
        if (ev) {
          var n = new Date();
          ev.textContent = pad(n.getHours()) + ":" + pad(n.getMinutes())
            + " · Alertă închisă";
          ev.nextElementSibling.textContent = msg.replace(/\s+/g, " ");
        }
      }
      if (last) last.focus();
    }
    open.addEventListener("click", show);
    sheet.addEventListener("click", function (e) {
      if (e.target === sheet) hide();
      var c = e.target.closest && e.target.closest("[data-close]");
      if (c) hide(c.getAttribute("data-close"));
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !sheet.hidden) hide();
    });
  }

  /* -------- boot -------- */
  document.addEventListener("DOMContentLoaded", function () {
    refreshHero();
    initAlert();
    initGeo();
    initMap();
    refreshStatus();
    refreshPoints();
    seedBpm();
    tickBpm();
    setInterval(tickBpm, 2500);
    setInterval(function () { refreshStatus(); refreshHero(); }, 30000);
    setInterval(refreshPoints, 60000);
  });
})();
