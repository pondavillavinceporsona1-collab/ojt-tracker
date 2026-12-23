/**
 * OJT Tracker System — Production Google Apps Script Backend
 *
 * Architecture:
 * - Presentation Layer: Google Sites Full Page Embed (or direct /exec URL)
 * - Application Layer: Apps Script Web App (HtmlService + server RPCs)
 * - Data Persistence: Private Google Sheets workbook (3 tabs: Trainees, DTR_Logs, Audit_Log)
 * - Concurrency & Validation: LockService.getScriptLock() on every write + UTC ISO-8601 storage
 * - Timezone Rule: Raw timestamps stored strictly in UTC; daily dates and display clocks derived
 *   explicitly in Asia/Manila (UTC+8) on the server side.
 */

var SHEET_TRAINEES = 'Trainees';
var SHEET_LOGS = 'DTR_Logs';
var SHEET_AUDIT = 'Audit_Log';
var PHT_TZ = 'Asia/Manila';
var PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
var FORGOTTEN_SHIFT_THRESHOLD_HRS = 16;
var SESSION_TTL_SECONDS = 21600; // 6 hours
var SESSION_CACHE_PREFIX = 'ojt_sess_';
var BACKUP_FOLDER_NAME = 'OJT_Tracker_Backups';

var TRAINEE_HEADERS = [
  'trainee_id',
  'email',
  'access_code',
  'full_name',
  'school_program',
  'host_company',
  'department',
  'supervisor_name',
  'supervisor_contact',
  'required_hours',
  'prior_verified_hours',
  'default_break_mins',
  'weekly_days',
  'default_shift',
  'status'
];

var LOG_HEADERS = [
  'log_id',
  'trainee_email',
  'work_date',
  'time_in_utc',
  'time_out_utc',
  'break_mins',
  'gross_hours',
  'net_hours',
  'task_notes',
  'log_status',
  'flag_reason',
  'correction_reason',
  'updated_at_utc'
];

var AUDIT_HEADERS = [
  'audit_id',
  'timestamp_utc',
  'actor_email',
  'action',
  'target_log_id',
  'details'
];

/* =========================================================================
 * Web App Entry Point & HTML Include Helper
 * ========================================================================= */

function doGet() {
  var tpl = HtmlService.createTemplateFromFile('Index');
  return tpl.evaluate()
    .setTitle('OJT Daily Time Record')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/* =========================================================================
 * 1-Click Admin Workbook Setup
 * ========================================================================= */

function setupWorkbook() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Open Apps Script from inside your Google Sheet (Extensions > Apps Script) before running setupWorkbook().');
  }

  var tSheet = ensureSheet_(ss, SHEET_TRAINEES, TRAINEE_HEADERS, [1, 2, 3, 4, 5, 6, 7, 8, 9, 14, 15]);
  ensureSheet_(ss, SHEET_LOGS, LOG_HEADERS, [1, 2, 3, 4, 5, 9, 10, 11, 12, 13]);
  ensureSheet_(ss, SHEET_AUDIT, AUDIT_HEADERS, [1, 2, 3, 4, 5, 6]);

  if (tSheet.getLastRow() < 2) {
    tSheet.appendRow([
      'OJT-2026-001',
      'trainee@example.com',
      'OJT-2026',
      'Sample Trainee',
      'BS Information Technology',
      'Host Company Name',
      'IT Department',
      'Supervisor Name',
      'supervisor@company.ph',
      486,
      0,
      60,
      5,
      '09:00 - 18:00 PHT',
      'Active'
    ]);
  }

  Logger.log('OJT Tracker workbook initialized with tabs: Trainees, DTR_Logs, Audit_Log.');
  return { ok: true, spreadsheetUrl: ss.getUrl() };
}

function ensureSheet_(ss, name, headers, textCols1Based) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  sheet.setFrozenRows(1);
  // Force plain-text format on string/date/ISO timestamp columns so Sheets never reformats dates
  if (textCols1Based && textCols1Based.length) {
    var maxRows = Math.max(sheet.getMaxRows(), 2);
    textCols1Based.forEach(function (colIdx) {
      sheet.getRange(2, colIdx, maxRows - 1, 1).setNumberFormat('@');
    });
  }
  return sheet;
}

/* =========================================================================
 * Public RPC Endpoints (called by client via google.script.run)
 * ========================================================================= */

function initSession(sessionToken) {
  try {
    var trainee = resolveAuthorizedTrainee_(sessionToken);
    if (!trainee) {
      return {
        authenticated: false,
        appUrl: getWebAppUrl_(),
        serverNowUtc: new Date().toISOString()
      };
    }
    var dashboard = buildDashboardPayload_(trainee);
    return {
      authenticated: true,
      sessionToken: sessionToken || '',
      dashboard: dashboard
    };
  } catch (err) {
    return {
      authenticated: false,
      error: err.message || 'Unable to verify session.',
      appUrl: getWebAppUrl_(),
      serverNowUtc: new Date().toISOString()
    };
  }
}

function loginWithCode(emailInput, accessCodeInput) {
  var email = normalizeEmail_(emailInput);
  var code = String(accessCodeInput || '').trim();
  if (!email || !code) {
    return { ok: false, error: 'Enter both your registered email and access code.' };
  }

  var trainees = readObjects_(getSheet_(SHEET_TRAINEES), TRAINEE_HEADERS);
  var matched = null;
  for (var i = 0; i < trainees.length; i++) {
    var row = trainees[i];
    if (normalizeEmail_(row.email) === email) {
      matched = row;
      break;
    }
  }

  if (!matched || String(matched.status || '').toLowerCase() !== 'active') {
    return { ok: false, error: 'Account not found or inactive. Ask the administrator to verify your email in the Trainees tab.' };
  }

  if (!constantTimeEqual_(String(matched.access_code || '').trim(), code)) {
    return { ok: false, error: 'Incorrect access code. Please double-check the code provided by your admin.' };
  }

  var token = generateSessionToken_(email);
  CacheService.getScriptCache().put(SESSION_CACHE_PREFIX + token, email, SESSION_TTL_SECONDS);

  var dashboard = buildDashboardPayload_(matched);
  return {
    ok: true,
    sessionToken: token,
    dashboard: dashboard
  };
}

function logoutSession(sessionToken) {
  if (sessionToken) {
    CacheService.getScriptCache().remove(SESSION_CACHE_PREFIX + String(sessionToken).trim());
  }
  return { ok: true };
}

function getDashboard(sessionToken) {
  var trainee = requireAuthorizedTrainee_(sessionToken);
  return buildDashboardPayload_(trainee);
}

function clockIn(sessionToken) {
  var trainee = requireAuthorizedTrainee_(sessionToken);
  return withScriptLock_(function () {
    var authEmail = normalizeEmail_(trainee.email);
    var logSheet = getSheet_(SHEET_LOGS);
    var rows = readObjectsWithRowIndex_(logSheet, LOG_HEADERS);

    for (var i = 0; i < rows.length; i++) {
      var r = rows[i].data;
      if (normalizeEmail_(r.trainee_email) === authEmail && String(r.log_status) === 'Open') {
        throw new Error('Duplicate clock-in blocked: you already have an open shift (' + r.log_id + ').');
      }
    }

    var now = new Date();
    var nowUtc = now.toISOString();
    var workDate = formatDatePht_(now);
    var logId = 'LOG-' + Utilities.getUuid().slice(0, 8).toUpperCase();

    appendObject_(logSheet, LOG_HEADERS, {
      log_id: logId,
      trainee_email: authEmail,
      work_date: workDate,
      time_in_utc: nowUtc,
      time_out_utc: '',
      break_mins: Number(trainee.default_break_mins || 60),
      gross_hours: '',
      net_hours: '',
      task_notes: '',
      log_status: 'Open',
      flag_reason: '',
      correction_reason: '',
      updated_at_utc: nowUtc
    });

    writeAudit_(authEmail, 'CLOCK_IN', logId, 'Opened shift at ' + formatTime12Pht_(now) + ' PHT (UTC stored)');

    return {
      ok: true,
      message: 'Clocked in (' + logId + ') at ' + formatTime12Pht_(now) + ' PHT.',
      dashboard: buildDashboardPayload_(trainee, true)
    };
  });
}

function clockOut(sessionToken, breakMinsInput, taskNotesInput) {
  var trainee = requireAuthorizedTrainee_(sessionToken);
  return withScriptLock_(function () {
    var authEmail = normalizeEmail_(trainee.email);
    var logSheet = getSheet_(SHEET_LOGS);
    var rows = readObjectsWithRowIndex_(logSheet, LOG_HEADERS);

    var openEntry = null;
    for (var i = 0; i < rows.length; i++) {
      if (normalizeEmail_(rows[i].data.trainee_email) === authEmail && String(rows[i].data.log_status) === 'Open') {
        openEntry = rows[i];
        break;
      }
    }

    if (!openEntry) {
      throw new Error('No active open shift found to clock out.');
    }

    var now = new Date();
    var inDate = new Date(openEntry.data.time_in_utc);
    if (isNaN(inDate.getTime())) {
      throw new Error('Invalid clock-in timestamp on ' + openEntry.data.log_id + '. Use manual edit to fix.');
    }

    var elapsedHrs = (now.getTime() - inDate.getTime()) / 3600000;
    if (elapsedHrs <= 0) {
      throw new Error('Duration rejected: clock-out time cannot be earlier than clock-in.');
    }

    var breakMins = Number(breakMinsInput);
    if (isNaN(breakMins) || breakMins < 0) {
      throw new Error('Break deduction cannot be negative.');
    }

    var grossHrs = round2_(elapsedHrs);
    var breakHrs = breakMins / 60;
    if (breakHrs >= elapsedHrs) {
      throw new Error('Validation blocked: ' + breakMins + 'm break exceeds gross shift (' + grossHrs.toFixed(2) + 'h). Reduce break minutes.');
    }

    var netHrs = round2_(elapsedHrs - breakHrs);
    var nowUtc = now.toISOString();
    var notes = String(taskNotesInput || openEntry.data.task_notes || 'Daily onsite OJT tasks completed.').trim();

    openEntry.data.time_out_utc = nowUtc;
    openEntry.data.break_mins = Math.round(breakMins);
    openEntry.data.gross_hours = grossHrs;
    openEntry.data.net_hours = netHrs;
    openEntry.data.task_notes = notes;
    openEntry.data.log_status = 'Completed';
    openEntry.data.flag_reason = '';
    openEntry.data.updated_at_utc = nowUtc;

    updateObjectAtRow_(logSheet, LOG_HEADERS, openEntry.rowIndex, openEntry.data);
    writeAudit_(authEmail, 'CLOCK_OUT', openEntry.data.log_id, 'Gross ' + grossHrs.toFixed(2) + 'h minus ' + Math.round(breakMins) + 'm break = ' + netHrs.toFixed(2) + 'h net');

    return {
      ok: true,
      message: 'Shift ' + openEntry.data.log_id + ' saved (+' + netHrs.toFixed(2) + ' net hrs).',
      dashboard: buildDashboardPayload_(trainee, true)
    };
  });
}

function saveShift(sessionToken, payload) {
  var trainee = requireAuthorizedTrainee_(sessionToken);
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid shift payload.');
  }

  return withScriptLock_(function () {
    var authEmail = normalizeEmail_(trainee.email);
    var workDate = String(payload.work_date || '').trim();
    var timeInPht = String(payload.time_in_pht || '').trim();
    var timeOutPht = String(payload.time_out_pht || '').trim();
    var breakMins = Number(payload.break_mins);
    var taskNotes = String(payload.task_notes || '').trim();
    var reason = String(payload.reason || '').trim();
    var targetLogId = String(payload.log_id || '').trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
      throw new Error('Work date must use YYYY-MM-DD format.');
    }
    var inMins = parseHhmm_(timeInPht);
    var outMins = parseHhmm_(timeOutPht);
    if (inMins === null || outMins === null) {
      throw new Error('Time in and Time out must be valid 24-hour times (HH:MM).');
    }
    if (outMins <= inMins) {
      throw new Error('Duration rejected: Time out must be later than Time in.');
    }
    var grossMins = outMins - inMins;
    if (isNaN(breakMins) || breakMins < 0) {
      throw new Error('Break deduction must be 0 or greater.');
    }
    if (breakMins >= grossMins) {
      throw new Error('Duration rejected: ' + breakMins + 'm break must be less than gross shift (' + grossMins + 'm).');
    }
    if (reason.length < 8) {
      throw new Error('Mandatory audit reason required (at least 8 characters) for Audit_Log.');
    }

    var inUtc = phtDateTimeToUtcIso_(workDate, timeInPht);
    var outUtc = phtDateTimeToUtcIso_(workDate, timeOutPht);
    if (new Date(outUtc).getTime() > new Date().getTime() + 15 * 60000) {
      throw new Error('Future clock-out rejected: shift end time cannot be in the future.');
    }

    var grossHrs = round2_(grossMins / 60);
    var netHrs = round2_((grossMins - breakMins) / 60);
    var nowUtc = new Date().toISOString();
    var logSheet = getSheet_(SHEET_LOGS);

    if (targetLogId) {
      var rows = readObjectsWithRowIndex_(logSheet, LOG_HEADERS);
      var existing = null;
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].data.log_id) === targetLogId) {
          existing = rows[i];
          break;
        }
      }
      if (!existing) {
        throw new Error('Shift record not found: ' + targetLogId);
      }
      if (normalizeEmail_(existing.data.trainee_email) !== authEmail) {
        throw new Error('Access denied: you cannot edit another trainee record.');
      }

      existing.data.work_date = workDate;
      existing.data.time_in_utc = inUtc;
      existing.data.time_out_utc = outUtc;
      existing.data.break_mins = Math.round(breakMins);
      existing.data.gross_hours = grossHrs;
      existing.data.net_hours = netHrs;
      existing.data.task_notes = taskNotes || existing.data.task_notes;
      existing.data.log_status = 'Corrected';
      existing.data.flag_reason = '';
      existing.data.correction_reason = reason;
      existing.data.updated_at_utc = nowUtc;

      updateObjectAtRow_(logSheet, LOG_HEADERS, existing.rowIndex, existing.data);
      writeAudit_(authEmail, 'MANUAL_EDIT', targetLogId, workDate + ' ' + timeInPht + '-' + timeOutPht + ' (' + netHrs.toFixed(2) + 'h net) Reason: ' + reason);

      return {
        ok: true,
        message: targetLogId + ' updated (' + netHrs.toFixed(2) + 'h net) and logged.',
        dashboard: buildDashboardPayload_(trainee, true)
      };
    }

    var newId = 'LOG-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    appendObject_(logSheet, LOG_HEADERS, {
      log_id: newId,
      trainee_email: authEmail,
      work_date: workDate,
      time_in_utc: inUtc,
      time_out_utc: outUtc,
      break_mins: Math.round(breakMins),
      gross_hours: grossHrs,
      net_hours: netHrs,
      task_notes: taskNotes || 'Manual DTR shift entry.',
      log_status: 'Corrected',
      flag_reason: '',
      correction_reason: reason,
      updated_at_utc: nowUtc
    });
    writeAudit_(authEmail, 'MANUAL_EDIT', newId, 'Added manual shift ' + workDate + ' ' + timeInPht + '-' + timeOutPht + ' (' + netHrs.toFixed(2) + 'h net) Reason: ' + reason);

    return {
      ok: true,
      message: 'Added ' + newId + ' (' + netHrs.toFixed(2) + 'h net).',
      dashboard: buildDashboardPayload_(trainee, true)
    };
  });
}

function updateProfile(sessionToken, patch) {
  var trainee = requireAuthorizedTrainee_(sessionToken);
  if (!patch || typeof patch !== 'object') {
    throw new Error('Invalid profile update payload.');
  }

  return withScriptLock_(function () {
    var authEmail = normalizeEmail_(trainee.email);
    var tSheet = getSheet_(SHEET_TRAINEES);
    var rows = readObjectsWithRowIndex_(tSheet, TRAINEE_HEADERS);
    var entry = null;
    for (var i = 0; i < rows.length; i++) {
      if (normalizeEmail_(rows[i].data.email) === authEmail) {
        entry = rows[i];
        break;
      }
    }
    if (!entry) {
      throw new Error('Trainee profile row not found.');
    }

    var reqHrs = Number(patch.required_hours);
    var defBrk = Number(patch.default_break_mins);
    var wkDays = Number(patch.weekly_days);
    var priorHrs = Number(patch.prior_verified_hours);

    if (isNaN(reqHrs) || reqHrs < 1 || reqHrs > 2000) {
      throw new Error('Required OJT hours must be between 1 and 2000.');
    }
    if (isNaN(defBrk) || defBrk < 0 || defBrk > 240) {
      throw new Error('Default break minutes must be between 0 and 240.');
    }
    if (isNaN(wkDays) || wkDays < 1 || wkDays > 7) {
      throw new Error('Weekly attendance days must be between 1 and 7.');
    }
    if (isNaN(priorHrs) || priorHrs < 0 || priorHrs > 2000) {
      throw new Error('Prior verified hours must be between 0 and 2000.');
    }

    // Only allow safe profile fields (never email, trainee_id, access_code, or status)
    entry.data.full_name = String(patch.full_name || entry.data.full_name).trim();
    entry.data.school_program = String(patch.school_program || '').trim();
    entry.data.host_company = String(patch.host_company || '').trim();
    entry.data.department = String(patch.department || '').trim();
    entry.data.supervisor_name = String(patch.supervisor_name || '').trim();
    entry.data.supervisor_contact = String(patch.supervisor_contact || '').trim();
    entry.data.required_hours = round2_(reqHrs);
    entry.data.prior_verified_hours = round2_(priorHrs);
    entry.data.default_break_mins = Math.round(defBrk);
    entry.data.weekly_days = Math.round(wkDays);
    entry.data.default_shift = String(patch.default_shift || '').trim();

    updateObjectAtRow_(tSheet, TRAINEE_HEADERS, entry.rowIndex, entry.data);
    writeAudit_(authEmail, 'PROFILE_UPDATE', entry.data.trainee_id, 'Updated placement profile & target (' + reqHrs + 'h, ' + wkDays + 'd/wk)');

    return {
      ok: true,
      message: 'Placement settings saved.',
      dashboard: buildDashboardPayload_(entry.data, true)
    };
  });
}

function recordExport(sessionToken, rangeLabel, rowCount) {
  var trainee = requireAuthorizedTrainee_(sessionToken);
  return withScriptLock_(function () {
    writeAudit_(normalizeEmail_(trainee.email), 'EXPORT', String(rangeLabel || 'CUSTOM').toUpperCase(), 'Exported ' + Number(rowCount || 0) + ' shift rows (Asia/Manila)');
    return { ok: true };
  });
}

/* =========================================================================
 * Optional Weekly Automated Backup Trigger (RA 10173 Compliance)
 * ========================================================================= */

function createWeeklyBackup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) return;
  var folders = DriveApp.getFoldersByName(BACKUP_FOLDER_NAME);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(BACKUP_FOLDER_NAME);
  var stamp = Utilities.formatDate(new Date(), PHT_TZ, 'yyyy-MM-dd_HHmm');
  var backupFile = DriveApp.getFileById(ss.getId()).makeCopy(ss.getName() + '_Backup_' + stamp + 'PHT', folder);
  Logger.log('Created backup: ' + backupFile.getName());
  return backupFile.getId();
}

/* =========================================================================
 * Internal Helpers: Auth, Locking, Dashboard Derivation, Sheet IO
 * ========================================================================= */

function resolveAuthorizedTrainee_(sessionToken) {
  var trainees = readObjects_(getSheet_(SHEET_TRAINEES), TRAINEE_HEADERS);
  var candidateEmail = '';

  // 1) Automatic Google Workspace / same-domain identity when available
  try {
    var active = Session.getActiveUser().getEmail();
    if (active) candidateEmail = normalizeEmail_(active);
  } catch (e) {
    // Anonymous web app mode returns blank email safely
  }

  // 2) Server-side CacheService session token lookup (works for external Gmail / .edu)
  if (!candidateEmail && sessionToken) {
    var cached = CacheService.getScriptCache().get(SESSION_CACHE_PREFIX + String(sessionToken).trim());
    if (cached) candidateEmail = normalizeEmail_(cached);
  }

  if (!candidateEmail) return null;

  for (var i = 0; i < trainees.length; i++) {
    var row = trainees[i];
    if (normalizeEmail_(row.email) === candidateEmail && String(row.status || '').toLowerCase() === 'active') {
      return row;
    }
  }
  return null;
}

function requireAuthorizedTrainee_(sessionToken) {
  var t = resolveAuthorizedTrainee_(sessionToken);
  if (!t) {
    throw new Error('AUTH_REQUIRED: Session expired or not signed in. Please sign in again.');
  }
  return t;
}

function buildDashboardPayload_(trainee, skipAutoFlag) {
  var authEmail = normalizeEmail_(trainee.email);
  var logSheet = getSheet_(SHEET_LOGS);
  var rawRows = readObjectsWithRowIndex_(logSheet, LOG_HEADERS);

  // Auto-flag any open shift older than FORGOTTEN_SHIFT_THRESHOLD_HRS
  if (!skipAutoFlag) {
    var stale = [];
    var nowMs = new Date().getTime();
    for (var s = 0; s < rawRows.length; s++) {
      var candidate = rawRows[s];
      if (normalizeEmail_(candidate.data.trainee_email) === authEmail && String(candidate.data.log_status) === 'Open') {
        var started = new Date(candidate.data.time_in_utc).getTime();
        var elapsed = (nowMs - started) / 3600000;
        if (!isNaN(elapsed) && elapsed >= FORGOTTEN_SHIFT_THRESHOLD_HRS) {
          stale.push({ entry: candidate, elapsed: elapsed });
        }
      }
    }
    if (stale.length > 0) {
      withScriptLock_(function () {
        var nowIso = new Date().toISOString();
        stale.forEach(function (item) {
          var hrsWhole = Math.floor(item.elapsed);
          var minsRem = Math.round((item.elapsed - hrsWhole) * 60);
          item.entry.data.log_status = 'Flagged';
          item.entry.data.flag_reason = 'Exceeded ' + FORGOTTEN_SHIFT_THRESHOLD_HRS + 'h safe threshold without clock-out (' + hrsWhole + 'h ' + minsRem + 'm elapsed). Enter actual end time.';
          item.entry.data.updated_at_utc = nowIso;
          updateObjectAtRow_(logSheet, LOG_HEADERS, item.entry.rowIndex, item.entry.data);
          writeAudit_(authEmail, 'FLAG_STALE', item.entry.data.log_id, item.entry.data.flag_reason);
        });
      });
    }
  }

  var activeShift = null;
  var logs = [];
  for (var i = 0; i < rawRows.length; i++) {
    var r = rawRows[i].data;
    if (normalizeEmail_(r.trainee_email) !== authEmail) continue;

    var inDate = r.time_in_utc ? new Date(r.time_in_utc) : null;
    var outDate = r.time_out_utc ? new Date(r.time_out_utc) : null;

    var normalized = {
      log_id: String(r.log_id || ''),
      work_date: String(r.work_date || (inDate ? formatDatePht_(inDate) : '')),
      time_in_utc: String(r.time_in_utc || ''),
      time_out_utc: String(r.time_out_utc || ''),
      time_in_pht: inDate && !isNaN(inDate.getTime()) ? formatTime24Pht_(inDate) : '',
      time_out_pht: outDate && !isNaN(outDate.getTime()) ? formatTime24Pht_(outDate) : '',
      break_mins: Number(r.break_mins || 0),
      gross_hours: r.gross_hours === '' || r.gross_hours == null ? 0 : Number(r.gross_hours),
      net_hours: r.net_hours === '' || r.net_hours == null ? 0 : Number(r.net_hours),
      task_notes: String(r.task_notes || ''),
      log_status: String(r.log_status || 'Completed'),
      flag_reason: String(r.flag_reason || ''),
      correction_reason: String(r.correction_reason || ''),
      updated_at_utc: String(r.updated_at_utc || '')
    };

    if (normalized.log_status === 'Open') {
      activeShift = {
        log_id: normalized.log_id,
        work_date: normalized.work_date,
        time_in_pht: normalized.time_in_pht,
        time_in_utc: normalized.time_in_utc,
        started_at_ms: inDate ? inDate.getTime() : new Date().getTime(),
        break_mins: normalized.break_mins,
        task_notes: normalized.task_notes
      };
    } else {
      logs.push(normalized);
    }
  }

  logs.sort(function (a, b) {
    if (b.work_date !== a.work_date) return b.work_date.localeCompare(a.work_date);
    return String(b.time_in_utc).localeCompare(String(a.time_in_utc));
  });

  var auditRows = readObjects_(getSheet_(SHEET_AUDIT), AUDIT_HEADERS);
  var userAudit = [];
  for (var a = 0; a < auditRows.length; a++) {
    if (normalizeEmail_(auditRows[a].actor_email) === authEmail) {
      userAudit.push({
        audit_id: String(auditRows[a].audit_id || ''),
        timestamp_utc: String(auditRows[a].timestamp_utc || ''),
        actor_email: String(auditRows[a].actor_email || ''),
        action: String(auditRows[a].action || ''),
        target_log_id: String(auditRows[a].target_log_id || ''),
        details: String(auditRows[a].details || '')
      });
    }
  }
  userAudit.sort(function (x, y) {
    return String(y.timestamp_utc).localeCompare(String(x.timestamp_utc));
  });

  return {
    trainee: {
      trainee_id: String(trainee.trainee_id || ''),
      email: authEmail,
      full_name: String(trainee.full_name || ''),
      school_program: String(trainee.school_program || ''),
      host_company: String(trainee.host_company || ''),
      department: String(trainee.department || ''),
      supervisor_name: String(trainee.supervisor_name || ''),
      supervisor_contact: String(trainee.supervisor_contact || ''),
      required_hours: Number(trainee.required_hours || 486),
      prior_verified_hours: Number(trainee.prior_verified_hours || 0),
      default_break_mins: Number(trainee.default_break_mins || 60),
      weekly_days: Number(trainee.weekly_days || 5),
      default_shift: String(trainee.default_shift || '09:00 - 18:00 PHT'),
      status: String(trainee.status || 'Active')
    },
    activeShift: activeShift,
    logs: logs,
    auditLog: userAudit.slice(0, 60),
    serverNowUtc: new Date().toISOString(),
    appUrl: getWebAppUrl_()
  };
}

function writeAudit_(actorEmail, action, targetLogId, details) {
  var sheet = getSheet_(SHEET_AUDIT);
  appendObject_(sheet, AUDIT_HEADERS, {
    audit_id: 'AUD-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
    timestamp_utc: new Date().toISOString(),
    actor_email: actorEmail,
    action: action,
    target_log_id: targetLogId,
    details: details
  });
}

function withScriptLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    throw new Error('Another trainee is saving right now. Please tap retry in a moment.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function getSheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error('Missing worksheet "' + name + '". Run setupWorkbook() in Apps Script first.');
  }
  return sheet;
}

function readObjects_(sheet, headers) {
  return readObjectsWithRowIndex_(sheet, headers).map(function (x) { return x.data; });
}

function readObjectsWithRowIndex_(sheet, headers) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var out = [];
  for (var r = 0; r < values.length; r++) {
    var obj = {};
    var hasAny = false;
    for (var c = 0; c < headers.length; c++) {
      var v = values[r][c];
      if (v !== '' && v !== null) hasAny = true;
      obj[headers[c]] = v;
    }
    if (hasAny) {
      out.push({ rowIndex: r + 2, data: obj });
    }
  }
  return out;
}

function appendObject_(sheet, headers, obj) {
  var row = headers.map(function (h) {
    return obj[h] === undefined || obj[h] === null ? '' : obj[h];
  });
  sheet.appendRow(row);
}

function updateObjectAtRow_(sheet, headers, rowIndex, obj) {
  var row = headers.map(function (h) {
    return obj[h] === undefined || obj[h] === null ? '' : obj[h];
  });
  sheet.getRange(rowIndex, 1, 1, headers.length).setValues([row]);
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function round2_(n) {
  return Math.round(Number(n) * 100) / 100;
}

function formatDatePht_(date) {
  return Utilities.formatDate(date, PHT_TZ, 'yyyy-MM-dd');
}

function formatTime24Pht_(date) {
  return Utilities.formatDate(date, PHT_TZ, 'HH:mm');
}

function formatTime12Pht_(date) {
  return Utilities.formatDate(date, PHT_TZ, 'h:mm a');
}

function parseHhmm_(hhmm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  var h = Number(m[1]);
  var min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function phtDateTimeToUtcIso_(workDate, hhmm) {
  var dp = workDate.split('-').map(Number);
  var tp = hhmm.split(':').map(Number);
  var utcMs = Date.UTC(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0) - PHT_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

function constantTimeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateSessionToken_(email) {
  var raw = Utilities.getUuid() + '|' + email + '|' + new Date().getTime();
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('').slice(0, 40);
}

function getWebAppUrl_() {
  try {
    return ScriptApp.getService().getUrl() || '';
  } catch (e) {
    return '';
  }
}
