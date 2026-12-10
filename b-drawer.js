  var totalTouched = false;
  function money(n) { return "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 }); }
  function drawerMoney(t) {
    var box = $("#bMoney");
    if (!t || !window.Cloud) { box.hidden = true; return; }
    var m = window.Cloud.tripMoney(t.id);
    box.hidden = false;
    box.textContent = "Total " + money(m.total) + " · Received " + money(m.received) + " · Balance " + money(m.balance);
  }
  function openDrawer(opts) {
    var t = opts.trip ? tripById(opts.trip) : null;
    state.editing = t ? t.id : null;
    state.base = t ? JSON.parse(JSON.stringify(t)) : null;   // copy taken now, used to spot edits made on other phones
    state.force = false;
    $("#drawerTitle").textContent = t ? "Trip details" : "Hold a vehicle";
    $("#drawerKicker").innerHTML = '<span class="dot"></span>' + (t ? "Edit trip" : "New hold");
    $("#bVehicle").value = t ? t.unit : (opts.unit || UNITS[0].id);
    var selectedUnit = unitById($("#bVehicle").value);
    $("#bPax").max = selectedUnit.seats;
    $("#bFrom").value = t ? t.from : (opts.from || iso(TODAY));
    $("#bTo").value = t ? t.to : (opts.to || opts.from || iso(TODAY));
    $("#bCustomer").value = t ? t.customer : "";
    $("#bDest").value = t ? (t.route || "") : "";
    $("#bPax").value = t ? (t.pax || "") : Math.min(40, selectedUnit.seats);
    $("#bPhone").value = t ? (t.phone || "") : "";
    $("#bNote").value = t ? (t.note || "") : "";
    $("#bPrice").value = t && t.pricePerPerson != null ? t.pricePerPerson : "";
    $("#bTotal").value = t && t.totalAmount != null ? t.totalAmount : "";
    totalTouched = !!(t && t.totalAmount != null && Number(t.totalAmount) !== Number(t.pricePerPerson || 0) * Number(t.pax || 0));
    $("#bDriver").value = t ? (t.driverId || "") : "";
    if ($("#bDriver").value !== (t ? (t.driverId || "") : "")) $("#bDriver").value = "";
    $("#bAdvance").value = "";
    $("#advField").hidden = !!t;
    $("#bItin").value = t ? (t.itinerary || "") : "";
    $("#bFood").value = t ? (t.foodDetails || "") : "";
    $("#bStay").value = t ? (t.stayDetails || "") : "";
    $("#bError").textContent = "";
    $("#bStatus").value = t ? t.status : "Confirmed";
    $("#formHelp").textContent = "Saved to the cloud and shown on all your devices.";
    $("#deleteTrip").hidden = !t;
    $("#openFile").hidden = !t;
    $("#bSubmit").hidden = false;
    $("#bSubmit").disabled = false;
    $("#bSubmit").textContent = t ? "Save changes" : "Save trip";
    drawerMoney(t);
    updateWa();
    scrim.hidden = false;
    drawer.hidden = false;
    setTimeout(function () { $("#bCustomer").focus(); }, 60);
  }
  function closeDrawer() {
    drawer.hidden = true;
    scrim.hidden = true;
    state.editing = null;
  }

  function num(id) { var v = $(id).value; return v === "" ? null : Number(v); }
  function tripDraft() {
    var pax = parseInt($("#bPax").value, 10) || 0;
    var price = num("#bPrice");
    var total = num("#bTotal");
    if (total === null && price !== null) total = price * pax;
    return {
      unit: $("#bVehicle").value,
      from: $("#bFrom").value,
      to: $("#bTo").value,
      customer: $("#bCustomer").value.trim(),
      route: $("#bDest").value.trim(),
      pax: pax,
      phone: $("#bPhone").value.trim(),
      note: $("#bNote").value.trim(),
      status: $("#bStatus").value,
      pricePerPerson: price,
      totalAmount: total,
      driverId: $("#bDriver").value,
      itinerary: $("#bItin").value.trim(),
      foodDetails: $("#bFood").value.trim(),
      stayDetails: $("#bStay").value.trim(),
      advance: num("#bAdvance") || 0
    };
  }

