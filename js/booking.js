/* ============================================================
   SmartPark — booking.js  (booking.html)
   Step 1: vehicle details  ->  Step 2: GET /slots/available?type=
   ->  Step 3: confirm  ->  POST /bookings (check-in)
   ============================================================ */

(function () {
  'use strict';
  const API = window.SmartParkAPI;
  const fmt = window.SPFormat;

  const wizard = document.getElementById('bookingWizard');
  if (!wizard) return;
  window.SPRequireAuth();

  const ICONS = { TWO_WHEELER: 'fa-motorcycle', CAR: 'fa-car', SUV: 'fa-truck-monster', TRUCK: 'fa-truck' };

  let step = 1;
  let draft = { vehicleNumber: '', ownerName: '', ownerPhone: '', vehicleType: 'CAR', slotId: null };
  let availableSlotsCache = [];

  const steps = document.querySelectorAll('.wiz-step');
  const dots = document.querySelectorAll('.wiz-dot');

  async function goTo(n) {
    step = n;
    steps.forEach(s => s.classList.toggle('is-active', Number(s.dataset.step) === n));
    dots.forEach(d => {
      const ds = Number(d.dataset.step);
      d.classList.toggle('done', ds < n);
      d.classList.toggle('active', ds === n);
    });
    if (n === 2) await renderSlotPicker();
    if (n === 3) renderConfirmSummary();
    window.scrollTo({ top: wizard.offsetTop - 100, behavior: 'smooth' });
  }

  /* -------- Step 1 -------- */
  const toStep2Btn = document.getElementById('toStep2Btn');
  toStep2Btn.addEventListener('click', async () => {
    const numberField = document.getElementById('bkVehicleNumberField');
    numberField.classList.remove('has-error');

    const vehicleNumber = window.SPNormalizePlate(document.getElementById('bkVehicleNumber').value.trim());
    if (!window.SPValidatePlate(vehicleNumber)) {
      numberField.classList.add('has-error');
      window.SPToast('error', 'Enter a valid Indian vehicle number, e.g. RJ19AB1234.');
      return;
    }
    draft.vehicleNumber = vehicleNumber;
    draft.ownerName = document.getElementById('bkOwnerName').value.trim();
    const phone = window.SPNormalizePhone(document.getElementById('bkOwnerPhone').value);
    if (!phone) {
      document.getElementById('bkOwnerPhone').closest('.field').classList.add('has-error');
      window.SPToast('error', 'Enter a valid 10-digit mobile number — an OTP will be sent to it.');
      return;
    }
    draft.ownerPhone = phone;
    draft.vehicleType = document.getElementById('bkVehicleType').value;

    toStep2Btn.disabled = true;
    const original = toStep2Btn.innerHTML;
    toStep2Btn.innerHTML = '<span class="spinner"></span> Checking…';
    try {
      let existing = null;
      try {
        existing = await API.bookings.active(draft.vehicleNumber); // GET /bookings/active
      } catch (err) {
        if (err.status !== 404) throw err;
      }
      if (existing) {
        window.SPToast('warn', draft.vehicleNumber + ' already has an active booking in slot ' + existing.slotNumber + '.', 'Already parked');
        return;
      }
      await goTo(2);
    } catch (err) {
      window.SPToastError(err);
    } finally {
      toStep2Btn.disabled = false;
      toStep2Btn.innerHTML = original;
    }
  });

  /* -------- Step 2 -------- */
  const bkSlotGrid = document.getElementById('bkSlotGrid');

  function buildBkSlotEl(s) {
    const el = document.createElement('div');
    el.className = 'slot available' + (draft.slotId === s.id ? ' selected' : '');
    el.dataset.id = s.id;
    const icon = document.createElement('i');
    icon.className = 'fa-solid ' + ICONS[s.slotType];
    const number = document.createElement('span');
    number.className = 'slot__number';
    number.textContent = s.slotNumber;
    const floor = document.createElement('span');
    floor.className = 'slot__type';
    floor.textContent = s.floor;
    el.appendChild(icon);
    el.appendChild(number);
    el.appendChild(floor);
    return el;
  }

  function paintSlotPicker() {
    document.getElementById('bkSlotCount').textContent = availableSlotsCache.length + ' available for ' + fmt.typeLabel(draft.vehicleType);
    bkSlotGrid.innerHTML = '';
    if (!availableSlotsCache.length) {
      document.getElementById('bkSlotEmpty').style.display = 'block';
      document.getElementById('toStep3Btn').disabled = true;
      return;
    }
    document.getElementById('bkSlotEmpty').style.display = 'none';
    const fragment = document.createDocumentFragment();
    availableSlotsCache.forEach(s => fragment.appendChild(buildBkSlotEl(s)));
    bkSlotGrid.appendChild(fragment);
    document.getElementById('toStep3Btn').disabled = !draft.slotId;
  }

  /** Real call: GET /slots/available?type=... — the backend does the filtering, not us. */
  async function fetchAndPaintSlotPicker() {
    try {
      availableSlotsCache = await API.slots.available(draft.vehicleType);
      paintSlotPicker();
    } catch (err) {
      window.SPToastError(err, 'Could not load available slots');
    }
  }

  async function renderSlotPicker() {
    await window.SPLoading.wrap(bkSlotGrid, 'slot', 12, fetchAndPaintSlotPicker);
  }

  bkSlotGrid.addEventListener('click', e => {
    const tile = e.target.closest('.slot');
    if (!tile) return;
    draft.slotId = Number(tile.dataset.id);
    bkSlotGrid.querySelectorAll('.slot').forEach(s => s.classList.remove('selected'));
    tile.classList.add('selected');
    document.getElementById('toStep3Btn').disabled = false;
  });

  document.getElementById('backToStep1Btn').addEventListener('click', () => goTo(1));
  document.getElementById('toStep3Btn').addEventListener('click', () => {
    if (!draft.slotId) { window.SPToast('error', 'Select a parking slot to continue.'); return; }
    goTo(3);
  });

  /* -------- Step 3 -------- */
  const confirmBookingBtn = document.getElementById('confirmBookingBtn');
  const otp = window.SPOtp.mount(document.getElementById('bkOtp'), {
    onChange: verified => { confirmBookingBtn.disabled = !verified; }
  });

  function renderConfirmSummary() {
    otp.setPhone(draft.ownerPhone);
    const slot = availableSlotsCache.find(s => s.id === draft.slotId);
    document.getElementById('sumVehicle').textContent = draft.vehicleNumber;
    document.getElementById('sumOwner').textContent = draft.ownerName || '—';
    document.getElementById('sumPhone').textContent = draft.ownerPhone || '—';
    document.getElementById('sumType').textContent = fmt.typeLabel(draft.vehicleType);
    document.getElementById('sumSlot').textContent = slot.slotNumber + ' · ' + slot.floor;
    document.getElementById('sumRate').textContent = fmt.currency(slot.hourlyRate) + ' / hour';
    document.getElementById('sumTime').textContent = fmt.dateTime(Date.now());
  }

  document.getElementById('backToStep2Btn').addEventListener('click', () => goTo(2));

  confirmBookingBtn.addEventListener('click', async () => {
    if (!otp.isVerified()) { window.SPToast('warn', 'Verify the mobile number with the OTP first.'); return; }
    confirmBookingBtn.disabled = true;
    const original = confirmBookingBtn.innerHTML;
    confirmBookingBtn.innerHTML = '<span class="spinner"></span> Confirming…';

    try {
      // Real call: POST /bookings — this actually creates the row in MySQL and occupies the slot.
      const booking = await API.bookings.checkIn(Object.assign({}, draft, { otpToken: otp.token() }));
      await goTo(4);
      document.getElementById('successSlot').textContent = booking.slotNumber;
      document.getElementById('successVehicle').textContent = booking.vehicleNumber;
      document.getElementById('bookAnotherBtn').onclick = () => window.location.reload();
      document.getElementById('viewOnGridBtn').onclick = () => (window.location.href = 'parking.html');
      window.SPToast('success', booking.vehicleNumber + ' is now checked in.', 'Booking confirmed');
    } catch (err) {
      window.SPToastError(err, 'Booking failed');
      confirmBookingBtn.disabled = !otp.isVerified();
      confirmBookingBtn.innerHTML = original;
      if (err.status === 403) otp.reset();   // token no longer valid -> verify again
    }
  });

  goTo(1);
})();
