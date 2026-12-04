/* SmartPark — dashboard.js : live stats + Today / 7 days / Month tabs + quick check-out lookup */
(function () {
  'use strict';
  const session = window.SPRequireAuth();
  if (!session) return;
  const API = window.SmartParkAPI, fmt = window.SPFormat, esc = window.SPEsc;
  const $ = id => document.getElementById(id);
  const PERIOD_NAME = { today: 'Today', week: 'Last 7 days', month: 'This month' };
  const ICONS = { TWO_WHEELER: 'fa-motorcycle', CAR: 'fa-car', SUV: 'fa-truck-monster', TRUCK: 'fa-truck' };
  let period = 'today';
  let ticket = 0;

  document.querySelector('.page-head h1').textContent = 'Hello, ' + session.name.split(' ')[0] + ' 👋';

  function setBarLabel(label, i, n) {
    if (n <= 8) return label;
    return i % Math.ceil(n / 8) === 0 ? label : '';
  }

  function chartLabel(label, gran) {
    if (gran === 'hour') return label.slice(0, 2);
    const d = new Date(label + 'T00:00:00');
    return d.getDate() + '/' + (d.getMonth() + 1);
  }

  async function loadSummary() {
    const mine = ++ticket;
    try {
      const s = await API.dashboard.summary(period);
      if (mine !== ticket) return;      // a newer tab click already replaced this request
      const name = PERIOD_NAME[period];

      $('dashAvailable').textContent = s.counts.AVAILABLE || 0;
      $('dashAvailSub').innerHTML = '<i class="fa-solid fa-bolt"></i> of ' + s.totalSlots + ' slots · ' + s.occupancyRate + '% full';
      $('dashActive').textContent = s.activeBookings;
      $('dashRevenue').textContent = fmt.currency(s.revenue);
      $('dashRevenueLabel').textContent = s.revenueLabel + ' · ' + name;
      $('dashCheckIns').textContent = s.checkIns;
      $('dashCheckInsLabel').textContent = (s.scope === 'MINE' ? 'My check-ins' : 'Check-ins') + ' · ' + name;

      $('trendTitle').textContent = s.revenueLabel + ' — ' + name;
      $('trendSub').textContent = s.trendGranularity === 'hour' ? 'Per hour' : 'Per day';
      const max = Math.max(1, ...s.trend.map(t => t.amount));
      $('trendChart').innerHTML = s.trend.map((t, i) => `
        <div class="bar-chart__col">
          <div class="bar-chart__bar" data-val="${fmt.currency(t.amount)}" style="height:${Math.max(4, (t.amount / max) * 100)}%"></div>
          <div class="bar-chart__label">${esc(setBarLabel(chartLabel(t.label, s.trendGranularity), i, s.trend.length))}</div>
        </div>`).join('');

      $('summarySub').textContent = name + (s.scope === 'MINE' ? ' · your work only' : '');
      const methods = Object.entries(s.paymentMethods).filter(([, v]) => v > 0)
        .map(([k, v]) => k.charAt(0) + k.slice(1).toLowerCase() + ' ' + fmt.currency(v)).join(' · ') || '—';
      $('periodSummary').innerHTML =
        `<div><span>Completed sessions</span><b>${s.completedSessions}</b></div>
         <div><span>Average stay</span><b>${s.avgDurationMinutes ? fmt.duration(s.avgDurationMinutes) : '—'}</b></div>
         <div><span>Checked out, payment pending</span><b>${s.unpaidCheckouts}</b></div>
         <div><span>Payment split</span><b style="text-align:right;max-width:60%">${esc(methods)}</b></div>`;
    } catch (err) {
      window.SPToastError(err, 'Could not load dashboard');
    }
  }

  document.querySelectorAll('[data-period]').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('[data-period]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    period = btn.dataset.period;
    loadSummary();
  }));

  async function renderSlotPreview() {
    try {
      const slots = await API.slots.list();
      $('dashSlotPreview').innerHTML = slots.slice(0, 18).map(s => `
        <div class="slot ${s.status.toLowerCase()}" title="${esc(s.slotNumber)}">
          <i class="fa-solid ${ICONS[s.slotType]}"></i>
          <span class="slot__number">${esc(s.slotNumber)}</span>
          <span class="slot__type">${s.status.charAt(0) + s.status.slice(1).toLowerCase()}</span>
        </div>`).join('');
    } catch (err) { window.SPToastError(err, 'Could not load slots'); }
  }

  async function renderActivity() {
    try {
      const bookings = (await API.bookings.history()).slice(0, 5);
      const el = $('dashActivity');
      if (!bookings.length) { el.innerHTML = '<p class="text-muted text-sm">No activity yet.</p>'; return; }
      el.innerHTML = bookings.map(b => {
        const isActive = b.status === 'ACTIVE';
        return `<div class="activity-item">
          <div class="activity-item__icon" style="background:${isActive ? 'var(--available-bg)' : 'var(--brand-light)'};color:${isActive ? 'var(--available)' : 'var(--brand)'}">
            <i class="fa-solid ${isActive ? 'fa-right-to-bracket' : 'fa-right-from-bracket'}"></i>
          </div>
          <div>
            <div class="activity-item__text"><b>${esc(b.vehicleNumber)}</b> ${isActive ? 'checked in to' : 'checked out from'} <b>${esc(b.slotNumber)}</b></div>
            <div class="activity-item__time">${fmt.dateTime(isActive ? b.checkInTime : b.checkOutTime)}</div>
          </div></div>`;
      }).join('');
    } catch (err) { window.SPToastError(err, 'Could not load activity'); }
  }

  /* Quick check-out lookup: type part of a number -> parked matches with running fare */
  const idle = '<div class="empty-state__icon"><i class="fa-solid fa-car"></i></div><h4>Search a vehicle</h4><p>Enter a vehicle number to see its live session and running fare.</p>';
  let lookupTicket = 0, lookupTimer = null;
  $('quickLookup').addEventListener('input', e => {
    clearTimeout(lookupTimer);
    const val = e.target.value.trim();
    const box = $('quickLookupResult');
    const mine = ++lookupTicket;
    if (val.length < 2) { box.className = 'empty-state'; box.style.padding = '30px 10px'; box.innerHTML = idle; return; }
    lookupTimer = setTimeout(async () => {
      try {
        const parked = (await API.vehicles.list({ query: val })).filter(v => v.currentlyParked).slice(0, 3);
        const bookings = await Promise.all(parked.map(v => API.bookings.active(v.vehicleNumber)));
        if (mine !== lookupTicket) return;
        box.style.padding = '0';
        if (!bookings.length) {
          box.className = 'empty-state'; box.style.padding = '30px 10px';
          box.innerHTML = '<div class="empty-state__icon"><i class="fa-solid fa-circle-info"></i></div><h4>Not parked</h4><p>No parked vehicle matches “' + esc(val) + '”.</p>';
          return;
        }
        box.className = '';
        box.innerHTML = bookings.map(b => `
          <div class="activity-item" style="justify-content:space-between;align-items:center">
            <div><div class="activity-item__text"><b>${esc(b.vehicleNumber)}</b> · Slot <b>${esc(b.slotNumber)}</b></div>
              <div class="activity-item__time">In ${fmt.dateTime(b.checkInTime)} · fare so far <b>${fmt.currency(b.liveFareEstimate)}</b></div></div>
            <a class="btn btn-primary btn-sm" href="parking.html?vehicle=${encodeURIComponent(b.vehicleNumber)}">Check out</a>
          </div>`).join('');
      } catch (err) {
        if (mine === lookupTicket) window.SPToastError(err, 'Lookup failed');
      }
    }, 300);
  });

  loadSummary();
  renderSlotPreview();
  renderActivity();
})();
