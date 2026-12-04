/* SmartPark — auth.js  (login.html + forgot.html) */
(function () {
  'use strict';
  const API = window.SmartParkAPI;

  const setError = (el, msg) => { el.classList.add('has-error'); const e = el.querySelector('.error-msg'); if (e && msg) e.textContent = msg; };
  const clearError = el => el.classList.remove('has-error');

  function wirePasswordToggle() {
    document.querySelectorAll('.toggle-eye').forEach(btn => btn.addEventListener('click', () => {
      const input = btn.closest('.input-icon-wrap').querySelector('input');
      const isPw = input.type === 'password';
      input.type = isPw ? 'text' : 'password';
      btn.innerHTML = isPw ? '<i class="fa-solid fa-eye-slash"></i>' : '<i class="fa-solid fa-eye"></i>';
    }));
  }

  function initLogin() {
    const form = document.getElementById('loginForm');
    if (!form) return;
    if (API.session.get()) { window.location.href = 'dashboard.html'; return; }
    if (new URLSearchParams(location.search).get('expired')) {
      window.SPToast('warn', 'Your session expired. Please sign in again.', 'Signed out');
    }

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const uf = document.getElementById('usernameField'), pf = document.getElementById('passwordField');
      clearError(uf); clearError(pf);
      const username = document.getElementById('username').value.trim();
      const password = document.getElementById('password').value;
      let ok = true;
      if (!username) { setError(uf, 'Enter your username'); ok = false; }
      if (!password) { setError(pf, 'Enter your password'); ok = false; }
      if (!ok) return;

      const btn = form.querySelector('button[type="submit"]');
      const original = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Signing in…';
      try {
        const s = await API.auth.login(username, password);
        API.session.set(s, document.getElementById('remember').checked);
        window.SPToast('success', 'Welcome back, ' + s.name + '.', 'Signed in');
        setTimeout(() => (window.location.href = 'dashboard.html'), 400);
      } catch (err) {
        btn.disabled = false;
        btn.innerHTML = original;
        setError(pf, err.message);
        window.SPToastError(err, 'Login failed');
      }
    });
  }

  function initForgot() {
    const form = document.getElementById('forgotForm');
    if (!form) return;
    const resetStep = document.getElementById('resetStep');
    const btn = document.getElementById('forgotBtn');
    const resend = document.getElementById('resendBtn');
    let otpSent = false;

    async function sendOtp() {
      const f = document.getElementById('fUserField');
      clearError(f);
      const username = document.getElementById('fUsername').value.trim();
      if (!username) { setError(f); return false; }
      btn.disabled = true; resend.disabled = true;
      try {
        const res = await API.auth.forgot(username);
        window.SPToast('info', res.message, 'OTP requested');
        const dev = document.getElementById('fDev');
        if (res.devOtp) { dev.style.display = 'block'; dev.innerHTML = '<i class="fa-solid fa-flask"></i> Demo mode — your OTP is <b>' + window.SPEsc(res.devOtp) + '</b>'; }
        otpSent = true;
        resetStep.style.display = 'block';
        document.getElementById('fUsername').readOnly = true;
        btn.textContent = 'Reset password';
        resend.style.display = 'block';
        setTimeout(() => { resend.disabled = false; }, (res.resendAfterSeconds || 30) * 1000);
        return true;
      } catch (err) {
        window.SPToastError(err, 'Could not send OTP');
        resend.disabled = false;
        return false;
      } finally { btn.disabled = false; }
    }

    resend.addEventListener('click', sendOtp);

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!otpSent) { await sendOtp(); return; }

      const of = document.getElementById('fOtpField'), pf = document.getElementById('fPassField'), cf = document.getElementById('fConfField');
      [of, pf, cf].forEach(clearError);
      const otp = document.getElementById('fOtp').value.trim();
      const pass = document.getElementById('fPass').value;
      const conf = document.getElementById('fConf').value;
      let ok = true;
      if (!/^[0-9]{6}$/.test(otp)) { setError(of); ok = false; }
      if (pass.length < 8 || !/[A-Za-z]/.test(pass) || !/[0-9]/.test(pass)) { setError(pf); ok = false; }
      if (conf !== pass) { setError(cf); ok = false; }
      if (!ok) return;

      btn.disabled = true;
      try {
        const res = await API.auth.reset({ username: document.getElementById('fUsername').value.trim(), otp, newPassword: pass });
        window.SPToast('success', res.message, 'Password updated');
        setTimeout(() => (window.location.href = 'login.html'), 1200);
      } catch (err) {
        btn.disabled = false;
        window.SPToastError(err, 'Could not reset password');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => { wirePasswordToggle(); initLogin(); initForgot(); });
})();
