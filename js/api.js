/* ============================================================
   SmartPark — api.js
   The single place that talks to the backend. Every other JS file
   calls functions from here.

   Auth: login returns a signed token. It is sent on every request
   as  Authorization: Bearer <token>.  A 401 anywhere (expired /
   deactivated) clears the session and sends the user to login.
   ============================================================ */

(function (window) {
  'use strict';

  // 127.0.0.1 (not "localhost") avoids hosts-file / IPv6 / VPN resolution quirks.
  const API_BASE = window.SMARTPARK_API_BASE || 'https://smartpark-backend-1.onrender.com/api/v1';
  const SESSION_KEY = 'smartpark_session_v3';

  class ApiError extends Error {
    constructor(status, message, details) {
      super(message);
      this.status = status;
      this.details = details || null;
    }
  }

  /* ---------------- session (token lives here) ---------------- */
  const session = {
    /** remember=true -> survives browser restart; false -> cleared when the tab closes */
    set(user, remember) {
      session.clear();
      const store = remember ? localStorage : sessionStorage;
      store.setItem(SESSION_KEY, JSON.stringify(user));
    },
    get() {
      const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      try {
        const s = JSON.parse(raw);
        if (s.expiresAt && s.expiresAt < Date.now() / 1000) { session.clear(); return null; }
        return s;
      } catch (e) { session.clear(); return null; }
    },
    update(patch) {
      const s = session.get();
      if (!s) return;
      const inLocal = !!localStorage.getItem(SESSION_KEY);
      session.set(Object.assign({}, s, patch), inLocal);
    },
    clear() {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(SESSION_KEY);
    }
  };

  function friendlyMessageFor(status, backendMessage) {
    if (backendMessage) return backendMessage;
    switch (status) {
      case 400: return 'That request was invalid. Please check the form and try again.';
      case 401: return 'Please sign in again.';
      case 403: return "You don't have permission to do that.";
      case 404: return 'That item could not be found.';
      case 409: return 'That conflicts with the current state — someone may have just changed it.';
      case 429: return 'Too many attempts. Please wait a moment.';
      case 500: return 'The server ran into a problem. Please try again.';
      default: return 'Something went wrong (' + status + ').';
    }
  }

  function authHeaders(extra) {
    const h = Object.assign({}, extra || {});
    const s = session.get();
    if (s && s.token) h['Authorization'] = 'Bearer ' + s.token;
    return h;
  }

  function handleUnauthorized() {
    session.clear();
    const here = window.location.pathname.split('/').pop();
    if (here !== 'login.html' && here !== 'forgot.html') window.location.href = 'login.html?expired=1';
  }

  async function rawFetch(method, path, body) {
    try {
      return await fetch(API_BASE + path, {
        method,
        headers: authHeaders(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
    } catch (networkErr) {
      throw new ApiError(0, 'Could not reach the SmartPark server at ' + API_BASE +
        '. Make sure the backend is running on port 8080.');
    }
  }

  /** opts.public = true for login / forgot / reset (a 401 there is a normal "wrong password", not an expired session). */
  async function request(method, path, body, opts) {
    const response = await rawFetch(method, path, body);
    if (response.status === 204) return null;

    const text = await response.text();
    let data = null;
    if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }

    if (!response.ok) {
      if (response.status === 401 && !(opts && opts.public)) handleUnauthorized();
      throw new ApiError(response.status, friendlyMessageFor(response.status, data && data.message), data && data.details);
    }
    return data;
  }

  function qs(params) {
    const usp = new URLSearchParams();
    Object.keys(params || {}).forEach(k => {
      const v = params[k];
      if (v !== undefined && v !== null && v !== '') usp.set(k, v);
    });
    const s = usp.toString();
    return s ? '?' + s : '';
  }

  const PUBLIC = { public: true };

  const API = {
    ApiError,
    session,

    auth: {
      login(username, password) { return request('POST', '/auth/login', { username, password }, PUBLIC); },
      forgot(username) { return request('POST', '/auth/forgot', { username }, PUBLIC); },
      reset(payload) { return request('POST', '/auth/reset', payload, PUBLIC); },
      me() { return request('GET', '/auth/me'); }
    },

    /** OTP sent to the vehicle owner's mobile during booking */
    otp: {
      send(phone) { return request('POST', '/otp/send', { phone }); },
      verify(phone, otp) { return request('POST', '/otp/verify', { phone, otp }); }
    },

    vehicles: {
      list(filters) { return request('GET', '/vehicles' + qs(filters)); },
      create(payload) { return request('POST', '/vehicles', payload); },
      update(id, payload) { return request('PUT', '/vehicles/' + id, payload); },
      remove(id) { return request('DELETE', '/vehicles/' + id); }
    },

    slots: {
      list(filters) { return request('GET', '/slots' + qs(filters)); },
      available(type) { return request('GET', '/slots/available' + qs({ type })); },
      updateStatus(id, status) { return request('PUT', '/slots/' + id + '/status', { status }); },
      updateRate(id, hourlyRate) { return request('PUT', '/slots/' + id + '/rate', { hourlyRate }); }
    },

    bookings: {
      history(filters) { return request('GET', '/bookings/history' + qs(filters)); },
      active(vehicleNumber) { return request('GET', '/bookings/active' + qs({ vehicleNumber })); },
      getById(id) { return request('GET', '/bookings/' + id); },
      fare(id) { return request('GET', '/bookings/' + id + '/fare'); },
      /** check-in. payload must contain ownerPhone + otpToken (from API.otp.verify) */
      checkIn(payload) { return request('POST', '/bookings', payload); },
      checkOut(id) { return request('PUT', '/bookings/' + id + '/checkout'); }
    },

    payments: {
      pay(bookingId, method) { return request('POST', '/payments', { bookingId, method }); },
      receipt(bookingId) { return request('GET', '/payments/' + bookingId + '/receipt-data'); }
    },

    dashboard: {
      /** period: today | week | month */
      summary(period) { return request('GET', '/dashboard/summary' + qs({ period })); }
    },

    users: {
      list() { return request('GET', '/users'); },
      create(payload) { return request('POST', '/users', payload); },
      update(id, payload) { return request('PUT', '/users/' + id, payload); },
      resetPassword(id, newPassword) { return request('POST', '/users/' + id + '/reset-password', { newPassword }); },
      getProfile(id) { return request('GET', '/users/' + id); },
      updateMe(payload) { return request('PUT', '/users/me', payload); },
      changePassword(currentPassword, newPassword) { return request('POST', '/users/me/password', { currentPassword, newPassword }); }
    },

    reports: {
      /** Downloads the CSV through fetch so the Authorization header is sent. */
      async downloadBookingsCsv(filters) {
        const res = await rawFetch('GET', '/reports/bookings.csv' + qs(filters));
        if (!res.ok) {
          if (res.status === 401) handleUnauthorized();
          let msg = '';
          try { msg = (await res.json()).message; } catch (e) { /* ignore */ }
          throw new ApiError(res.status, friendlyMessageFor(res.status, msg));
        }
        const blob = await res.blob();
        const cd = res.headers.get('Content-Disposition') || '';
        const m = /filename="([^"]+)"/.exec(cd);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = m ? m[1] : 'smartpark-bookings.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
  };

  window.SmartParkAPI = API;
})(window);
