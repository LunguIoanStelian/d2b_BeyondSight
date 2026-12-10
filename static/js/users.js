/* users page: create + delete (admin) */
(function () {
  "use strict";

  function showErr(msg) {
    var el = document.createElement("div");
    el.className = "alert alert-error";
    el.textContent = msg;
    var form = document.getElementById("user-form");
    if (form && form.parentNode) form.parentNode
      .insertBefore(el, form);
    setTimeout(function () { el.remove(); }, 5000);
  }

  var f = document.getElementById("user-form");
  if (f) {
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var fd = new FormData(f);
      fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: fd.get("email"),
          password: fd.get("password"),
          role: fd.get("role")
        })
      }).then(function (r) {
        return r.json().then(function (d) {
          if (d.ok) { window.location.reload(); }
          else { showErr(d.error || "Eroare la creare."); }
        });
      }).catch(function () { showErr("Eroare de rețea."); });
    });
  }

  document.querySelectorAll("[data-reset]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-reset");
      var pw = window.prompt("Parola nouă (minim 8 caractere):", "");
      if (!pw) return;
      fetch("/api/users/" + id + "/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ new_password: pw })
      }).then(function (r) {
        return r.json().then(function (d) {
          if (d.ok) {
            window.alert("Parolă resetată cu succes.");
          } else {
            showErr(d.error || "Eroare la resetare.");
          }
        });
      }).catch(function () { showErr("Eroare de rețea."); });
    });
  });

  document.querySelectorAll("[data-del]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-del");
      if (!window.confirm("Ștergi acest utilizator?")) return;
      fetch("/api/users/" + id, {
        method: "DELETE",
        credentials: "same-origin"
      }).then(function (r) {
        return r.json().then(function (d) {
          if (d.ok) { window.location.reload(); }
          else { showErr(d.error || "Eroare la ștergere."); }
        });
      }).catch(function () { showErr("Eroare de rețea."); });
    });
  });
})();
