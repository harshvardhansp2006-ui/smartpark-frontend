/* ============================================================
   SmartPark — parking.js  (parking.html)
   Every action here hits the real backend:
     GET  /slots                      -> live grid
     POST /bookings                    -> check-in
     GET  /bookings/history?status=... -> find the active booking for a clicked occupied slot
     GET  /bookings/{id}/fare           -> real backend-computed running fare
     PUT  /bookings/{id}/checkout        -> check-out
     POST /payments                       -> payment
   ============================================================ */

(function () {
  'use strict';
  const API = window.SmartParkAPI;
  const fmt = window.SPFormat;

  const grid = document.getElementById('slotGrid');
  if (!grid) return;

  if (!window.SPRequireAuth()) return;

  let activeFloor = 'ALL';
  let activeType = 'ALL';
  let activeStatus = 'ALL';
  let searchTerm = ''; // kept as state (not a one-off DOM tweak) so it survives the periodic grid refresh below
  let selectedSlotId = null;
  let fareTickInterval = null;
  let fareRefreshInterval = null;
  let currentCheckoutBooking = null;
  let allSlots = [];

  const ICONS = { TWO_WHEELER: 'fa-motorcycle', CAR: 'fa-car', SUV: 'fa-truck-monster', TRUCK: 'fa-truck' };

  function buildSlotEl(s, index) {
    const el = document.createElement('div');
    el.className = 'slot ' + s.status.toLowerCase();
    el.dataset.id = s.id;
    el.style.animationDelay = Math.min(index * 15, 300) + 'ms';
    el.title = s.slotNumber + ' — ' + s.status;

    const icon = document.createElement('i');
    icon.className = 'fa-solid ' + ICONS[s.slotType];
    const number = document.createElement('span');
    number.className = 'slot__number';
    number.textContent = s.slotNumber;
    const type = document.createElement('span');
    type.className = 'slot__type';
    type.textContent = fmt.typeLabel(s.slotType);

    el.appendChild(icon);
    el.appendChild(number);
    el.appendChild(type);
    return el;
  }

  function paintGrid() {
    const q = searchTerm.trim().toUpperCase();
    const slots = allSlots.filter(s =>
      (activeFloor === 'ALL' || s.floor === activeFloor) &&
      (activeType === 'ALL' || s.slotType === activeType) &&
      (activeStatus === 'ALL' || s.status === activeStatus) &&
      (!q || s.slotNumber.toUpperCase().includes(q))
    );
    document.getElementById('slotCount').textContent = slots.length + ' slots';

    grid.innerHTML = '';
    if (!slots.length) {
      document.getElementById('slotEmpty').style.display = 'block';
    } else {
      document.getElementById('slotEmpty').style.display = 'none';
      const fragment = document.createDocumentFragment();
      slots.forEach((s, i) => fragment.appendChild(buildSlotEl(s, i)));
      grid.appendChild(fragment);
    }
    paintStats();
  }

  function paintStats() {
    const counts = { AVAILABLE: 0, OCCUPIED: 0, RESERVED: 0, MAINTENANCE: 0 };
    allSlots.forEach(s => { counts[s.status] = (counts[s.status] || 0) + 1; });
    document.getElementById('miniAvailable').textContent = counts.AVAILABLE;
    document.getElementById('miniOccupied').textContent = counts.OCCUPIED;
    document.getElementById('miniReserved').textContent = counts.RESERVED;
    document.getElementById('miniMaintenance').textContent = counts.MAINTENANCE;
  }

  /** GET /api/v1/slots — real, live data. */
  async function fetchAndPaintGrid() {
    try {
      allSlots = await API.slots.list();
      paintGrid();
    } catch (err) {
      window.SPToastError(err, 'Could not load slots');
    }
  }

  grid.addEventListener('click', e => {
    const tile = e.target.closest('.slot');
    if (!tile || !grid.contains(tile)) return;
    onSlotClick(Number(tile.dataset.id));
  });

  async function onSlotClick(id) {
    const slot = allSlots.find(s => s.id === id);
    if (!slot) return;

    if (slot.status === 'AVAILABLE') {
      selectedSlotId = id;
      openCheckInModal(slot);
    } else if (slot.status === 'OCCUPIED') {
      try {
        // Real backend has no "booking by slot" endpoint, so we ask for
        // active bookings (server-side filtered) and match the slot here.
        const activeBookings = await API.bookings.history({ status: 'ACTIVE' });
        const booking = activeBookings.find(b => b.slotId === id);
        if (booking) openCheckoutModal(booking, slot);
        else window.SPToast('warn', 'No active booking found for this slot.');
      } catch (err) {
        window.SPToastError(err);
      }
    } else if (slot.status === 'RESERVED') {
      window.SPToast('info', slot.slotNumber + ' is reserved. Choose another slot or clear it from Admin.', 'Slot reserved');
    } else {
      window.SPToast('warn', slot.slotNumber + ' is under maintenance and cannot be booked.', 'Unavailable');
    }
  }

  /* ---------------- Check-in modal (2-step: form -> summary) ---------------- */
  let checkinSlot = null;
  const ciSubmit = document.getElementById('checkinSubmitBtn');
  const ciOtp = window.SPOtp.mount(document.getElementById('ciOtp'), {
    onChange: verified => { ciSubmit.disabled = !verified; }
  });

  function openCheckInModal(slot) {
    checkinSlot = slot;
    document.getElementById('checkinSlotLabel').textContent = slot.slotNumber + ' · ' + slot.floor;
    document.getElementById('checkinSlotType').textContent = fmt.typeLabel(slot.slotType) + ' · ' + fmt.currency(slot.hourlyRate) + '/hr';
    document.getElementById('checkinForm').reset();
    document.getElementById('checkinVehicleType').value = slot.slotType;
    document.getElementById('checkinVehicleNumberField').classList.remove('has-error');
    ciOtp.reset(); ciOtp.setPhone(null);
    showCheckinStep('fields');
    window.SPModal.open('checkinModal');
  }

  function showCheckinStep(step) {
    document.getElementById('checkinFieldsStep').style.display = step === 'fields' ? 'block' : 'none';
    document.getElementById('checkinSummaryStep').style.display = step === 'summary' ? 'block' : 'none';
    document.getElementById('checkinContinueBtn').style.display = step === 'fields' ? 'inline-flex' : 'none';
    document.getElementById('checkinBackBtn').style.display = step === 'summary' ? 'inline-flex' : 'none';
    document.getElementById('checkinSubmitBtn').style.display = step === 'summary' ? 'inline-flex' : 'none';
  }

  function readCheckinForm() {
    return {
      vehicleNumber: window.SPNormalizePlate(document.getElementById('checkinVehicleNumber').value.trim()),
      ownerName: document.getElementById('checkinOwnerName').value.trim(),
      ownerPhone: window.SPNormalizePhone(document.getElementById('checkinOwnerPhone').value),
      vehicleType: document.getElementById('checkinVehicleType').value
    };
  }

  const checkinContinueBtn = document.getElementById('checkinContinueBtn');
  checkinContinueBtn.addEventListener('click', async () => {
    const data = readCheckinForm();
    const field = document.getElementById('checkinVehicleNumberField');
    field.classList.remove('has-error');

    if (!window.SPValidatePlate(data.vehicleNumber)) {
      field.classList.add('has-error');
      window.SPToast('error', 'Enter a valid Indian vehicle number, e.g. RJ19AB1234.');
      return;
    }

    if (!data.ownerPhone) {
      window.SPToast('error', 'Enter a valid 10-digit mobile number — an OTP will be sent to it.');
      return;
    }

    checkinContinueBtn.disabled = true;
    const original = checkinContinueBtn.innerHTML;
    checkinContinueBtn.innerHTML = '<span class="spinner spinner--dark"></span> Checking…';
    try {
      // Real call: GET /bookings/active — a 404 here just means "not parked", not an error.
      let existing = null;
      try {
        existing = await API.bookings.active(data.vehicleNumber);
      } catch (err) {
        if (err.status !== 404) throw err;
      }
      if (existing) {
        field.classList.add('has-error');
        window.SPToast('warn', 'This vehicle already has an active booking in slot ' + existing.slotNumber + '.');
        return;
      }
      document.getElementById('ciSumNumber').textContent = data.vehicleNumber;
      document.getElementById('ciSumOwner').textContent = data.ownerName || '—';
      document.getElementById('ciSumType').textContent = fmt.typeLabel(data.vehicleType);
      document.getElementById('ciSumSlot').textContent = checkinSlot.slotNumber + ' · ' + checkinSlot.floor;
      document.getElementById('ciSumRate').textContent = fmt.currency(checkinSlot.hourlyRate) + ' / hour';
      ciOtp.setPhone(data.ownerPhone);
      showCheckinStep('summary');
    } catch (err) {
      window.SPToastError(err);
    } finally {
      checkinContinueBtn.disabled = false;
      checkinContinueBtn.innerHTML = original;
    }
  });

  document.getElementById('checkinBackBtn').addEventListener('click', () => showCheckinStep('fields'));

  document.getElementById('checkinForm').addEventListener('submit', async e => {
    e.preventDefault();
    const data = readCheckinForm();
    if (!ciOtp.isVerified()) { window.SPToast('warn', 'Verify the mobile number with the OTP first.'); return; }
    const submitBtn = document.getElementById('checkinSubmitBtn');
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span> Checking in…';

    try {
      // Real call: POST /bookings — persists a new row AND flips the slot to OCCUPIED in MySQL.
      const booking = await API.bookings.checkIn({ ...data, slotId: selectedSlotId, otpToken: ciOtp.token() });
      window.SPModal.close('checkinModal');
      window.SPToast('success', booking.vehicleNumber + ' checked in to slot ' + booking.slotNumber + '.', 'Check-in complete');
      await fetchAndPaintGrid();
    } catch (err) {
      window.SPToastError(err, 'Check-in failed');
    } finally {
      submitBtn.disabled = !ciOtp.isVerified();
      submitBtn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Confirm check-in';
    }
  });

  /* ---------------- Check-out modal ---------------- */
  function openCheckoutModal(booking, slot) {
    currentCheckoutBooking = booking;
    document.getElementById('checkoutVehicle').textContent = booking.vehicleNumber;
    document.getElementById('checkoutSlot').textContent = booking.slotNumber + ' · ' + (slot ? slot.floor : '');
    document.getElementById('checkoutType').textContent = fmt.typeLabel(booking.vehicleType);
    document.getElementById('checkoutIn').textContent = fmt.dateTime(booking.checkInTime);
    document.getElementById('checkoutRate').textContent = fmt.currency((slot && slot.hourlyRate) || 0) + ' / hour';
    document.getElementById('paymentStep').style.display = 'none';
    document.getElementById('checkoutStep').style.display = 'block';
    document.getElementById('checkoutConfirmBtn').disabled = false;

    tickElapsedTime();
    refreshRealFare();
    clearInterval(fareTickInterval);
    clearInterval(fareRefreshInterval);
    fareTickInterval = setInterval(tickElapsedTime, 1000);
    fareRefreshInterval = setInterval(refreshRealFare, 3000); // real backend value, refreshed every few seconds

    window.SPModal.open('checkoutModal');
  }

  function tickElapsedTime() {
    if (!currentCheckoutBooking) return;
    document.getElementById('checkoutTimerValue').textContent = fmt.liveDuration(currentCheckoutBooking.checkInTime);
  }

  /** GET /bookings/{id}/fare — the ACTUAL backend fare calculation, not a client-side guess. */
  async function refreshRealFare() {
    if (!currentCheckoutBooking) return;
    try {
      const res = await API.bookings.fare(currentCheckoutBooking.id);
      document.getElementById('checkoutFareEstimate').textContent = fmt.currency(res.amount);
      document.getElementById('checkoutFareHours').textContent = 'Live rate from server';
    } catch (err) {
      // Non-fatal — the elapsed-time clock keeps ticking even if a single poll fails.
    }
  }

  document.getElementById('checkoutConfirmBtn').addEventListener('click', async () => {
    if (!currentCheckoutBooking) return;
    const btn = document.getElementById('checkoutConfirmBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Closing session…';

    try {
      // Real call: PUT /bookings/{id}/checkout — backend computes final duration + fare and persists it.
      const closed = await API.bookings.checkOut(currentCheckoutBooking.id);
      clearInterval(fareTickInterval);
      clearInterval(fareRefreshInterval);
      document.getElementById('checkoutStep').style.display = 'none';
      document.getElementById('paymentStep').style.display = 'block';
      document.getElementById('paymentAmount').textContent = fmt.currency(closed.totalAmount);
      document.getElementById('paymentDuration').textContent = fmt.duration(closed.durationMinutes);
      currentCheckoutBooking = closed;
      await fetchAndPaintGrid();
    } catch (err) {
      window.SPToastError(err, 'Check-out failed');
    } finally {
      btn.disabled = false;
      btn.innerHTML = 'Confirm check-out';
    }
  });

  document.querySelectorAll('.payment-method-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.payment-method-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  document.getElementById('payNowBtn').addEventListener('click', async () => {
    const methodBtn = document.querySelector('.payment-method-btn.active');
    const method = methodBtn ? methodBtn.dataset.method : 'CASH';
    const btn = document.getElementById('payNowBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Processing payment…';

    try {
      // Real call: POST /payments — persists a payments row linked to this booking.
      const payment = await API.payments.pay(currentCheckoutBooking.id, method);
      window.SPModal.close('checkoutModal');
      window.SPToast('success', 'Payment of ' + fmt.currency(payment.amount) + ' received via ' + method + '.', 'Payment successful');
      setTimeout(() => {
        window.location.href = 'receipt.html?bookingId=' + currentCheckoutBooking.id;
      }, 500);
    } catch (err) {
      window.SPToastError(err, 'Payment failed');
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-bolt"></i> Pay now';
    }
  });

  /* ---------------- Filters (client-side, instant) ---------------- */
  function wireFilterGroup(selector, setter) {
    document.querySelectorAll(selector).forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll(selector).forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        setter(btn.dataset.value);
        paintGrid();
      });
    });
  }
  wireFilterGroup('[data-floor-filter]', v => (activeFloor = v));
  wireFilterGroup('[data-type-filter]', v => (activeType = v));
  wireFilterGroup('[data-status-filter]', v => (activeStatus = v));

  document.getElementById('slotSearch').addEventListener('input', e => {
    // BUG FIX: this used to toggle element.style.display directly, which the
    // 6-second auto-refresh below would silently wipe out (it rebuilds the
    // whole grid from scratch). Now the search term is real state, applied
    // inside paintGrid() every time — so it survives every repaint.
    searchTerm = e.target.value;
    paintGrid();
  });

  async function openFromQuery() {
    const plate = new URLSearchParams(location.search).get('vehicle');
    if (!plate) return;
    try {
      const booking = await API.bookings.active(plate);
      openCheckoutModal(booking, allSlots.find(s => s.id === booking.slotId));
    } catch (err) {
      window.SPToastError(err, 'Vehicle not found');
    }
  }

  window.SPLoading.wrap(grid, 'slot', 18, async () => { await fetchAndPaintGrid(); await openFromQuery(); });
  setInterval(fetchAndPaintGrid, 6000); // real-time refresh from the database
})();
