    var saving = false;
    function autoTotal() {
      if (totalTouched) return;
      var p = num("#bPrice"), n = parseInt($("#bPax").value, 10) || 0;
      $("#bTotal").value = p === null ? "" : String(p * n);
    }
    $("#bPrice").addEventListener("input", autoTotal);
    $("#bPax").addEventListener("input", autoTotal);
    $("#bTotal").addEventListener("input", function () { totalTouched = this.value !== ""; if (!totalTouched) autoTotal(); });
    $("#bCustomer").addEventListener("change", function () {
      var c = window.Cloud && window.Cloud.findCustomer($("#bCustomer").value);
      if (c && !$("#bPhone").value) { $("#bPhone").value = c.phone || ""; updateWa(); }
    });
    $("#openFile").addEventListener("click", function () {
      var id = state.editing;
      closeDrawer();
      if (id && window.Cloud) window.Cloud.openTripFile(id);
    });

    $("#bookingForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (saving || !$("#bookingForm").reportValidity()) return;
      var d = tripDraft();
      var err = $("#bError");
      if (!d.from || !d.to) { err.textContent = "Pick the start and end date."; return; }
      if (d.to < d.from) { err.textContent = "The return date is before the start date."; return; }
      if (!d.customer) { err.textContent = "Add a customer or group name."; return; }
      if (!d.route) { err.textContent = "Add the route."; return; }
      if (!d.phone) { err.textContent = "Add a contact number."; return; }
      var selectedUnit = unitById(d.unit);
      if (!selectedUnit || d.pax < 1 || d.pax > selectedUnit.seats) {
        err.textContent = "Enter a passenger count within this vehicle's capacity.";
        return;
      }
      var x = clash(d.unit, d.from, d.to, state.editing);
      if (x) { err.textContent = "Not free: " + x.customer + " has this vehicle " + isoRange(x.from, x.to) + "."; return; }

      var editing = state.editing, advance = d.advance;
      delete d.advance;
      saving = true;
      $("#bSubmit").disabled = true;
      var result;
      try { result = window.Cloud.saveTrip(editing, state.base, d, { advance: advance, force: state.force }); }
      catch (x2) { saving = false; $("#bSubmit").disabled = false; err.textContent = x2.message; return; }
      Promise.resolve(result).then(function (res) {
        saving = false;
        $("#bSubmit").disabled = false;
        if (res && res.conflict) {
          state.force = true;
          $("#bSubmit").textContent = "Overwrite anyway";
          err.textContent = "Another device changed this trip (" + res.conflict.join(", ") + ") while you had it open. Close and reopen to see the latest, or press Overwrite anyway.";
          return;
        }
        closeDrawer();
        toast(editing ? "Trip updated" : "Trip saved");
        state.view.y = parse(d.from).getFullYear();
        state.view.m = parse(d.from).getMonth();
        state.pick = d.from;
        renderAll();
      }).catch(function (x3) { saving = false; $("#bSubmit").disabled = false; err.textContent = x3.message || "Could not save."; });
    });

    $("#deleteTrip").addEventListener("click", function () {
      if (!state.editing) return;
      if (!confirm("Move this trip to the recycle bin? Its payments, expenses and passengers go with it. You can restore it from Settings.")) return;
      window.Cloud.deleteTrip(state.editing);
      closeDrawer();
      toast("Trip moved to the recycle bin");
    });

