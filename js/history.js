/* ============================================================
   SmartPark — history.js  (history.html)
   ============================================================ */

(function () {
  'use strict';
  const API = window.SmartParkAPI;
  const fmt = window.SPFormat;

  const tbody = document.getElementById('historyTableBody');
  if (!tbody) return;
  const session = window.SPRequireAuth();
  if (!session) return;
  const isAdmin = session.role === 'ADMIN';
  const esc = window.SPEsc;

  let statusFilter = 'ALL';
  let searchTerm = '';
  let allBookings = [];

  function statusBadge(status) {
    if (status === 'ACTIVE') return '<span class="badge badge-occupied">Active</span>';
    if (status === 'COMPLETED') return '<span class="badge badge-available">Completed</span>';
    return '<span class="badge badge-maintenance">Cancelled</span>';
  }

  function paintTable() {
    let bookings = allBookings;
    if (statusFilter !== 'ALL') bookings = bookings.filter(b => b.status === statusFilter);
    if (searchTerm) {
      const q = searchTerm.toUpperCase().replace(/[\s-]/g, '');
      bookings = bookings.filter(b => b.vehicleNumber.includes(q) || b.slotNumber.toUpperCase().replace('-', '').includes(q));
    }

    document.getElementById('historyCount').textContent = bookings.length + ' records';

    if (!bookings.length) {
      tbody.innerHTML = '';
      document.getElementById('historyEmpty').style.display = 'block';
      document.getElementById('historyTableWrap').style.display = 'none';
      return;
    }
    document.getElementById('historyEmpty').style.display = 'none';
    document.getElementById('historyTableWrap').style.display = 'block';

    tbody.innerHTML = bookings.map(b => `
      <tr>
        <td class="cell-muted">#${String(b.id).padStart(4, '0')}</td>
        <td><span class="cell-strong">${esc(b.vehicleNumber)}</span></td>
        <td>${esc(b.slotNumber)}</td>
        <td><span class="badge badge-neutral">${fmt.typeLabel(b.vehicleType)}</span></td>
        <td class="cell-muted">${fmt.dateTime(b.checkInTime)}</td>
        <td class="cell-muted">${b.checkOutTime ? fmt.dateTime(b.checkOutTime) : '—'}</td>
        <td ${b.status === 'ACTIVE' ? `data-active-checkin="${b.checkInTime}"` : ''}>${b.status === 'ACTIVE' ? fmt.liveDuration(b.checkInTime) : fmt.duration(b.durationMinutes)}</td>
        <td class="cell-strong">${b.totalAmount != null ? fmt.currency(b.totalAmount) : '—'}</td>
        <td>${statusBadge(b.status)}</td>
        ${isAdmin ? `<td class="cell-muted">${esc(b.checkedOutBy || b.checkedInBy || '—')}</td>` : ''}
        <td>
          <div class="row-actions">
            <button class="btn btn-ghost btn-icon" data-view="${b.id}" title="View details"><i class="fa-solid fa-eye"></i></button>
            ${b.status === 'COMPLETED' ? `<button class="btn btn-ghost btn-icon" data-receipt="${b.id}" title="Download receipt"><i class="fa-solid fa-file-arrow-down"></i></button>` : ''}
          </div>
        </td>
      </tr>
    `).join('');
  }

  function dateRange() {
    if (!isAdmin) return {};
    return { from: document.getElementById('fromDate').value, to: document.getElementById('toDate').value };
  }
  if (isAdmin) {
    ['fromDate', 'toDate'].forEach(id => document.getElementById(id).addEventListener('change', () => fetchAndPaintTable()));
    document.getElementById('exportCsvBtn').addEventListener('click', async () => {
      try { await API.reports.downloadBookingsCsv(Object.assign(dateRange(), { status: statusFilter === 'ALL' ? '' : statusFilter })); }
      catch (err) { window.SPToastError(err, 'Export failed'); }
    });
  }

  /** Real call: GET /bookings/history — fetched on load / date change; filters/search then run client-side. */
  async function fetchAndPaintTable() {
    try {
      allBookings = await API.bookings.history(dateRange());
      paintTable();
    } catch (err) {
      window.SPToastError(err, 'Could not load history');
    }
  }

  async function render() {
    await window.SPLoading.table(tbody, 10, 5, fetchAndPaintTable);
  }

  function tickActiveDurations() {
    tbody.querySelectorAll('td[data-active-checkin]').forEach(td => {
      td.textContent = fmt.liveDuration(td.dataset.activeCheckin);
    });
  }

  tbody.addEventListener('click', e => {
    const viewBtn = e.target.closest('[data-view]');
    const receiptBtn = e.target.closest('[data-receipt]');
    if (viewBtn) openDetail(Number(viewBtn.dataset.view));
    if (receiptBtn) downloadReceipt(Number(receiptBtn.dataset.receipt));
  });

  async function openDetail(id) {
    let b;
    try {
      b = await API.bookings.getById(id); // Real call: GET /bookings/{id}
    } catch (err) {
      window.SPToastError(err);
      return;
    }
    document.getElementById('detailVehicle').textContent = b.vehicleNumber;
    document.getElementById('detailSlot').textContent = b.slotNumber;
    document.getElementById('detailType').textContent = fmt.typeLabel(b.vehicleType);
    document.getElementById('detailIn').textContent = fmt.dateTime(b.checkInTime);
    document.getElementById('detailOut').textContent = b.checkOutTime ? fmt.dateTime(b.checkOutTime) : 'Still parked';
    document.getElementById('detailDuration').textContent = b.status === 'ACTIVE' ? fmt.liveDuration(b.checkInTime) + ' (live)' : fmt.duration(b.durationMinutes);
    document.getElementById('detailAmount').textContent = b.totalAmount != null ? fmt.currency(b.totalAmount) : 'Pending checkout';
    document.getElementById('detailStatus').innerHTML = statusBadge(b.status);

    const receiptBtn = document.getElementById('detailReceiptBtn');
    if (b.status === 'COMPLETED') {
      receiptBtn.style.display = 'inline-flex';
      receiptBtn.onclick = () => downloadReceipt(b.id);
    } else {
      receiptBtn.style.display = 'none';
    }
    window.SPModal.open('detailModal');
  }

  async function downloadReceipt(id) {
    let r;
    try {
      r = await API.payments.receipt(id); // Real call: GET /payments/{id}/receipt-data
    } catch (err) {
      window.SPToastError(err, 'Could not load receipt');
      return;
    }

    if (typeof window.jspdf === 'undefined') {
      window.SPToast('error', 'PDF library failed to load. Check your internet connection.');
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });

    doc.setFillColor(11, 18, 32);
    doc.rect(0, 0, 595, 90, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.text('SmartPark', 40, 45);
    doc.setFontSize(10);
    doc.setTextColor(180, 195, 220);
    doc.text('Parking Payment Receipt', 40, 62);

    doc.setTextColor(20, 20, 20);
    doc.setFontSize(11);
    doc.text('Receipt #: SP-' + String(r.bookingId).padStart(5, '0'), 40, 120);
    doc.text('Issued: ' + fmt.dateTime(Date.now()), 40, 138);

    doc.autoTable({
      startY: 160,
      theme: 'grid',
      headStyles: { fillColor: [47, 111, 237] },
      head: [['Field', 'Detail']],
      body: [
        ['Vehicle number', r.vehicleNumber],
        ['Vehicle type', fmt.typeLabel(r.vehicleType)],
        ['Parking slot', r.slotNumber],
        ['Check-in', fmt.dateTime(r.checkInTime)],
        ['Check-out', fmt.dateTime(r.checkOutTime)],
        ['Duration', fmt.duration(r.durationMinutes)],
        ['Payment method', r.paymentMethod || '—'],
        ['Transaction ref', r.transactionRef || '—']
      ]
    });

    const finalY = doc.lastAutoTable.finalY + 30;
    doc.setFontSize(13);
    doc.setTextColor(47, 111, 237);
    doc.text('Total paid: ' + fmt.currency(r.totalAmount), 40, finalY);
    doc.setFontSize(9);
    doc.setTextColor(120, 120, 120);
    doc.text('Thank you for parking with SmartPark. This is a system-generated receipt.', 40, finalY + 26);

    doc.save('SmartPark-Receipt-' + r.vehicleNumber + '.pdf');
    window.SPToast('success', 'Receipt downloaded for ' + r.vehicleNumber + '.', 'PDF generated');
  }

  document.querySelectorAll('[data-status-filter-h]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-status-filter-h]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      statusFilter = btn.dataset.value;
      paintTable();
    });
  });

  document.getElementById('historySearch').addEventListener('input', e => {
    searchTerm = e.target.value.trim();
    paintTable();
  });

  render();
  setInterval(tickActiveDurations, 1000);
  setInterval(fetchAndPaintTable, 15000);
})();
