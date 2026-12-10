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
  function ioanaState(h) {
    if (h >= 22 || h < 7.5) {
      return { s: "somn", inside: true };
    }
    if (h < 8.75) {
      return { s: "în drum spre serviciu (a plecat din apartament)",
        inside: false };
    }
    if (h < 17) {
      return { s: "la serviciu 09:00-17:00 (plecată din apartament)",
        inside: false };
    }
    if (h < 18.25) {
      return { s: "în drum spre casă (a plecat din apartament)",
        inside: false };
    }
    return { s: "acasă", inside: true };
  }

  /* -------- Ana: pensionara - plimbari scurte, aproape de bloc ------- */
  function anaState(h) {
    if (h >= 22.5 || h < 7) return { s: "somn", inside: true };
    // plimbare = IN AFARA razei (nu e detectata de senzori)
    if ((h >= 10 && h < 11.5) || (h >= 16.5 && h < 18)) {
      return { s: "plimbare în zonă — în afara razei", inside: false };
    }
    return { s: "acasă", inside: true };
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
        ? "detectată în apartament (" + io.s + ")"
        : "nu e detectată — " + io.s;
      el.className = "badge " + (io.inside ? "badge-ok" : "badge-warn");
    }
    if ((el = $("status-ioana2"))) {
      el.textContent = io.inside
        ? ("detectată în apartament (" + io.s + ")")
        : ("nu e detectată — " + io.s);
    }
    if ((el = $("status-ana"))) {
      el.textContent = an.inside
        ? "detectată în apartament (" + an.s + ")"
        : "nu e detectată — " + an.s;
      el.className = "badge " + (an.inside ? "badge-ok" : "badge-warn");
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
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function tickBpm() {
    var ea = $("bpm-ana");
    if (!ea) return;
    var h = hourFloat();
    var io = ioanaState(h);
    var an = anaState(h);
    // Ana: citire VIZIBILA doar cand e IN APARTAMENT (in raza)
    if (an.inside) {
      var va = 60 + Math.round(Math.sin(Date.now() / 19000) * 3)
        + Math.round((Math.random() - 0.5) * 2);
      ea.textContent = String(va);
      var ra = $("br-ana");
      if (ra) ra.textContent = String(13 + Math.round(Math.random() * 3));
      bpmAna.push(va);
      if (bpmAna.length > 40) bpmAna.shift();
      pushDraw(bpmAna, $("bpm-spark-ana"), 50, 80);
    } else {
      ea.textContent = "—";
      var ra2 = $("br-ana");
      if (ra2) ra2.textContent = "—";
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
            : "citire demonstrativă din cameră (demo)";
        }
        bpmIoana.push(vi);
        if (bpmIoana.length > 40) bpmIoana.shift();
        pushDraw(bpmIoana, $("bpm-spark-ioana"), 55, 90);
      } else {
        eb.textContent = "—";
        var rb2 = $("br-ioana");
        if (rb2) rb2.textContent = "—";
        if (nb) {
          nb.textContent = "nu e în raza camerei — senzorii apartamentului"
            + " nu o detectează acum (program: " + io.s + ")";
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
            td((p.created_at || "").slice(0, 19).replace("T", " "), "muted");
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
        html: "<div style='background:" + color + ";color:#04102a;"
          + "font-weight:700;font-size:11px;padding:3px 8px;"
          + "border-radius:999px;box-shadow:0 3px 10px rgba(0,0,0,.5);"
          + "white-space:nowrap'>" + text + "</div>",
        iconSize: [210, 22],
        iconAnchor: [105, 11]
      });
    }

    // BLOCUL (apartament)
    markers.home = L.marker(HOME, { icon: chip("#34d399", "🏢 " + HOUSE_LABEL) })
      .addTo(map)
      .bindPopup("<b>" + HOUSE_LABEL + "</b><br>Aleea Rășinari nr. 4,"
        + " Cluj-Napoca<br>3 senzori conectați (demo)");

    // RAZA DE DETECTIE: cercul apartamentului - senzorii "vad" DOAR
    // in interior (cainele nu urmareste oameni in afara blocului)
    L.circle(HOME, {
      radius: DETECT_RADIUS_M,
      color: "#4f8cff",
      weight: 2,
      dashArray: "6 7",
      fillColor: "#4f8cff",
      fillOpacity: 0.10
    }).addTo(map).bindPopup(
      "<b>Raza de detecție</b><br>circa " + DETECT_RADIUS_M
      + " m = apartamentul<br>Senzorii nu detectează oamenii "
      + "în afara blocului (demo)");

    // Ana - se plimba doar putin, langa bloc (random, alta la fiecare
    // incarcare - nu se repeta)
    // markerele persoanelor = DOAR inauntru razei; daca au iesit,
    // markerul dispare de pe harta (senzorii nu le vad in afara)
    markers.ana = L.marker(posInApartment(),
      { icon: chip("#4f8cff", "Ana") })
      .bindPopup("<b>Ana</b> - pensionară<br>"
        + anaState(hourFloat()).s + " (demo)");
    markers.ioana = L.marker(posInApartment(),
      { icon: chip("#a78bfa", "Ioana") })
      .bindPopup("<b>Ioana</b> - 40 ani, 09:00-17:00 serviciu<br>"
        + ioanaState(hourFloat()).s + " (demo)");

    setInterval(tickDemo, 2600);
  }

  // pozitie IN INTERIORUL apartamentului (sub 25 m de centrul blocului)
  function posInApartment() {
    return posAt(HOME, rnd(0.00003, 0.0002), rnd(0, Math.PI * 2));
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
      markers.ana.setLatLng(posInApartment());
      markers.ana.setPopupContent("<b>Ana</b> - pensionară<br>"
        + st.an.s + " (detectat în apartament, demo)");
    }
    setVisible(markers.ioana, st.io.inside);
    if (markers.ioana && st.io.inside) {
      markers.ioana.setLatLng(posInApartment());
      markers.ioana.setPopupContent("<b>Ioana</b> - 40 ani,"
        + " 09:00-17:00<br>" + st.io.s + " (detectată în"
        + " apartament, demo)");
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

  /* -------- tema luminoasa / intunecata -------- */
  function initTheme() {
    var btn = $("theme-toggle");
    if (!btn) return;
    function apply() {
      var t = document.documentElement.dataset.theme || "dark";
      // iconita = tema CURENTA; titlul spune unde comuti
      btn.textContent = t === "dark" ? "🌙" : "☀️";
      btn.title = t === "dark"
        ? "Tema întunecată (apasă pentru luminoasă)"
        : "Tema luminoasă (apasă pentru întunecată)";
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = t === "dark" ? "#0B1220" : "#F4F7FC";
    }
    apply();
    btn.addEventListener("click", function () {
      var t = document.documentElement.dataset.theme === "light"
        ? "dark" : "light";
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem("bs-theme", t); } catch (e) { /* mod privat */ }
      apply();
    });
  }

  /* -------- boot -------- */
  document.addEventListener("DOMContentLoaded", function () {
    initTheme();
    initGeo();
    initMap();
    refreshStatus();
    refreshPoints();
    tickBpm();
    setInterval(tickBpm, 2500);
    setInterval(refreshStatus, 30000);
    setInterval(refreshPoints, 60000);
  });
})();
