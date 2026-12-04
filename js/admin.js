/* ============================================================
   SmartPark — admin.js  (admin.html)
   ============================================================ */

(function () {
  'use strict';
  const API = window.SmartParkAPI;
  const fmt = window.SPFormat;

  const root = document.getElementById('adminRoot');
  if (!root) return;
  if (!window.SPRequireRole('ADMIN')) return;
  const esc = window.SPEsc;
  const me = window.SmartParkAPI.session.get();

  function paintStatCards(stats) {
    document.getElementById('adminTotalSlots').textContent = stats.totalSlots;
    document.getElementById('adminOccupancy').textContent = stats.occupancyRate + '%';
    document.getElementById('adminRevenue').textContent = fmt.currency(stats.revenue);
    document.getElementById('adminActive').textContent = stats.activeBookings;
  }

  function paintOccupancyRing(stats) {
    const circle = document.getElementById('occupancyRingValue');
    const R = 58;
    const circumference = 2 * Math.PI * R;
    const pct = stats.occupancyRate / 100;
    circle.setAttribute('stroke-dasharray', circumference);
    circle.setAttribute('stroke-dashoffset', circumference * (1 - pct));
    document.getElementById('occupancyRingLabel').textContent = stats.occupancyRate + '%';

    const legend = document.getElementById('occupancyLegend');
    const rows = [
      ['available', 'Available', stats.counts.AVAILABLE || 0],
      ['occupied', 'Occupied', stats.counts.OCCUPIED || 0],
      ['reserved', 'Reserved', stats.counts.RESERVED || 0],
      ['maintenance', 'Maintenance', stats.counts.MAINTENANCE || 0]
    ];
    legend.innerHTML = rows.map(([cls, label, count]) => `
      <div class="occupancy-legend__row">
        <span class="occupancy-legend__dot slot-legend__swatch ${cls}"></span>
        ${label} <b>${count}</b>
      </div>
    `).join('');
  }

  function paintRevenueBarChart(week) {
    const entries = week.trend.map(t => [t.label, t.amount]);
    const totals = entries.map(([, v]) => v);
    const max = Math.max(...totals, 50);
    const chart = document.getElementById('revenueBarChart');
    chart.innerHTML = entries.map(([dateStr, amount]) => `
      <div class="bar-chart__col">
        <div class="bar-chart__bar" data-val="${fmt.currency(amount)}" style="height:${Math.max(4, (amount / max) * 100)}%"></div>
        <div class="bar-chart__label">${new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short' })}</div>
      </div>
    `).join('');
  }

  function paintVehicleTypeDonut(vehicles) {
    const counts = { TWO_WHEELER: 0, CAR: 0, SUV: 0, TRUCK: 0 };
    vehicles.forEach(v => { counts[v.vehicleType] = (counts[v.vehicleType] || 0) + 1; });
    const total = vehicles.length || 1;
    const colors = { TWO_WHEELER: '#2F6FED', CAR: '#12B76A', SUV: '#F79009', TRUCK: '#F04438' };

    let offset = 0;
    const stops = Object.keys(counts).map(key => {
      const pct = (counts[key] / total) * 100;
      const seg = `${colors[key]} ${offset}% ${offset + pct}%`;
      offset += pct;
      return seg;
    });
    document.getElementById('vehicleDonut').style.background = `conic-gradient(${stops.join(',')})`;

    const legend = document.getElementById('vehicleDonutLegend');
    legend.innerHTML = Object.keys(counts).map(key => `
      <div class="occupancy-legend__row">
        <span class="occupancy-legend__dot" style="background:${colors[key]}"></span>
        ${fmt.typeLabel(key)} <b>${counts[key]}</b>
      </div>
    `).join('');
  }

  function paintActivityFeed(bookings) {
    const recent = bookings.slice(0, 6);
    const feed = document.getElementById('activityFeed');
    if (!recent.length) {
      feed.innerHTML = '<div class="empty-state"><div class="empty-state__icon"><i class="fa-solid fa-clock"></i></div><h4>No activity yet</h4><p>Check-ins and check-outs will show up here.</p></div>';
      return;
    }
    feed.innerHTML = recent.map(b => {
      const isActive = b.status === 'ACTIVE';
      return `
      <div class="activity-item">
        <div class="activity-item__icon" style="background:${isActive ? 'var(--available-bg)' : 'var(--brand-light)'};color:${isActive ? 'var(--available)' : 'var(--brand)'}">
          <i class="fa-solid ${isActive ? 'fa-right-to-bracket' : 'fa-right-from-bracket'}"></i>
        </div>
        <div>
          <div class="activity-item__text"><b>${esc(b.vehicleNumber)}</b> ${isActive ? 'checked in to' : 'checked out from'} slot <b>${esc(b.slotNumber)}</b></div>
          <div class="activity-item__time">${fmt.dateTime(isActive ? b.checkInTime : b.checkOutTime)}</div>
        </div>
      </div>`;
    }).join('');
  }

  function paintSlotManagement(slots) {
    const tbody = document.getElementById('slotManageBody');
    tbody.innerHTML = slots.map(s => `
      <tr>
        <td class="cell-strong">${s.slotNumber}</td>
        <td class="cell-muted">${s.floor}</td>
        <td><span class="badge badge-neutral">${fmt.typeLabel(s.slotType)}</span></td>
        <td class="cell-muted">${fmt.currency(s.hourlyRate)}/hr <button class="btn btn-ghost btn-icon" data-rate="${s.id}" data-current="${s.hourlyRate}" title="Edit rate"><i class="fa-solid fa-pen"></i></button></td>
        <td><span class="badge badge-${s.status.toLowerCase()}">${s.status.charAt(0) + s.status.slice(1).toLowerCase()}</span></td>
        <td>
          <div class="row-actions">
            ${s.status === 'MAINTENANCE'
              ? `<button class="btn btn-success btn-sm" data-restore="${s.id}">Restore</button>`
              : s.status === 'AVAILABLE'
              ? `<button class="btn btn-secondary btn-sm" data-maintain="${s.id}">Set maintenance</button>`
              : `<span class="text-muted text-sm">In use</span>`}
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-rate]').forEach(btn => btn.addEventListener('click', () => {
      askValue('Edit hourly rate', 'New rate (₹ per hour)', btn.dataset.current, async v => {
        await API.slots.updateRate(Number(btn.dataset.rate), Number(v));
        window.SPToast('success', 'Hourly rate updated.', 'Slot updated');
        await fetchAndRenderAll();
      });
    }));
    tbody.querySelectorAll('[data-maintain]').forEach(btn => btn.addEventListener('click', async () => {
      const ok = await window.SPConfirm({
        title: 'Set slot to maintenance?',
        message: 'This slot will be taken out of rotation immediately and will not accept new check-ins.',
        confirmText: 'Set maintenance'
      });
      if (!ok) return;
      try {
        await API.slots.updateStatus(Number(btn.dataset.maintain), 'MAINTENANCE'); // Real call: PUT /slots/{id}/status
        window.SPToast('info', 'Slot marked for maintenance.', 'Slot updated');
        await fetchAndRenderAll();
      } catch (err) {
        window.SPToastError(err);
      }
    }));
    tbody.querySelectorAll('[data-restore]').forEach(btn => btn.addEventListener('click', async () => {
      try {
        await API.slots.updateStatus(Number(btn.dataset.restore), 'AVAILABLE');
        window.SPToast('success', 'Slot restored to available.', 'Slot updated');
        await fetchAndRenderAll();
      } catch (err) {
        window.SPToastError(err);
      }
    }));
  }

  /* ---------- tiny "enter one value" dialog (used for slot rate) ---------- */
  let valueHandler = null;
  function askValue(title, label, current, handler) {
    document.getElementById('valueTitle').textContent = title;
    document.getElementById('valueLabel').textContent = label;
    document.getElementById('valueInput').value = current;
    valueHandler = handler;
    window.SPModal.open('valueModal');
  }
  document.getElementById('valueForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await valueHandler(document.getElementById('valueInput').value.trim());
      window.SPModal.close('valueModal');
    } catch (err) { window.SPToastError(err, 'Could not save'); }
  });

  document.getElementById('exportBtn').addEventListener('click', async () => {
    try { await API.reports.downloadBookingsCsv({}); }
    catch (err) { window.SPToastError(err, 'Export failed'); }
  });

  /* ---------- staff accounts ---------- */
  let staff = [];
  let editingStaff = null;

  function paintStaff() {
    document.getElementById('staffBody').innerHTML = staff.map(u => `
      <tr>
        <td class="cell-strong">${esc(u.name)}${u.id === me.id ? ' <span class="text-muted">(you)</span>' : ''}</td>
        <td class="cell-muted">${esc(u.username)}</td>
        <td><span class="badge ${u.role === 'ADMIN' ? 'badge-reserved' : 'badge-neutral'}">${fmt.roleLabel(u.role)}</span></td>
        <td class="cell-muted">${esc(u.phone) || '<span title="No mobile: this user cannot use OTP password reset">—</span>'}</td>
        <td class="cell-muted">${u.lastLogin ? fmt.dateTime(u.lastLogin) : 'Never'}</td>
        <td>${u.active ? '<span class="badge badge-available">Active</span>' : '<span class="badge badge-maintenance">Deactivated</span>'}</td>
        <td><div class="row-actions">
          <button class="btn btn-ghost btn-icon" data-sedit="${u.id}" title="Edit"><i class="fa-solid fa-pen"></i></button>
          <button class="btn btn-ghost btn-icon" data-spass="${u.id}" title="Reset password"><i class="fa-solid fa-key"></i></button>
          ${u.id === me.id ? '' : `<button class="btn btn-ghost btn-icon" data-stoggle="${u.id}" title="${u.active ? 'Deactivate' : 'Activate'}"><i class="fa-solid ${u.active ? 'fa-user-slash' : 'fa-user-check'}"></i></button>`}
        </div></td>
      </tr>`).join('');
  }

  async function loadStaff() {
    try { staff = await API.users.list(); paintStaff(); }
    catch (err) { window.SPToastError(err, 'Could not load staff'); }
  }

  function openStaffModal(user) {
    editingStaff = user || null;
    document.getElementById('staffForm').reset();
    document.getElementById('staffModalTitle').textContent = user ? 'Edit staff' : 'Add staff';
    document.getElementById('sUser').disabled = !!user;
    document.getElementById('sPassField').style.display = user ? 'none' : 'block';
    if (user) {
      document.getElementById('sName').value = user.name;
      document.getElementById('sUser').value = user.username;
      document.getElementById('sRole').value = user.role;
      document.getElementById('sPhone').value = user.phone || '';
      document.getElementById('sRole').disabled = user.id === me.id;
    } else document.getElementById('sRole').disabled = false;
    window.SPModal.open('staffModal');
  }

  document.getElementById('addStaffBtn').addEventListener('click', () => openStaffModal(null));

  document.getElementById('staffForm').addEventListener('submit', async e => {
    e.preventDefault();
    const phoneRaw = document.getElementById('sPhone').value.trim();
    const phone = phoneRaw ? window.SPNormalizePhone(phoneRaw) : '';
    if (phoneRaw && !phone) { window.SPToast('error', 'Enter a valid 10-digit mobile number.'); return; }
    const payload = { name: document.getElementById('sName').value.trim(), role: document.getElementById('sRole').value, phone };
    try {
      if (editingStaff) await API.users.update(editingStaff.id, payload);
      else await API.users.create(Object.assign(payload, { username: document.getElementById('sUser').value.trim(), password: document.getElementById('sPass').value }));
      window.SPModal.close('staffModal');
      window.SPToast('success', editingStaff ? 'Staff updated.' : 'Staff account created.', 'Saved');
      await loadStaff();
    } catch (err) { window.SPToastError(err, 'Could not save staff'); }
  });

  document.getElementById('staffBody').addEventListener('click', e => {
    const edit = e.target.closest('[data-sedit]'), pass = e.target.closest('[data-spass]'), tog = e.target.closest('[data-stoggle]');
    if (edit) openStaffModal(staff.find(u => u.id === Number(edit.dataset.sedit)));
    if (pass) {
      const u = staff.find(x => x.id === Number(pass.dataset.spass));
      askValue('Reset password for ' + u.name, 'New temporary password', '', async v => {
        await API.users.resetPassword(u.id, v);
        window.SPToast('success', 'Password reset. Share it with ' + u.name + ' securely.', 'Password updated');
      });
    }
    if (tog) {
      const u = staff.find(x => x.id === Number(tog.dataset.stoggle));
      window.SPConfirm({
        title: (u.active ? 'Deactivate ' : 'Activate ') + u.name + '?',
        message: u.active ? 'They will be signed out and unable to log in until reactivated.' : 'They will be able to log in again.',
        confirmText: u.active ? 'Deactivate' : 'Activate'
      }).then(async ok => {
        if (!ok) return;
        try { await API.users.update(u.id, { active: !u.active }); await loadStaff(); }
        catch (err) { window.SPToastError(err); }
      });
    }
  });

  /** Fetches everything the dashboard needs in parallel — all real backend calls. */
  async function fetchAndRenderAll() {
    try {
      const [stats, week, vehicles, bookings, slots] = await Promise.all([
        API.dashboard.summary('today'),
        API.dashboard.summary('week'),
        API.vehicles.list(),
        API.bookings.history(),
        API.slots.list()
      ]);
      paintStatCards(stats);
      paintOccupancyRing(stats);
      paintRevenueBarChart(week);
      paintVehicleTypeDonut(vehicles);
      paintActivityFeed(bookings);
      paintSlotManagement(slots);
    } catch (err) {
      window.SPToastError(err, 'Could not load dashboard data');
    }
  }

  loadStaff();
  window.SPLoading.table(document.getElementById('slotManageBody'), 6, 6, fetchAndRenderAll);
  setInterval(fetchAndRenderAll, 10000);
})();
