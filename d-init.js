  window.appBack = function () {
    if (!drawer.hidden) { closeDrawer(); return true; }
    return false;
  };
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && iso(new Date()) !== iso(TODAY)) location.reload();
  });

  function fillVehicleOptions() {
    var sel = $("#bVehicle"), keep = sel.value;
    sel.textContent = "";
    UNITS.forEach(function (u) { sel.appendChild(el("option", { value: u.id, text: u.label + (u.reg ? " — " + u.reg : "") })); });
    if (keep) sel.value = keep;
  }

  /* the cloud layer talks to the board through this object */
  window.Board = {
    UNITS: UNITS, FLEET: FLEET, unitById: unitById, iso: iso, parse: parse, isoRange: isoRange, fmtLong: fmtLong, fmtShort: fmtShort,
    TODAY: TODAY, toast: toast, el: el, clash: clash, checkTrip: checkTrip, money: money,
    openDrawer: openDrawer, closeDrawer: closeDrawer,
    setTrips: function (list) { state.trips = list; renderAll(); showClashes(); },
    setDrivers: function (list) {
      var sel = $("#bDriver"), keep = sel.value;
      sel.textContent = "";
      sel.appendChild(el("option", { value: "", text: "— not assigned —" }));
      list.forEach(function (d) { sel.appendChild(el("option", { value: d.id, text: d.name + (d.phone ? " · " + d.phone : "") })); });
      sel.value = keep;
    },
    setCustomers: function (list) {
      var dl = $("#customerList");
      dl.textContent = "";
      list.forEach(function (c) { dl.appendChild(el("option", { value: c.name })); });
    },
    setRegs: function (map) {
      UNITS.forEach(function (u) { if (map && map[u.id] !== undefined) u.reg = map[u.id]; });
      fillVehicleOptions();
      renderAll();
    },
    refresh: renderAll
  };

  defaults();
  bind();
  startClock();
  load().then(function () {
    renderAll();
    runFinder();
  });
})();
