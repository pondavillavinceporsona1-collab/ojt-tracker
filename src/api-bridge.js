/**
 * OJT Tracker System — Dual-Runtime Async API Bridge
 *
 * - Inside Google Apps Script Web App (google.script.run present):
 *   Calls real server-side functions backed by Google Sheets + LockService.
 *   Uses ZERO browser localStorage/sessionStorage/cookies so Google Sites
 *   cross-origin iframe partitioning never breaks persistence.
 *
 * - Inside Local Browser Preview:
 *   Runs an in-memory mock Apps Script backend with 2 demo trainees so you can
 *   test Sign In, multi-user isolation, locking, validation, calendar entries,
 *   profile updates, and exports right away before deploying.
 */
(function (global) {
  'use strict';

  var PHT_OFFSET_MS = 8 * 60 * 60 * 1000;

  function isGasEnvironment() {
    return typeof google !== 'undefined' && google.script && google.script.run;
  }

  function callGas(fnName, args) {
    return new Promise(function (resolve, reject) {
      var runner = google.script.run
        .withSuccessHandler(resolve)
        .withFailureHandler(function (err) {
          var msg = (err && err.message) ? err.message : String(err || 'Server request failed.');
          reject(new Error(msg));
        });
      runner[fnName].apply(runner, args || []);
    });
  }

  /* =========================================================================
   * Local In-Memory Mock Apps Script Server
   * ========================================================================= */

  function pad2(n) {
    return String(Math.floor(Math.abs(n))).padStart(2, '0');
  }

  function getPhtDateIso(date) {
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

  function getPhtTime24(date) {
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Manila',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(date || new Date());
    var map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });
    return map.hour + ':' + map.minute;
  }

  function phtToUtcIso(workDate, hhmm) {
    var dp = workDate.split('-').map(Number);
    var tp = hhmm.split(':').map(Number);
    return new Date(Date.UTC(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0) - PHT_OFFSET_MS).toISOString();
  }

  function parseHhmm(hhmm) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m) return null;
    var h = Number(m[1]);
    var min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }

  function round2(n) {
    return Math.round(Number(n) * 100) / 100;
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function createMockDb() {
    var now = new Date();
    var marcoStartMs = now.getTime() - (3 * 3600 + 42 * 60 + 18) * 1000;
    var marcoStartDate = new Date(marcoStartMs);

    return {
      seq: 110,
      audSeq: 910,
      sessions: {},
      trainees: [
        {
          trainee_id: 'OJT-2026-041',
          email: 'marco.villanueva@pup.edu.ph',
          access_code: 'OJT-2026',
          full_name: 'Marco Villanueva',
          school_program: 'BS Information Technology, PUP Manila',
          host_company: 'Northstar Cloud Systems PH',
          department: 'Cloud Infrastructure & SRE',
          supervisor_name: 'Engr. Carla Mendoza',
          supervisor_contact: 'c.mendoza@northstarcloud.ph',
          required_hours: 486,
          prior_verified_hours: 256.5,
          default_break_mins: 60,
          weekly_days: 5,
          default_shift: '09:00 - 18:00 PHT',
          status: 'Active'
        },
        {
          trainee_id: 'OJT-2026-052',
          email: 'elena.santos@pup.edu.ph',
          access_code: 'OJT-2027',
          full_name: 'Elena Santos',
          school_program: 'BS Computer Science, PUP Manila',
          host_company: 'HarborPay Fintech PH',
          department: 'Product Engineering',
          supervisor_name: 'Paolo Reyes',
          supervisor_contact: 'p.reyes@harborpay.ph',
          required_hours: 400,
          prior_verified_hours: 184,
          default_break_mins: 60,
          weekly_days: 5,
          default_shift: '08:30 - 17:30 PHT',
          status: 'Active'
        }
      ],
      logs: [
        {
          log_id: 'LOG-0109',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: getPhtDateIso(marcoStartDate),
          time_in_utc: marcoStartDate.toISOString(),
          time_out_utc: '',
          time_in_pht: getPhtTime24(marcoStartDate),
          time_out_pht: '',
          break_mins: 60,
          gross_hours: 0,
          net_hours: 0,
          task_notes: 'Hardening Apps Script LockService concurrency tests and verifying UTC+8 midnight boundary formatting.',
          log_status: 'Open',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: marcoStartDate.toISOString()
        },
        {
          log_id: 'LOG-0108',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: '2026-12-22',
          time_in_pht: '08:54',
          time_out_pht: '18:09',
          time_in_utc: phtToUtcIso('2026-12-22', '08:54'),
          time_out_utc: phtToUtcIso('2026-12-22', '18:09'),
          break_mins: 60,
          gross_hours: 9.25,
          net_hours: 8.25,
          task_notes: 'Configured staging Apps Script deployment and verified LockService mutex retries under load.',
          log_status: 'Completed',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: '2026-12-22T10:10:04.000Z'
        },
        {
          log_id: 'LOG-0107',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: '2026-12-21',
          time_in_pht: '09:02',
          time_out_pht: '20:02',
          time_in_utc: phtToUtcIso('2026-12-21', '09:02'),
          time_out_utc: phtToUtcIso('2026-12-21', '20:02'),
          break_mins: 60,
          gross_hours: 11.0,
          net_hours: 10.0,
          task_notes: 'Extended onsite shift (9 AM to 8 PM): audited DNS cutover and documented firewall port rules.',
          log_status: 'Completed',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: '2026-12-21T12:03:18.000Z'
        },
        {
          log_id: 'LOG-0106',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: '2026-12-18',
          time_in_pht: '08:58',
          time_out_pht: '',
          time_in_utc: phtToUtcIso('2026-12-18', '08:58'),
          time_out_utc: '',
          break_mins: 60,
          gross_hours: 0,
          net_hours: 0,
          task_notes: 'Automated weekly sheet snapshot backup and tested Drive folder permissions.',
          log_status: 'Flagged',
          flag_reason: 'Exceeded 16h safe threshold without clock-out (17h 24m elapsed). Enter actual end time.',
          correction_reason: '',
          updated_at_utc: '2026-12-18T18:22:00.000Z'
        },
        {
          log_id: 'LOG-0105',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: '2026-12-17',
          time_in_pht: '08:50',
          time_out_pht: '18:05',
          time_in_utc: phtToUtcIso('2026-12-17', '08:50'),
          time_out_utc: phtToUtcIso('2026-12-17', '18:05'),
          break_mins: 60,
          gross_hours: 9.25,
          net_hours: 8.25,
          task_notes: 'Built automated nightly Google Drive backup script and validated CSV column quoting.',
          log_status: 'Completed',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: '2026-12-17T10:06:11.000Z'
        },
        {
          log_id: 'LOG-0104',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: '2026-12-16',
          time_in_pht: '09:05',
          time_out_pht: '18:20',
          time_in_utc: phtToUtcIso('2026-12-16', '09:05'),
          time_out_utc: phtToUtcIso('2026-12-16', '18:20'),
          break_mins: 60,
          gross_hours: 9.25,
          net_hours: 8.25,
          task_notes: 'Assisted supervisor with IAM least-privilege review and updated trainee onboarding SOP.',
          log_status: 'Corrected',
          flag_reason: '',
          correction_reason: 'Mobile signal dropped in basement elevator at 6:20 PM; verified by Engr. Mendoza.',
          updated_at_utc: '2026-12-17T01:12:40.000Z'
        },
        {
          log_id: 'LOG-0103',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: '2026-12-15',
          time_in_pht: '08:48',
          time_out_pht: '17:48',
          time_in_utc: phtToUtcIso('2026-12-15', '08:48'),
          time_out_utc: phtToUtcIso('2026-12-15', '17:48'),
          break_mins: 60,
          gross_hours: 9.0,
          net_hours: 8.0,
          task_notes: 'Patched Ubuntu staging VMs, enforced SSH key-only login, and archived UFW audit logs.',
          log_status: 'Completed',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: '2026-12-15T09:49:10.000Z'
        },
        {
          log_id: 'LOG-0102',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: '2026-12-14',
          time_in_pht: '09:00',
          time_out_pht: '17:45',
          time_in_utc: phtToUtcIso('2026-12-14', '09:00'),
          time_out_utc: phtToUtcIso('2026-12-14', '17:45'),
          break_mins: 45,
          gross_hours: 8.75,
          net_hours: 8.0,
          task_notes: 'Weekly standup with Engr. Mendoza; triaged 6 Jira tickets and updated incident runbooks.',
          log_status: 'Completed',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: '2026-12-14T09:46:02.000Z'
        },
        {
          log_id: 'LOG-0101',
          trainee_email: 'marco.villanueva@pup.edu.ph',
          work_date: '2026-12-11',
          time_in_pht: '09:00',
          time_out_pht: '15:15',
          time_in_utc: phtToUtcIso('2026-12-11', '09:00'),
          time_out_utc: phtToUtcIso('2026-12-11', '15:15'),
          break_mins: 60,
          gross_hours: 6.25,
          net_hours: 5.25,
          task_notes: 'University OJT coordinator check-in; submitted Week 11 signed DTR verification sheet.',
          log_status: 'Completed',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: '2026-12-11T07:17:29.000Z'
        },
        // Isolated second trainee (Elena) for testing multi-user privacy
        {
          log_id: 'LOG-EL-02',
          trainee_email: 'elena.santos@pup.edu.ph',
          work_date: '2026-12-22',
          time_in_pht: '08:30',
          time_out_pht: '17:30',
          time_in_utc: phtToUtcIso('2026-12-22', '08:30'),
          time_out_utc: phtToUtcIso('2026-12-22', '17:30'),
          break_mins: 60,
          gross_hours: 9.0,
          net_hours: 8.0,
          task_notes: 'Reviewed API webhook retry flow and drafted QA checklist for mobile checkout.',
          log_status: 'Completed',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: '2026-12-22T09:31:00.000Z'
        },
        {
          log_id: 'LOG-EL-01',
          trainee_email: 'elena.santos@pup.edu.ph',
          work_date: '2026-12-21',
          time_in_pht: '08:35',
          time_out_pht: '17:40',
          time_in_utc: phtToUtcIso('2026-12-21', '08:35'),
          time_out_utc: phtToUtcIso('2026-12-21', '17:40'),
          break_mins: 60,
          gross_hours: 9.08,
          net_hours: 8.08,
          task_notes: 'Implemented accessible form error messages and verified screen-reader announcements.',
          log_status: 'Completed',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: '2026-12-21T09:42:00.000Z'
        }
      ],
      auditLog: [
        {
          audit_id: 'AUD-904',
          timestamp_utc: marcoStartDate.toISOString(),
          actor_email: 'marco.villanueva@pup.edu.ph',
          action: 'CLOCK_IN',
          target_log_id: 'LOG-0109',
          details: 'ScriptLock acquired; opened shift via verified session.'
        },
        {
          audit_id: 'AUD-903',
          timestamp_utc: '2026-12-22T10:10:04.000Z',
          actor_email: 'marco.villanueva@pup.edu.ph',
          action: 'CLOCK_OUT',
          target_log_id: 'LOG-0108',
          details: 'Gross 9.25h minus 60m break = 8.25h net credited.'
        },
        {
          audit_id: 'AUD-902',
          timestamp_utc: '2026-12-17T01:12:40.000Z',
          actor_email: 'marco.villanueva@pup.edu.ph',
          action: 'MANUAL_EDIT',
          target_log_id: 'LOG-0104',
          details: 'Reason: Mobile signal dropped in basement elevator at 6:20 PM; verified by Engr. Mendoza.'
        },
        {
          audit_id: 'AUD-901',
          timestamp_utc: '2026-12-11T07:20:05.000Z',
          actor_email: 'marco.villanueva@pup.edu.ph',
          action: 'EXPORT',
          target_log_id: 'WEEK-11',
          details: 'Exported coordinator CSV and printed signed DTR summary.'
        },
        {
          audit_id: 'AUD-E01',
          timestamp_utc: '2026-12-22T09:31:00.000Z',
          actor_email: 'elena.santos@pup.edu.ph',
          action: 'CLOCK_OUT',
          target_log_id: 'LOG-EL-02',
          details: 'Gross 9.00h minus 60m break = 8.00h net credited.'
        }
      ]
    };
  }

  var mockDb = createMockDb();

  function mockPublicTrainee(t) {
    return {
      trainee_id: t.trainee_id,
      email: t.email,
      full_name: t.full_name,
      school_program: t.school_program,
      host_company: t.host_company,
      department: t.department,
      supervisor_name: t.supervisor_name,
      supervisor_contact: t.supervisor_contact,
      required_hours: Number(t.required_hours),
      prior_verified_hours: Number(t.prior_verified_hours),
      default_break_mins: Number(t.default_break_mins),
      weekly_days: Number(t.weekly_days),
      default_shift: t.default_shift,
      status: t.status
    };
  }

  function mockBuildDashboard(email) {
    var t = mockDb.trainees.find(function (x) { return x.email === email; });
    if (!t) throw new Error('AUTH_REQUIRED: Session expired.');

    var activeShift = null;
    var logs = [];
    mockDb.logs.forEach(function (r) {
      if (r.trainee_email !== email) return;
      if (r.log_status === 'Open') {
        activeShift = {
          log_id: r.log_id,
          work_date: r.work_date,
          time_in_pht: r.time_in_pht,
          time_in_utc: r.time_in_utc,
          started_at_ms: new Date(r.time_in_utc).getTime(),
          break_mins: r.break_mins,
          task_notes: r.task_notes
        };
      } else {
        logs.push(Object.assign({}, r));
      }
    });

    logs.sort(function (a, b) {
      if (b.work_date !== a.work_date) return b.work_date.localeCompare(a.work_date);
      return String(b.time_in_utc).localeCompare(String(a.time_in_utc));
    });

    var auditLog = mockDb.auditLog
      .filter(function (a) { return a.actor_email === email; })
      .sort(function (x, y) { return String(y.timestamp_utc).localeCompare(String(x.timestamp_utc)); });

    return {
      trainee: mockPublicTrainee(t),
      activeShift: activeShift,
      logs: logs,
      auditLog: auditLog,
      serverNowUtc: new Date().toISOString(),
      appUrl: window.location.href
    };
  }

  function mockRequireEmail(token) {
    var email = mockDb.sessions[token];
    if (!email) throw new Error('AUTH_REQUIRED: Please sign in again.');
    return email;
  }

  function mockWriteAudit(email, action, targetId, details) {
    mockDb.auditLog.unshift({
      audit_id: 'AUD-' + (mockDb.audSeq++),
      timestamp_utc: new Date().toISOString(),
      actor_email: email,
      action: action,
      target_log_id: targetId,
      details: details
    });
  }

  var OJTBridge = {
    isGasEnvironment: isGasEnvironment,

    initSession: function (token) {
      if (isGasEnvironment()) return callGas('initSession', [token || '']);
      return delay(160).then(function () {
        if (token && mockDb.sessions[token]) {
          return {
            authenticated: true,
            sessionToken: token,
            dashboard: mockBuildDashboard(mockDb.sessions[token])
          };
        }
        // Auto sign into Marco on local preview boot
        var demoToken = 'local-marco-demo';
        mockDb.sessions[demoToken] = 'marco.villanueva@pup.edu.ph';
        return {
          authenticated: true,
          sessionToken: demoToken,
          dashboard: mockBuildDashboard(mockDb.sessions[demoToken])
        };
      });
    },

    loginWithCode: function (email, accessCode) {
      if (isGasEnvironment()) return callGas('loginWithCode', [email, accessCode]);
      return delay(280).then(function () {
        var norm = String(email || '').trim().toLowerCase();
        var code = String(accessCode || '').trim();
        var found = mockDb.trainees.find(function (t) { return t.email === norm; });
        if (!found || found.status !== 'Active') {
          return { ok: false, error: 'Account not found or inactive. Try marco.villanueva@pup.edu.ph (OJT-2026) or elena.santos@pup.edu.ph (OJT-2027).' };
        }
        if (found.access_code !== code) {
          return { ok: false, error: 'Incorrect access code for ' + norm + '.' };
        }
        var tok = 'local-' + Math.random().toString(36).slice(2, 12);
        mockDb.sessions[tok] = found.email;
        return {
          ok: true,
          sessionToken: tok,
          dashboard: mockBuildDashboard(found.email)
        };
      });
    },

    logout: function (token) {
      if (isGasEnvironment()) return callGas('logoutSession', [token || '']);
      return delay(100).then(function () {
        if (token) delete mockDb.sessions[token];
        return { ok: true };
      });
    },

    getDashboard: function (token) {
      if (isGasEnvironment()) return callGas('getDashboard', [token || '']);
      return delay(200).then(function () {
        return mockBuildDashboard(mockRequireEmail(token));
      });
    },

    clockIn: function (token) {
      if (isGasEnvironment()) return callGas('clockIn', [token || '']);
      return delay(360).then(function () {
        var email = mockRequireEmail(token);
        var open = mockDb.logs.find(function (l) { return l.trainee_email === email && l.log_status === 'Open'; });
        if (open) throw new Error('Duplicate clock-in blocked: you already have an open shift (' + open.log_id + ').');
        var t = mockDb.trainees.find(function (x) { return x.email === email; });
        var now = new Date();
        var logId = 'LOG-0' + (mockDb.seq++);
        mockDb.logs.unshift({
          log_id: logId,
          trainee_email: email,
          work_date: getPhtDateIso(now),
          time_in_pht: getPhtTime24(now),
          time_out_pht: '',
          time_in_utc: now.toISOString(),
          time_out_utc: '',
          break_mins: Number(t.default_break_mins || 60),
          gross_hours: 0,
          net_hours: 0,
          task_notes: '',
          log_status: 'Open',
          flag_reason: '',
          correction_reason: '',
          updated_at_utc: now.toISOString()
        });
        mockWriteAudit(email, 'CLOCK_IN', logId, 'Opened shift via local mock LockService.');
        return {
          ok: true,
          message: 'Clocked in (' + logId + ') at ' + getPhtTime24(now) + ' PHT.',
          dashboard: mockBuildDashboard(email)
        };
      });
    },

    clockOut: function (token, breakMinsInput, taskNotesInput) {
      if (isGasEnvironment()) return callGas('clockOut', [token || '', breakMinsInput, taskNotesInput]);
      return delay(360).then(function () {
        var email = mockRequireEmail(token);
        var open = mockDb.logs.find(function (l) { return l.trainee_email === email && l.log_status === 'Open'; });
        if (!open) throw new Error('No active open shift to close.');
        var now = new Date();
        var elapsedHrs = Math.max(0.05, (now.getTime() - new Date(open.time_in_utc).getTime()) / 3600000);
        var brk = Number(breakMinsInput);
        if (isNaN(brk) || brk < 0) throw new Error('Break deduction cannot be negative.');
        if (brk / 60 >= elapsedHrs) {
          throw new Error('Validation blocked: ' + brk + 'm break exceeds gross shift (' + elapsedHrs.toFixed(2) + 'h). Reduce break minutes.');
        }
        var grossHrs = round2(elapsedHrs);
        var netHrs = round2(elapsedHrs - brk / 60);
        open.time_out_pht = getPhtTime24(now);
        open.time_out_utc = now.toISOString();
        open.break_mins = Math.round(brk);
        open.gross_hours = grossHrs;
        open.net_hours = netHrs;
        open.task_notes = String(taskNotesInput || open.task_notes || 'Daily onsite OJT tasks completed.').trim();
        open.log_status = 'Completed';
        open.flag_reason = '';
        open.updated_at_utc = now.toISOString();
        mockWriteAudit(email, 'CLOCK_OUT', open.log_id, 'Gross ' + grossHrs.toFixed(2) + 'h minus ' + Math.round(brk) + 'm break = ' + netHrs.toFixed(2) + 'h net.');
        return {
          ok: true,
          message: 'Shift ' + open.log_id + ' saved (+' + netHrs.toFixed(2) + ' net hrs).',
          dashboard: mockBuildDashboard(email)
        };
      });
    },

    saveShift: function (token, payload) {
      if (isGasEnvironment()) return callGas('saveShift', [token || '', payload]);
      return delay(340).then(function () {
        var email = mockRequireEmail(token);
        var workDate = String(payload.work_date || '').trim();
        var timeInPht = String(payload.time_in_pht || '').trim();
        var timeOutPht = String(payload.time_out_pht || '').trim();
        var brk = Number(payload.break_mins);
        var taskNotes = String(payload.task_notes || '').trim();
        var reason = String(payload.reason || '').trim();

        if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) throw new Error('Work date must use YYYY-MM-DD format.');
        var inM = parseHhmm(timeInPht);
        var outM = parseHhmm(timeOutPht);
        if (inM === null || outM === null) throw new Error('Valid 24-hour Time in and Time out are required.');
        if (outM <= inM) throw new Error('Duration rejected: Time out must be later than Time in.');
        var grossMins = outM - inM;
        if (isNaN(brk) || brk < 0) throw new Error('Break deduction must be 0 or greater.');
        if (brk >= grossMins) throw new Error('Duration rejected: ' + brk + 'm break must be less than gross shift (' + grossMins + 'm).');
        if (reason.length < 8) throw new Error('Mandatory audit reason required (at least 8 characters) for Audit_Log.');

        var grossHrs = round2(grossMins / 60);
        var netHrs = round2((grossMins - brk) / 60);
        var nowIso = new Date().toISOString();
        var targetId = String(payload.log_id || '').trim();

        if (targetId) {
          var existing = mockDb.logs.find(function (l) { return l.log_id === targetId; });
          if (!existing) throw new Error('Shift record not found.');
          if (existing.trainee_email !== email) throw new Error('Access denied: cannot edit another trainee record.');
          existing.work_date = workDate;
          existing.time_in_pht = timeInPht;
          existing.time_out_pht = timeOutPht;
          existing.time_in_utc = phtToUtcIso(workDate, timeInPht);
          existing.time_out_utc = phtToUtcIso(workDate, timeOutPht);
          existing.break_mins = Math.round(brk);
          existing.gross_hours = grossHrs;
          existing.net_hours = netHrs;
          existing.task_notes = taskNotes || existing.task_notes;
          existing.log_status = 'Corrected';
          existing.flag_reason = '';
          existing.correction_reason = reason;
          existing.updated_at_utc = nowIso;
          mockWriteAudit(email, 'MANUAL_EDIT', targetId, workDate + ' ' + timeInPht + '-' + timeOutPht + ' (' + netHrs.toFixed(2) + 'h net) Reason: ' + reason);
          return { ok: true, message: targetId + ' updated (' + netHrs.toFixed(2) + 'h net).', dashboard: mockBuildDashboard(email) };
        }

        var newId = 'LOG-0' + (mockDb.seq++);
        mockDb.logs.unshift({
          log_id: newId,
          trainee_email: email,
          work_date: workDate,
          time_in_pht: timeInPht,
          time_out_pht: timeOutPht,
          time_in_utc: phtToUtcIso(workDate, timeInPht),
          time_out_utc: phtToUtcIso(workDate, timeOutPht),
          break_mins: Math.round(brk),
          gross_hours: grossHrs,
          net_hours: netHrs,
          task_notes: taskNotes || 'Manual DTR shift entry.',
          log_status: 'Corrected',
          flag_reason: '',
          correction_reason: reason,
          updated_at_utc: nowIso
        });
        mockWriteAudit(email, 'MANUAL_EDIT', newId, 'Added manual shift ' + workDate + ' (' + netHrs.toFixed(2) + 'h net) Reason: ' + reason);
        return { ok: true, message: 'Added ' + newId + ' (' + netHrs.toFixed(2) + 'h net).', dashboard: mockBuildDashboard(email) };
      });
    },

    updateProfile: function (token, patch) {
      if (isGasEnvironment()) return callGas('updateProfile', [token || '', patch]);
      return delay(280).then(function () {
        var email = mockRequireEmail(token);
        var t = mockDb.trainees.find(function (x) { return x.email === email; });
        if (!t) throw new Error('Trainee profile not found.');

        var reqHrs = Number(patch.required_hours);
        var defBrk = Number(patch.default_break_mins);
        var wkDays = Number(patch.weekly_days);
        var priorHrs = Number(patch.prior_verified_hours);
        if (isNaN(reqHrs) || reqHrs < 1 || reqHrs > 2000) throw new Error('Required hours must be between 1 and 2000.');
        if (isNaN(defBrk) || defBrk < 0 || defBrk > 240) throw new Error('Default break must be between 0 and 240.');
        if (isNaN(wkDays) || wkDays < 1 || wkDays > 7) throw new Error('Weekly days must be between 1 and 7.');
        if (isNaN(priorHrs) || priorHrs < 0 || priorHrs > 2000) throw new Error('Prior verified hours must be between 0 and 2000.');

        t.full_name = String(patch.full_name || t.full_name).trim();
        t.school_program = String(patch.school_program || '').trim();
        t.host_company = String(patch.host_company || '').trim();
        t.department = String(patch.department || '').trim();
        t.supervisor_name = String(patch.supervisor_name || '').trim();
        t.supervisor_contact = String(patch.supervisor_contact || '').trim();
        t.required_hours = round2(reqHrs);
        t.prior_verified_hours = round2(priorHrs);
        t.default_break_mins = Math.round(defBrk);
        t.weekly_days = Math.round(wkDays);
        t.default_shift = String(patch.default_shift || '').trim();

        mockWriteAudit(email, 'PROFILE_UPDATE', t.trainee_id, 'Updated placement profile (' + reqHrs + 'h target, ' + wkDays + 'd/wk).');
        return { ok: true, message: 'Placement settings saved.', dashboard: mockBuildDashboard(email) };
      });
    },

    recordExport: function (token, rangeLabel, rowCount) {
      if (isGasEnvironment()) return callGas('recordExport', [token || '', rangeLabel, rowCount]);
      return delay(120).then(function () {
        var email = mockRequireEmail(token);
        mockWriteAudit(email, 'EXPORT', String(rangeLabel || 'ALL').toUpperCase(), 'Exported ' + Number(rowCount || 0) + ' shift rows (Asia/Manila).');
        return { ok: true };
      });
    },

    resetLocalDemo: function () {
      mockDb = createMockDb();
    }
  };

  global.OJTBridge = OJTBridge;
})(window);
