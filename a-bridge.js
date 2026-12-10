  /* ---------------- cloud bridge ---------------- */
  /* Trips now live in Cloud Firestore. The cloud layer (src/cloud, src/ui) keeps
     state.trips up to date through Board.setTrips(). Nothing business-related is
     stored on the phone except Firestore's own offline cache. */
  function checkTrip(t, list, id) {
    var u = unitById(t && t.unit);
    var date = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parse(s)) === s; };
    if (!u) return "Unknown vehicle.";
    if (!date(t.from) || !date(t.to)) return "Pick the start and end date.";
    if (t.to < t.from) return "The return date is before the start date.";
    if (!t.customer) return "Add a customer or group name.";
    if (!t.route) return "Add the route.";
    if (!(t.pax >= 1 && t.pax <= u.seats)) return "Passengers must be between 1 and " + u.seats + " for this vehicle.";
    var x = list.filter(function (o) { return o.id !== id && o.unit === t.unit && o.from <= t.to && o.to >= t.from; })[0];
    return x ? "Not free: " + x.customer + " has this vehicle " + isoRange(x.from, x.to) + "." : "";
  }

  function load() {
    state.user = true;
    $("#liveNote").textContent = "Tap a free cell below to hold that vehicle for the day.";
    $("#hint").textContent = "Tap a free cell to add a trip. Drag across days to set a date range.";
    return Promise.resolve();
  }
  function refresh() { renderAll(); return Promise.resolve(); }

  /* two phones that were offline can both book the same vehicle; flag it once they sync */
  function showClashes() {
    var found = [], list = state.trips;
    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        var a = list[i], b = list[j];
        if (a.unit === b.unit && a.from <= b.to && a.to >= b.from) {
          found.push((unitById(a.unit) || { label: a.unit }).label + ": " + a.customer + " (" + isoRange(a.from, a.to) + ") and " +
            b.customer + " (" + isoRange(b.from, b.to) + ")");
        }
      }
    }
    var box = $("#clashBanner");
    box.hidden = !found.length;
    box.textContent = found.length ? "Double booking found: " + found.slice(0, 3).join("; ") + (found.length > 3 ? " …" : "") + ". Edit one of the trips to fix it." : "";
  }

