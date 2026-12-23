/**
 * OJT Tracker — Personal Google Drive / Google Sheets Live Sync (REST API v4)
 *
 * Uses the least-privilege `drive.file` scope so the app can ONLY create and
 * update the specific spreadsheet it creates inside the signed-in user's Drive.
 */

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_FILES_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const SHEETS_TIMEOUT_MS = 8000;

const TAB_RANGES = {
  DTR_Logs: 'DTR_Logs!A:L',
  Profile_Summary: 'Profile_Summary!A:B',
  Audit_Log: 'Audit_Log!A:F'
};

// Per-spreadsheet in-flight lock + latest-snapshot coalescing queue
const syncQueues = new Map();

/**
 * Nullish-safe numeric coercion that preserves valid 0 values.
 */
function numOr(val, fallback) {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Neutralize spreadsheet formula injection for user-entered strings,
 * including leading whitespace/control characters and newlines.
 */
function safeCell(val) {
  if (val == null) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const s = String(val);
  if (/^[\s\u0000-\u001F]*[=+\-@]|^[\t\r\n]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

/**
 * Validate Google Sheets URL origin and path strictly.
 */
function validateSpreadsheetUrl(rawUrl, spreadsheetId) {
  const safeId = encodeURIComponent(String(spreadsheetId || ''));
  const fallback = `https://docs.google.com/spreadsheets/d/${safeId}/edit`;
  if (!rawUrl) return fallback;
  try {
    const parsed = new URL(String(rawUrl));
    if (
      parsed.origin === 'https://docs.google.com' &&
      /^\/spreadsheets\/d\/[a-zA-Z0-9_-]+(\/.*)?$/.test(parsed.pathname)
    ) {
      return parsed.toString();
    }
  } catch (_ignore) {
    // Fall through to safe constructed URL
  }
  return fallback;
}

async function sheetsFetch(url, accessToken, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHEETS_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, {
      ...options,
      signal: options.signal || controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('SHEET_SYNC_TIMEOUT: Google Sheets request timed out after 8 seconds. Please retry.');
    }
    throw new Error(`SHEET_SYNC_ERROR: ${(err && err.message) || 'Network error reaching Google Sheets.'}`);
  } finally {
    clearTimeout(timer);
  }

  if (res.ok) {
    return res.json();
  }

  let errBody = null;
  try {
    errBody = await res.json();
  } catch (_ignore) {
    errBody = null;
  }
  const msg = (errBody && errBody.error && errBody.error.message) || `Google Sheets API error (${res.status}).`;

  if (res.status === 401) {
    throw new Error('SHEET_TOKEN_EXPIRED: Google Drive permission expired. Click Sync Sheet to re-authorize.');
  }
  if (res.status === 404) {
    throw new Error('SHEET_NOT_FOUND: Your linked Google Sheet was moved to Trash or deleted. Disconnect it in Placement settings to create a new one.');
  }
  if (res.status === 429) {
    throw new Error('SHEET_RATE_LIMIT: Google Sheets rate limit reached. Wait a moment and try again.');
  }
  if (res.status === 403) {
    if (/has not been used in project|is disabled|SERVICE_DISABLED/i.test(msg)) {
      throw new Error('SHEETS_API_DISABLED: Google Sheets API is not enabled yet for this project.');
    }
    if (/insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(msg)) {
      throw new Error('SHEET_TOKEN_EXPIRED: Google Drive permission is missing. Click Sync Sheet and approve Drive access.');
    }
    throw new Error(`SHEET_PERMISSION_ERROR: ${msg}`);
  }
  throw new Error(`SHEET_SYNC_ERROR: ${msg}`);
}

/**
 * Best-effort move a newly created spreadsheet to Drive Trash if setup fails,
 * preventing orphaned Drive files.
 */
export async function trashOjtSpreadsheet(accessToken, spreadsheetId) {
  if (!accessToken || !spreadsheetId) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHEETS_TIMEOUT_MS);
  try {
    const res = await fetch(`${DRIVE_FILES_API_BASE}/${encodeURIComponent(spreadsheetId)}`, {
      method: 'PATCH',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ trashed: true })
    });
    return res.ok;
  } catch (_ignore) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function buildHeaderFormatRequest(sheetId) {
  return {
    repeatCell: {
      range: {
        sheetId,
        startRowIndex: 0,
        endRowIndex: 1
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: { red: 0.051, green: 0.157, blue: 0.278 },
          textFormat: {
            foregroundColor: { red: 0.957, green: 0.969, blue: 0.98 },
            bold: true,
            fontSize: 10
          },
          verticalAlignment: 'MIDDLE',
          wrapStrategy: 'WRAP'
        }
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy)'
    }
  };
}

function buildColWidthRequest(sheetId, startIndex, endIndex, pixelSize) {
  return {
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'COLUMNS',
        startIndex,
        endIndex
      },
      properties: { pixelSize },
      fields: 'pixelSize'
    }
  };
}

async function fetchSheetGridInfo(accessToken, spreadsheetId) {
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties(sheetId,title,gridProperties.rowCount)`;
  const meta = await sheetsFetch(url, accessToken, { method: 'GET' });
  const map = {};
  const sheets = (meta && Array.isArray(meta.sheets)) ? meta.sheets : [];
  sheets.forEach((s) => {
    const p = s && s.properties;
    if (!p || !p.title) return;
    map[p.title] = {
      sheetId: p.sheetId,
      rowCount: numOr(p.gridProperties && p.gridProperties.rowCount, 0)
    };
  });
  return map;
}

async function ensureSheetRowCapacity(accessToken, spreadsheetId, gridInfo, requiredCounts) {
  const requests = [];
  Object.keys(requiredCounts).forEach((title) => {
    const info = gridInfo[title];
    const needed = requiredCounts[title];
    if (!info || info.sheetId === undefined) return;
    if (needed > info.rowCount) {
      const addRows = Math.max(needed - info.rowCount + 100, 100);
      requests.push({
        appendDimension: {
          sheetId: info.sheetId,
          dimension: 'ROWS',
          length: addRows
        }
      });
      info.rowCount += addRows;
    }
  });
  if (requests.length) {
    await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ requests })
    });
  }
}

/**
 * Create a formatted 3-tab OJT Tracker spreadsheet in the user's Google Drive
 * and immediately populate it with their current dashboard data.
 */
export async function createOjtSpreadsheet(accessToken, dashboard) {
  const name = (dashboard && dashboard.trainee && dashboard.trainee.full_name) || 'Daily Time Record';
  const title = `OJT Tracker — ${name}`;

  const created = await sheetsFetch(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title,
        locale: 'en_US',
        timeZone: 'Asia/Manila'
      },
      sheets: [
        {
          properties: {
            sheetId: 0,
            title: 'DTR_Logs',
            gridProperties: { frozenRowCount: 1, rowCount: 1000, columnCount: 12 }
          }
        },
        {
          properties: {
            sheetId: 1,
            title: 'Profile_Summary',
            gridProperties: { frozenRowCount: 1, rowCount: 50, columnCount: 2 }
          }
        },
        {
          properties: {
            sheetId: 2,
            title: 'Audit_Log',
            gridProperties: { frozenRowCount: 1, rowCount: 1000, columnCount: 6 }
          }
        }
      ]
    })
  });

  const spreadsheetId = created && created.spreadsheetId;
  if (!spreadsheetId || typeof spreadsheetId !== 'string') {
    throw new Error('SHEET_SYNC_ERROR: Google Sheets did not return a spreadsheet ID.');
  }
  const spreadsheetUrl = validateSpreadsheetUrl(created.spreadsheetUrl, spreadsheetId);

  try {
    // Style headers (Prussian indigo #0D2847 + bold light ink) & set column widths
    await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          buildHeaderFormatRequest(0),
          buildHeaderFormatRequest(1),
          buildHeaderFormatRequest(2),
          buildColWidthRequest(0, 0, 2, 130),
          buildColWidthRequest(0, 2, 4, 105),
          buildColWidthRequest(0, 4, 8, 100),
          buildColWidthRequest(0, 8, 9, 340),
          buildColWidthRequest(0, 9, 10, 240),
          buildColWidthRequest(0, 10, 12, 185),
          buildColWidthRequest(1, 0, 1, 220),
          buildColWidthRequest(1, 1, 2, 320),
          buildColWidthRequest(2, 0, 2, 180),
          buildColWidthRequest(2, 2, 3, 210),
          buildColWidthRequest(2, 3, 5, 130),
          buildColWidthRequest(2, 5, 6, 380)
        ]
      })
    });

    const syncedAtUtc = await performSync(accessToken, spreadsheetId, dashboard);
    return { spreadsheetId, spreadsheetUrl, syncedAtUtc };
  } catch (err) {
    // Avoid leaving an orphaned half-initialized spreadsheet in the user's Drive
    await trashOjtSpreadsheet(accessToken, spreadsheetId);
    throw err;
  }
}

async function performSync(accessToken, spreadsheetId, dashboard) {
  const t = (dashboard && dashboard.trainee) || {};
  const logs = (dashboard && Array.isArray(dashboard.logs)) ? dashboard.logs : [];
  const auditLog = (dashboard && Array.isArray(dashboard.auditLog)) ? dashboard.auditLog : [];
  const activeShift = dashboard && dashboard.activeShift;
  const syncedAtUtc = new Date().toISOString();

  // Build DTR_Logs rows (include currently open shift at top if active)
  const logRows = [
    [
      'Log ID',
      'Work Date (PHT)',
      'Time In (PHT)',
      'Time Out (PHT)',
      'Break (mins)',
      'Gross Hours',
      'Net Hours',
      'Status',
      'Daily Accomplishment',
      'Correction / Flag Reason',
      'Time In (UTC)',
      'Time Out (UTC)'
    ]
  ];

  const seenLogIds = new Set();
  if (activeShift && activeShift.log_id) {
    seenLogIds.add(activeShift.log_id);
    logRows.push([
      safeCell(activeShift.log_id),
      safeCell(activeShift.work_date),
      safeCell(activeShift.time_in_pht),
      '',
      numOr(activeShift.break_mins, 0),
      0,
      0,
      'Open',
      safeCell(activeShift.task_notes || ''),
      '',
      safeCell(activeShift.time_in_utc),
      ''
    ]);
  }

  logs.forEach((r) => {
    if (!r || (r.log_id && seenLogIds.has(r.log_id))) return;
    if (r.log_id) seenLogIds.add(r.log_id);
    const isVoided = r.log_status === 'Voided';
    logRows.push([
      safeCell(r.log_id),
      safeCell(r.work_date),
      safeCell(r.time_in_pht),
      safeCell(r.time_out_pht || ''),
      numOr(r.break_mins, 0),
      isVoided ? 0 : numOr(r.gross_hours, 0),
      isVoided ? 0 : numOr(r.net_hours, 0),
      safeCell(r.log_status || ''),
      safeCell(r.task_notes || ''),
      safeCell(r.flag_reason || r.correction_reason || ''),
      safeCell(r.time_in_utc || ''),
      safeCell(r.time_out_utc || '')
    ]);
  });

  // Build Profile_Summary rows (raw data first; B12:B15 formulas written with USER_ENTERED below)
  const profileRows = [
    ['Field', 'Value'],
    ['Trainee ID', safeCell(t.trainee_id || '')],
    ['Full Name', safeCell(t.full_name || '')],
    ['Email', safeCell(t.email || '')],
    ['School & Program', safeCell(t.school_program || '')],
    ['Host Company', safeCell(t.host_company || '')],
    ['Department', safeCell(t.department || '')],
    ['Supervisor', safeCell(t.supervisor_name || '')],
    ['Supervisor Contact', safeCell(t.supervisor_contact || '')],
    ['Required Hours', numOr(t.required_hours, 486)],
    ['Prior Verified Hours', numOr(t.prior_verified_hours, 0)],
    ['Logged Shifts Net Hours', ''],
    ['Total Rendered Hours', ''],
    ['Remaining Hours', ''],
    ['Completion %', ''],
    ['Default Break (mins)', numOr(t.default_break_mins, 60)],
    ['Attendance Days / Week', numOr(t.weekly_days, 5)],
    ['Default Shift', safeCell(t.default_shift || '')],
    ['Last Synced (UTC)', syncedAtUtc]
  ];

  // Unbounded SUMIF explicitly sums only Completed and Corrected (excludes Open, Flagged, Voided)
  const profileFormulas = [
    ['=SUMIF(DTR_Logs!H2:H,"Completed",DTR_Logs!G2:G)+SUMIF(DTR_Logs!H2:H,"Corrected",DTR_Logs!G2:G)'],
    ['=ROUND(B11+B12,2)'],
    ['=ROUND(MAX(0,B10-B13),2)'],
    ['=IF(B10>0,TEXT(MIN(1,B13/B10),"0.0%"),"0.0%")']
  ];

  // Build Audit_Log rows
  const auditRows = [
    ['Audit ID', 'Timestamp (UTC)', 'Actor Email', 'Action', 'Target ID', 'Details']
  ];
  auditLog.forEach((a) => {
    auditRows.push([
      safeCell(a.audit_id || ''),
      safeCell(a.timestamp_utc || ''),
      safeCell(a.actor_email || ''),
      safeCell(a.action || ''),
      safeCell(a.target_log_id || ''),
      safeCell(a.details || '')
    ]);
  });

  // 1) Inspect grid row counts & auto-expand with appendDimension if needed
  const gridInfo = await fetchSheetGridInfo(accessToken, spreadsheetId);
  await ensureSheetRowCapacity(accessToken, spreadsheetId, gridInfo, {
    DTR_Logs: logRows.length,
    Profile_Summary: profileRows.length,
    Audit_Log: auditRows.length
  });

  // 2) Write new data FIRST as RAW (preserves PH 0917... leading zeroes & exact strings)
  await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: [
        { range: TAB_RANGES.DTR_Logs, values: logRows },
        { range: TAB_RANGES.Profile_Summary, values: profileRows },
        { range: TAB_RANGES.Audit_Log, values: auditRows }
      ]
    })
  });

  // 3) Write ONLY Profile_Summary!B12:B15 formulas with USER_ENTERED
  await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        { range: 'Profile_Summary!B12:B15', values: profileFormulas }
      ]
    })
  });

  // 4) Clear ONLY trailing excess rows below the newly written snapshot
  const trailingRanges = [];
  if (gridInfo.DTR_Logs && logRows.length < gridInfo.DTR_Logs.rowCount) {
    trailingRanges.push(`DTR_Logs!A${logRows.length + 1}:L`);
  }
  if (gridInfo.Profile_Summary && profileRows.length < gridInfo.Profile_Summary.rowCount) {
    trailingRanges.push(`Profile_Summary!A${profileRows.length + 1}:B`);
  }
  if (gridInfo.Audit_Log && auditRows.length < gridInfo.Audit_Log.rowCount) {
    trailingRanges.push(`Audit_Log!A${auditRows.length + 1}:F`);
  }

  if (trailingRanges.length) {
    await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ ranges: trailingRanges })
    });
  }

  return syncedAtUtc;
}

/**
 * Mirror the complete Firestore dashboard into the user's linked Google Sheet.
 * Protected by a per-spreadsheet in-flight lock and latest-snapshot coalescing queue.
 */
export function syncDashboardToSpreadsheet(accessToken, spreadsheetId, dashboard) {
  const key = String(spreadsheetId || '');
  const existing = syncQueues.get(key);

  if (existing) {
    return new Promise((resolve, reject) => {
      existing.queued = {
        accessToken,
        dashboard,
        resolvers: existing.queued
          ? existing.queued.resolvers.concat([{ resolve, reject }])
          : [{ resolve, reject }]
      };
    });
  }

  const state = { queued: null };
  syncQueues.set(key, state);

  const drain = async (tok, dash, waiters) => {
    try {
      const syncedAtUtc = await performSync(tok, spreadsheetId, dash);
      waiters.forEach((w) => w.resolve(syncedAtUtc));
    } catch (err) {
      waiters.forEach((w) => w.reject(err));
    }

    if (state.queued) {
      const next = state.queued;
      state.queued = null;
      await drain(next.accessToken, next.dashboard, next.resolvers);
    } else {
      syncQueues.delete(key);
    }
  };

  return new Promise((resolve, reject) => {
    drain(accessToken, dashboard, [{ resolve, reject }]);
  });
}
