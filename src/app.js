/**
 * OJT Tracker System — Manila Archival Blueprint + Calendar Matrix App
 * Connects to OJTBridge (real Google Apps Script + Sheets, or local mock server).
 */
(function () {
  'use strict';

  var ICONS = {
    clock: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>',
    alert: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4"></path><path d="M12 17h.01"></path><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"></path></svg>',
    edit: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>',
    check: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"></path></svg>',
    download: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12"></path><path d="m7 10 5 5 5-5"></path><path d="M5 21h14"></path></svg>',
    printer: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6"></path><rect x="4" y="9" width="16" height="8" rx="2"></rect><path d="M6 17h12v4H6z"></path></svg>',
    settings: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 .99-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51.99H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"></path></svg>',
    history: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l3 2"></path></svg>',
    logout: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><path d="m16 17 5-5-5-5"></path><path d="M21 12H9"></path></svg>',
    chevLeft: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"></path></svg>',
    chevRight: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg>',
    copy: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
    plus: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>',
    flagCircle: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4"></path><path d="M12 17h.01"></path><circle cx="12" cy="12" r="9"></circle></svg>'
  };

  var state = {
    mode: 'boot', // 'boot' | 'auth' | 'app'
    sessionToken: '',
    dashboard: null,
    viewYear: 2026,
    viewMonth: 11, // 0-indexed (11 = Dec)
    selectedDateIso: '',
    filter: 'all', // 'all' | 'week' | 'attention'
    exportRange: 'month', // 'week' | 'month' | 'all'
    breakMins: 60,
    draftNotes: '',
    shiftInlineError: '',
    syncing: false,
    networkError: '',
    lastRetryFn: null,
    toast: null,
    toastTimer: null,
    clockInterval: null,
    authError: ''
  };

  /* =========================================================================
   * Date, Timezone & Formatting Helpers
   * ========================================================================= */

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pad2(n) {
    return String(Math.floor(Math.abs(n))).padStart(2, '0');
  }

  function getTodayPhtIso(date) {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(date || new Date());
    var map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });
    return map.year + '-' + map.month + '-' + map.day;
  }

  function formatPhtClock(date) {
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Manila',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(date);
    var map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });
    return map.hour + ':' + map.minute + ':' + map.second;
  }

  function formatPhtDateLong(date) {
    return new Intl.DateTimeFormat('en-PH', {
      timeZone: 'Asia/Manila',
      weekday: 'short',
      month: 'short',
      day: '2-digit',
      year: 'numeric'
    }).format(date);
  }

  function formatTime12(hhmm) {
    if (!hhmm) return '—';
    var parts = String(hhmm).split(':');
    var h = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m)) return hhmm;
    var ampm = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + pad2(m) + ' ' + ampm;
  }

  function formatShortDate(isoDate) {
    var parts = String(isoDate || '').split('-').map(Number);
    if (parts.length !== 3) return { month: '', day: isoDate, weekday: '', full: isoDate };
    var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
    return {
      month: new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'UTC' }).format(dt),
      day: String(parts[2]).padStart(2, '0'),
      weekday: new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'UTC' }).format(dt),
      full: new Intl.DateTimeFormat('en-PH', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      }).format(dt)
    };
  }

  function formatElapsed(ms) {
    var totalSec = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(totalSec / 3600);
    var m = Math.floor((totalSec % 3600) / 60);
    var s = totalSec % 60;
    return pad2(h) + ':' + pad2(m) + ':' + pad2(s);
  }

  function getCurrentPhtWeekStartIso(date) {
    var todayIso = getTodayPhtIso(date || new Date());
    var parts = todayIso.split('-').map(Number);
    var utcMidnight = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    var day = utcMidnight.getUTCDay();
    var diff = day === 0 ? 6 : day - 1;
    utcMidnight.setUTCDate(utcMidnight.getUTCDate() - diff);
    return utcMidnight.toISOString().slice(0, 10);
  }

  function addWorkdays(startDate, workdays, weeklyDays) {
    var d = new Date(startDate.getTime());
    var added = 0;
    var active = weeklyDays >= 6 ? [1, 2, 3, 4, 5, 6] : (weeklyDays <= 4 ? [1, 2, 3, 4] : [1, 2, 3, 4, 5]);
    while (added < workdays && added < 1500) {
      d.setUTCDate(d.getUTCDate() + 1);
      if (active.indexOf(d.getUTCDay()) !== -1) added++;
    }
    return d;
  }

  function statusPillHtml(status) {
    var key = String(status || 'completed').toLowerCase();
    var icon = key === 'flagged' ? ICONS.flagCircle : (key === 'corrected' ? ICONS.edit : (key === 'open' ? ICONS.clock : ICONS.check));
    return '<span class="status-pill ' + key + '">' + icon + esc(status) + '</span>';
  }

  function getMonthLabel(year, monthIdx) {
    var dt = new Date(Date.UTC(year, monthIdx, 15));
    return new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dt);
  }

  function getMonthPrefix(year, monthIdx) {
    return year + '-' + pad2(monthIdx + 1) + '-';
  }

  function computeMetrics() {
    var d = state.dashboard;
    var t = d.trainee;
    var logs = d.logs || [];
    var recentNet = logs
      .filter(function (l) { return l.log_status === 'Completed' || l.log_status === 'Corrected'; })
      .reduce(function (acc, l) { return acc + Number(l.net_hours || 0); }, 0);
    var rendered = Number((Number(t.prior_verified_hours || 0) + recentNet).toFixed(2));
    var required = Number(t.required_hours || 486);
    var remaining = Number(Math.max(0, required - rendered).toFixed(2));
    var pct = required > 0 ? Math.min(100, Number(((rendered / required) * 100).toFixed(1))) : 0;
    var workdaysLeft = Math.ceil(remaining / 8);
    var etaObj = addWorkdays(new Date(), workdaysLeft, Number(t.weekly_days || 5));
    var etaStr = remaining <= 0
      ? 'Requirement met'
      : new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(etaObj);

    var weekStart = getCurrentPhtWeekStartIso(new Date());
    var thisWeekHours = logs
      .filter(function (l) { return l.work_date >= weekStart && (l.log_status === 'Completed' || l.log_status === 'Corrected'); })
      .reduce(function (acc, l) { return acc + Number(l.net_hours || 0); }, 0);

    var flaggedLogs = logs.filter(function (l) { return l.log_status === 'Flagged'; });

    return {
      rendered: rendered,
      required: required,
      remaining: remaining,
      pct: pct,
      workdaysLeft: workdaysLeft,
      etaStr: etaStr,
      thisWeekHours: Number(thisWeekHours.toFixed(2)),
      flaggedLogs: flaggedLogs
    };
  }

  function getFilteredLogs() {
    var logs = (state.dashboard && state.dashboard.logs) || [];
    if (state.filter === 'week') {
      var ws = getCurrentPhtWeekStartIso(new Date());
      return logs.filter(function (l) { return l.work_date >= ws; });
    }
    if (state.filter === 'attention') {
      return logs.filter(function (l) { return l.log_status === 'Flagged' || l.log_status === 'Corrected'; });
    }
    return logs;
  }

  function getLogsForRange(range) {
    var logs = (state.dashboard && state.dashboard.logs) || [];
    if (range === 'week') {
      var ws = getCurrentPhtWeekStartIso(new Date());
      return logs.filter(function (l) { return l.work_date >= ws; });
    }
    if (range === 'month') {
      var prefix = getMonthPrefix(state.viewYear, state.viewMonth);
      return logs.filter(function (l) { return String(l.work_date).indexOf(prefix) === 0; });
    }
    return logs;
  }

  function buildCsvString(rows) {
    var email = state.dashboard.trainee.email;
    var headers = [
      'log_id', 'trainee_email', 'work_date', 'time_in_pht', 'time_out_pht',
      'time_in_utc', 'time_out_utc', 'break_mins', 'gross_hours', 'net_hours', 'log_status', 'task_notes'
    ];
    function cell(v) {
      return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    }
    var lines = [headers.join(',')];
    rows.forEach(function (r) {
      lines.push([
        r.log_id, email, r.work_date, r.time_in_pht, r.time_out_pht,
        r.time_in_utc, r.time_out_utc, r.break_mins, r.gross_hours, r.net_hours, r.log_status, r.task_notes
      ].map(cell).join(','));
    });
    return lines.join('\n');
  }

  function buildPrintableHtml(rows, rangeTitle) {
    var t = state.dashboard.trainee;
    var m = computeMetrics();
    var rangeNet = rows
      .filter(function (r) { return r.log_status === 'Completed' || r.log_status === 'Corrected'; })
      .reduce(function (s, r) { return s + Number(r.net_hours || 0); }, 0);

    var bodyRows = rows.length
      ? rows.map(function (r) {
          return '' +
            '<tr style="border-bottom:1px solid #dcdcd6;">' +
              '<td style="font-family:monospace;white-space:nowrap;padding:7px 14px 7px 0;">' + esc(r.work_date) + '</td>' +
              '<td style="font-family:monospace;white-space:nowrap;padding:7px 14px 7px 0;">' + esc(formatTime12(r.time_in_pht)) + '</td>' +
              '<td style="font-family:monospace;white-space:nowrap;padding:7px 14px 7px 0;">' + esc(r.time_out_pht ? formatTime12(r.time_out_pht) : 'OPEN / FLAGGED') + '</td>' +
              '<td style="font-family:monospace;text-align:right;padding:7px 12px 7px 0;">' + r.break_mins + 'm</td>' +
              '<td style="font-family:monospace;text-align:right;font-weight:600;padding:7px 14px 7px 0;">' + (r.net_hours ? r.net_hours.toFixed(2) + 'h' : '—') + '</td>' +
              '<td style="padding:7px 0;">' + esc(r.task_notes) + (r.correction_reason ? ' <em style="color:#555;">(Audit: ' + esc(r.correction_reason) + ')</em>' : '') + '</td>' +
            '</tr>';
        }).join('')
      : '<tr><td colspan="6" style="padding:16px 0;color:#555;text-align:center;">No shift entries in this range.</td></tr>';

    return '' +
      '<div style="font-family:Arial,Helvetica,sans-serif;color:#111;line-height:1.45;">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:14px;">' +
          '<div>' +
            '<div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#555;">Official Daily Time Record (DTR) Summary</div>' +
            '<h3 style="margin:4px 0 0;font-size:20px;color:#111;">' + esc(t.full_name) + '</h3>' +
            '<div style="font-size:13px;color:#444;margin-top:2px;">' + esc(t.school_program) + ' | ID ' + esc(t.trainee_id) + '</div>' +
          '</div>' +
          '<div style="text-align:right;font-size:12px;color:#333;">' +
            '<div><strong>' + esc(t.host_company) + '</strong></div>' +
            '<div>' + esc(t.department) + '</div>' +
            '<div>Range: ' + esc(rangeTitle) + ' (Asia/Manila)</div>' +
          '</div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px;padding:10px 12px;background:#f4f4f0;border:1px solid #d4d4ce;font-size:12px;">' +
          '<div><span style="color:#555;display:block;font-size:10px;text-transform:uppercase;">Rendered / Required</span><strong style="font-family:monospace;">' + m.rendered.toFixed(2) + ' / ' + m.required + 'h (' + m.pct + '%)</strong></div>' +
          '<div><span style="color:#555;display:block;font-size:10px;text-transform:uppercase;">Remaining Balance</span><strong style="font-family:monospace;">' + m.remaining.toFixed(2) + 'h</strong></div>' +
          '<div><span style="color:#555;display:block;font-size:10px;text-transform:uppercase;">Selected Range Net</span><strong style="font-family:monospace;">' + rangeNet.toFixed(2) + 'h (' + rows.length + ' shifts)</strong></div>' +
          '<div><span style="color:#555;display:block;font-size:10px;text-transform:uppercase;">Est. Completion</span><strong>' + esc(m.etaStr) + '</strong></div>' +
        '</div>' +
        '<table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:28px;">' +
          '<thead>' +
            '<tr style="border-bottom:1.5px solid #222;text-align:left;">' +
              '<th style="padding:7px 14px 7px 0;">Date (PHT)</th>' +
              '<th style="padding:7px 14px 7px 0;">Time In</th>' +
              '<th style="padding:7px 14px 7px 0;">Time Out</th>' +
              '<th style="padding:7px 12px 7px 0;text-align:right;">Break</th>' +
              '<th style="padding:7px 14px 7px 0;text-align:right;">Net</th>' +
              '<th style="padding:7px 0;">Daily Accomplishment Summary</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + bodyRows + '</tbody>' +
        '</table>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:36px;margin-top:36px;padding-top:12px;">' +
          '<div>' +
            '<div style="border-bottom:1px solid #222;height:30px;margin-bottom:6px;"></div>' +
            '<div style="font-size:12px;font-weight:700;color:#111;">' + esc(t.full_name) + '</div>' +
            '<div style="font-size:11px;color:#555;">OJT Trainee Signature &amp; Date</div>' +
          '</div>' +
          '<div>' +
            '<div style="border-bottom:1px solid #222;height:30px;margin-bottom:6px;"></div>' +
            '<div style="font-size:12px;font-weight:700;color:#111;">' + esc(t.supervisor_name) + '</div>' +
            '<div style="font-size:11px;color:#555;">Immediate Supervisor Verification (' + esc(t.supervisor_contact) + ')</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function showToast(msg, tone) {
    state.toast = { message: msg, tone: tone || 'info' };
    renderToast();
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      state.toast = null;
      renderToast();
    }, 3800);
  }

  function renderToast() {
    var el = document.getElementById('bp-toast');
    if (!el) return;
    if (!state.toast) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.className = 'toast ' + (state.toast.tone || 'info');
    el.textContent = state.toast.message;
  }

  function applyDashboard(dash) {
    state.dashboard = dash;
    if (dash.activeShift) {
      state.breakMins = Number(dash.activeShift.break_mins || 60);
      state.draftNotes = String(dash.activeShift.task_notes || '');
    } else {
      state.breakMins = Number(dash.trainee.default_break_mins || 60);
      state.draftNotes = '';
    }

    var todayIso = getTodayPhtIso(new Date());
    if (!state.selectedDateIso) {
      if (dash.logs && dash.logs.length > 0) {
        state.selectedDateIso = dash.logs[0].work_date;
      } else {
        state.selectedDateIso = todayIso;
      }
      var p = state.selectedDateIso.split('-').map(Number);
      state.viewYear = p[0];
      state.viewMonth = p[1] - 1;
    }
  }

  function handleAsyncError(err, retryFn) {
    var msg = (err && err.message) ? err.message : String(err || 'Connection error.');
    if (msg.indexOf('AUTH_REQUIRED') === 0) {
      state.sessionToken = '';
      state.dashboard = null;
      state.mode = 'auth';
      state.authError = msg.replace(/^AUTH_REQUIRED:\s*/, '');
      render();
      return;
    }
    state.networkError = msg;
    state.lastRetryFn = retryFn || null;
    state.syncing = false;
    render();
  }

  /* =========================================================================
   * Shell Renderers (Boot / Auth / App)
   * ========================================================================= */

  function render() {
    var root = document.getElementById('app-root');
    if (!root) return;

    if (state.mode === 'boot') {
      root.innerHTML = '' +
        '<div class="boot-screen">' +
          '<div class="boot-card">' +
            '<h1 class="auth-title">OJT Daily Time Record</h1>' +
            '<p class="auth-sub" style="margin-bottom:0;">Connecting to workspace and verifying timezone (Asia/Manila)...</p>' +
          '</div>' +
        '</div>';
      return;
    }

    if (state.mode === 'auth') {
      renderAuthScreen(root);
      return;
    }

    renderAppScreen(root);
  }

  function renderAuthScreen(root) {
    var isGas = OJTBridge.isGasEnvironment();
    var demoBlock = !isGas
      ? '<div class="auth-demo-box">' +
          '<div>Local demo accounts (multi-user privacy isolated):</div>' +
          '<div class="auth-demo-row">' +
            '<button type="button" class="btn-bp-ghost" id="demo-marco">Marco (OJT-2026)</button>' +
            '<button type="button" class="btn-bp-ghost" id="demo-elena">Elena (OJT-2027)</button>' +
          '</div>' +
        '</div>'
      : '<div class="auth-demo-box">Use the registered email and access code assigned by your OJT tracker administrator. Records are isolated per trainee in Google Sheets.</div>';

    root.innerHTML = '' +
      '<main class="auth-screen">' +
        '<section class="auth-card">' +
          '<h1 class="auth-title">Sign in to OJT DTR</h1>' +
          '<p class="auth-sub">Access your personal hours ledger, calendar matrix, and coordinator-ready DTR exports.</p>' +
          '<form id="auth-form" novalidate>' +
            '<div class="auth-field">' +
              '<label class="bp-field-label" for="auth-email">Registered email</label>' +
              '<input class="auth-input" type="email" id="auth-email" placeholder="you@school.edu.ph" required />' +
            '</div>' +
            '<div class="auth-field">' +
              '<label class="bp-field-label" for="auth-code">Access code</label>' +
              '<input class="auth-input tabular" type="password" id="auth-code" placeholder="Enter your access code" required />' +
            '</div>' +
            '<div class="auth-error" id="auth-err" ' + (state.authError ? '' : 'hidden') + '>' + esc(state.authError) + '</div>' +
            '<button type="submit" class="btn-bp-primary" id="auth-submit" style="width:100%;margin-top:0.5rem;">Sign in</button>' +
          '</form>' +
          demoBlock +
        '</section>' +
      '</main>' +
      '<div class="toast" id="bp-toast" role="status" aria-live="polite" hidden></div>';

    var form = document.getElementById('auth-form');
    form.onsubmit = function (e) {
      e.preventDefault();
      var email = document.getElementById('auth-email').value.trim();
      var code = document.getElementById('auth-code').value.trim();
      var submitBtn = document.getElementById('auth-submit');
      var errEl = document.getElementById('auth-err');
      errEl.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Verifying...';

      OJTBridge.loginWithCode(email, code).then(function (res) {
        if (!res || !res.ok) {
          state.authError = (res && res.error) ? res.error : 'Unable to sign in.';
          submitBtn.disabled = false;
          submitBtn.textContent = 'Sign in';
          errEl.textContent = state.authError;
          errEl.hidden = false;
          return;
        }
        state.authError = '';
        state.sessionToken = res.sessionToken;
        state.selectedDateIso = '';
        state.filter = 'all';
        applyDashboard(res.dashboard);
        state.mode = 'app';
        render();
        showToast('Signed in as ' + res.dashboard.trainee.full_name + '.', 'info');
      }).catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign in';
        errEl.textContent = err.message || 'Sign-in failed.';
        errEl.hidden = false;
      });
    };

    var dm = document.getElementById('demo-marco');
    if (dm) dm.onclick = function () {
      document.getElementById('auth-email').value = 'marco.villanueva@pup.edu.ph';
      document.getElementById('auth-code').value = 'OJT-2026';
    };
    var de = document.getElementById('demo-elena');
    if (de) de.onclick = function () {
      document.getElementById('auth-email').value = 'elena.santos@pup.edu.ph';
      document.getElementById('auth-code').value = 'OJT-2027';
    };
  }

  function renderAppScreen(root) {
    var d = state.dashboard;
    var t = d.trainee;
    var m = computeMetrics();
    var isGas = OJTBridge.isGasEnvironment();
    var clampedPin = Math.max(8, Math.min(92, m.pct));

    var majors = [0, Math.round(m.required * 0.25), Math.round(m.required * 0.5), Math.round(m.required * 0.75), m.required];
    var ticksHtml = majors.map(function (val, idx) {
      var pct = m.required > 0 ? Math.min(100, (val / m.required) * 100) : 0;
      var posCls = idx === 0 ? 'tick-start' : (idx === majors.length - 1 ? 'tick-end' : '');
      var lbl = idx === majors.length - 1 ? val + 'h target' : val + 'h';
      return '<div class="scale-tick ' + posCls + '" style="left:' + pct + '%;"><span class="tick-line"></span><span class="tick-label">' + lbl + '</span></div>';
    }).join('');

    var flagBannerHtml = '';
    if (m.flaggedLogs.length > 0) {
      var f = m.flaggedLogs[0];
      flagBannerHtml = '' +
        '<div class="flag-banner" role="alert" aria-live="polite">' +
          '<div class="flag-lead">' + ICONS.alert + '<span>' + esc(f.work_date) + ' (' + esc(f.log_id) + '): ' + esc(f.flag_reason) + '</span></div>' +
          '<button type="button" class="flag-btn" id="bp-fix-flag-btn">' + ICONS.edit + 'Fix missed clock-out</button>' +
        '</div>';
    }

    var netBannerHtml = state.networkError
      ? '<div class="net-banner" role="alert">' +
          '<span>Sync error: ' + esc(state.networkError) + '</span>' +
          '<div style="display:flex;gap:0.5rem;">' +
            '<button type="button" class="flag-btn" id="net-retry-btn">Retry</button>' +
            '<button type="button" class="btn-bp-ghost" id="net-dismiss-btn">Dismiss</button>' +
          '</div>' +
        '</div>'
      : '';

    var shift = d.activeShift;
    var activeFieldsHtml = shift
      ? '<div class="shift-deck-right">' +
          '<div>' +
            '<span class="bp-field-label">Unpaid break deduction</span>' +
            '<div class="break-selector" role="group" aria-label="Unpaid break minutes">' +
              [0, 30, 60, 90].map(function (b) {
                return '<button type="button" class="break-choice" data-break="' + b + '" aria-pressed="' + (state.breakMins === b) + '">' + b + 'm</button>';
              }).join('') +
            '</div>' +
            '<div class="custom-break-row">' +
              '<input type="number" class="custom-break-input" id="custom-break-input" min="0" max="240" step="5" value="' + esc(state.breakMins) + '" aria-label="Custom break minutes" />' +
              '<span style="font-size:0.78rem;color:var(--bp-muted);white-space:nowrap;">mins</span>' +
            '</div>' +
            '<div class="shift-inline-error" id="shift-err" ' + (state.shiftInlineError ? '' : 'hidden') + '>' + esc(state.shiftInlineError) + '</div>' +
          '</div>' +
          '<div>' +
            '<label class="bp-field-label" for="bp-notes">Daily accomplishment note</label>' +
            '<textarea class="bp-textarea" id="bp-notes" placeholder="Describe tasks and technical accomplishments for today...">' + esc(state.draftNotes) + '</textarea>' +
          '</div>' +
        '</div>'
      : '<div style="display:flex;align-items:center;color:var(--bp-muted);font-size:0.95rem;">No shift is currently running. Tap <strong style="color:var(--bp-ink);margin:0 0.25rem;">Clock in</strong> when you begin work. Double-tap and duplicate clock-in protection are active.</div>';

    root.innerHTML = '' +
      '<section class="blueprint-zone">' +
        '<div class="zone-inner">' +
          netBannerHtml +
          '<header class="bp-header">' +
            '<div>' +
              '<h1 class="brand-title">OJT Daily Time Record</h1>' +
              '<div class="identity-row">' +
                '<span>' + esc(t.full_name) + ' (' + esc(t.trainee_id) + ')</span>' +
                '<span>' + esc(t.host_company) + '</span>' +
                '<span>' + esc(t.department) + '</span>' +
                '<span>Supervisor: ' + esc(t.supervisor_name) + '</span>' +
              '</div>' +
              '<div class="header-actions">' +
                '<button type="button" class="btn-bp-ghost" id="open-profile-btn">' + ICONS.settings + 'Placement settings</button>' +
                '<button type="button" class="btn-bp-ghost" id="open-audit-btn">' + ICONS.history + 'Audit log</button>' +
                '<button type="button" class="btn-bp-ghost" id="sign-out-btn">' + ICONS.logout + 'Sign out</button>' +
                '<span class="runtime-pill">' + (isGas ? 'Google Sheets live' : 'Local mock mode') + '</span>' +
              '</div>' +
            '</div>' +
            '<div class="clock-cluster">' +
              '<div class="clock-pht tabular" id="bp-pht-clock">--:--:-- PHT</div>' +
              '<div class="clock-meta tabular" id="bp-pht-date">Asia/Manila (UTC+8)</div>' +
              '<div class="sync-line">' +
                '<span class="sync-dot ' + (state.syncing ? 'busy' : '') + '"></span>' +
                '<span>' + (state.syncing ? 'LockService saving...' : (isGas ? 'Google Sheets synced' : 'Mock LockService ready')) + '</span>' +
              '</div>' +
            '</div>' +
          '</header>' +

          flagBannerHtml +

          '<section class="ruler-stage" aria-label="OJT Hours Progress Scale">' +
            '<div class="ruler-head">' +
              '<h2 class="ruler-heading">Graduation requirement scale</h2>' +
              '<div class="ruler-summary"><strong>' + m.rendered.toFixed(2) + '</strong> of <strong>' + m.required + '</strong> required hours (' + m.workdaysLeft + ' workdays left at ' + t.weekly_days + ' days/week)</div>' +
            '</div>' +
            '<div class="scale-ruler">' +
              '<div class="scale-pin" style="left:' + clampedPin + '%;">' +
                '<span class="scale-pin-label tabular">' + m.rendered.toFixed(1) + 'h (' + m.pct + '%)</span>' +
                '<span class="scale-pin-stem"></span>' +
              '</div>' +
              '<div class="scale-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + m.pct + '">' +
                '<div class="scale-fill" style="width:' + m.pct + '%;"></div>' +
                '<div class="scale-minor-ticks" aria-hidden="true"></div>' +
              '</div>' +
              '<div class="scale-ticks" aria-hidden="true">' + ticksHtml + '</div>' +
            '</div>' +
            '<div class="ruler-stats">' +
              '<div><div class="stat-label">Rendered hours</div><div class="stat-value tabular">' + m.rendered.toFixed(2) + ' h</div></div>' +
              '<div><div class="stat-label">Remaining balance</div><div class="stat-value tabular">' + m.remaining.toFixed(2) + ' h</div></div>' +
              '<div><div class="stat-label">Estimated finish</div><div class="stat-value prose-val">' + esc(m.etaStr) + '</div></div>' +
              '<div><div class="stat-label">Logged this week</div><div class="stat-value tabular">' + m.thisWeekHours.toFixed(2) + ' h</div></div>' +
            '</div>' +
          '</section>' +

          '<section class="shift-deck" aria-label="Active Shift Controls">' +
            '<div class="shift-deck-left">' +
              '<div class="shift-state-row">' + ICONS.clock + '<span>' + (shift ? 'Open shift ' + esc(shift.log_id) + ' recording' : 'No active open shift') + '</span></div>' +
              '<div class="shift-timer tabular" id="bp-elapsed">' + (shift ? formatElapsed(Date.now() - shift.started_at_ms) : '00:00:00') + '</div>' +
              '<div class="shift-started">' + (shift ? 'Clocked in at ' + esc(formatTime12(shift.time_in_pht)) + ' PHT (UTC stored)' : 'Ready for your next shift') + '</div>' +
              '<div class="shift-actions">' +
                '<button type="button" class="btn-bp-primary" id="bp-clock-btn" ' + (state.syncing ? 'disabled' : '') + '>' + (state.syncing ? 'Saving...' : (shift ? 'Clock out' : 'Clock in')) + '</button>' +
                '<button type="button" class="btn-bp-secondary" id="bp-manual-btn" ' + (state.syncing ? 'disabled' : '') + '>Add manual entry</button>' +
              '</div>' +
            '</div>' +
            activeFieldsHtml +
          '</section>' +
        '</div>' +
      '</section>' +

      '<main class="vellum-zone">' +
        '<div class="ledger-top">' +
          '<div class="ledger-title-group">' +
            '<h2 class="ledger-title">Attendance calendar</h2>' +
            '<p class="ledger-subtitle">Select any logged day to inspect or edit, or pick an empty past workday to add a manual entry.</p>' +
          '</div>' +
          '<div class="ledger-actions">' +
            '<button type="button" class="btn-vellum" id="open-csv-btn">' + ICONS.download + 'Export CSV</button>' +
            '<button type="button" class="btn-vellum" id="open-print-btn">' + ICONS.printer + 'Print DTR sheet</button>' +
          '</div>' +
        '</div>' +

        '<div class="filter-row">' +
          '<div class="filter-tabs" role="tablist" aria-label="Filter shift quick-jump list">' +
            '<button type="button" class="filter-tab" role="tab" data-filter="all" aria-selected="' + (state.filter === 'all') + '">All shifts</button>' +
            '<button type="button" class="filter-tab" role="tab" data-filter="week" aria-selected="' + (state.filter === 'week') + '">This week</button>' +
            '<button type="button" class="filter-tab" role="tab" data-filter="attention" aria-selected="' + (state.filter === 'attention') + '">Flagged &amp; corrected</button>' +
          '</div>' +
          '<span class="filter-count tabular">' + getFilteredLogs().length + ' ' + (getFilteredLogs().length === 1 ? 'entry' : 'entries') + '</span>' +
        '</div>' +

        '<section class="cal-workspace" aria-label="Monthly attendance calendar">' +
          '<div class="cal-card" id="cal-card"></div>' +
          '<aside class="day-tray" aria-label="Selected day details">' +
            '<div class="tray-card" id="tray-card"></div>' +
            '<div class="quick-list-card">' +
              '<div class="quick-head"><span>Quick jump</span><span class="tabular">' + getFilteredLogs().length + '</span></div>' +
              '<div id="quick-list"></div>' +
            '</div>' +
          '</aside>' +
        '</section>' +

        '<footer class="vellum-footer">' +
          '<section>' +
            '<h3 class="footer-heading">Trainee placement</h3>' +
            '<dl class="profile-dl">' +
              '<dt>Account</dt><dd class="tabular">' + esc(t.email) + '</dd>' +
              '<dt>Program</dt><dd>' + esc(t.school_program) + '</dd>' +
              '<dt>Host company</dt><dd>' + esc(t.host_company) + ' (' + esc(t.department) + ')</dd>' +
              '<dt>Supervisor</dt><dd>' + esc(t.supervisor_name) + ' (' + esc(t.supervisor_contact) + ')</dd>' +
              '<dt>Default shift</dt><dd>' + esc(t.default_shift) + ' with ' + t.default_break_mins + 'm break</dd>' +
            '</dl>' +
          '</section>' +
          '<section>' +
            '<h3 class="footer-heading">Recent audit trail (UTC)</h3>' +
            '<ul class="audit-entries">' +
              (d.auditLog || []).slice(0, 4).map(function (a) {
                return '<li><strong>' + esc(a.action) + '</strong> on <span class="tabular">' + esc(a.target_log_id) + '</span>: ' + esc(a.details) +
                  '<div class="tabular" style="font-size:0.78rem;margin-top:0.15rem;">' + esc(a.timestamp_utc) + '</div></li>';
              }).join('') +
            '</ul>' +
          '</section>' +
        '</footer>' +
      '</main>' +

      buildDialogsHtml() +
      '<div class="toast" id="bp-toast" role="status" aria-live="polite" hidden></div>';

    renderCalendarAndTray();
    bindAppEvents();
    renderToast();
    updateClockTick();
  }

  function renderCalendarAndTray() {
    var d = state.dashboard;
    var logs = d.logs || [];
    var byDate = {};
    logs.forEach(function (l) {
      if (!byDate[l.work_date]) byDate[l.work_date] = l;
    });

    var todayIso = getTodayPhtIso(new Date());
    var monthPrefix = getMonthPrefix(state.viewYear, state.viewMonth);
    var monthLogs = logs.filter(function (l) { return String(l.work_date).indexOf(monthPrefix) === 0; });
    var monthNet = monthLogs
      .filter(function (l) { return l.log_status === 'Completed' || l.log_status === 'Corrected'; })
      .reduce(function (s, l) { return s + Number(l.net_hours || 0); }, 0);
    var monthFlagged = monthLogs.filter(function (l) { return l.log_status === 'Flagged'; }).length;

    var firstDow = new Date(Date.UTC(state.viewYear, state.viewMonth, 1)).getUTCDay();
    var leadingPads = firstDow === 0 ? 6 : firstDow - 1;
    var daysInMonth = new Date(Date.UTC(state.viewYear, state.viewMonth + 1, 0)).getUTCDate();
    var prevMonthDays = new Date(Date.UTC(state.viewYear, state.viewMonth, 0)).getUTCDate();
    var totalCells = Math.ceil((leadingPads + daysInMonth) / 7) * 7;

    var cells = [];
    for (var p = 0; p < leadingPads; p++) {
      cells.push('<div class="cal-cell is-pad" aria-hidden="true"><span class="cal-day-num">' + (prevMonthDays - leadingPads + 1 + p) + '</span></div>');
    }

    for (var day = 1; day <= daysInMonth; day++) {
      var iso = state.viewYear + '-' + pad2(state.viewMonth + 1) + '-' + pad2(day);
      var dow = new Date(Date.UTC(state.viewYear, state.viewMonth, day)).getUTCDay();
      var isWeekend = dow === 0 || dow === 6;
      var entry = byDate[iso];
      var isToday = iso === todayIso;
      var hasOpenHere = isToday && !!d.activeShift;
      var isSel = iso === state.selectedDateIso;

      var cls = 'cal-cell';
      if (entry) cls += ' is-' + entry.log_status.toLowerCase();
      else if (isWeekend) cls += ' is-weekend';
      if (isToday) cls += ' is-today';

      var body = '<div style="height:18px;"></div>';
      if (entry) {
        var stKey = entry.log_status.toLowerCase();
        var fillCls = entry.net_hours > 8 ? 'extended' : stKey;
        var pct = entry.net_hours ? Math.min(100, (entry.net_hours / 10) * 100) : 100;
        body = '<div><div class="cal-hours ' + stKey + '">' + (entry.net_hours ? entry.net_hours.toFixed(2) + 'h' : 'Flagged') + '</div>' +
          '<div class="cal-mini-bar"><div class="cal-mini-fill ' + fillCls + '" style="width:' + pct.toFixed(0) + '%;"></div></div></div>';
      } else if (hasOpenHere) {
        body = '<div class="cal-hours open">Open shift</div>';
      }

      var dotCls = entry ? entry.log_status.toLowerCase() : (hasOpenHere ? 'open' : '');
      var topRight = isToday ? '<span class="cal-today-tag">Today</span>' : (dotCls ? '<span class="cal-dot ' + dotCls + '"></span>' : '');

      cells.push(
        '<button type="button" class="' + cls + '" role="gridcell" aria-selected="' + isSel + '" data-date="' + iso + '">' +
          '<div class="cal-cell-top"><span class="cal-day-num">' + day + '</span>' + topRight + '</div>' +
          body +
        '</button>'
      );
    }

    var trailing = totalCells - (leadingPads + daysInMonth);
    for (var tr = 1; tr <= trailing; tr++) {
      cells.push('<div class="cal-cell is-pad" aria-hidden="true"><span class="cal-day-num">' + tr + '</span></div>');
    }

    document.getElementById('cal-card').innerHTML = '' +
      '<div class="cal-head">' +
        '<div class="cal-nav">' +
          '<button type="button" class="btn-vellum btn-vellum-sm" id="cal-prev" aria-label="Previous month">' + ICONS.chevLeft + '</button>' +
          '<h3 class="cal-month-title">' + esc(getMonthLabel(state.viewYear, state.viewMonth)) + '</h3>' +
          '<button type="button" class="btn-vellum btn-vellum-sm" id="cal-next" aria-label="Next month">' + ICONS.chevRight + '</button>' +
          '<button type="button" class="btn-vellum btn-vellum-sm" id="cal-today">Today</button>' +
        '</div>' +
        '<div class="cal-summary">' +
          '<span><strong>' + monthLogs.length + '</strong> days</span>' +
          '<span><strong>' + monthNet.toFixed(2) + ' h</strong> net</span>' +
          '<span><strong>' + monthFlagged + '</strong> flagged</span>' +
        '</div>' +
      '</div>' +
      '<div class="cal-weekdays" aria-hidden="true">' +
        '<div class="cal-wd">Mon</div><div class="cal-wd">Tue</div><div class="cal-wd">Wed</div><div class="cal-wd">Thu</div><div class="cal-wd">Fri</div><div class="cal-wd">Sat</div><div class="cal-wd">Sun</div>' +
      '</div>' +
      '<div class="cal-grid" role="grid">' + cells.join('') + '</div>' +
      '<div class="cal-legend">' +
        '<span class="cal-leg-item"><span class="cal-dot completed"></span>Completed</span>' +
        '<span class="cal-leg-item"><span class="cal-dot corrected"></span>Corrected</span>' +
        '<span class="cal-leg-item"><span class="cal-dot flagged"></span>Flagged (&gt;16h)</span>' +
        '<span class="cal-leg-item"><span class="cal-dot open"></span>Open today</span>' +
      '</div>';

    // Selected Day Tray
    var trayEl = document.getElementById('tray-card');
    var sd = formatShortDate(state.selectedDateIso);
    var selLog = byDate[state.selectedDateIso];

    if (selLog) {
      var callout = selLog.flag_reason
        ? '<div class="tray-callout flagged">' + esc(selLog.flag_reason) + '</div>'
        : (selLog.correction_reason ? '<div class="tray-callout">Audit reason: ' + esc(selLog.correction_reason) + '</div>' : '');

      trayEl.innerHTML = '' +
        '<div class="tray-head">' +
          '<div><h3 class="tray-date">' + esc(sd.full) + '</h3><div class="tabular" style="font-size:0.8rem;color:var(--vellum-muted);margin-top:0.2rem;">' + esc(selLog.log_id) + '</div></div>' +
          statusPillHtml(selLog.log_status) +
        '</div>' +
        '<div class="tray-kv">' +
          '<div class="tray-kv-item"><div class="tray-k">Time in</div><div class="tray-v">' + esc(formatTime12(selLog.time_in_pht)) + '</div></div>' +
          '<div class="tray-kv-item"><div class="tray-k">Time out</div><div class="tray-v">' + esc(selLog.time_out_pht ? formatTime12(selLog.time_out_pht) : 'Open') + '</div></div>' +
          '<div class="tray-kv-item"><div class="tray-k">Break / Gross</div><div class="tray-v">' + selLog.break_mins + 'm / ' + (selLog.gross_hours ? selLog.gross_hours.toFixed(2) + 'h' : '—') + '</div></div>' +
          '<div class="tray-kv-item"><div class="tray-k">Credited net</div><div class="tray-v" style="color:var(--bp-indigo);">' + (selLog.net_hours ? selLog.net_hours.toFixed(2) + ' h' : 'Pending') + '</div></div>' +
        '</div>' +
        '<div><div style="font-size:0.82rem;font-weight:600;color:var(--vellum-muted);margin-bottom:0.3rem;">Daily accomplishment</div><p class="tray-note">' + esc(selLog.task_notes) + '</p></div>' +
        callout +
        '<div class="tray-utc">' +
          '<span>UTC in: ' + esc(selLog.time_in_utc) + '</span>' +
          (selLog.time_out_utc ? '<span>UTC out: ' + esc(selLog.time_out_utc) + '</span>' : '') +
        '</div>' +
        '<button type="button" class="btn-vellum ' + (selLog.log_status === 'Flagged' ? 'btn-vellum-danger' : 'btn-vellum-primary') + '" id="tray-edit-btn" style="justify-content:center;">' +
          (selLog.log_status === 'Flagged' ? 'Resolve missed clock-out' : 'Edit this shift') +
        '</button>';
      document.getElementById('tray-edit-btn').onclick = function () { openEditModal(selLog); };
    } else if (state.selectedDateIso === todayIso && d.activeShift) {
      trayEl.innerHTML = '' +
        '<div class="tray-head">' +
          '<div><h3 class="tray-date">' + esc(sd.full) + '</h3><div class="tabular" style="font-size:0.8rem;color:var(--vellum-muted);margin-top:0.2rem;">' + esc(d.activeShift.log_id) + '</div></div>' +
          statusPillHtml('Open') +
        '</div>' +
        '<p class="tray-note">Your shift started at <strong class="tabular">' + esc(formatTime12(d.activeShift.time_in_pht)) + '</strong> PHT and is recording above in the command desk.</p>' +
        '<button type="button" class="btn-vellum" id="tray-add-btn" style="justify-content:center;">Add past manual entry</button>';
      document.getElementById('tray-add-btn').onclick = function () { openManualModal(state.selectedDateIso); };
    } else {
      trayEl.innerHTML = '' +
        '<div class="tray-head"><h3 class="tray-date">' + esc(sd.full) + '</h3></div>' +
        '<p class="tray-note" style="color:var(--vellum-muted);">No shift recorded for this date.</p>' +
        '<button type="button" class="btn-vellum btn-vellum-primary" id="tray-add-date-btn" style="justify-content:center;">' + ICONS.plus + 'Add shift for ' + esc(sd.month) + ' ' + esc(sd.day) + '</button>';
      document.getElementById('tray-add-date-btn').onclick = function () { openManualModal(state.selectedDateIso); };
    }

    // Quick-jump list
    var filtered = getFilteredLogs();
    var qEl = document.getElementById('quick-list');
    if (!filtered.length) {
      qEl.innerHTML = '<div style="padding:1rem;font-size:0.86rem;color:var(--vellum-muted);">No shifts match this filter.</div>';
    } else {
      qEl.innerHTML = filtered.map(function (r) {
        var rsd = formatShortDate(r.work_date);
        return '<button type="button" class="quick-item" aria-selected="' + (r.work_date === state.selectedDateIso) + '" data-jump-date="' + r.work_date + '">' +
          '<span>' + esc(rsd.month) + ' ' + esc(rsd.day) + ' (' + esc(rsd.weekday) + ')</span>' +
          '<span style="display:inline-flex;align-items:center;gap:0.5rem;">' +
            '<span class="tabular" style="font-size:0.82rem;">' + (r.net_hours ? r.net_hours.toFixed(2) + 'h' : 'Flagged') + '</span>' +
            '<span class="cal-dot ' + r.log_status.toLowerCase() + '"></span>' +
          '</span>' +
        '</button>';
      }).join('');
    }

    // Calendar navigation events
    document.getElementById('cal-prev').onclick = function () {
      state.viewMonth -= 1;
      if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear -= 1; }
      renderCalendarAndTray();
    };
    document.getElementById('cal-next').onclick = function () {
      state.viewMonth += 1;
      if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear += 1; }
      renderCalendarAndTray();
    };
    document.getElementById('cal-today').onclick = function () {
      var ti = getTodayPhtIso(new Date());
      var tp = ti.split('-').map(Number);
      state.viewYear = tp[0];
      state.viewMonth = tp[1] - 1;
      state.selectedDateIso = ti;
      renderCalendarAndTray();
    };
    document.querySelectorAll('[data-date]').forEach(function (btn) {
      btn.onclick = function () {
        state.selectedDateIso = btn.dataset.date;
        renderCalendarAndTray();
      };
    });
    document.querySelectorAll('[data-jump-date]').forEach(function (btn) {
      btn.onclick = function () {
        state.selectedDateIso = btn.dataset.jumpDate;
        var parts = state.selectedDateIso.split('-').map(Number);
        state.viewYear = parts[0];
        state.viewMonth = parts[1] - 1;
        renderCalendarAndTray();
      };
    });
  }

  function buildDialogsHtml() {
    return '' +
      '<dialog id="edit-modal" aria-labelledby="edit-title">' +
        '<div class="modal-head"><h2 id="edit-title">Edit shift entry</h2><button type="button" class="btn-vellum btn-vellum-sm" data-close="edit-modal">Close</button></div>' +
        '<form id="edit-form" novalidate>' +
          '<input type="hidden" id="e-id" />' +
          '<div class="form-grid">' +
            '<div><label class="v-label" for="e-date">Work date (PHT)</label><input class="v-input tabular" type="date" id="e-date" required /></div>' +
            '<div><label class="v-label" for="e-break">Unpaid break (minutes)</label><input class="v-input tabular" type="number" id="e-break" min="0" max="240" step="5" required /></div>' +
            '<div><label class="v-label" for="e-in">Time in (24-hour PHT)</label><input class="v-input tabular" type="time" id="e-in" required /></div>' +
            '<div><label class="v-label" for="e-out">Time out (24-hour PHT)</label><input class="v-input tabular" type="time" id="e-out" required /></div>' +
          '</div>' +
          '<div style="margin-bottom:0.85rem;"><label class="v-label" for="e-notes">Daily accomplishment note</label><textarea class="v-textarea" id="e-notes"></textarea></div>' +
          '<div><label class="v-label" for="e-reason">Audit reason (required for Audit_Log)</label><input class="v-input" type="text" id="e-reason" placeholder="Explain why this shift record is being added or corrected" required /></div>' +
          '<div class="form-error" id="e-error" hidden></div>' +
          '<div class="modal-foot"><button type="button" class="btn-vellum" data-close="edit-modal">Cancel</button><button type="submit" class="btn-bp-primary" id="e-submit">Save correction</button></div>' +
        '</form>' +
      '</dialog>' +

      '<dialog id="profile-modal" aria-labelledby="profile-title">' +
        '<div class="modal-head"><h2 id="profile-title">Placement settings</h2><button type="button" class="btn-vellum btn-vellum-sm" data-close="profile-modal">Close</button></div>' +
        '<form id="profile-form" novalidate>' +
          '<div class="form-grid">' +
            '<div><label class="v-label" for="p-name">Full name</label><input class="v-input" type="text" id="p-name" required /></div>' +
            '<div><label class="v-label" for="p-school">School &amp; program</label><input class="v-input" type="text" id="p-school" /></div>' +
            '<div><label class="v-label" for="p-company">Host company</label><input class="v-input" type="text" id="p-company" /></div>' +
            '<div><label class="v-label" for="p-dept">Department / branch</label><input class="v-input" type="text" id="p-dept" /></div>' +
            '<div><label class="v-label" for="p-sup">Supervisor name</label><input class="v-input" type="text" id="p-sup" /></div>' +
            '<div><label class="v-label" for="p-supc">Supervisor contact</label><input class="v-input" type="text" id="p-supc" /></div>' +
            '<div><label class="v-label" for="p-req">Required OJT hours</label><input class="v-input tabular" type="number" id="p-req" min="1" max="2000" required /></div>' +
            '<div><label class="v-label" for="p-prior">Prior verified hours</label><input class="v-input tabular" type="number" id="p-prior" min="0" max="2000" step="0.25" required /></div>' +
            '<div><label class="v-label" for="p-brk">Default break (mins)</label><input class="v-input tabular" type="number" id="p-brk" min="0" max="240" step="5" required /></div>' +
            '<div><label class="v-label" for="p-days">Attendance days / week</label><input class="v-input tabular" type="number" id="p-days" min="1" max="7" required /></div>' +
          '</div>' +
          '<div><label class="v-label" for="p-shift">Default shift schedule</label><input class="v-input" type="text" id="p-shift" placeholder="09:00 - 18:00 PHT" /></div>' +
          '<div class="form-error" id="p-error" hidden></div>' +
          '<div class="modal-foot"><button type="button" class="btn-vellum" data-close="profile-modal">Cancel</button><button type="submit" class="btn-bp-primary" id="p-submit">Save settings</button></div>' +
        '</form>' +
      '</dialog>' +

      '<dialog id="csv-modal" class="wide" aria-labelledby="csv-title">' +
        '<div class="modal-head"><h2 id="csv-title">Export CSV</h2><button type="button" class="btn-vellum btn-vellum-sm" data-close="csv-modal">Close</button></div>' +
        '<div class="range-pills" role="group" aria-label="Export date range" id="csv-range-pills">' +
          '<button type="button" class="range-pill" data-range="week">This week</button>' +
          '<button type="button" class="range-pill" data-range="month">Viewed month</button>' +
          '<button type="button" class="range-pill" data-range="all">Full OJT period</button>' +
        '</div>' +
        '<div style="font-size:0.86rem;color:var(--vellum-muted);margin-bottom:0.5rem;" id="csv-meta"></div>' +
        '<textarea class="csv-preview" id="csv-preview" readonly></textarea>' +
        '<div class="modal-foot">' +
          '<button type="button" class="btn-vellum" id="csv-copy-btn">' + ICONS.copy + 'Copy CSV</button>' +
          '<button type="button" class="btn-bp-primary" id="csv-download-btn">' + ICONS.download + 'Download CSV</button>' +
        '</div>' +
      '</dialog>' +

      '<dialog id="print-modal" class="wide" aria-labelledby="print-title">' +
        '<div class="modal-head"><h2 id="print-title">Printable DTR summary</h2><button type="button" class="btn-vellum btn-vellum-sm" data-close="print-modal">Close</button></div>' +
        '<div class="range-pills" role="group" aria-label="Report date range" id="print-range-pills">' +
          '<button type="button" class="range-pill" data-range="week">This week</button>' +
          '<button type="button" class="range-pill" data-range="month">Viewed month</button>' +
          '<button type="button" class="range-pill" data-range="all">Full OJT period</button>' +
        '</div>' +
        '<div id="print-sheet-preview" style="background:#ffffff;padding:1.25rem;border:1px solid var(--vellum-rule);overflow-x:auto;"></div>' +
        '<div class="modal-foot">' +
          '<button type="button" class="btn-vellum" id="print-newtab-btn">Open in new tab</button>' +
          '<button type="button" class="btn-bp-primary" id="print-now-btn">' + ICONS.printer + 'Print or save PDF</button>' +
        '</div>' +
      '</dialog>' +

      '<dialog id="audit-modal" class="wide" aria-labelledby="audit-title">' +
        '<div class="modal-head"><h2 id="audit-title">Full audit log (UTC ISO-8601)</h2><button type="button" class="btn-vellum btn-vellum-sm" data-close="audit-modal">Close</button></div>' +
        '<div id="audit-modal-body" style="max-height:60vh;overflow-y:auto;"></div>' +
        '<div class="modal-foot"><button type="button" class="btn-vellum" data-close="audit-modal">Close</button></div>' +
      '</dialog>';
  }

  function openEditModal(log) {
    document.getElementById('e-error').hidden = true;
    document.getElementById('edit-title').textContent = log.log_status === 'Flagged'
      ? 'Resolve missed clock-out (' + log.log_id + ')'
      : 'Edit shift (' + log.log_id + ')';
    document.getElementById('e-id').value = log.log_id;
    document.getElementById('e-date').value = log.work_date;
    document.getElementById('e-in').value = log.time_in_pht || '09:00';
    document.getElementById('e-out').value = log.time_out_pht || '18:00';
    document.getElementById('e-break').value = log.break_mins;
    document.getElementById('e-notes').value = log.task_notes || '';
    document.getElementById('e-reason').value = log.correction_reason || '';
    document.getElementById('edit-modal').showModal();
  }

  function openManualModal(dateIso) {
    document.getElementById('e-error').hidden = true;
    document.getElementById('edit-title').textContent = 'Add manual shift (' + dateIso + ')';
    document.getElementById('e-id').value = '';
    document.getElementById('e-date').value = dateIso || getTodayPhtIso(new Date());
    document.getElementById('e-in').value = '09:00';
    document.getElementById('e-out').value = '18:00';
    document.getElementById('e-break').value = state.dashboard.trainee.default_break_mins || 60;
    document.getElementById('e-notes').value = '';
    document.getElementById('e-reason').value = '';
    document.getElementById('edit-modal').showModal();
  }

  function openProfileModal() {
    var t = state.dashboard.trainee;
    document.getElementById('p-error').hidden = true;
    document.getElementById('p-name').value = t.full_name;
    document.getElementById('p-school').value = t.school_program;
    document.getElementById('p-company').value = t.host_company;
    document.getElementById('p-dept').value = t.department;
    document.getElementById('p-sup').value = t.supervisor_name;
    document.getElementById('p-supc').value = t.supervisor_contact;
    document.getElementById('p-req').value = t.required_hours;
    document.getElementById('p-prior').value = t.prior_verified_hours;
    document.getElementById('p-brk').value = t.default_break_mins;
    document.getElementById('p-days').value = t.weekly_days;
    document.getElementById('p-shift').value = t.default_shift;
    document.getElementById('profile-modal').showModal();
  }

  function refreshCsvModal() {
    var rows = getLogsForRange(state.exportRange);
    var csv = buildCsvString(rows);
    document.getElementById('csv-preview').value = csv;
    document.getElementById('csv-meta').textContent = rows.length + ' shift rows ready in Asia/Manila (UTC+8) with raw UTC columns included.';
    document.querySelectorAll('#csv-range-pills .range-pill').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.range === state.exportRange));
    });
  }

  function getRangeTitle(range) {
    if (range === 'week') return 'This week (from ' + getCurrentPhtWeekStartIso(new Date()) + ')';
    if (range === 'month') return getMonthLabel(state.viewYear, state.viewMonth);
    return 'Full OJT period';
  }

  function refreshPrintModal() {
    var rows = getLogsForRange(state.exportRange);
    document.getElementById('print-sheet-preview').innerHTML = buildPrintableHtml(rows, getRangeTitle(state.exportRange));
    document.querySelectorAll('#print-range-pills .range-pill').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.range === state.exportRange));
    });
  }

  function bindAppEvents() {
    var retryBtn = document.getElementById('net-retry-btn');
    if (retryBtn) retryBtn.onclick = function () {
      state.networkError = '';
      if (state.lastRetryFn) state.lastRetryFn();
      else render();
    };
    var dismissBtn = document.getElementById('net-dismiss-btn');
    if (dismissBtn) dismissBtn.onclick = function () {
      state.networkError = '';
      render();
    };

    var fixBtn = document.getElementById('bp-fix-flag-btn');
    if (fixBtn) fixBtn.onclick = function () {
      var flagged = computeMetrics().flaggedLogs[0];
      if (flagged) openEditModal(flagged);
    };

    document.getElementById('open-profile-btn').onclick = openProfileModal;
    document.getElementById('open-audit-btn').onclick = function () {
      var list = state.dashboard.auditLog || [];
      document.getElementById('audit-modal-body').innerHTML = list.length
        ? '<ul class="audit-entries">' + list.map(function (a) {
            return '<li><strong>' + esc(a.action) + '</strong> on <span class="tabular">' + esc(a.target_log_id) + '</span>: ' + esc(a.details) +
              '<div class="tabular" style="font-size:0.78rem;margin-top:0.15rem;">' + esc(a.timestamp_utc) + '</div></li>';
          }).join('') + '</ul>'
        : '<p style="color:var(--vellum-muted);">No audit events yet.</p>';
      document.getElementById('audit-modal').showModal();
    };

    document.getElementById('sign-out-btn').onclick = function () {
      OJTBridge.logout(state.sessionToken).then(function () {
        state.sessionToken = '';
        state.dashboard = null;
        state.networkError = '';
        state.authError = '';
        state.mode = 'auth';
        render();
      });
    };

    document.getElementById('bp-clock-btn').onclick = function doClock() {
      if (state.syncing) return;
      state.shiftInlineError = '';
      state.networkError = '';
      if (state.dashboard.activeShift) {
        var customInput = document.getElementById('custom-break-input');
        var brk = customInput ? Number(customInput.value) : state.breakMins;
        var notesEl = document.getElementById('bp-notes');
        var notes = notesEl ? notesEl.value : state.draftNotes;
        state.breakMins = brk;
        state.draftNotes = notes;
        state.syncing = true;
        render();
        OJTBridge.clockOut(state.sessionToken, brk, notes).then(function (res) {
          state.syncing = false;
          applyDashboard(res.dashboard);
          render();
          showToast(res.message || 'Shift saved.', 'info');
        }).catch(function (err) {
          state.syncing = false;
          if (/break|negative|exceeds|duration/i.test(err.message || '')) {
            state.shiftInlineError = err.message;
            render();
          } else {
            handleAsyncError(err, doClock);
          }
        });
      } else {
        state.syncing = true;
        render();
        OJTBridge.clockIn(state.sessionToken).then(function (res) {
          state.syncing = false;
          applyDashboard(res.dashboard);
          render();
          showToast(res.message || 'Clocked in.', 'info');
        }).catch(function (err) {
          handleAsyncError(err, doClock);
        });
      }
    };

    document.getElementById('bp-manual-btn').onclick = function () {
      openManualModal(state.selectedDateIso || getTodayPhtIso(new Date()));
    };

    document.querySelectorAll('.break-choice').forEach(function (btn) {
      btn.onclick = function () {
        state.breakMins = Number(btn.dataset.break);
        state.shiftInlineError = '';
        var custom = document.getElementById('custom-break-input');
        if (custom) custom.value = String(state.breakMins);
        document.querySelectorAll('.break-choice').forEach(function (b) {
          b.setAttribute('aria-pressed', String(Number(b.dataset.break) === state.breakMins));
        });
      };
    });

    var customBreak = document.getElementById('custom-break-input');
    if (customBreak) {
      customBreak.oninput = function () {
        state.breakMins = Number(customBreak.value);
        state.shiftInlineError = '';
        document.querySelectorAll('.break-choice').forEach(function (b) {
          b.setAttribute('aria-pressed', String(Number(b.dataset.break) === state.breakMins));
        });
      };
    }

    var notesArea = document.getElementById('bp-notes');
    if (notesArea) {
      notesArea.oninput = function () {
        state.draftNotes = notesArea.value;
      };
    }

    document.querySelectorAll('.filter-tab').forEach(function (btn) {
      btn.onclick = function () {
        state.filter = btn.dataset.filter;
        render();
      };
    });

    document.getElementById('open-csv-btn').onclick = function () {
      refreshCsvModal();
      document.getElementById('csv-modal').showModal();
    };
    document.getElementById('open-print-btn').onclick = function () {
      refreshPrintModal();
      document.getElementById('print-modal').showModal();
    };

    document.querySelectorAll('#csv-range-pills .range-pill').forEach(function (b) {
      b.onclick = function () { state.exportRange = b.dataset.range; refreshCsvModal(); };
    });
    document.querySelectorAll('#print-range-pills .range-pill').forEach(function (b) {
      b.onclick = function () { state.exportRange = b.dataset.range; refreshPrintModal(); };
    });

    document.getElementById('csv-copy-btn').onclick = function () {
      var text = document.getElementById('csv-preview').value;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          showToast('CSV copied to clipboard.', 'info');
          OJTBridge.recordExport(state.sessionToken, 'COPY_' + state.exportRange, getLogsForRange(state.exportRange).length);
        }).catch(function () {
          document.getElementById('csv-preview').select();
          showToast('Press Ctrl+C to copy the selected CSV text.', 'info');
        });
      } else {
        document.getElementById('csv-preview').select();
        showToast('Press Ctrl+C to copy the selected CSV text.', 'info');
      }
    };

    document.getElementById('csv-download-btn').onclick = function () {
      var rows = getLogsForRange(state.exportRange);
      var csv = buildCsvString(rows);
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'DTR_' + state.dashboard.trainee.full_name.replace(/\s+/g, '_') + '_' + state.exportRange + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      OJTBridge.recordExport(state.sessionToken, 'CSV_' + state.exportRange, rows.length).then(function () {
        showToast('CSV downloaded (' + rows.length + ' rows).', 'info');
      });
    };

    document.getElementById('print-now-btn').onclick = function () {
      var rows = getLogsForRange(state.exportRange);
      document.getElementById('print-root').innerHTML = buildPrintableHtml(rows, getRangeTitle(state.exportRange));
      OJTBridge.recordExport(state.sessionToken, 'PRINT_' + state.exportRange, rows.length);
      window.print();
    };

    document.getElementById('print-newtab-btn').onclick = function () {
      var rows = getLogsForRange(state.exportRange);
      var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>DTR Summary</title></head><body style="max-width:900px;margin:24px auto;padding:0 16px;">' +
        buildPrintableHtml(rows, getRangeTitle(state.exportRange)) +
        '<div style="margin-top:24px;text-align:right;"><button onclick="window.print()" style="padding:8px 16px;font-size:14px;cursor:pointer;">Print / Save PDF</button></div>' +
        '</body></html>';
      var win = window.open('', '_blank');
      if (win) {
        win.document.open();
        win.document.write(html);
        win.document.close();
      } else {
        showToast('Popup blocked. Use "Print or save PDF" or open the direct /exec link.', 'danger');
      }
    };

    document.querySelectorAll('[data-close]').forEach(function (btn) {
      btn.onclick = function () {
        document.getElementById(btn.dataset.close).close();
      };
    });

    document.getElementById('edit-form').onsubmit = function (e) {
      e.preventDefault();
      var errEl = document.getElementById('e-error');
      var btn = document.getElementById('e-submit');
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Saving...';

      var payload = {
        log_id: document.getElementById('e-id').value,
        work_date: document.getElementById('e-date').value,
        time_in_pht: document.getElementById('e-in').value,
        time_out_pht: document.getElementById('e-out').value,
        break_mins: Number(document.getElementById('e-break').value),
        task_notes: document.getElementById('e-notes').value,
        reason: document.getElementById('e-reason').value
      };

      OJTBridge.saveShift(state.sessionToken, payload).then(function (res) {
        document.getElementById('edit-modal').close();
        state.selectedDateIso = payload.work_date;
        var parts = payload.work_date.split('-').map(Number);
        state.viewYear = parts[0];
        state.viewMonth = parts[1] - 1;
        applyDashboard(res.dashboard);
        render();
        showToast(res.message || 'Shift saved.', 'info');
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Save correction';
        errEl.textContent = err.message || 'Unable to save shift.';
        errEl.hidden = false;
      });
    };

    document.getElementById('profile-form').onsubmit = function (e) {
      e.preventDefault();
      var errEl = document.getElementById('p-error');
      var btn = document.getElementById('p-submit');
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Saving...';

      var patch = {
        full_name: document.getElementById('p-name').value,
        school_program: document.getElementById('p-school').value,
        host_company: document.getElementById('p-company').value,
        department: document.getElementById('p-dept').value,
        supervisor_name: document.getElementById('p-sup').value,
        supervisor_contact: document.getElementById('p-supc').value,
        required_hours: Number(document.getElementById('p-req').value),
        prior_verified_hours: Number(document.getElementById('p-prior').value),
        default_break_mins: Number(document.getElementById('p-brk').value),
        weekly_days: Number(document.getElementById('p-days').value),
        default_shift: document.getElementById('p-shift').value
      };

      OJTBridge.updateProfile(state.sessionToken, patch).then(function (res) {
        document.getElementById('profile-modal').close();
        applyDashboard(res.dashboard);
        render();
        showToast(res.message || 'Placement settings updated.', 'info');
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Save settings';
        errEl.textContent = err.message || 'Unable to save settings.';
        errEl.hidden = false;
      });
    };
  }

  function updateClockTick() {
    var now = new Date();
    var cEl = document.getElementById('bp-pht-clock');
    var dEl = document.getElementById('bp-pht-date');
    var eEl = document.getElementById('bp-elapsed');
    if (cEl) cEl.textContent = formatPhtClock(now) + ' PHT';
    if (dEl) dEl.textContent = formatPhtDateLong(now) + ' (UTC ' + now.toISOString().slice(11, 19) + 'Z)';
    if (eEl && state.dashboard && state.dashboard.activeShift) {
      eEl.textContent = formatElapsed(now.getTime() - state.dashboard.activeShift.started_at_ms);
    }
  }

  function boot() {
    render();
    state.clockInterval = setInterval(updateClockTick, 1000);

    OJTBridge.initSession('').then(function (res) {
      if (res && res.authenticated && res.dashboard) {
        state.sessionToken = res.sessionToken || '';
        applyDashboard(res.dashboard);
        state.mode = 'app';
      } else {
        state.mode = 'auth';
      }
      render();
    }).catch(function (err) {
      state.mode = 'auth';
      state.authError = err.message || 'Unable to reach server.';
      render();
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
