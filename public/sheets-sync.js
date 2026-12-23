/**
 * OJT Tracker — Personal Google Drive / Google Sheets Live Sync (REST API v4)
 *
 * Uses the least-privilege `drive.file` scope so the app can ONLY create and
 * update the specific spreadsheet it creates inside the signed-in user's Drive.
 */

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

/**
 * Neutralize spreadsheet formula injection for user-entered strings.
 */
function safeCell(val) {
  if (val == null) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

async function sheetsFetch(url, accessToken, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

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

  const spreadsheetId = created.spreadsheetId;
  const spreadsheetUrl = created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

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

  const syncedAtUtc = await syncDashboardToSpreadsheet(accessToken, spreadsheetId, dashboard);
  return { spreadsheetId, spreadsheetUrl, syncedAtUtc };
}

/**
 * Mirror the complete Firestore dashboard into the user's linked Google Sheet.
 */
export async function syncDashboardToSpreadsheet(accessToken, spreadsheetId, dashboard) {
  const t = (dashboard && dashboard.trainee) || {};
  const logs = (dashboard && dashboard.logs) || [];
  const auditLog = (dashboard && dashboard.auditLog) || [];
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

  if (activeShift) {
    logRows.push([
      safeCell(activeShift.log_id),
      safeCell(activeShift.work_date),
      safeCell(activeShift.time_in_pht),
      '',
      Number(activeShift.break_mins || 0),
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
    logRows.push([
      safeCell(r.log_id),
      safeCell(r.work_date),
      safeCell(r.time_in_pht),
      safeCell(r.time_out_pht || ''),
      Number(r.break_mins || 0),
      Number(r.gross_hours || 0),
      Number(r.net_hours || 0),
      safeCell(r.log_status || ''),
      safeCell(r.task_notes || ''),
      safeCell(r.flag_reason || r.correction_reason || ''),
      safeCell(r.time_in_utc || ''),
      safeCell(r.time_out_utc || '')
    ]);
  });

  // Build Profile_Summary rows with live Google Sheets formulas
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
    ['Required Hours', Number(t.required_hours || 486)],
    ['Prior Verified Hours', Number(t.prior_verified_hours || 0)],
    ['Logged Shifts Net Hours', '=SUMIF(DTR_Logs!H2:H5000,"Completed",DTR_Logs!G2:G5000)+SUMIF(DTR_Logs!H2:H5000,"Corrected",DTR_Logs!G2:G5000)'],
    ['Total Rendered Hours', '=ROUND(B11+B12,2)'],
    ['Remaining Hours', '=ROUND(MAX(0,B10-B13),2)'],
    ['Completion %', '=IF(B10>0,TEXT(MIN(1,B13/B10),"0.0%"),"0.0%")'],
    ['Default Break (mins)', Number(t.default_break_mins || 60)],
    ['Attendance Days / Week', Number(t.weekly_days || 5)],
    ['Default Shift', safeCell(t.default_shift || '')],
    ['Last Synced (UTC)', syncedAtUtc]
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

  // Clear previous snapshot so deleted/corrected rows never leave stale tail data
  await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      ranges: [
        'DTR_Logs!A1:L5000',
        'Profile_Summary!A1:B100',
        'Audit_Log!A1:F5000'
      ]
    })
  });

  await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        { range: 'DTR_Logs!A1', values: logRows },
        { range: 'Profile_Summary!A1', values: profileRows },
        { range: 'Audit_Log!A1', values: auditRows }
      ]
    })
  });

  return syncedAtUtc;
}
