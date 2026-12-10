/* d2b BeyondSight - harta, GPS, PWA */
(function () {
  "use strict";

  var DEMO_DEVICES = [
    { id: "Maria", label: "Maria (în oraș) — demo" },
    { id: "Andrei", label: "Andrei (la muncă) — demo" },
    { id: "Ana", label: "Vecina Ana — demo" }
  ];
  var HOME_LABEL = "Apartament — Elena e acasă";
  var DEMO_CENTER = [44.4268, 26.1025]; // Bucuresti, fallback
  var map = null;
  var demoMarkers = {};
  var demoTrails = {};
  var userMarker = null;

  function $(id) { return document.getElementById(id); }

  /* ---------------- harta ---------------- */
  function initMap() {
    if (typeof L === "undefined" || !$("map")) return;
    map = L.map("map", { zoomControl: true }).setView(DEMO_CENTER, 14);
    // tile Esri = fara cheie, politica permisa (tile.openstreetmap.org
    // a blocat app-ul cu 403 "usage policy"); dark = filtru CSS (.dark-map)
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/"
      + "World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri, HERE, Garmin, FAO, NOAA, USGS, "
        + "OpenStreetMap contributors",
      maxZoom: 20,
      className: "dark-map"
    }).addTo(map);

    DEMO_DEVICES.forEach(function (d, i) {
      // baze fixe, COMPACTE langa casa (zoom mare pe casa)
      var pos = [DEMO_CENTER[0] + (i - 1) * 0.0004,
        DEMO_CENTER[1] + ((i % 2) * 2 - 1) * 0.00035];
      var icon = L.divIcon({
        className: "",
        html: "<div style='background:linear-gradient(90deg,#4f8cff,"
          + "#22d3ee);color:#04102a;font-weight:700;font-size:11px;"
          + "padding:3px 7px;border-radius:999px;box-shadow:0 3px 10px"
          + " rgba(0,0,0,.5);white-space:nowrap'>" + d.id + "</div>",
        iconSize: [64, 22],
        iconAnchor: [32, 11]
      });
      var m = L.marker(pos, { icon: icon }).addTo(map)
        .bindPopup("<b>" + d.label + "</b><br>status: în randament demo");
      demoMarkers[d.id] = m;
      demoTrails[d.id] = L.polyline([pos], {
        color: i === 0 ? "#4f8cff" : i === 1 ? "#22d3ee" : "#a78bfa",
        weight: 2,
        opacity: 0.7
      }).addTo(map);
    });
    // MARKER CASA (Elena) - fix, cu iconita casa
    var homeIcon = L.divIcon({
      className: "",
      html: "<div style='background:#34d399;color:#04102a;font-weight:700;"
        + "font-size:11px;padding:3px 8px;border-radius:999px;"
        + "box-shadow:0 3px 10px rgba(0,0,0,.5);white-space:nowrap'>"
        + "🏢 Apartament · Elena</div>",
      iconSize: [132, 22],
      iconAnchor: [66, 11]
    });
    var homeMarker = L.marker(DEMO_CENTER, { icon: homeIcon }).addTo(map)
      .bindPopup("<b>" + HOME_LABEL + "</b><br>prezență detectată —"
        + " respirație în repaus normală (demo)");
    // ZOOM MARE pe casa (cerere Stelian): toate markerele intra in z16
    var group = L.featureGroup([homeMarker].concat(
      Object.keys(demoMarkers).map(function (k) { return demoMarkers[k]; })
    ));
    map.fitBounds(group.getBounds().pad(0.25), { maxZoom: 19 });
    // adancime minima garantata (cerere: APARTAMENT, nu strada mare)
    if (map.getZoom() < 18) map.setZoom(18);
    setTimeout(function () { map.invalidateSize(); }, 200);
  }

  function jitter(center, spread, seed) {
    var s = Math.sin(seed + Date.now() / 9973) * spread;
    var c = Math.cos(seed * 1.7 + Date.now() / 7919) * spread;
    return [center[0] + s, center[1] + c];
  }

  function tickDemo() {
    if (!map) return;
    DEMO_DEVICES.forEach(function (d, i) {
      var m = demoMarkers[d.id];
      if (!m) return;
      var cur = m.getLatLng();
      var nxt = [
        cur.lat + (Math.random() - 0.5) * 0.0002,
        cur.lng + (Math.random() - 0.5) * 0.0002
      ];
      m.setLatLng(nxt);
      var tr = demoTrails[d.id];
      var pts = tr.getLatLngs();
      pts.push(nxt);
      if (pts.length > 40) pts.shift();
      tr.setLatLngs(pts);
    });
  }

  /* ---------------- GPS real ---------------- */
  function geoStatus(text, cls) {
    var el = $("geo-status");
    if (el) el.textContent = text;
    var b = $("geo-badge");
    if (b) {
      b.textContent = "localizare: " + cls;
      b.className = "badge " + (cls === "granted" ? "badge-ok"
        : cls === "denied" ? "badge-err" : "badge-demo");
    }
  }

  function sendGps(pos, device) {
    return fetch("/api/gps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        device: device || "browser"
      })
    }).then(function (r) { return r.json(); });
  }

  function onGeo(pos) {
    var ll = [pos.coords.latitude, pos.coords.longitude];
    if (map) {
      if (!userMarker) {
        userMarker = L.circleMarker(ll, {
          radius: 9,
          color: "#34d399",
          weight: 3,
          fillColor: "#34d399",
          fillOpacity: 0.35
        }).addTo(map).bindPopup("<b>Poziția dumneavoastră</b>");
        map.setView(ll, 16);
      } else {
        userMarker.setLatLng(ll);
      }
    }
    geoStatus("Permisiune acordată. Precizie ~"
      + Math.round(pos.coords.accuracy) + " m. Punct trimis pe server.",
      "granted");
    sendGps(pos, "gps-browser").then(function () {
      refreshPoints();
    }).catch(function () {
      geoStatus("Permisiune acordată, dar trimiterea a eșuat.", "error");
    });
  }

  function requestGeo() {
    if (!navigator.geolocation) {
      geoStatus("Browserul nu suportă geolocalizare.", "unavailable");
      return;
    }
    geoStatus("Se cere permisiunea de la dispozitiv...", "asking");
    navigator.geolocation.getCurrentPosition(onGeo, function (err) {
      if (err.code === 1) {
        geoStatus("Permisiune REFUZATă. Activați-o din lacățul din "
          + "bara adresei.", "denied");
      } else {
        geoStatus("Localizarea nu a putut fi obținută (cod " + err.code
          + ").", "unavailable");
      }
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 });
  }

  function refreshPoints() {
    fetch("/api/gps", { credentials: "same-origin" })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.ok) return;
        var body = $("points-body");
        if (body) {
          var empty = document.getElementById("points-empty");
          if (empty) empty.remove();
          body.innerHTML = "";
          d.points.slice(0, 20).forEach(function (p) {
            var tr = document.createElement("tr");
            tr.innerHTML = "<td class='muted'>"
              + String(p.created_at || "").slice(0, 19).replace("T", " ")
              + "</td><td class='mono'>" + p.lat.toFixed(5)
              + "</td><td class='mono'>" + p.lng.toFixed(5)
              + "</td><td class='mono'>" + (p.accuracy
                ? Math.round(p.accuracy) + " m" : "-")
              + "</td><td>" + (p.device || "-")
              + "</td><td class='muted'>" + (p.email || "-") + "</td>";
            body.appendChild(tr);
          });
        }
        var k = $("kpi-points");
        if (k) k.textContent = d.points.length;
      }).catch(function () { /* reluare la urmatorul tick */ });
  }

  /* ---------------- PWA ---------------- */
  var deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    ["install-btn", "install-btn2"].forEach(function (id) {
      var b = $(id);
      if (b) b.hidden = false;
    });
  });

  function wireInstall(id) {
    var b = $(id);
    if (!b) return;
    b.addEventListener("click", function () {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function () {
          deferredPrompt = null;
          b.hidden = true;
        });
      }
    });
  }
  wireInstall("install-btn");
  wireInstall("install-btn2");

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function () { });
    });
  }

  /* ---------------- puls demo (fara smartwatch) ---------------- */
  var bpmHist = [];
  function tickBpm() {
    var el = $("bpm-value");
    if (!el) return;                 // nu e pe pagina asta
    var base = 72 + Math.round(Math.sin(Date.now() / 21000) * 4);
    var bpm = base + Math.round((Math.random() - 0.5) * 3);
    el.textContent = String(bpm);
    var br = $("br-value");
    if (br) br.textContent = String(15 + Math.round(Math.random() * 2));
    bpmHist.push(bpm);
    if (bpmHist.length > 40) bpmHist.shift();
    var cv = document.getElementById("bpm-spark");
    if (cv && cv.getContext) {
      var ctx = cv.getContext("2d");
      var w = cv.width, h = cv.height;
      ctx.clearRect(0, 0, w, h);
      var lo = 60, hi = 90;
      ctx.beginPath();
      bpmHist.forEach(function (v, i) {
        var x = (i / 39) * (w - 4) + 2;
        var y = h - 4 - ((v - lo) / (hi - lo)) * (h - 8);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 2;
      ctx.stroke();
      // umplere usoara
      if (bpmHist.length > 1) {
        var lastX = ((bpmHist.length - 1) / 39) * (w - 4) + 2;
        ctx.lineTo(lastX, h);
        ctx.lineTo(2, h);
        ctx.closePath();
        ctx.fillStyle = "rgba(34,211,238,0.14)";
        ctx.fill();
      }
    }
  }

  /* ---------------- boot ---------------- */
  document.addEventListener("DOMContentLoaded", function () {
    initMap();
    var gb = $("gps-btn");
    if (gb) gb.addEventListener("click", requestGeo);
    if (map) {
      setInterval(tickDemo, 1600);
      setInterval(refreshPoints, 15000);
    }
    tickBpm();
    setInterval(tickBpm, 2500);
  });
})();
