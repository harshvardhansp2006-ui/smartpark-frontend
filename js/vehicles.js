/* ============================================================
   SmartPark — vehicles.js  (vehicles.html)
   ============================================================ */

(function () {
  'use strict';
  const API = window.SmartParkAPI;
  const fmt = window.SPFormat;

  const tbody = document.getElementById('vehiclesTableBody');
  if (!tbody) return;
  const session = window.SPRequireAuth();
  if (!session) return;
  const isAdmin = session.role === 'ADMIN';
  const esc = window.SPEsc;

  let editingId = null;
  let typeFilter = 'ALL';
  let searchTerm = '';
  let vehiclesCache = [];

  // Open from the top-bar search: vehicles.html?q=RJ19AB1234
  const preset = new URLSearchParams(location.search).get('q');
  if (preset) { searchTerm = preset; document.getElementById('vehicleSearch').value = preset; }

  function paintTable() {
    document.getElementById('vehicleCount').textContent = vehiclesCache.length + ' vehicles';

    if (!vehiclesCache.length) {
      tbody.innerHTML = '';
      document.getElementById('vehiclesEmpty').style.display = 'block';
      document.getElementById('vehiclesTableWrap').style.display = 'none';
      return;
    }
    document.getElementById('vehiclesEmpty').style.display = 'none';
    document.getElementById('vehiclesTableWrap').style.display = 'block';

    tbody.innerHTML = vehiclesCache.map(v => `
      <tr>
        <td><span class="cell-strong">${esc(v.vehicleNumber)}</span></td>
        <td>${esc(v.ownerName)}</td>
        <td class="cell-muted">${esc(v.ownerPhone) || '—'}</td>
        <td><span class="badge badge-neutral">${fmt.typeLabel(v.vehicleType)}</span></td>
        <td>${v.currentlyParked ? '<span class="badge badge-occupied">Parked · ' + esc(v.activeSlotNumber) + '</span>' : '<span class="badge badge-available">Not parked</span>'}</td>
        <td class="cell-muted">${v.visits} visits</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-ghost btn-icon" data-edit="${v.id}" title="Edit"><i class="fa-solid fa-pen"></i></button>
            ${isAdmin ? `<button class="btn btn-ghost btn-icon" data-delete="${v.id}" title="Remove"><i class="fa-solid fa-trash"></i></button>` : ''}
          </div>
        </td>
      </tr>
    `).join('');
  }

  /** Real calls: GET /vehicles?query=&vehicleType= (server-side filtering) + visit counts come from the same query. */
  async function fetchAndPaintTable() {
    try {
      vehiclesCache = await API.vehicles.list({ query: searchTerm, vehicleType: typeFilter === 'ALL' ? undefined : typeFilter });
      paintTable();
    } catch (err) {
      window.SPToastError(err, 'Could not load vehicles');
    }
  }

  async function render() {
    await window.SPLoading.table(tbody, 7, 5, fetchAndPaintTable);
  }

  tbody.addEventListener('click', e => {
    const editBtn = e.target.closest('[data-edit]');
    const delBtn = e.target.closest('[data-delete]');
    if (editBtn) openEdit(Number(editBtn.dataset.edit));
    if (delBtn) confirmDelete(Number(delBtn.dataset.delete));
  });

  function openAdd() {
    editingId = null;
    document.getElementById('vehicleModalTitle').textContent = 'Add vehicle';
    document.getElementById('vehicleForm').reset();
    window.SPModal.open('vehicleModal');
  }

  function openEdit(id) {
    const v = vehiclesCache.find(v => v.id === id);
    if (!v) return;
    editingId = id;
    document.getElementById('vehicleModalTitle').textContent = 'Edit vehicle';
    document.getElementById('vNumber').value = v.vehicleNumber;
    document.getElementById('vOwner').value = v.ownerName;
    document.getElementById('vPhone').value = v.ownerPhone || '';
    document.getElementById('vType').value = v.vehicleType;
    window.SPModal.open('vehicleModal');
  }

  async function confirmDelete(id) {
    const v = vehiclesCache.find(v => v.id === id);
    if (!v) return;
    if (v.currentlyParked) {
      window.SPToast('warn', 'This vehicle is currently parked and cannot be removed.');
      return;
    }
    const ok = await window.SPConfirm({
      title: 'Remove this vehicle?',
      message: v.vehicleNumber + ' (' + v.ownerName + ') will be permanently deleted. This cannot be undone.',
      confirmText: 'Delete vehicle',
      danger: true
    });
    if (!ok) return;

    try {
      // Real call: DELETE /vehicles/{id}
      await API.vehicles.remove(id);
      window.SPToast('success', v.vehicleNumber + ' removed.', 'Vehicle deleted');
      await fetchAndPaintTable();
    } catch (err) {
      window.SPToastError(err, 'Could not delete vehicle');
    }
  }

  document.getElementById('addVehicleBtn').addEventListener('click', openAdd);

  const vehicleForm = document.getElementById('vehicleForm');
  vehicleForm.addEventListener('submit', async e => {
    e.preventDefault();
    const numberField = document.getElementById('vNumberField');
    if (numberField) numberField.classList.remove('has-error');

    const payload = {
      vehicleNumber: window.SPNormalizePlate(document.getElementById('vNumber').value.trim()),
      ownerName: document.getElementById('vOwner').value.trim(),
      ownerPhone: document.getElementById('vPhone').value.trim(),
      vehicleType: document.getElementById('vType').value
    };
    if (!window.SPValidatePlate(payload.vehicleNumber)) {
      if (numberField) numberField.classList.add('has-error');
      window.SPToast('error', 'Enter a valid Indian vehicle number, e.g. RJ19AB1234.');
      return;
    }
    if (!payload.ownerName) {
      window.SPToast('error', 'Owner name is required.');
      return;
    }

    const submitBtn = vehicleForm.querySelector('button[type="submit"]');
    const original = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span> Saving…';

    try {
      if (editingId) {
        await API.vehicles.update(editingId, payload); // Real call: PUT /vehicles/{id}
        window.SPToast('success', 'Vehicle details updated.', 'Saved');
      } else {
        await API.vehicles.create(payload); // Real call: POST /vehicles
        window.SPToast('success', payload.vehicleNumber + ' added to records.', 'Vehicle added');
      }
      window.SPModal.close('vehicleModal');
      await fetchAndPaintTable();
    } catch (err) {
      if (numberField && err.status === 409) numberField.classList.add('has-error');
      window.SPToastError(err, 'Could not save vehicle');
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = original;
    }
  });

  document.querySelectorAll('[data-type-filter-v]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-type-filter-v]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      typeFilter = btn.dataset.value;
      fetchAndPaintTable();
    });
  });

  let searchDebounce;
  document.getElementById('vehicleSearch').addEventListener('input', e => {
    searchTerm = e.target.value.trim();
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(fetchAndPaintTable, 300);
  });

  render();
})();
