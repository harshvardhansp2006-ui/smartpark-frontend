/* SmartPark — profile.js : view / edit own details, change password */
(async function () {
  'use strict';
  const session = window.SPRequireAuth();
  if (!session) return;
  const API = window.SmartParkAPI, fmt = window.SPFormat;
  const $ = id => document.getElementById(id);

  function paint(p) {
    $('profileAvatar').textContent = fmt.initials(p.name);
    $('profileName').textContent = p.name;
    $('profileUsername').textContent = '@' + p.username;
    $('profileRoleBadge').textContent = fmt.roleLabel(p.role);
    $('profileRoleBadge').className = 'badge ' + (p.role === 'ADMIN' ? 'badge-occupied' : 'badge-neutral');
    $('profileUsername2').textContent = p.username;
    $('profileRole').textContent = fmt.roleLabel(p.role);
    $('profileLast').textContent = p.lastLogin ? fmt.dateTime(p.lastLogin) : '—';
    $('pfName').value = p.name;
    $('pfPhone').value = p.phone || '';
    $('pfPhoneHint').textContent = p.phone ? 'Password-reset OTPs are sent to this number.' : 'No mobile saved yet — add one so you can reset your password with an OTP.';
  }

  try {
    paint(await API.users.getProfile(session.id));
    $('profileSkeleton').style.display = 'none';
    $('profileContent').style.display = 'block';
  } catch (err) {
    $('profileSkeleton').style.display = 'none';
    $('profileEmpty').style.display = 'block';
    $('profileEmptyMsg').textContent = err.message;
    return;
  }

  $('detailsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const raw = $('pfPhone').value.trim();
    const phone = raw ? window.SPNormalizePhone(raw) : '';
    if (raw && !phone) { window.SPToast('error', 'Enter a valid 10-digit mobile number.'); return; }
    try {
      const p = await API.users.updateMe({ name: $('pfName').value.trim(), phone });
      API.session.update({ name: p.name });
      paint(p);
      document.querySelectorAll('[data-user-name]').forEach(el => (el.textContent = p.name));
      document.querySelectorAll('[data-user-avatar]').forEach(el => (el.textContent = fmt.initials(p.name)));
      window.SPToast('success', 'Profile updated.', 'Saved');
    } catch (err) { window.SPToastError(err, 'Could not save'); }
  });

  $('passwordForm').addEventListener('submit', async e => {
    e.preventDefault();
    const cur = $('pwCurrent').value, next = $('pwNew').value;
    if (next !== $('pwConfirm').value) { window.SPToast('error', 'New passwords do not match.'); return; }
    try {
      const res = await API.users.changePassword(cur, next);
      $('passwordForm').reset();
      window.SPToast('success', res.message, 'Password changed');
    } catch (err) { window.SPToastError(err, 'Could not change password'); }
  });
})();
