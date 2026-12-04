/* ============================================================
   SmartPark — app.js
   Pure UI utilities shared by every page. All backend
   communication lives in api.js — this file never calls fetch().
   ============================================================ */

(function (window) {
  'use strict';

  const API = window.SmartParkAPI;

  const VEHICLE_TYPE_LABEL = {
    TWO_WHEELER: 'Two Wheeler',
    CAR: 'Car',
    SUV: 'SUV',
    TRUCK: 'Truck'
  };

  /* ---------------------------------------------------------
     Formatters
     --------------------------------------------------------- */
  const fmt = {
    currency(n) {
      return '₹' + Number(n || 0).toLocaleString('en-IN');
    },
    dateTime(ts) {
      if (!ts) return '—';
      return new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    },
    date(ts) {
      if (!ts) return '—';
      return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    },
    duration(minutes) {
      if (minutes == null) return '—';
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      return (h ? h + 'h ' : '') + m + 'm';
    },
    liveDuration(startTs) {
      const start = typeof startTs === 'string' ? new Date(startTs).getTime() : startTs;
      const diff = Math.max(0, Date.now() - start);
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
    },
    initials(name) {
      if (!name) return '?';
      return name.trim().split(/\s+/).slice(0, 2).map(w => w[0].toUpperCase()).join('');
    },
    typeLabel(type) {
      return VEHICLE_TYPE_LABEL[type] || type;
    },
    roleLabel(role) {
      return role === 'ADMIN' ? 'Administrator' : 'Operator';
    }
  };

  /* ---------------------------------------------------------
     Toast notifications
     --------------------------------------------------------- */
  const ICONS = { success: 'fa-solid fa-check', error: 'fa-solid fa-xmark', info: 'fa-solid fa-info', warn: 'fa-solid fa-triangle-exclamation' };
  const TITLES = { success: 'Success', error: 'Something went wrong', info: 'Notice', warn: 'Heads up' };

  function ensureToastStack() {
    let stack = document.querySelector('.toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(type, message, title) {
    const stack = ensureToastStack();
    const el = document.createElement('div');
    el.className = 'toast toast--' + type;
    el.innerHTML =
      '<div class="toast__icon"><i class="' + ICONS[type] + '"></i></div>' +
      '<div><div class="toast__title">' + (title || TITLES[type]) + '</div>' +
      '<div class="toast__msg"></div></div>' +
      '<button class="toast__close" aria-label="Dismiss"><i class="fa-solid fa-xmark"></i></button>';
    el.querySelector('.toast__msg').textContent = message || '';
    stack.appendChild(el);

    const remove = () => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 280);
    };
    el.querySelector('.toast__close').addEventListener('click', remove);
    setTimeout(remove, 5000);
  }

  /** Turns any thrown error (ApiError or otherwise) into a toast with the right title per HTTP status. */
  function toastError(err, fallbackTitle) {
    const status = err && err.status;
    let title = fallbackTitle || 'Something went wrong';
    if (status === 400) title = 'Invalid request';
    else if (status === 401) title = 'Login failed';
    else if (status === 403) title = 'Not allowed';
    else if (status === 404) title = 'Not found';
    else if (status === 409) title = 'Conflict';
    else if (status === 500) title = 'Server error';
    else if (status === 0) title = 'Server unreachable';

    let message = (err && err.message) || 'Please try again.';
    if (err && err.details && err.details.length) {
      message += ' (' + err.details.join('; ') + ')';
    }
    toast('error', message, title);
  }

  /* ---------------------------------------------------------
     Modal helpers
     --------------------------------------------------------- */
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('open');
    document.body.style.overflow = '';
  }
  function initModalDismiss() {
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', e => {
        if (e.target === overlay) closeModal(overlay.id);
      });
    });
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay.open').forEach(o => closeModal(o.id));
      }
    });
  }

  /* ---------------------------------------------------------
     Confirmation modal — built with createElement/appendChild
     at call time, so any page can call SPConfirm({...}) and get
     a real modal instead of the browser's blocking confirm().
     --------------------------------------------------------- */
  function confirmAction({ title, message, confirmText, cancelText, danger }) {
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';

      const modal = document.createElement('div');
      modal.className = 'modal';

      const head = document.createElement('div');
      head.className = 'modal__head';
      const headText = document.createElement('div');
      const h3 = document.createElement('h3');
      h3.textContent = title || 'Are you sure?';
      const p = document.createElement('p');
      p.textContent = message || '';
      headText.appendChild(h3);
      headText.appendChild(p);
      head.appendChild(headText);
      modal.appendChild(head);

      const foot = document.createElement('div');
      foot.className = 'modal__foot';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary';
      cancelBtn.textContent = cancelText || 'Cancel';

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
      confirmBtn.textContent = confirmText || 'Confirm';

      foot.appendChild(cancelBtn);
      foot.appendChild(confirmBtn);
      modal.appendChild(foot);
      overlay.appendChild(modal);
      document.body.appendChild(overlay);
      document.body.style.overflow = 'hidden';

      function cleanup(result) {
        overlay.classList.remove('open');
        document.body.style.overflow = '';
        setTimeout(() => overlay.remove(), 200);
        resolve(result);
      }

      requestAnimationFrame(() => overlay.classList.add('open'));
      cancelBtn.addEventListener('click', () => cleanup(false));
      confirmBtn.addEventListener('click', () => cleanup(true));
      overlay.addEventListener('click', e => { if (e.target === overlay) cleanup(false); });
      document.addEventListener('keydown', function escHandler(e) {
        if (e.key === 'Escape') { cleanup(false); document.removeEventListener('keydown', escHandler); }
      });
    });
  }

  /* ---------------------------------------------------------
     Indian vehicle registration number validation — mirrors the
     EXACT regex used server-side (VehicleRequest/BookingRequest),
     so a plate accepted here is guaranteed accepted by the backend.
     --------------------------------------------------------- */
  const STANDARD_PLATE = /^[A-Z]{2}[0-9]{1,2}[A-Z]{1,2}[0-9]{4}$/;
  const BH_SERIES_PLATE = /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/;

  function normalizePlate(value) {
    return (value || '').toUpperCase().replace(/[\s-]/g, '');
  }

  function isValidVehicleNumber(value) {
    const n = normalizePlate(value);
    return STANDARD_PLATE.test(n) || BH_SERIES_PLATE.test(n);
  }

  /** Escapes text before it is placed inside innerHTML (stops stored XSS from owner names etc.). */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /** Same rule as the backend: clean 10-digit Indian mobile number or null. */
  function normalizePhone(value) {
    let d = String(value || '').replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    if (d.length === 11 && d.indexOf('0') === 0) d = d.slice(1);
    return /^[6-9][0-9]{9}$/.test(d) ? d : null;
  }

  /* ---------------------------------------------------------
     Dark / light theme
     --------------------------------------------------------- */
  const THEME_KEY = 'smartpark_theme_v2';

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelectorAll('[data-theme-toggle] i').forEach(i => {
      i.className = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    });
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) ||
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(saved);

    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        localStorage.setItem(THEME_KEY, next);
        applyTheme(next);
      });
    });
  }

  /* ---------------------------------------------------------
     Loading skeletons
     --------------------------------------------------------- */
  function showSkeleton(container, count, kind) {
    if (!container) return;
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      el.className = kind === 'row' ? 'skeleton skeleton-text' : 'skeleton skeleton-card';
      if (kind === 'slot') { el.style.aspectRatio = '1 / 0.92'; el.style.borderRadius = '12px'; el.className = 'skeleton'; }
      container.appendChild(el);
    }
  }

  async function withLoading(container, kind, count, renderFn) {
    showSkeleton(container, count || 6, kind);
    await renderFn();
  }

  function showTableSkeleton(tbody, rows, cols) {
    if (!tbody) return;
    tbody.innerHTML = '';
    for (let r = 0; r < rows; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < cols; c++) {
        const td = document.createElement('td');
        const bar = document.createElement('div');
        bar.className = 'skeleton skeleton-text';
        bar.style.width = c === 0 ? '60%' : '85%';
        td.appendChild(bar);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
  }

  async function withTableLoading(tbody, cols, rows, renderFn) {
    showTableSkeleton(tbody, rows || 5, cols);
    await renderFn();
  }

  /* ---------------------------------------------------------
     App shell: sidebar + mobile tab bar are built here from ONE
     definition, filtered by the signed-in user's role. Operators
     never even see the admin links.
     --------------------------------------------------------- */
  const NAV = [
    { section: 'Overview', items: [
      { href: 'dashboard.html', icon: 'fa-table-cells-large', label: 'Dashboard' },
      { href: 'parking.html', icon: 'fa-square-parking', label: 'Live Parking' } ] },
    { section: 'Operations', items: [
      { href: 'booking.html', icon: 'fa-circle-plus', label: 'New Booking' },
      { href: 'vehicles.html', icon: 'fa-car-side', label: 'Vehicles' },
      { href: 'history.html', icon: 'fa-clock-rotate-left', label: 'History' } ] },
    { section: 'Management', roles: ['ADMIN'], items: [
      { href: 'admin.html', icon: 'fa-chart-pie', label: 'Admin & Analytics' } ] },
    { section: 'Account', items: [
      { href: 'profile.html', icon: 'fa-user', label: 'Profile' } ] }
  ];

  function renderShell() {
    const sidebar = document.getElementById('sidebarMount');
    if (!sidebar) return;
    const role = (API.session.get() || {}).role;

    let html = '<div class="sidebar__brand"><div class="sidebar__brand-mark"><i class="fa-solid fa-square-parking"></i></div>' +
      '<div><div class="sidebar__brand-text">SmartPark</div><div class="sidebar__brand-sub">Parking Management</div></div></div><nav class="sidebar__nav">';
    NAV.forEach(sec => {
      if (sec.roles && sec.roles.indexOf(role) === -1) return;
      html += '<div class="sidebar__section-label">' + sec.section + '</div>';
      sec.items.forEach(it => {
        html += '<a href="' + it.href + '" class="sidebar__link"><i class="fa-solid ' + it.icon + '"></i> ' + it.label + '</a>';
      });
    });
    html += '</nav><div class="sidebar__footer"><div class="sidebar__avatar" data-user-avatar>?</div>' +
      '<div><div class="sidebar__user-name" data-user-name>User</div><div class="sidebar__user-role" data-user-role>Role</div></div>' +
      '<button class="sidebar__logout" data-action="logout" title="Sign out"><i class="fa-solid fa-arrow-right-from-bracket"></i></button></div>';
    sidebar.innerHTML = html;

    const tabbar = document.getElementById('tabbarMount');
    if (tabbar) {
      const last = role === 'ADMIN'
        ? '<a href="admin.html"><i class="fa-solid fa-chart-pie"></i>Admin</a>'
        : '<a href="profile.html"><i class="fa-solid fa-user"></i>Profile</a>';
      tabbar.innerHTML =
        '<a href="dashboard.html"><i class="fa-solid fa-table-cells-large"></i>Home</a>' +
        '<a href="parking.html"><i class="fa-solid fa-square-parking"></i>Parking</a>' +
        '<a href="booking.html"><i class="fa-solid fa-circle-plus"></i>Book</a>' +
        '<a href="history.html"><i class="fa-solid fa-clock-rotate-left"></i>History</a>' + last;
    }

    // Elements marked data-role="ADMIN" are removed for everyone else.
    document.querySelectorAll('[data-role]').forEach(el => {
      if (el.getAttribute('data-role') !== role) el.remove();
    });

    // Pages without their own search box get the global vehicle search.
    const navbar = document.querySelector('.navbar');
    if (navbar && !navbar.querySelector('.navbar__search')) {
      const wrap = document.createElement('div');
      wrap.className = 'navbar__search';
      wrap.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i><input data-global-search placeholder="Search vehicle number or owner…" autocomplete="off">';
      const actions = navbar.querySelector('.navbar__actions');
      navbar.insertBefore(wrap, actions);
      if (actions) actions.style.marginLeft = '0';
    }
  }

  function currentPage() {
    return window.location.pathname.split('/').pop() || 'login.html';
  }

  function initNav() {
    const page = currentPage();
    document.querySelectorAll('.sidebar__link, .mobile-tabbar a').forEach(link => {
      if (link.getAttribute('href') === page) link.classList.add('active');
    });

    const menuBtn = document.querySelector('.navbar__menu-btn');
    const sidebar = document.querySelector('.sidebar');
    let backdrop = document.querySelector('.sidebar-backdrop');
    if (!backdrop && sidebar) {
      backdrop = document.createElement('div');
      backdrop.className = 'sidebar-backdrop';
      document.body.appendChild(backdrop);
    }
    if (menuBtn && sidebar) {
      menuBtn.addEventListener('click', () => { sidebar.classList.add('open'); backdrop.classList.add('open'); });
      backdrop.addEventListener('click', () => { sidebar.classList.remove('open'); backdrop.classList.remove('open'); });
      sidebar.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
        sidebar.classList.remove('open'); backdrop.classList.remove('open');
      }));
    }

    const logoutBtn = document.querySelector('[data-action="logout"]');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        const ok = await confirmAction({
          title: 'Sign out?',
          message: "You'll need your username and password to sign back in.",
          confirmText: 'Sign out'
        });
        if (!ok) return;
        API.session.clear();
        toast('info', 'You have been signed out.', 'Logged out');
        setTimeout(() => (window.location.href = 'login.html'), 400);
      });
    }

    const session = API.session.get();
    if (session) {
      document.querySelectorAll('[data-user-name]').forEach(el => (el.textContent = session.name));
      document.querySelectorAll('[data-user-role]').forEach(el => (el.textContent = fmt.roleLabel(session.role)));
      document.querySelectorAll('[data-user-avatar]').forEach(el => (el.textContent = fmt.initials(session.name)));
    }

    const flash = sessionStorage.getItem('sp_flash');
    if (flash) { sessionStorage.removeItem('sp_flash'); toast('warn', flash, 'Not allowed'); }
  }

  function requireAuth() {
    const s = API.session.get();
    if (!s) { window.location.href = 'login.html'; return null; }
    return s;
  }

  /** Page-level guard. Hiding a link is not security (the backend also refuses), but a wrong URL should not show a broken page. */
  function requireRole(role) {
    const s = requireAuth();
    if (!s) return null;
    if (s.role !== role) {
      sessionStorage.setItem('sp_flash', 'That page is only available to administrators.');
      window.location.href = 'dashboard.html';
      return null;
    }
    return s;
  }

  /* ---------------------------------------------------------
     Global vehicle search (top bar). Type 2+ characters of a
     number / owner name -> live results. Parked vehicles jump
     straight to check-out, others open the vehicle record.
     --------------------------------------------------------- */
  function initGlobalSearch() {
    const input = document.querySelector('[data-global-search]');
    if (!input || !API.session.get()) return;
    const wrap = input.closest('.navbar__search');
    const box = document.createElement('div');
    box.className = 'search-dropdown';
    wrap.appendChild(box);

    let timer = null;
    let ticket = 0;
    let firstHref = null;

    function close() { box.classList.remove('open'); }

    function paint(list, term) {
      firstHref = null;
      if (!list.length) {
        box.innerHTML = '<div class="search-empty">No vehicle matches “' + esc(term) + '”.<br><a href="booking.html">Start a new booking</a></div>';
      } else {
        box.innerHTML = list.map(v => {
          const href = v.currentlyParked
            ? 'parking.html?vehicle=' + encodeURIComponent(v.vehicleNumber)
            : 'vehicles.html?q=' + encodeURIComponent(v.vehicleNumber);
          if (!firstHref) firstHref = href;
          return '<a class="search-item" href="' + href + '">' +
            '<div><b>' + esc(v.vehicleNumber) + '</b><span>' + esc(v.ownerName) + ' · ' + esc(fmt.typeLabel(v.vehicleType)) + '</span></div>' +
            (v.currentlyParked
              ? '<span class="badge badge-occupied">Parked · ' + esc(v.activeSlotNumber) + '</span>'
              : '<span class="badge badge-available">Not parked</span>') + '</a>';
        }).join('');
      }
      box.classList.add('open');
    }

    async function run(term) {
      const mine = ++ticket;
      try {
        const list = (await API.vehicles.list({ query: term })).slice(0, 6);
        if (mine === ticket) paint(list, term);
      } catch (err) {
        if (mine === ticket) { close(); toastError(err, 'Search failed'); }
      }
    }

    input.addEventListener('input', () => {
      clearTimeout(timer);
      const term = input.value.trim();
      if (term.length < 2) { ticket++; close(); return; }
      timer = setTimeout(() => run(term), 250);
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && firstHref && box.classList.contains('open')) window.location.href = firstHref;
      if (e.key === 'Escape') close();
    });
    document.addEventListener('click', e => { if (!wrap.contains(e.target)) close(); });
  }

  /* ---------------------------------------------------------
     OTP widget — used by New Booking and the live-grid check-in.
     mount(el) -> { setPhone(p), isVerified(), token(), reset() }
     The booking is only allowed once the owner's mobile has been
     verified; the backend double-checks with the otpToken.
     --------------------------------------------------------- */
  function mountOtp(el, opts) {
    opts = opts || {};
    el.className = (el.className + ' otp-box').trim();
    el.innerHTML =
      '<div class="otp-head"><i class="fa-solid fa-shield-halved"></i><div><b>Verify the owner’s mobile</b>' +
      '<span data-otp-target>Enter a valid mobile number first.</span></div></div>' +
      '<div class="otp-row" data-otp-row>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-otp-send>Send OTP</button>' +
        '<input class="input otp-input" data-otp-input maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit OTP" disabled>' +
        '<button type="button" class="btn btn-primary btn-sm" data-otp-verify disabled>Verify</button>' +
      '</div>' +
      '<div class="otp-msg" data-otp-msg></div>' +
      '<div class="otp-dev" data-otp-dev style="display:none"></div>';

    const q = sel => el.querySelector(sel);
    const sendBtn = q('[data-otp-send]'), input = q('[data-otp-input]'), verifyBtn = q('[data-otp-verify]');
    const msg = q('[data-otp-msg]'), dev = q('[data-otp-dev]'), row = q('[data-otp-row]'), target = q('[data-otp-target]');

    let phone = null, verified = false, token = null, countdown = null;

    function say(text, kind) { msg.textContent = text || ''; msg.className = 'otp-msg' + (kind ? ' otp-msg--' + kind : ''); }
    function notify() { if (opts.onChange) opts.onChange(verified); }

    function reset() {
      verified = false; token = null;
      clearInterval(countdown);
      el.classList.remove('is-verified');
      row.style.display = 'flex';
      input.value = ''; input.disabled = true; verifyBtn.disabled = true;
      sendBtn.disabled = !phone; sendBtn.textContent = 'Send OTP';
      dev.style.display = 'none'; say('');
      target.textContent = phone ? 'We will text a 6-digit code to +91 ' + phone : 'Enter a valid mobile number first.';
      notify();
    }

    function startCooldown(seconds) {
      let left = seconds;
      sendBtn.disabled = true;
      clearInterval(countdown);
      sendBtn.textContent = 'Resend in ' + left + 's';
      countdown = setInterval(() => {
        left--;
        if (left <= 0) { clearInterval(countdown); sendBtn.disabled = false; sendBtn.textContent = 'Resend OTP'; }
        else sendBtn.textContent = 'Resend in ' + left + 's';
      }, 1000);
    }

    sendBtn.addEventListener('click', async () => {
      if (!phone) return;
      sendBtn.disabled = true;
      const original = sendBtn.textContent;
      sendBtn.innerHTML = '<span class="spinner spinner--dark"></span>';
      try {
        const res = await API.otp.send(phone);
        say(res.message, 'ok');
        input.disabled = false; verifyBtn.disabled = false; input.focus();
        if (res.devOtp) {   // only present when the server runs in demo mode (no real SMS gateway)
          dev.style.display = 'block';
          dev.innerHTML = '<i class="fa-solid fa-flask"></i> Demo mode — your OTP is <b>' + esc(res.devOtp) + '</b>';
        }
        startCooldown(res.resendAfterSeconds || 30);
      } catch (err) {
        sendBtn.disabled = false; sendBtn.textContent = original;
        say(err.message, 'err');
        toastError(err, 'Could not send OTP');
      }
    });

    async function doVerify() {
      const code = input.value.trim();
      if (!/^[0-9]{6}$/.test(code)) { say('Enter the 6-digit OTP.', 'err'); return; }
      verifyBtn.disabled = true;
      try {
        const res = await API.otp.verify(phone, code);
        verified = true; token = res.otpToken;
        clearInterval(countdown);
        el.classList.add('is-verified');
        row.style.display = 'none'; dev.style.display = 'none';
        say('✓ Mobile number verified', 'ok');
        notify();
      } catch (err) {
        verifyBtn.disabled = false;
        say(err.message, 'err');
      }
    }
    verifyBtn.addEventListener('click', doVerify);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doVerify(); } });
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); });

    reset();
    return {
      setPhone(p) { if (p !== phone) { phone = p; reset(); } },
      isVerified() { return verified; },
      token() { return token; },
      reset
    };
  }

  /* ---------------------------------------------------------
     Boot
     --------------------------------------------------------- */
  document.addEventListener('DOMContentLoaded', () => {
    renderShell();
    initTheme();
    initNav();
    initModalDismiss();
    initGlobalSearch();
  });

  window.SPFormat = fmt;
  window.SPToast = toast;
  window.SPToastError = toastError;
  window.SPModal = { open: openModal, close: closeModal };
  window.SPConfirm = confirmAction;
  window.SPValidatePlate = isValidVehicleNumber;
  window.SPNormalizePlate = normalizePlate;
  window.SPNormalizePhone = normalizePhone;
  window.SPEsc = esc;
  window.SPLoading = { show: showSkeleton, wrap: withLoading, table: withTableLoading };
  window.SPRequireAuth = requireAuth;
  window.SPRequireRole = requireRole;
  window.SPOtp = { mount: mountOtp };
})(window);
