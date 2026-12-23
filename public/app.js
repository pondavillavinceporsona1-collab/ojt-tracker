/**
 * OJT Tracker System — Manila Archival Blueprint + Calendar Matrix App (v4)
 */
import * as OJTBridge from './firebase-bridge.js?v=4';

const SENTINEL_PLACEHOLDER = 'Update in Placement settings';
const STALE_SHIFT_HOURS = 16;
const DRAFT_KEY_PREFIX = 'ojt_draft_';
const IOS_TIP_DISMISSED_KEY = 'ojt_ios_tip_dismissed';
const SHEET_URL_RE = /^https:\/\/docs\.google\.com\/spreadsheets\/d\//i;

const ICONS = {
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
  trash: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path></svg>',
  share: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><path d="m16 6-4-4-4 4"></path><path d="M12 2v13"></path></svg>',
  flagCircle: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4"></path><path d="M12 17h.01"></path><circle cx="12" cy="12" r="9"></circle></svg>',
  ban: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="m5.6 5.6 12.8 12.8"></path></svg>',
  mail: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"></rect><path d="m3 7 9 6 9-6"></path></svg>',
  sheets: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path><path d="M8 13h8"></path><path d="M8 17h8"></path><path d="M12 11v8"></path></svg>',
  externalLink: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6"></path><path d="M10 14 21 3"></path><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path></svg>',
  refresh: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path><path d="M16 16h5v5"></path></svg>',
  install: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2"></rect><path d="M12 8v6"></path><path d="m9 11 3 3 3-3"></path><path d="M8 21h8"></path></svg>',
  google: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>'
};

const EDIT_REASON_CHIPS = [
  'Forgot to clock out on time',
  'Missed clock-in logged later',
  'Corrected break duration',
  'Overnight shift time fix'
];

const VOID_REASON_CHIPS = [
  'Accidental duplicate clock-in',
  'Test shift created by mistake',
  'Wrong day tapped accidentally'
];

/* =========================================================================
 * Hoisted Intl.DateTimeFormat Instances (FE-21)
 * ========================================================================= */
const FMT_PHT_ISO = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
});
const FMT_PHT_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const FMT_PHT_DATE_LONG = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: '2-digit', year: 'numeric'
});
const FMT_PHT_ETA = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric'
});
const FMT_PHT_DATETIME = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'
});
const FMT_PHT_SHORT_TIME = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit'
});
const FMT_UTC_MONTH = new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'UTC' });
const FMT_UTC_WEEKDAY = new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'UTC' });
const FMT_UTC_FULL = new Intl.DateTimeFormat('en-PH', {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
});
const FMT_UTC_MONTH_YEAR = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/* =========================================================================
 * App State
 * ========================================================================= */
const state = {
  mode: 'boot', // 'boot' | 'auth' | 'app'
  authTab: 'signin', // 'signin' | 'signup'
  authMode: 'form', // 'form' | 'reset'
  authEmailVerified: true,
  authIsPasswordUser: false,
  authActionInFlight: false,
  authShowPwd: false,
  authError: '',
  authNotice: '',
  dashboard: null,
  viewYear: new Date().getFullYear(),
  viewMonth: new Date().getMonth(),
  selectedDateIso: '',
  selectedLogId: '',
  filter: 'all', // 'all' | 'week' | 'attention'
  exportRange: 'month', // 'week' | 'month' | 'all'
  breakMins: 60,
  draftNotes: '',
  draftDirty: false,
  activeDraftLogId: '',
  shiftInlineError: '',
  syncing: false,
  sheetBusy: false,
  sheetWarning: '',
  verifyBusy: false,
  installPrompt: null,
  isStandalone: Boolean(window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true),
  iosTipDismissed: readStorage(IOS_TIP_DISMISSED_KEY) === '1',
  isOffline: !navigator.onLine,
  networkError: '',
  lastRetryFn: null,
  toastTimer: null,
  clockInterval: null,
  lastInvoker: null,
  pendingAction: parsePendingAction(),
  waitingSwWorker: null,
  editInitialSnapshot: '',
  profileInitialSnapshot: '',
  voidTargetLog: null,
  editOriginalLog: null,
  dialogsMounted: false
};

/* =========================================================================
 * Storage, Security, Date & Math Helpers
 * ========================================================================= */
function parsePendingAction() {
  try {
    const params = new URLSearchParams(window.location.search);
    const act = params.get('action');
    if (act === 'clock' || act === 'manual') return act;
  } catch (_ignore) { /* noop */ }
  return '';
}

function clearPendingActionFromUrl() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('action')) {
      url.searchParams.delete('action');
      window.history.replaceState({}, '', url.pathname + (url.search || '') + (url.hash || ''));
    }
  } catch (_ignore) { /* noop */ }
}

function readStorage(key) {
  try { return localStorage.getItem(key); } catch (_ignore) { return null; }
}

function writeStorage(key, val) {
  try { localStorage.setItem(key, val); } catch (_ignore) { /* noop */ }
}

function removeStorage(key) {
  try { localStorage.removeItem(key); } catch (_ignore) { /* noop */ }
}

function clearAllDraftStorage() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.indexOf(DRAFT_KEY_PREFIX) === 0) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch (_ignore) { /* noop */ }
}

function saveActiveDraft(logId, breakMins, notes) {
  if (!logId) return;
  writeStorage(DRAFT_KEY_PREFIX + logId, JSON.stringify({
    breakMins: Number.isFinite(breakMins) ? breakMins : 60,
    notes: String(notes == null ? '' : notes),
    savedAt: Date.now()
  }));
}

function loadActiveDraft(logId) {
  if (!logId) return null;
  const raw = readStorage(DRAFT_KEY_PREFIX + logId);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch (_ignore) { /* noop */ }
  return null;
}

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeSheetUrl(url) {
  const s = String(url || '').trim();
  return SHEET_URL_RE.test(s) ? s : '';
}

function numOr(val, fallback) {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function isSentinel(val) {
  const s = String(val == null ? '' : val).trim();
  return !s || s === SENTINEL_PLACEHOLDER;
}

function pad2(n) {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

function isInAppBrowser() {
  const ua = navigator.userAgent || '';
  return /(FBAN|FBAV|Instagram|Line\/|MicroMessenger|Messenger|TikTok|BytedanceWebview)/i.test(ua);
}

function isIosSafari() {
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari && !state.isStandalone;
}

function parseHhmmToMins(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function addDaysIso(isoDate, deltaDays) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function getTodayPhtIso(date) {
  const parts = FMT_PHT_ISO.formatToParts(date || new Date());
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  return `${map.year}-${map.month}-${map.day}`;
}

function formatPhtClock(date) {
  const parts = FMT_PHT_CLOCK.formatToParts(date);
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  const hh = map.hour === '24' ? '00' : map.hour;
  return `${hh}:${map.minute}:${map.second}`;
}

function formatPhtDateLong(date) {
  return FMT_PHT_DATE_LONG.format(date);
}

function formatTime12(hhmm) {
  if (!hhmm) return '—';
  const parts = String(hhmm).split(':');
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return String(hhmm);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad2(m)} ${ampm}`;
}

function formatShortDate(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return { month: '', day: String(isoDate || ''), weekday: '', full: String(isoDate || 'Invalid date') };
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  if (Number.isNaN(dt.getTime())) {
    return { month: '', day: String(isoDate), weekday: '', full: String(isoDate) };
  }
  return {
    month: FMT_UTC_MONTH.format(dt),
    day: String(parts[2]).padStart(2, '0'),
    weekday: FMT_UTC_WEEKDAY.format(dt),
    full: FMT_UTC_FULL.format(dt)
  };
}

function formatSheetSyncTime(utcIso) {
  if (!utcIso) return '';
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) return '';
  return FMT_PHT_DATETIME.format(dt);
}

function formatAuditTime(utcIso) {
  if (!utcIso) return { pht: 'Unknown time', utc: '' };
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) return { pht: String(utcIso), utc: '' };
  return {
    pht: `${FMT_PHT_DATETIME.format(dt)} PHT`,
    utc: String(utcIso)
  };
}

function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function getCurrentPhtWeekBoundsIso(date) {
  const todayIso = getTodayPhtIso(date || new Date());
  const parts = todayIso.split('-').map(Number);
  const utcNoon = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  const day = utcNoon.getUTCDay();
  const diff = day === 0 ? 6 : day - 1;
  utcNoon.setUTCDate(utcNoon.getUTCDate() - diff);
  const start = `${utcNoon.getUTCFullYear()}-${pad2(utcNoon.getUTCMonth() + 1)}-${pad2(utcNoon.getUTCDate())}`;
  const end = addDaysIso(start, 6);
  return { start, end };
}

function addWorkdays(startDate, workdays, weeklyDays) {
  // Anchor to PHT today at UTC noon so DST/local timezone never skews date math
  const todayIso = getTodayPhtIso(startDate || new Date());
  const [y, m, dNum] = todayIso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, dNum, 12, 0, 0));
  const count = Math.max(1, Math.min(7, Math.round(numOr(weeklyDays, 5))));
  const weekOrder = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  const active = weekOrder.slice(0, count);
  let added = 0;
  let guard = 0;
  while (added < workdays && guard < 2500) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (active.indexOf(d.getUTCDay()) !== -1) added += 1;
    guard += 1;
  }
  return d;
}

function statusPillHtml(status) {
  const key = String(status || 'Completed').toLowerCase();
  const icon = key === 'flagged'
    ? ICONS.flagCircle
    : (key === 'corrected'
      ? ICONS.edit
      : (key === 'open'
        ? ICONS.clock
        : (key === 'voided' ? ICONS.ban : ICONS.check)));
  return `<span class="status-pill ${esc(key)}">${icon}${esc(status || 'Completed')}</span>`;
}

function getMonthLabel(year, monthIdx) {
  const dt = new Date(Date.UTC(year, monthIdx, 15, 12, 0, 0));
  return FMT_UTC_MONTH_YEAR.format(dt);
}

function getMonthPrefix(year, monthIdx) {
  return `${year}-${pad2(monthIdx + 1)}-`;
}

function statusSeverity(status) {
  switch (String(status || '').toLowerCase()) {
    case 'flagged': return 5;
    case 'open': return 4;
    case 'corrected': return 3;
    case 'completed': return 2;
    case 'voided': return 1;
    default: return 0;
  }
}

function parseDefaultShiftBounds(shiftStr) {
  const m = /(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/.exec(String(shiftStr || ''));
  if (!m) return { start: '09:00', end: '18:00' };
  const sH = pad2(Math.min(23, Math.max(0, Number(m[1]))));
  const sM = pad2(Math.min(59, Math.max(0, Number(m[2]))));
  const eH = pad2(Math.min(23, Math.max(0, Number(m[3]))));
  const eM = pad2(Math.min(59, Math.max(0, Number(m[4]))));
  return { start: `${sH}:${sM}`, end: `${eH}:${eM}` };
}

function getAllLogsIncludingActive() {
  const d = state.dashboard;
  if (!d) return [];
  const logs = Array.isArray(d.logs) ? d.logs.slice() : [];
  if (d.activeShift && !logs.some((l) => l.log_id === d.activeShift.log_id)) {
    logs.push({
      log_id: d.activeShift.log_id,
      work_date: d.activeShift.work_date,
      time_in_pht: d.activeShift.time_in_pht,
      time_out_pht: '',
      time_in_utc: d.activeShift.time_in_utc,
      time_out_utc: '',
      break_mins: numOr(d.activeShift.break_mins, numOr(d.trainee && d.trainee.default_break_mins, 60)),
      gross_hours: 0,
      net_hours: 0,
      task_notes: d.activeShift.task_notes || '',
      log_status: 'Open',
      flag_reason: '',
      correction_reason: ''
    });
  }
  logs.sort((a, b) => {
    if (b.work_date !== a.work_date) return String(b.work_date).localeCompare(String(a.work_date));
    return String(b.time_in_utc || b.time_in_pht || '').localeCompare(String(a.time_in_utc || a.time_in_pht || ''));
  });
  return logs;
}

function computeMetrics() {
  const d = state.dashboard;
  const t = d.trainee;
  const logs = d.logs || [];
  const counted = logs.filter((l) => l.log_status === 'Completed' || l.log_status === 'Corrected');
  const recentNet = counted.reduce((acc, l) => acc + numOr(l.net_hours, 0), 0);
  const prior = numOr(t.prior_verified_hours, 0);
  const rendered = Number((prior + recentNet).toFixed(2));
  const required = Math.max(1, numOr(t.required_hours, 486));
  const remaining = Number(Math.max(0, required - rendered).toFixed(2));
  const overHours = Number(Math.max(0, rendered - required).toFixed(2));
  const rawPct = required > 0 ? Number(((rendered / required) * 100).toFixed(1)) : 0;
  const barPct = Math.min(100, Math.max(0, rawPct));
  const workdaysLeft = Math.ceil(remaining / 8);
  const weeklyDays = Math.max(1, Math.min(7, Math.round(numOr(t.weekly_days, 5))));
  const etaObj = addWorkdays(new Date(), workdaysLeft, weeklyDays);
  const etaStr = remaining <= 0 ? 'Requirement met' : FMT_PHT_ETA.format(etaObj);

  const week = getCurrentPhtWeekBoundsIso(new Date());
  const thisWeekHours = counted
    .filter((l) => l.work_date >= week.start && l.work_date <= week.end)
    .reduce((acc, l) => acc + numOr(l.net_hours, 0), 0);

  const flaggedLogs = logs.filter((l) => l.log_status === 'Flagged');
  return {
    rendered,
    required,
    remaining,
    overHours,
    rawPct,
    barPct,
    workdaysLeft,
    weeklyDays,
    etaStr,
    thisWeekHours: Number(thisWeekHours.toFixed(2)),
    flaggedLogs
  };
}

function getFilteredLogs() {
  const logs = getAllLogsIncludingActive().filter((l) => l.log_status !== 'Voided');
  if (state.filter === 'week') {
    const week = getCurrentPhtWeekBoundsIso(new Date());
    return logs.filter((l) => l.work_date >= week.start && l.work_date <= week.end);
  }
  if (state.filter === 'attention') {
    return logs.filter((l) => l.log_status === 'Flagged' || l.log_status === 'Corrected');
  }
  return logs;
}

function getLogsForRange(range) {
  const logs = (state.dashboard && state.dashboard.logs) || [];
  if (range === 'week') {
    const week = getCurrentPhtWeekBoundsIso(new Date());
    return logs.filter((l) => l.work_date >= week.start && l.work_date <= week.end);
  }
  if (range === 'month') {
    const prefix = getMonthPrefix(state.viewYear, state.viewMonth);
    return logs.filter((l) => String(l.work_date).indexOf(prefix) === 0);
  }
  return logs;
}

function sanitizeFormulaCell(val) {
  const s = String(val == null ? '' : val);
  if (/^[=+\-@\t\r\n]|^[\s\u0000-\u001F]*[=+\-@]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function buildCsvString(rows) {
  const email = state.dashboard.trainee.email;
  const headers = [
    'log_id', 'trainee_email', 'work_date', 'time_in_pht', 'time_out_pht',
    'time_in_utc', 'time_out_utc', 'break_mins', 'gross_hours', 'net_hours',
    'log_status', 'task_notes', 'flag_reason', 'correction_reason'
  ];
  const cell = (v) => '"' + sanitizeFormulaCell(v).replace(/"/g, '""') + '"';
  const lines = [headers.join(',')];
  rows.forEach((r) => {
    lines.push([
      r.log_id, email, r.work_date, r.time_in_pht, r.time_out_pht,
      r.time_in_utc, r.time_out_utc, numOr(r.break_mins, 0),
      numOr(r.gross_hours, 0), numOr(r.net_hours, 0), r.log_status,
      r.task_notes || '', r.flag_reason || '', r.correction_reason || ''
    ].map(cell).join(','));
  });
  return lines.join('\r\n');
}

function getCsvFilename() {
  const safeName = String(state.dashboard.trainee.full_name || 'Trainee')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Trainee';
  const stamp = getTodayPhtIso(new Date());
  const rangeTag = state.exportRange === 'month'
    ? `${state.viewYear}-${pad2(state.viewMonth + 1)}`
    : state.exportRange;
  return `DTR_${safeName}_${rangeTag}_${stamp}.csv`;
}

function getRangeTitle(range) {
  if (range === 'week') {
    const w = getCurrentPhtWeekBoundsIso(new Date());
    return `This week (${w.start} to ${w.end})`;
  }
  if (range === 'month') return getMonthLabel(state.viewYear, state.viewMonth);
  return 'Full OJT period';
}

function cleanPlacementDisplay(val, fallback) {
  return isSentinel(val) ? fallback : String(val).trim();
}

function buildPrintableHtml(rows, rangeTitle) {
  const t = state.dashboard.trainee;
  const m = computeMetrics();
  const printableRows = rows.filter((r) => r.log_status !== 'Voided');
  const rangeNet = printableRows
    .filter((r) => r.log_status === 'Completed' || r.log_status === 'Corrected')
    .reduce((s, r) => s + numOr(r.net_hours, 0), 0);
  const priorHrs = numOr(t.prior_verified_hours, 0);
  const schoolText = cleanPlacementDisplay(t.school_program, 'School program not set');
  const companyText = cleanPlacementDisplay(t.host_company, 'Host company not set');

  const bodyRows = printableRows.length
    ? printableRows.map((r) => {
        const isOpenOrFlagged = r.log_status === 'Flagged' || r.log_status === 'Open';
        const outDisplay = r.time_out_pht
          ? formatTime12(r.time_out_pht)
          : (r.log_status === 'Flagged' ? 'FLAGGED (no out)' : 'Open');
        const netDisplay = isOpenOrFlagged ? '—' : `${numOr(r.net_hours, 0).toFixed(2)}h`;
        const auditText = r.correction_reason
          ? ` <em>(Audit: ${esc(r.correction_reason)})</em>`
          : (r.flag_reason ? ` <em>(${esc(r.flag_reason)})</em>` : '');
        return `
          <tr>
            <td class="print-num">${esc(r.work_date)}</td>
            <td class="print-num">${esc(formatTime12(r.time_in_pht))}</td>
            <td class="print-num">${esc(outDisplay)}</td>
            <td class="print-num print-right">${numOr(r.break_mins, 0)}m</td>
            <td class="print-num print-right"><strong>${esc(netDisplay)}</strong></td>
            <td>${esc(r.log_status)}</td>
            <td>${esc(r.task_notes || '—')}${auditText}</td>
          </tr>`;
      }).join('')
    : '<tr><td colspan="7" style="padding:18px 0;color:#4b5563;text-align:center;">No shift entries in this range.</td></tr>';

  return `
    <article class="print-dtr">
      <header class="print-dtr-head">
        <div>
          <h1>Daily Time Record — ${esc(t.full_name)}</h1>
          <div class="print-dtr-sub">${esc(schoolText)} | ID ${esc(t.trainee_id)}</div>
        </div>
        <div class="print-dtr-org">
          <div><strong>${esc(companyText)}</strong></div>
          ${t.department ? `<div>${esc(t.department)}</div>` : ''}
          <div>${esc(rangeTitle)} (Asia/Manila)</div>
        </div>
      </header>
      <div class="print-dtr-summary">
        <div><span>Rendered / Required</span><strong>${m.rendered.toFixed(2)} / ${m.required}h (${m.rawPct}%)</strong></div>
        <div><span>Prior verified hours</span><strong>${priorHrs.toFixed(2)}h</strong></div>
        <div><span>Selected range net</span><strong>${rangeNet.toFixed(2)}h (${printableRows.length} ${printableRows.length === 1 ? 'shift' : 'shifts'})</strong></div>
        <div><span>Remaining / Est. finish</span><strong>${m.remaining.toFixed(2)}h (${esc(m.etaStr)})</strong></div>
      </div>
      <table>
        <thead>
          <tr>
            <th>Date (PHT)</th>
            <th>Time in</th>
            <th>Time out</th>
            <th class="print-right">Break</th>
            <th class="print-right">Net</th>
            <th>Status</th>
            <th>Daily accomplishment summary</th>
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
      </table>
      <div class="print-sig-grid">
        <div>
          <div class="print-sig-line"></div>
          <div class="print-sig-name">${esc(t.full_name)}</div>
          <div class="print-sig-role">OJT Trainee signature and date</div>
        </div>
        <div>
          <div class="print-sig-line"></div>
          <div class="print-sig-name">${esc(t.supervisor_name || 'Immediate Supervisor')}</div>
          <div class="print-sig-role">Supervisor verification${t.supervisor_contact ? ` (${esc(t.supervisor_contact)})` : ''}</div>
        </div>
      </div>
    </article>`;
}

/* =========================================================================
 * Top-Layer Toast Notifications (FE-04, FE-11)
 * ========================================================================= */
function showToast(msg, tone) {
  const el = document.getElementById('bp-toast');
  const msgEl = document.getElementById('bp-toast-msg');
  if (!el || !msgEl) return;
  const isDanger = tone === 'danger';
  el.className = 'toast' + (isDanger ? ' danger' : '');
  el.setAttribute('role', isDanger ? 'alert' : 'status');
  el.setAttribute('aria-live', isDanger ? 'assertive' : 'polite');
  msgEl.textContent = String(msg || '');

  try {
    if (typeof el.showPopover === 'function') {
      if (!el.matches(':popover-open')) el.showPopover();
    } else {
      el.classList.add('is-open-fallback');
    }
  } catch (_ignore) {
    el.classList.add('is-open-fallback');
  }

  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(hideToast, isDanger ? 6500 : 4000);
}

function hideToast() {
  clearTimeout(state.toastTimer);
  const el = document.getElementById('bp-toast');
  if (!el) return;
  try {
    if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
      el.hidePopover();
    }
  } catch (_ignore) { /* noop */ }
  el.classList.remove('is-open-fallback');
}

/* =========================================================================
 * State Helpers & Session Reset
 * ========================================================================= */
function applyDashboard(dash) {
  const prevActiveId = state.activeDraftLogId;
  state.dashboard = dash;

  if (dash.activeShift) {
    const newId = dash.activeShift.log_id;
    if (prevActiveId === newId) {
      // Preserve in-progress user draft across background refreshes
      saveActiveDraft(newId, state.breakMins, state.draftNotes);
    } else {
      const saved = loadActiveDraft(newId);
      if (saved) {
        state.breakMins = numOr(saved.breakMins, numOr(dash.activeShift.break_mins, numOr(dash.trainee.default_break_mins, 60)));
        state.draftNotes = String(saved.notes == null ? '' : saved.notes);
        state.draftDirty = state.draftNotes !== String(dash.activeShift.task_notes || '');
      } else {
        state.breakMins = numOr(dash.activeShift.break_mins, numOr(dash.trainee.default_break_mins, 60));
        state.draftNotes = String(dash.activeShift.task_notes || '');
        state.draftDirty = false;
      }
      state.activeDraftLogId = newId;
    }
  } else {
    if (prevActiveId) removeStorage(DRAFT_KEY_PREFIX + prevActiveId);
    state.activeDraftLogId = '';
    state.breakMins = numOr(dash.trainee.default_break_mins, 60);
    state.draftNotes = '';
    state.draftDirty = false;
  }

  const todayIso = getTodayPhtIso(new Date());
  if (!state.selectedDateIso) {
    const nonVoid = (dash.logs || []).filter((l) => l.log_status !== 'Voided');
    state.selectedDateIso = dash.activeShift
      ? dash.activeShift.work_date
      : (nonVoid.length > 0 ? nonVoid[0].work_date : todayIso);
    const p = state.selectedDateIso.split('-').map(Number);
    if (p.length === 3 && p.every((n) => Number.isFinite(n))) {
      state.viewYear = p[0];
      state.viewMonth = p[1] - 1;
    }
  }
}

function resetSessionState() {
  clearAllDraftStorage();
  state.dashboard = null;
  state.activeDraftLogId = '';
  state.draftNotes = '';
  state.draftDirty = false;
  state.breakMins = 60;
  state.shiftInlineError = '';
  state.networkError = '';
  state.sheetWarning = '';
  state.authError = '';
  state.authNotice = '';
  state.authMode = 'form';
  state.authTab = 'signin';
  state.authShowPwd = false;
  state.authEmailVerified = true;
  state.authIsPasswordUser = false;
  state.selectedDateIso = '';
  state.selectedLogId = '';
  state.filter = 'all';
  state.exportRange = 'month';
  state.syncing = false;
  state.sheetBusy = false;
  state.verifyBusy = false;
  state.lastRetryFn = null;
  state.voidTargetLog = null;
  state.editOriginalLog = null;
  closeAllDialogs();
}

function handleAsyncError(err, retryFn) {
  const msg = (err && err.message) ? err.message : String(err || 'Connection error.');
  if (msg.indexOf('AUTH_REQUIRED') === 0) {
    resetSessionState();
    state.mode = 'auth';
    state.authError = msg.replace(/^AUTH_REQUIRED:\s*/, '');
    render();
    return;
  }
  state.networkError = msg;
  state.lastRetryFn = retryFn || null;
  state.syncing = false;
  updateSyncStatusUi();
  showNetworkBannerUi();
}

/* =========================================================================
 * Targeted DOM Updates (FE-04 — Never wipe open modals or typed inputs)
 * ========================================================================= */
function getSyncStatusModel() {
  if (state.isOffline) return { cls: 'offline', text: 'Offline — showing cached data' };
  if (state.networkError) return { cls: 'error', text: 'Sync error — see banner above' };
  if (state.syncing) return { cls: 'busy', text: 'Saving to Cloud Firestore…' };
  if (state.dashboard && state.dashboard.hasPendingWrites) {
    return { cls: 'pending', text: 'Saved locally — pending cloud sync' };
  }
  return { cls: '', text: 'Cloud Firestore synced' };
}

function updateSyncStatusUi() {
  const model = getSyncStatusModel();
  const dot = document.getElementById('bp-sync-dot');
  const txt = document.getElementById('bp-sync-text');
  if (dot) dot.className = 'sync-dot' + (model.cls ? ' ' + model.cls : '');
  if (txt) txt.textContent = model.text;

  const clockBtn = document.getElementById('bp-clock-btn');
  if (clockBtn) {
    const hasActive = Boolean(state.dashboard && state.dashboard.activeShift);
    clockBtn.disabled = state.syncing;
    clockBtn.setAttribute('aria-busy', state.syncing ? 'true' : 'false');
    clockBtn.textContent = state.syncing ? 'Saving…' : (hasActive ? 'Clock out' : 'Clock in');
  }
  const manualBtn = document.getElementById('bp-manual-btn');
  if (manualBtn) manualBtn.disabled = state.syncing;

  const connectBtn = document.getElementById('connect-sheet-btn');
  if (connectBtn) {
    connectBtn.disabled = state.sheetBusy;
    connectBtn.setAttribute('aria-busy', state.sheetBusy ? 'true' : 'false');
    connectBtn.innerHTML = `${ICONS.sheets}${state.sheetBusy ? 'Creating sheet…' : 'Connect Google Sheet'}`;
  }
  const syncBtn = document.getElementById('sync-sheet-btn');
  if (syncBtn) {
    syncBtn.disabled = state.sheetBusy;
    syncBtn.setAttribute('aria-busy', state.sheetBusy ? 'true' : 'false');
    syncBtn.innerHTML = `${ICONS.refresh}${state.sheetBusy ? 'Syncing…' : 'Sync Sheet'}`;
  }
}

function showNetworkBannerUi() {
  const slot = document.getElementById('net-banner-slot');
  if (!slot) return;
  if (!state.networkError) {
    slot.innerHTML = '';
    return;
  }
  slot.innerHTML = `
    <div class="net-banner" role="alert">
      <div class="banner-lead">${ICONS.alert}<span>Sync error: ${esc(state.networkError)}</span></div>
      <div class="banner-actions">
        <button type="button" class="flag-btn" id="net-retry-btn">Retry</button>
        <button type="button" class="btn-bp-ghost" id="net-dismiss-btn">Dismiss</button>
      </div>
    </div>`;
  const rBtn = document.getElementById('net-retry-btn');
  if (rBtn) rBtn.onclick = () => {
    state.networkError = '';
    showNetworkBannerUi();
    updateSyncStatusUi();
    if (state.lastRetryFn) state.lastRetryFn();
  };
  const dBtn = document.getElementById('net-dismiss-btn');
  if (dBtn) dBtn.onclick = () => {
    state.networkError = '';
    showNetworkBannerUi();
    updateSyncStatusUi();
  };
}

function updateInstallButtonUi() {
  const showInstall = Boolean(state.installPrompt && !state.isStandalone);
  const appSlot = document.getElementById('install-btn-slot');
  if (appSlot) {
    appSlot.innerHTML = showInstall
      ? `<button type="button" class="btn-bp-ghost" id="install-app-btn">${ICONS.install}Install app</button>`
      : '';
    const b = document.getElementById('install-app-btn');
    if (b) b.onclick = handleInstallApp;
  }
  const authSlot = document.getElementById('auth-install-slot');
  if (authSlot) {
    authSlot.innerHTML = showInstall
      ? `<div class="auth-install-wrap"><button type="button" class="btn-bp-ghost" id="install-app-btn" style="width:100%;justify-content:center;">${ICONS.install}Install OJT Tracker app</button></div>`
      : '';
    const b = document.getElementById('install-app-btn');
    if (b) b.onclick = handleInstallApp;
  }
}

function updateShiftEstimateUi() {
  const estEl = document.getElementById('bp-shift-estimate');
  if (!estEl || !state.dashboard || !state.dashboard.activeShift) return;
  const shift = state.dashboard.activeShift;
  const elapsedMs = Math.max(0, Date.now() - shift.started_at_ms);
  const elapsedHrs = elapsedMs / 3600000;
  const brkInput = document.getElementById('custom-break-input');
  const rawBrk = brkInput ? brkInput.value.trim() : String(state.breakMins);
  const brk = rawBrk === '' ? NaN : Number(rawBrk);

  if (elapsedHrs >= STALE_SHIFT_HOURS) {
    estEl.className = 'shift-estimate is-warn';
    estEl.textContent = `Elapsed ${elapsedHrs.toFixed(1)}h (16h+ limit). Use Edit / Manual Entry to set actual clock-out.`;
    return;
  }
  if (!Number.isFinite(brk) || brk < 0 || brk > 240) {
    estEl.className = 'shift-estimate is-warn';
    estEl.textContent = 'Enter break minutes between 0 and 240.';
    return;
  }
  const estNet = Math.max(0, elapsedHrs - brk / 60);
  const targetOutMs = shift.started_at_ms + (8 * 3600000) + (brk * 60000);
  const targetTime = FMT_PHT_SHORT_TIME.format(new Date(targetOutMs));
  if (brk > 0 && brk / 60 >= elapsedHrs) {
    estEl.className = 'shift-estimate is-warn';
    estEl.textContent = `Break (${brk}m) exceeds elapsed (${elapsedHrs.toFixed(2)}h). 8h target: ${targetTime} PHT`;
  } else {
    estEl.className = 'shift-estimate';
    estEl.textContent = `Est. net: ${estNet.toFixed(2)}h | 8h target: ${targetTime} PHT`;
  }
}

function updateShiftInlineErrorUi(msg) {
  state.shiftInlineError = msg || '';
  const el = document.getElementById('shift-err');
  if (!el) return;
  el.textContent = state.shiftInlineError;
  el.hidden = !state.shiftInlineError;
}

function updateFilterTabsUi() {
  document.querySelectorAll('.filter-tab').forEach((btn) => {
    const active = btn.dataset.filter === state.filter;
    btn.setAttribute('aria-selected', String(active));
    btn.setAttribute('tabindex', active ? '0' : '-1');
  });
  const countEl = document.getElementById('quick-filter-count');
  const filtered = getFilteredLogs();
  if (countEl) {
    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`;
  }
  renderQuickList();
  applyCalendarFilterDimming();
}

function applyCalendarFilterDimming() {
  const activeDates = new Set(getFilteredLogs().map((l) => l.work_date));
  document.querySelectorAll('.cal-gridcell[data-cell-date]').forEach((cell) => {
    if (state.filter === 'all') {
      cell.classList.remove('is-dimmed');
    } else {
      cell.classList.toggle('is-dimmed', !activeDates.has(cell.dataset.cellDate));
    }
  });
}

/* =========================================================================
 * Shell Renderers (Boot / Auth / App)
 * ========================================================================= */
function render() {
  const root = document.getElementById('app-root');
  if (!root) return;

  if (state.mode === 'boot') {
    root.innerHTML = `
      <main class="boot-screen" role="status" aria-busy="true" aria-live="polite">
        <div class="boot-card">
          <div class="brand-lockup brand-lockup-center">
            <img class="brand-mark" src="/icons/icon.svg" alt="" width="36" height="36" />
            <h1 class="auth-title" style="margin:0;">OJT Tracker</h1>
          </div>
          <div class="boot-spinner" aria-hidden="true"></div>
          <p class="auth-sub" style="margin-bottom:0;">Connecting to Firebase and checking timezone (Asia/Manila)…</p>
        </div>
      </main>`;
    return;
  }

  if (state.mode === 'auth') {
    renderAuthScreen(root);
    return;
  }

  renderAppScreen(root);
}

function renderAuthScreen(root) {
  const isSignup = state.authTab === 'signup';
  const isReset = state.authMode === 'reset';
  const inAppTip = isInAppBrowser()
    ? `<div class="auth-tip" role="note">Opening inside Messenger, Facebook, or Instagram? Google Sign-In may be blocked. Open this link in Chrome or Safari, or use email sign-in below.</div>`
    : '';
  const showInstall = Boolean(state.installPrompt && !state.isStandalone);

  root.innerHTML = `
    <main class="auth-screen" id="main-content">
      <section class="auth-card" aria-label="Sign in to OJT Tracker">
        <div class="brand-lockup" style="margin-bottom:0.5rem;">
          <img class="brand-mark" src="/icons/icon.svg" alt="" width="34" height="34" />
          <h1 class="auth-title" style="margin:0;">OJT Tracker</h1>
        </div>
        <p class="auth-sub">Track shifts, review your attendance calendar, and export coordinator-ready DTR sheets synced in real time.</p>

        ${inAppTip}

        <button type="button" class="btn-google" id="google-signin-btn">
          ${ICONS.google}
          <span>Continue with Google</span>
        </button>

        <div class="auth-divider"><span>or use email</span></div>

        ${isReset ? `
          <form id="reset-form" novalidate>
            <p class="auth-sub" style="margin-bottom:0.9rem;">Enter your account email and we will send a password reset link.</p>
            <div class="auth-field">
              <label class="bp-field-label" for="reset-email">Email address</label>
              <input class="auth-input" type="email" id="reset-email" name="email" placeholder="you@school.edu.ph" autocomplete="email" spellcheck="false" inputmode="email" required />
            </div>
            <div class="auth-error" id="auth-err" role="alert" ${state.authError ? '' : 'hidden'}>${esc(state.authError)}</div>
            <div class="auth-notice" id="auth-notice" role="status" ${state.authNotice ? '' : 'hidden'}>${esc(state.authNotice)}</div>
            <button type="submit" class="btn-bp-primary" id="reset-submit" style="width:100%;margin-top:0.4rem;">Send reset link</button>
            <button type="button" class="btn-bp-ghost" id="reset-back-btn" style="width:100%;justify-content:center;margin-top:0.6rem;">Back to sign in</button>
          </form>
        ` : `
          <div class="auth-tabs" role="tablist" aria-label="Authentication mode">
            <button type="button" class="auth-tab" role="tab" id="tab-signin" aria-controls="auth-panel" aria-selected="${!isSignup}" tabindex="${!isSignup ? '0' : '-1'}">Sign in</button>
            <button type="button" class="auth-tab" role="tab" id="tab-signup" aria-controls="auth-panel" aria-selected="${isSignup}" tabindex="${isSignup ? '0' : '-1'}">Create account</button>
          </div>

          <div id="auth-panel" role="tabpanel" aria-labelledby="${isSignup ? 'tab-signup' : 'tab-signin'}">
            <form id="auth-form" novalidate>
              ${isSignup ? `
                <div class="auth-field">
                  <label class="bp-field-label" for="auth-name">Full name</label>
                  <input class="auth-input" type="text" id="auth-name" name="name" placeholder="Juan Dela Cruz" autocomplete="name" required />
                </div>` : ''}
              <div class="auth-field">
                <label class="bp-field-label" for="auth-email">Email address</label>
                <input class="auth-input" type="email" id="auth-email" name="email" placeholder="you@school.edu.ph" autocomplete="email" spellcheck="false" inputmode="email" required />
              </div>
              <div class="auth-field">
                <label class="bp-field-label" for="auth-password">Password</label>
                <div class="pwd-wrap">
                  <input class="auth-input" type="${state.authShowPwd ? 'text' : 'password'}" id="auth-password" name="password" placeholder="${isSignup ? 'Create a password (min 6 chars)' : 'Enter your password'}" autocomplete="${isSignup ? 'new-password' : 'current-password'}" spellcheck="false" required />
                  <button type="button" class="pwd-toggle" id="auth-pwd-toggle" aria-pressed="${state.authShowPwd}" aria-label="${state.authShowPwd ? 'Hide password' : 'Show password'}">${state.authShowPwd ? 'Hide' : 'Show'}</button>
                </div>
              </div>
              ${!isSignup ? `<div class="auth-forgot-row"><button type="button" class="auth-link-btn" id="auth-forgot-btn">Forgot password?</button></div>` : ''}
              <div class="auth-error" id="auth-err" role="alert" ${state.authError ? '' : 'hidden'}>${esc(state.authError)}</div>
              <div class="auth-notice" id="auth-notice" role="status" ${state.authNotice ? '' : 'hidden'}>${esc(state.authNotice)}</div>
              <button type="submit" class="btn-bp-primary" id="auth-submit" style="width:100%;margin-top:0.35rem;">
                ${isSignup ? 'Create account' : 'Sign in'}
              </button>
            </form>
          </div>
        `}

        <div class="auth-demo-box">
          Your shifts and audit history are stored privately under your account in Cloud Firestore (Asia/Manila timestamps with UTC backing).
        </div>
        <div id="auth-install-slot">
          ${showInstall ? `<div class="auth-install-wrap"><button type="button" class="btn-bp-ghost" id="install-app-btn" style="width:100%;justify-content:center;">${ICONS.install}Install OJT Tracker app</button></div>` : ''}
        </div>
      </section>
    </main>`;

  const setErr = (msg) => {
    state.authError = msg || '';
    state.authNotice = msg ? '' : state.authNotice;
    const errEl = document.getElementById('auth-err');
    const noteEl = document.getElementById('auth-notice');
    if (errEl) {
      errEl.textContent = state.authError;
      errEl.hidden = !state.authError;
    }
    if (noteEl && msg) noteEl.hidden = true;
  };

  const setNotice = (msg) => {
    state.authNotice = msg || '';
    state.authError = '';
    const noteEl = document.getElementById('auth-notice');
    const errEl = document.getElementById('auth-err');
    if (noteEl) {
      noteEl.textContent = state.authNotice;
      noteEl.hidden = !state.authNotice;
    }
    if (errEl) errEl.hidden = true;
  };

  const toggleAllAuthControls = (disabled) => {
    root.querySelectorAll('button, input').forEach((el) => {
      if (el.id !== 'install-app-btn') el.disabled = disabled;
    });
  };

  const installBtn = document.getElementById('install-app-btn');
  if (installBtn) installBtn.onclick = handleInstallApp;

  const gBtn = document.getElementById('google-signin-btn');
  gBtn.onclick = async () => {
    if (state.authActionInFlight) return;
    setErr('');
    state.authActionInFlight = true;
    toggleAllAuthControls(true);
    gBtn.innerHTML = `${ICONS.google}<span>Connecting…</span>`;
    gBtn.setAttribute('aria-busy', 'true');
    const res = await OJTBridge.signInWithGoogle();
    state.authActionInFlight = false;
    if (!res.ok) {
      toggleAllAuthControls(false);
      gBtn.innerHTML = `${ICONS.google}<span>Continue with Google</span>`;
      gBtn.removeAttribute('aria-busy');
      setErr(res.error);
      return;
    }
    state.authEmailVerified = true;
    state.authIsPasswordUser = false;
    state.authError = '';
    state.authNotice = '';
    state.selectedDateIso = '';
    state.selectedLogId = '';
    state.filter = 'all';
    applyDashboard(res.dashboard);
    state.mode = 'app';
    render();
    showToast(`Signed in as ${res.dashboard.trainee.full_name}.`, 'info');
    runPendingShortcutAction();
  };

  if (isReset) {
    document.getElementById('reset-back-btn').onclick = () => {
      state.authMode = 'form';
      state.authError = '';
      state.authNotice = '';
      renderAuthScreen(root);
    };
    document.getElementById('reset-form').onsubmit = async (e) => {
      e.preventDefault();
      if (state.authActionInFlight) return;
      const emailEl = document.getElementById('reset-email');
      const email = emailEl.value.trim();
      if (!email) {
        emailEl.setAttribute('aria-invalid', 'true');
        setErr('Enter your email address to receive a password reset link.');
        emailEl.focus();
        return;
      }
      emailEl.removeAttribute('aria-invalid');
      setErr('');
      const submitBtn = document.getElementById('reset-submit');
      state.authActionInFlight = true;
      toggleAllAuthControls(true);
      submitBtn.textContent = 'Sending…';
      submitBtn.setAttribute('aria-busy', 'true');
      const res = await OJTBridge.sendPasswordReset(email);
      state.authActionInFlight = false;
      toggleAllAuthControls(false);
      submitBtn.textContent = 'Send reset link';
      submitBtn.removeAttribute('aria-busy');
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setNotice(res.message || 'Password reset link sent. Check your inbox and spam folder.');
    };
    return;
  }

  const tabSignIn = document.getElementById('tab-signin');
  const tabSignUp = document.getElementById('tab-signup');
  const switchAuthTab = (tab, focusTab) => {
    state.authTab = tab;
    state.authError = '';
    state.authNotice = '';
    renderAuthScreen(root);
    if (focusTab) {
      const target = document.getElementById(tab === 'signup' ? 'tab-signup' : 'tab-signin');
      if (target) target.focus();
    }
  };
  tabSignIn.onclick = () => switchAuthTab('signin', false);
  tabSignUp.onclick = () => switchAuthTab('signup', false);

  const authTabKey = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      switchAuthTab(state.authTab === 'signin' ? 'signup' : 'signin', true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      switchAuthTab('signin', true);
    } else if (e.key === 'End') {
      e.preventDefault();
      switchAuthTab('signup', true);
    }
  };
  tabSignIn.onkeydown = authTabKey;
  tabSignUp.onkeydown = authTabKey;

  const pwdToggle = document.getElementById('auth-pwd-toggle');
  const pwdInput = document.getElementById('auth-password');
  pwdToggle.onclick = () => {
    state.authShowPwd = !state.authShowPwd;
    pwdInput.type = state.authShowPwd ? 'text' : 'password';
    pwdToggle.setAttribute('aria-pressed', String(state.authShowPwd));
    pwdToggle.setAttribute('aria-label', state.authShowPwd ? 'Hide password' : 'Show password');
    pwdToggle.textContent = state.authShowPwd ? 'Hide' : 'Show';
  };

  const forgotBtn = document.getElementById('auth-forgot-btn');
  if (forgotBtn) {
    forgotBtn.onclick = () => {
      const typedEmail = (document.getElementById('auth-email') || {}).value || '';
      state.authMode = 'reset';
      state.authError = '';
      state.authNotice = '';
      renderAuthScreen(root);
      const rEl = document.getElementById('reset-email');
      if (rEl && typedEmail) rEl.value = typedEmail;
      if (rEl) rEl.focus();
    };
  }

  document.getElementById('auth-form').onsubmit = async (e) => {
    e.preventDefault();
    if (state.authActionInFlight) return;
    setErr('');
    const nameEl = document.getElementById('auth-name');
    const emailEl = document.getElementById('auth-email');
    const submitBtn = document.getElementById('auth-submit');
    const email = emailEl.value.trim();
    const password = pwdInput.value;
    const fullName = nameEl ? nameEl.value.trim() : '';

    if (isSignup && fullName.length < 2) {
      nameEl.setAttribute('aria-invalid', 'true');
      setErr('Enter your full name to create an account.');
      nameEl.focus();
      return;
    }
    if (nameEl) nameEl.removeAttribute('aria-invalid');
    if (!email) {
      emailEl.setAttribute('aria-invalid', 'true');
      setErr('Enter your email address.');
      emailEl.focus();
      return;
    }
    emailEl.removeAttribute('aria-invalid');
    if (!password || (isSignup && password.length < 6)) {
      pwdInput.setAttribute('aria-invalid', 'true');
      setErr(isSignup ? 'Use a password with at least 6 characters.' : 'Enter your password.');
      pwdInput.focus();
      return;
    }
    pwdInput.removeAttribute('aria-invalid');

    state.authActionInFlight = true;
    toggleAllAuthControls(true);
    submitBtn.textContent = isSignup ? 'Creating…' : 'Signing in…';
    submitBtn.setAttribute('aria-busy', 'true');

    const res = isSignup
      ? await OJTBridge.signUpEmailPassword(fullName, email, password)
      : await OJTBridge.signInEmailPassword(email, password);

    state.authActionInFlight = false;
    if (!res.ok) {
      toggleAllAuthControls(false);
      submitBtn.textContent = isSignup ? 'Create account' : 'Sign in';
      submitBtn.removeAttribute('aria-busy');
      setErr(res.error);
      return;
    }

    state.authIsPasswordUser = true;
    state.authEmailVerified = !isSignup;
    state.authError = '';
    state.authNotice = '';
    state.selectedDateIso = '';
    state.selectedLogId = '';
    state.filter = 'all';
    applyDashboard(res.dashboard);
    state.mode = 'app';
    render();
    showToast(
      isSignup ? `Welcome, ${res.dashboard.trainee.full_name}.` : `Signed in as ${res.dashboard.trainee.full_name}.`,
      'info'
    );
    runPendingShortcutAction();
  };
}

function renderAppScreen(root) {
  const d = state.dashboard;
  const t = d.trainee;
  const m = computeMetrics();
  const pinPct = m.barPct;
  const pinEdgeCls = pinPct <= 10 ? 'is-start' : (pinPct >= 90 ? 'is-end' : '');

  const majors = [0, Math.round(m.required * 0.25), Math.round(m.required * 0.5), Math.round(m.required * 0.75), m.required];
  const ticksHtml = majors.map((val, idx) => {
    const pct = m.required > 0 ? Math.min(100, (val / m.required) * 100) : 0;
    const posCls = idx === 0 ? 'tick-start' : (idx === majors.length - 1 ? 'tick-end' : '');
    const lbl = idx === majors.length - 1
      ? `${val}h<span class="tick-target-suffix"> target</span>`
      : `${val}h`;
    return `<div class="scale-tick ${posCls}" style="left:${pct}%;"><span class="tick-line"></span><span class="tick-label">${lbl}</span></div>`;
  }).join('');

  const missingSetupItems = [];
  if (isSentinel(t.school_program)) missingSetupItems.push('school & program');
  if (isSentinel(t.host_company)) missingSetupItems.push('host company');
  if (!numOr(t.required_hours, 0)) missingSetupItems.push('required hours');

  const needsSetupHint = missingSetupItems.length > 0
    ? `<div class="welcome-banner" role="status">
        <div class="banner-lead">${ICONS.settings}<span>Finish setting up your ${esc(missingSetupItems.join(', '))} (common PH standards: 240h, 300h, 486h, 500h, or 600h) so DTR exports are complete.</span></div>
        <button type="button" class="btn-bp-ghost" id="hint-profile-btn">Open settings</button>
      </div>`
    : '';

  const verifyBannerHtml = (state.authIsPasswordUser && !state.authEmailVerified)
    ? `<div class="verify-banner" role="status">
        <div class="banner-lead">${ICONS.mail}<span>Verify your email address (<strong>${esc(t.email)}</strong>) to protect account recovery.</span></div>
        <button type="button" class="btn-bp-ghost" id="send-verify-btn" ${state.verifyBusy ? 'disabled' : ''}>${state.verifyBusy ? 'Sending…' : 'Send verification email'}</button>
      </div>`
    : '';

  const dupOpenCount = numOr(d.duplicateOpenShiftCount, 0);
  const dupOpenBannerHtml = dupOpenCount > 0
    ? `<div class="dup-open-banner" role="status">
        <div class="banner-lead">${ICONS.alert}<span>You have ${dupOpenCount + 1} open shifts running at the same time. Resolve or void extra open shifts so totals stay accurate.</span></div>
        <button type="button" class="btn-bp-ghost" id="dup-open-review-btn">Inspect open shifts</button>
      </div>`
    : '';

  let flagBannerHtml = '';
  if (m.flaggedLogs.length > 0) {
    const f = m.flaggedLogs[0];
    const extraCount = m.flaggedLogs.length > 1 ? ` (+${m.flaggedLogs.length - 1} more flagged)` : '';
    flagBannerHtml = `
      <div class="flag-banner" role="status">
        <div class="banner-lead">${ICONS.alert}<span>${esc(f.work_date)} (${esc(f.log_id)}): ${esc(f.flag_reason || 'Exceeded 16h safe threshold.')}${esc(extraCount)}</span></div>
        <button type="button" class="flag-btn" id="bp-fix-flag-btn">${ICONS.edit}Fix missed clock-out</button>
      </div>`;
  }

  const sheetWarnBannerHtml = state.sheetWarning
    ? `<div class="sheet-warn-banner" role="status">
        <div class="banner-lead">${ICONS.alert}<span>Google Sheet notice: ${esc(state.sheetWarning)}</span></div>
        <div class="banner-actions">
          ${safeSheetUrl(t.sheet_url) ? `<button type="button" class="btn-bp-ghost" id="banner-resync-btn">Sync Sheet</button>` : ''}
          <button type="button" class="btn-bp-ghost" id="banner-dismiss-sheet-btn">Dismiss</button>
        </div>
      </div>`
    : '';

  const iosTipBannerHtml = (isIosSafari() && !state.iosTipDismissed)
    ? `<div class="ios-tip-banner" role="status">
        <div class="banner-lead">${ICONS.install}<span>Tip for iPhone/iPad: tap Share in Safari, then choose Add to Home Screen for full-screen app mode.</span></div>
        <button type="button" class="btn-bp-ghost" id="ios-tip-dismiss-btn">Got it</button>
      </div>`
    : '';

  const verifiedSheetUrl = safeSheetUrl(t.sheet_url);
  const isSheetConnected = Boolean(t.sheet_id && verifiedSheetUrl);
  const sheetLive = isSheetConnected && OJTBridge.hasActiveSheetToken();
  const sheetSyncTime = formatSheetSyncTime(t.sheet_last_sync_utc);
  const sheetActionHtml = isSheetConnected
    ? `<a class="btn-vellum btn-sheets-link" href="${esc(verifiedSheetUrl)}" target="_blank" rel="noopener noreferrer">${ICONS.sheets}Open Google Sheet${ICONS.externalLink}<span class="sr-only"> (opens in new tab)</span></a>
       <button type="button" class="btn-vellum" id="sync-sheet-btn" ${state.sheetBusy ? 'disabled aria-busy="true"' : ''}>
         ${ICONS.refresh}${state.sheetBusy ? 'Syncing…' : 'Sync Sheet'}
       </button>`
    : `<button type="button" class="btn-vellum btn-sheets" id="connect-sheet-btn" ${state.sheetBusy ? 'disabled aria-busy="true"' : ''}>${ICONS.sheets}${state.sheetBusy ? 'Creating sheet…' : 'Connect Google Sheet'}</button>`;

  const sheetStatusNoteHtml = isSheetConnected
    ? `<div class="sheet-status-note">
        <span class="sheet-status-badge"><span class="sheet-live-dot ${sheetLive ? 'live' : ''}" aria-hidden="true"></span>${sheetLive ? 'Auto-sync active for this session' : 'Auto-sync paused — tap Sync Sheet to refresh Drive access'}</span>
        ${sheetSyncTime ? `<span>Last synced ${esc(sheetSyncTime)} PHT</span>` : ''}
        <span>One-way mirror: edits made directly in the Sheet are overwritten on sync.</span>
      </div>`
    : `<div class="sheet-status-note"><span>Connect a personal Google Sheet for a one-way live backup mirror in your Google Drive.</span></div>`;

  const syncModel = getSyncStatusModel();
  const shift = d.activeShift;
  const activeFieldsHtml = shift
    ? `<div class="shift-deck-right">
        <div>
          <span class="bp-field-label" id="break-group-label">Unpaid break deduction</span>
          <div class="break-selector" role="group" aria-labelledby="break-group-label">
            ${[0, 30, 60, 90].map((b) => `<button type="button" class="break-choice" data-break="${b}" aria-pressed="${state.breakMins === b}">${b}m</button>`).join('')}
          </div>
          <div class="custom-break-row">
            <input type="number" class="custom-break-input tabular" id="custom-break-input" name="break_mins" min="0" max="240" step="5" inputmode="numeric" value="${esc(state.breakMins)}" aria-label="Custom break minutes" />
            <span style="font-size:0.82rem;color:var(--bp-muted);white-space:nowrap;">mins</span>
          </div>
        </div>
        <div class="shift-notes-col">
          <label class="bp-field-label" for="bp-notes">Daily accomplishment note</label>
          <textarea class="bp-textarea" id="bp-notes" name="task_notes" placeholder="Describe tasks and technical accomplishments for today…">${esc(state.draftNotes)}</textarea>
        </div>
        <div class="shift-inline-error" id="shift-err" role="alert" ${state.shiftInlineError ? '' : 'hidden'}>${esc(state.shiftInlineError)}</div>
      </div>`
    : `<div class="shift-idle-copy"><p>No shift is currently running. Tap <strong style="color:var(--bp-ink);">Clock in</strong> when you begin work. Duplicate clock-in protection is active.</p></div>`;

  const showInstall = Boolean(state.installPrompt && !state.isStandalone);
  const progressValueText = m.overHours > 0
    ? `${m.rendered.toFixed(2)} of ${m.required} hours (${m.rawPct}%, +${m.overHours.toFixed(2)} hours over requirement)`
    : `${m.rendered.toFixed(2)} of ${m.required} hours (${m.rawPct}%)`;

  const recentAudits = (d.auditLog || []).slice(0, 4);
  const footerAuditHtml = recentAudits.length
    ? `<ul class="audit-entries">
        ${recentAudits.map((a) => {
          const ts = formatAuditTime(a.timestamp_utc);
          return `<li>
            <strong>${esc(a.action)}</strong> on <span class="tabular">${esc(a.target_log_id)}</span>: ${esc(a.details)}
            <div class="audit-time-row tabular">
              <span>${esc(ts.pht)}</span>
              ${ts.utc ? `<span class="audit-time-utc">UTC ${esc(ts.utc)}</span>` : ''}
            </div>
          </li>`;
        }).join('')}
      </ul>`
    : '<p style="margin:0;font-size:0.9rem;color:var(--vellum-muted);">No audit events recorded yet.</p>';

  const now = new Date();
  const initialClock = `${formatPhtClock(now)} PHT`;
  const initialDate = `${formatPhtDateLong(now)} (UTC ${now.toISOString().slice(11, 19)}Z)`;

  root.innerHTML = `
    <div class="blueprint-zone blueprint-zone-top">
      <div class="zone-inner zone-inner-top">
        <div id="net-banner-slot"></div>
        <header class="bp-header">
          <div>
            <div class="brand-lockup">
              <img class="brand-mark" src="/icons/icon.svg" alt="" width="34" height="34" />
              <h1 class="brand-title">OJT Tracker</h1>
            </div>
            <div class="identity-row">
              <span class="identity-item">${esc(t.full_name)} (${esc(t.trainee_id)})</span>
              ${!isSentinel(t.host_company) ? `<span class="identity-item">${esc(t.host_company)}</span>` : ''}
              ${t.department ? `<span class="identity-item">${esc(t.department)}</span>` : ''}
              ${t.supervisor_name ? `<span class="identity-item">Supervisor: ${esc(t.supervisor_name)}</span>` : ''}
            </div>
            <div class="header-actions">
              <button type="button" class="btn-bp-ghost" id="open-profile-btn">${ICONS.settings}Placement settings</button>
              <button type="button" class="btn-bp-ghost" id="open-audit-btn">${ICONS.history}Audit log</button>
              <span id="install-btn-slot">${showInstall ? `<button type="button" class="btn-bp-ghost" id="install-app-btn">${ICONS.install}Install app</button>` : ''}</span>
              <button type="button" class="btn-bp-ghost" id="sign-out-btn">${ICONS.logout}Sign out</button>
              <span class="runtime-pill" aria-label="Backend mode: Firebase Live"><span class="runtime-dot" aria-hidden="true"></span>Firebase Live</span>
            </div>
          </div>
          <div class="clock-cluster">
            <div class="clock-pht tabular" id="bp-pht-clock">${esc(initialClock)}</div>
            <div class="clock-meta tabular" id="bp-pht-date">${esc(initialDate)}</div>
            <div class="sync-line" role="status" aria-live="polite">
              <span class="sync-dot ${syncModel.cls}" id="bp-sync-dot" aria-hidden="true"></span>
              <span id="bp-sync-text">${esc(syncModel.text)}</span>
            </div>
          </div>
        </header>

        ${verifyBannerHtml}
        ${needsSetupHint}
        ${dupOpenBannerHtml}
        ${flagBannerHtml}
        ${sheetWarnBannerHtml}
        ${iosTipBannerHtml}
      </div>
    </div>

    <main id="main-content">
      <div class="blueprint-zone blueprint-zone-body">
        <div class="zone-inner zone-inner-body">
          <section class="ruler-stage" aria-labelledby="ruler-heading">
            <div class="ruler-head">
              <h2 class="ruler-heading" id="ruler-heading">Graduation requirement scale</h2>
              <div class="ruler-summary">
                <strong>${m.rendered.toFixed(2)}</strong> of <strong>${m.required}</strong> required hours
                (${m.overHours > 0 ? `+${m.overHours.toFixed(2)}h over requirement` : `${m.workdaysLeft} workdays left at ${m.weeklyDays} ${m.weeklyDays === 1 ? 'day' : 'days'}/week`})
              </div>
            </div>
            <div class="scale-ruler">
              <div class="scale-pin ${pinEdgeCls}" style="left:${pinPct}%;" aria-hidden="true">
                <span class="scale-pin-label tabular">${m.rendered.toFixed(1)}h (${m.rawPct}%)</span>
                <span class="scale-pin-stem"></span>
              </div>
              <div class="scale-track" role="progressbar" aria-labelledby="ruler-heading" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(m.barPct)}" aria-valuetext="${esc(progressValueText)}">
                <div class="scale-fill ${m.barPct <= 0 ? 'is-empty' : ''} ${m.overHours > 0 ? 'is-over' : ''}" style="transform:scaleX(${(m.barPct / 100).toFixed(4)});"></div>
                <div class="scale-minor-ticks" aria-hidden="true"></div>
              </div>
              <div class="scale-ticks" aria-hidden="true">${ticksHtml}</div>
            </div>
            <div class="ruler-stats">
              <div>
                <div class="stat-label">Rendered hours</div>
                <div class="stat-value tabular">${m.rendered.toFixed(2)} h</div>
                ${m.overHours > 0 ? `<div class="stat-sub">+${m.overHours.toFixed(2)}h over requirement</div>` : ''}
              </div>
              <div>
                <div class="stat-label">Remaining balance</div>
                <div class="stat-value tabular">${m.remaining.toFixed(2)} h</div>
              </div>
              <div>
                <div class="stat-label">Estimated finish</div>
                <div class="stat-value prose-val">${esc(m.etaStr)}</div>
              </div>
              <div>
                <div class="stat-label">Logged this week</div>
                <div class="stat-value tabular">${m.thisWeekHours.toFixed(2)} h</div>
              </div>
            </div>
          </section>

          <section class="shift-deck" aria-label="Active shift controls">
            <div class="shift-deck-left">
              <div class="shift-state-row">
                ${shift ? '<span class="live-pulse-dot" aria-hidden="true"></span>' : ICONS.clock}
                <span>${shift ? `Open shift ${esc(shift.log_id)} recording` : 'No active open shift'}</span>
              </div>
              <div class="shift-timer tabular ${shift ? '' : 'is-idle'}" id="bp-elapsed">${shift ? formatElapsed(Date.now() - shift.started_at_ms) : '00:00:00'}</div>
              <div class="shift-started">${shift ? `Clocked in at ${esc(formatTime12(shift.time_in_pht))} PHT (UTC stored)` : 'Ready for your next shift'}</div>
              ${shift ? `<div class="shift-estimate" id="bp-shift-estimate" aria-live="polite"></div>` : ''}
              <div class="shift-actions">
                <button type="button" class="btn-bp-primary" id="bp-clock-btn" ${state.syncing ? 'disabled aria-busy="true"' : ''}>${state.syncing ? 'Saving…' : (shift ? 'Clock out' : 'Clock in')}</button>
                <button type="button" class="btn-bp-secondary" id="bp-manual-btn" ${state.syncing ? 'disabled' : ''}>Add manual entry</button>
              </div>
              ${shift ? `<div class="shift-void-row"><button type="button" class="btn-bp-subtle-danger" id="bp-void-active-btn">Void accidental shift</button></div>` : ''}
            </div>
            ${activeFieldsHtml}
          </section>
        </div>
      </div>

      <div class="vellum-zone">
        <div class="ledger-top">
          <div class="ledger-title-group">
            <h2 class="ledger-title">Attendance calendar</h2>
            <p class="ledger-subtitle">Select any logged day to inspect or edit, or pick an empty past workday to add a manual entry.</p>
          </div>
          <div class="ledger-actions">
            ${sheetActionHtml}
            <button type="button" class="btn-vellum" id="open-csv-btn">${ICONS.download}Export CSV</button>
            <button type="button" class="btn-vellum" id="open-print-btn">${ICONS.printer}Print DTR sheet</button>
          </div>
        </div>
        ${sheetStatusNoteHtml}

        <section class="cal-workspace" aria-label="Monthly attendance calendar">
          <div class="cal-card" id="cal-card"></div>
          <aside class="day-tray" aria-label="Selected day details">
            <div class="tray-card" id="tray-card"></div>
            <div class="quick-list-card">
              <div class="quick-head">
                <div class="quick-head-top">
                  <span>Quick jump</span>
                  <span class="filter-count tabular" id="quick-filter-count" aria-live="polite">0 entries</span>
                </div>
                <div class="filter-tabs" role="tablist" aria-label="Filter shift quick-jump list">
                  <button type="button" class="filter-tab" role="tab" id="ftab-all" aria-controls="quick-list" data-filter="all" aria-selected="${state.filter === 'all'}" tabindex="${state.filter === 'all' ? '0' : '-1'}">All shifts</button>
                  <button type="button" class="filter-tab" role="tab" id="ftab-week" aria-controls="quick-list" data-filter="week" aria-selected="${state.filter === 'week'}" tabindex="${state.filter === 'week' ? '0' : '-1'}">This week</button>
                  <button type="button" class="filter-tab" role="tab" id="ftab-attention" aria-controls="quick-list" data-filter="attention" aria-selected="${state.filter === 'attention'}" tabindex="${state.filter === 'attention' ? '0' : '-1'}">Flagged &amp; corrected</button>
                </div>
              </div>
              <div id="quick-list" role="tabpanel" aria-labelledby="ftab-${esc(state.filter)}"></div>
            </div>
          </aside>
        </section>

        <footer class="vellum-footer">
          <section>
            <h2 class="footer-heading">Trainee placement</h2>
            <dl class="profile-dl" style="margin-top:0.75rem;">
              <dt>Account</dt><dd class="tabular">${esc(t.email)}</dd>
              <dt>Program</dt><dd>${esc(cleanPlacementDisplay(t.school_program, 'Not set yet'))}</dd>
              <dt>Host company</dt><dd>${esc(cleanPlacementDisplay(t.host_company, 'Not set yet'))}${t.department ? ` (${esc(t.department)})` : ''}</dd>
              <dt>Supervisor</dt><dd>${esc(t.supervisor_name || 'Not set')}${t.supervisor_contact ? ` (${esc(t.supervisor_contact)})` : ''}</dd>
              <dt>Default shift</dt><dd>${esc(t.default_shift || '09:00 - 18:00 PHT')} with ${numOr(t.default_break_mins, 60)}m break</dd>
              <dt>Google Sheet</dt><dd>${isSheetConnected
                ? `<a href="${esc(verifiedSheetUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--status-done);font-weight:600;">Connected<span class="sr-only"> (opens in new tab)</span></a>${sheetSyncTime ? ` (synced ${esc(sheetSyncTime)} PHT)` : ''}`
                : 'Not connected yet'}</dd>
            </dl>
          </section>
          <section>
            <div class="footer-heading-row">
              <h2 class="footer-heading">Recent audit trail</h2>
              <button type="button" class="footer-link-btn" id="footer-audit-btn">View full log</button>
            </div>
            ${footerAuditHtml}
          </section>
        </footer>
      </div>
    </main>`;

  showNetworkBannerUi();
  updateShiftEstimateUi();
  renderCalendarAndTray(false);
  bindAppEvents();
  updateClockTick();
}

/* =========================================================================
 * Calendar Matrix (Valid ARIA Grid + Multi-shift Grouping) (FE-05, FE-17)
 * ========================================================================= */
function groupLogsByDate(logs) {
  const byDate = {};
  logs.forEach((l) => {
    const key = l.work_date;
    if (!key) return;
    if (!byDate[key]) byDate[key] = [];
    byDate[key].push(l);
  });
  Object.keys(byDate).forEach((k) => {
    byDate[k].sort((a, b) => String(a.time_in_utc || a.time_in_pht || '').localeCompare(String(b.time_in_utc || b.time_in_pht || '')));
  });
  return byDate;
}

function getDaySummary(entries) {
  const active = entries.filter((e) => e.log_status !== 'Voided');
  const pool = active.length > 0 ? active : entries;
  let primaryStatus = 'Completed';
  let maxSev = -1;
  pool.forEach((e) => {
    const sev = statusSeverity(e.log_status);
    if (sev > maxSev) {
      maxSev = sev;
      primaryStatus = e.log_status;
    }
  });
  const totalNet = active
    .filter((e) => e.log_status === 'Completed' || e.log_status === 'Corrected')
    .reduce((sum, e) => sum + numOr(e.net_hours, 0), 0);
  const hasFlagged = active.some((e) => e.log_status === 'Flagged');
  const hasOpen = active.some((e) => e.log_status === 'Open');
  return {
    activeCount: active.length,
    totalCount: entries.length,
    voidedOnly: active.length === 0 && entries.length > 0,
    primaryStatus,
    totalNet: Number(totalNet.toFixed(2)),
    hasFlagged,
    hasOpen
  };
}

function renderCalendarAndTray(shouldScrollTray, restoreFocusDate) {
  const allLogs = getAllLogsIncludingActive();
  const byDate = groupLogsByDate(allLogs);
  const todayIso = getTodayPhtIso(new Date());
  const monthPrefix = getMonthPrefix(state.viewYear, state.viewMonth);
  const monthLogs = allLogs.filter((l) => String(l.work_date).indexOf(monthPrefix) === 0 && l.log_status !== 'Voided');
  const distinctDays = new Set(monthLogs.map((l) => l.work_date)).size;
  const monthNet = monthLogs
    .filter((l) => l.log_status === 'Completed' || l.log_status === 'Corrected')
    .reduce((s, l) => s + numOr(l.net_hours, 0), 0);
  const monthFlagged = monthLogs.filter((l) => l.log_status === 'Flagged').length;

  const firstDow = new Date(Date.UTC(state.viewYear, state.viewMonth, 1, 12, 0, 0)).getUTCDay();
  const leadingPads = firstDow === 0 ? 6 : firstDow - 1;
  const daysInMonth = new Date(Date.UTC(state.viewYear, state.viewMonth + 1, 0, 12, 0, 0)).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(state.viewYear, state.viewMonth, 0, 12, 0, 0)).getUTCDate();
  const totalCells = Math.ceil((leadingPads + daysInMonth) / 7) * 7;

  // Ensure roving tabindex points at a valid cell in the visible month
  const selInMonth = state.selectedDateIso && state.selectedDateIso.indexOf(monthPrefix) === 0;
  const focusDateIso = selInMonth
    ? state.selectedDateIso
    : (todayIso.indexOf(monthPrefix) === 0 ? todayIso : `${state.viewYear}-${pad2(state.viewMonth + 1)}-01`);

  const rowsHtml = [];
  for (let weekStartIdx = 0; weekStartIdx < totalCells; weekStartIdx += 7) {
    const weekCells = [];
    for (let col = 0; col < 7; col += 1) {
      const idx = weekStartIdx + col;
      if (idx < leadingPads) {
        const padDay = prevMonthDays - leadingPads + 1 + idx;
        weekCells.push(`<div class="cal-gridcell is-pad" role="gridcell" aria-disabled="true"><div class="cal-cell-pad"><span class="cal-day-num">${padDay}</span></div></div>`);
        continue;
      }
      const day = idx - leadingPads + 1;
      if (day > daysInMonth) {
        const trailDay = day - daysInMonth;
        weekCells.push(`<div class="cal-gridcell is-pad" role="gridcell" aria-disabled="true"><div class="cal-cell-pad"><span class="cal-day-num">${trailDay}</span></div></div>`);
        continue;
      }

      const iso = `${state.viewYear}-${pad2(state.viewMonth + 1)}-${pad2(day)}`;
      const dow = new Date(Date.UTC(state.viewYear, state.viewMonth, day, 12, 0, 0)).getUTCDay();
      const isWeekend = dow === 0 || dow === 6;
      const isToday = iso === todayIso;
      const isFuture = iso > todayIso;
      const isSel = iso === state.selectedDateIso;
      const entries = byDate[iso] || [];
      const summary = entries.length ? getDaySummary(entries) : null;

      let cellCls = 'cal-gridcell';
      let statusDesc = isFuture ? 'future date' : 'no shift logged';
      let body = '<div style="height:18px;"></div>';
      let dotCls = '';

      if (summary) {
        const stKey = summary.primaryStatus.toLowerCase();
        cellCls += ` is-${stKey}`;
        dotCls = stKey;
        if (summary.voidedOnly) {
          statusDesc = `${summary.totalCount} voided shift${summary.totalCount === 1 ? '' : 's'}`;
          body = `<div class="cal-hours voided"><span class="cal-hours-long">Voided</span><span class="cal-hours-short">Void</span></div>`;
        } else {
          const fillCls = summary.hasFlagged
            ? 'flagged'
            : (summary.hasOpen && summary.totalNet === 0
              ? 'open'
              : (summary.totalNet > 8 ? 'extended' : stKey));
          const pct = summary.hasFlagged ? 100 : Math.min(100, (summary.totalNet / 10) * 100);
          let labelHtml;
          if (summary.hasFlagged && summary.totalNet === 0) {
            labelHtml = `<div class="cal-hours flagged"><span class="cal-hours-long">Flagged</span><span class="cal-hours-short">Flag</span></div>`;
          } else if (summary.hasOpen && summary.totalNet === 0) {
            labelHtml = `<div class="cal-hours open"><span class="cal-hours-long">Open shift</span><span class="cal-hours-short">Open</span></div>`;
          } else {
            labelHtml = `<div class="cal-hours ${stKey}">${summary.totalNet.toFixed(2)}h</div>`;
          }
          body = `<div>${labelHtml}<div class="cal-mini-bar" aria-hidden="true"><div class="cal-mini-fill ${fillCls}" style="width:${pct.toFixed(0)}%;"></div></div></div>`;
          statusDesc = `${summary.activeCount} ${summary.activeCount === 1 ? 'shift' : 'shifts'}, ${summary.primaryStatus}${summary.totalNet > 0 ? `, ${summary.totalNet.toFixed(2)} hours` : ''}`;
        }
      } else if (isFuture) {
        cellCls += ' is-future';
      } else if (isWeekend) {
        cellCls += ' is-weekend';
      }

      if (isToday) cellCls += ' is-today';
      if (isSel) cellCls += ' is-selected';

      const sd = formatShortDate(iso);
      const ariaLabel = `${sd.full}${isToday ? ', Today' : ''}, ${statusDesc}`;
      const countBadge = summary && summary.activeCount > 1
        ? `<span class="cal-shift-count" aria-hidden="true">${summary.activeCount}x</span>`
        : '';
      const dotHtml = dotCls ? `<span class="cal-dot ${dotCls}" aria-hidden="true"></span>` : '';
      const todayTag = isToday ? '<span class="cal-today-tag" aria-hidden="true">Today</span>' : '';

      weekCells.push(`
        <div class="${cellCls}" role="gridcell" aria-selected="${isSel}" data-cell-date="${iso}">
          <button type="button" class="cal-cell-btn" data-date="${iso}" tabindex="${iso === focusDateIso ? '0' : '-1'}" aria-label="${esc(ariaLabel)}">
            <div class="cal-cell-top">
              <span class="cal-day-num">${day}</span>
              <span class="cal-top-right">${countBadge}${todayTag}${dotHtml}</span>
            </div>
            ${body}
            ${summary ? `<span class="sr-only">${esc(summary.primaryStatus)}</span>` : ''}
          </button>
        </div>`);
    }
    rowsHtml.push(`<div class="cal-week-row" role="row">${weekCells.join('')}</div>`);
  }

  const calCard = document.getElementById('cal-card');
  if (!calCard) return;
  calCard.innerHTML = `
    <div class="cal-head">
      <div class="cal-nav">
        <button type="button" class="btn-vellum btn-vellum-sm" id="cal-prev" aria-label="Previous month">${ICONS.chevLeft}</button>
        <h3 class="cal-month-title" id="cal-month-title" aria-live="polite">${esc(getMonthLabel(state.viewYear, state.viewMonth))}</h3>
        <button type="button" class="btn-vellum btn-vellum-sm" id="cal-next" aria-label="Next month">${ICONS.chevRight}</button>
        <button type="button" class="btn-vellum btn-vellum-sm" id="cal-today">Today</button>
      </div>
      <div class="cal-summary">
        <span><strong>${distinctDays}</strong> ${distinctDays === 1 ? 'day' : 'days'} (${monthLogs.length} ${monthLogs.length === 1 ? 'shift' : 'shifts'})</span>
        <span><strong>${monthNet.toFixed(2)} h</strong> net</span>
        <span><strong>${monthFlagged}</strong> flagged</span>
      </div>
    </div>
    <div class="cal-grid-wrap" role="grid" aria-labelledby="cal-month-title">
      <div class="cal-weekdays" role="row">
        <div class="cal-wd" role="columnheader" aria-label="Monday">Mon</div>
        <div class="cal-wd" role="columnheader" aria-label="Tuesday">Tue</div>
        <div class="cal-wd" role="columnheader" aria-label="Wednesday">Wed</div>
        <div class="cal-wd" role="columnheader" aria-label="Thursday">Thu</div>
        <div class="cal-wd" role="columnheader" aria-label="Friday">Fri</div>
        <div class="cal-wd" role="columnheader" aria-label="Saturday">Sat</div>
        <div class="cal-wd" role="columnheader" aria-label="Sunday">Sun</div>
      </div>
      ${rowsHtml.join('')}
    </div>
    <div class="cal-legend" aria-label="Calendar status legend">
      <span class="cal-leg-item"><span class="cal-dot completed" aria-hidden="true"></span>Completed</span>
      <span class="cal-leg-item"><span class="cal-dot corrected" aria-hidden="true"></span>Corrected</span>
      <span class="cal-leg-item"><span class="cal-dot flagged" aria-hidden="true"></span>Flagged (&ge;16h)</span>
      <span class="cal-leg-item"><span class="cal-dot open" aria-hidden="true"></span>Open</span>
      <span class="cal-leg-item"><span class="cal-leg-swatch" aria-hidden="true"></span>&gt;8h shift</span>
    </div>`;

  applyCalendarFilterDimming();
  renderDayTray(byDate, todayIso);
  renderQuickList();

  document.getElementById('cal-prev').onclick = () => shiftMonth(-1, false);
  document.getElementById('cal-next').onclick = () => shiftMonth(1, false);
  document.getElementById('cal-today').onclick = () => {
    const ti = getTodayPhtIso(new Date());
    const tp = ti.split('-').map(Number);
    state.viewYear = tp[0];
    state.viewMonth = tp[1] - 1;
    state.selectedDateIso = ti;
    state.selectedLogId = '';
    renderCalendarAndTray(false, ti);
  };

  calCard.querySelectorAll('.cal-cell-btn').forEach((btn) => {
    btn.onclick = () => {
      state.selectedDateIso = btn.dataset.date;
      state.selectedLogId = '';
      renderCalendarAndTray(window.matchMedia('(max-width: 960px)').matches, btn.dataset.date);
    };
    btn.onkeydown = handleCalendarKeyDown;
  });

  if (restoreFocusDate) {
    const targetBtn = calCard.querySelector(`.cal-cell-btn[data-date="${restoreFocusDate}"]`);
    if (targetBtn) targetBtn.focus();
  }

  if (shouldScrollTray) {
    const trayEl = document.getElementById('tray-card');
    if (trayEl && typeof trayEl.scrollIntoView === 'function') {
      trayEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

function shiftMonth(delta, focusSelected) {
  state.viewMonth += delta;
  if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear -= 1; }
  if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear += 1; }
  renderCalendarAndTray(false, focusSelected ? state.selectedDateIso : '');
}

function handleCalendarKeyDown(e) {
  const curIso = e.currentTarget.dataset.date;
  if (!curIso) return;
  let nextIso = '';
  switch (e.key) {
    case 'ArrowLeft': nextIso = addDaysIso(curIso, -1); break;
    case 'ArrowRight': nextIso = addDaysIso(curIso, 1); break;
    case 'ArrowUp': nextIso = addDaysIso(curIso, -7); break;
    case 'ArrowDown': nextIso = addDaysIso(curIso, 7); break;
    case 'Home': {
      const [y, m, d] = curIso.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
      const offset = dow === 0 ? -6 : 1 - dow;
      nextIso = addDaysIso(curIso, offset);
      break;
    }
    case 'End': {
      const [y, m, d] = curIso.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
      const offset = dow === 0 ? 0 : 7 - dow;
      nextIso = addDaysIso(curIso, offset);
      break;
    }
    case 'PageUp': {
      e.preventDefault();
      state.viewMonth -= 1;
      if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear -= 1; }
      const maxD = new Date(Date.UTC(state.viewYear, state.viewMonth + 1, 0, 12, 0, 0)).getUTCDate();
      const day = Math.min(maxD, Number(curIso.slice(8, 10)));
      nextIso = `${state.viewYear}-${pad2(state.viewMonth + 1)}-${pad2(day)}`;
      state.selectedDateIso = nextIso;
      renderCalendarAndTray(false, nextIso);
      return;
    }
    case 'PageDown': {
      e.preventDefault();
      state.viewMonth += 1;
      if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear += 1; }
      const maxD = new Date(Date.UTC(state.viewYear, state.viewMonth + 1, 0, 12, 0, 0)).getUTCDate();
      const day = Math.min(maxD, Number(curIso.slice(8, 10)));
      nextIso = `${state.viewYear}-${pad2(state.viewMonth + 1)}-${pad2(day)}`;
      state.selectedDateIso = nextIso;
      renderCalendarAndTray(false, nextIso);
      return;
    }
    default:
      return;
  }
  e.preventDefault();
  const [ny, nm] = nextIso.split('-').map(Number);
  state.viewYear = ny;
  state.viewMonth = nm - 1;
  state.selectedDateIso = nextIso;
  state.selectedLogId = '';
  renderCalendarAndTray(false, nextIso);
}

function renderDayTray(byDate, todayIso) {
  const trayEl = document.getElementById('tray-card');
  if (!trayEl) return;
  const sd = formatShortDate(state.selectedDateIso);
  const entries = byDate[state.selectedDateIso] || [];
  const activeShift = state.dashboard && state.dashboard.activeShift;

  if (!entries.length) {
    const isFuture = state.selectedDateIso > todayIso;
    trayEl.innerHTML = `
      <div class="tray-head"><h3 class="tray-date">${esc(sd.full)}</h3></div>
      <p class="tray-note" style="color:var(--vellum-muted);">${isFuture ? 'Future dates cannot be logged yet.' : 'No shift recorded for this date.'}</p>
      ${isFuture ? '' : `<button type="button" class="btn-vellum btn-vellum-primary" id="tray-add-date-btn">${ICONS.plus}Add shift for ${esc(sd.month)} ${esc(sd.day)}</button>`}`;
    const addBtn = document.getElementById('tray-add-date-btn');
    if (addBtn) addBtn.onclick = (e) => openManualModal(state.selectedDateIso, e.currentTarget);
    return;
  }

  const stackHtml = entries.map((log) => {
    const isSelectedLog = state.selectedLogId && log.log_id === state.selectedLogId;
    const isOpen = log.log_status === 'Open';
    const isFlagged = log.log_status === 'Flagged';
    const isVoided = log.log_status === 'Voided';
    const isActiveMain = isOpen && activeShift && activeShift.log_id === log.log_id;
    const callout = isVoided
      ? `<div class="tray-callout voided">Voided: ${esc(log.correction_reason || 'Excluded from totals.')}</div>`
      : (log.flag_reason
        ? `<div class="tray-callout flagged">${esc(log.flag_reason)}</div>`
        : (log.correction_reason ? `<div class="tray-callout">Audit reason: ${esc(log.correction_reason)}</div>` : ''));

    const grossDisplay = isOpen || isFlagged ? '—' : `${numOr(log.gross_hours, 0).toFixed(2)}h`;
    const netDisplay = isOpen || isFlagged ? 'Pending' : `${numOr(log.net_hours, 0).toFixed(2)} h`;

    let actionsHtml = '';
    if (isActiveMain) {
      actionsHtml = `
        <button type="button" class="btn-vellum btn-vellum-primary" data-jump-active="${esc(log.log_id)}">Jump to active shift</button>
        <button type="button" class="btn-vellum btn-vellum-danger" data-void-id="${esc(log.log_id)}">${ICONS.trash}Void</button>`;
    } else if (isVoided) {
      actionsHtml = `<button type="button" class="btn-vellum" data-edit-id="${esc(log.log_id)}">Inspect / restore</button>`;
    } else {
      actionsHtml = `
        <button type="button" class="btn-vellum ${isFlagged ? 'btn-vellum-danger' : 'btn-vellum-primary'}" data-edit-id="${esc(log.log_id)}">
          ${isFlagged ? 'Resolve missed clock-out' : 'Edit shift'}
        </button>
        <button type="button" class="btn-vellum" data-void-id="${esc(log.log_id)}">${ICONS.trash}Void</button>`;
    }

    return `
      <div class="tray-shift-block ${isSelectedLog ? 'is-selected-log' : ''}">
        <div class="tray-shift-meta">
          <span class="tabular" style="font-size:0.8rem;color:var(--vellum-muted);">${esc(log.log_id)}</span>
          ${statusPillHtml(log.log_status)}
        </div>
        <div class="tray-kv">
          <div class="tray-kv-item"><div class="tray-k">Time in</div><div class="tray-v">${esc(formatTime12(log.time_in_pht))}</div></div>
          <div class="tray-kv-item"><div class="tray-k">Time out</div><div class="tray-v">${esc(log.time_out_pht ? formatTime12(log.time_out_pht) : (isFlagged ? 'Flagged' : 'Open'))}</div></div>
          <div class="tray-kv-item"><div class="tray-k">Break / Gross</div><div class="tray-v">${numOr(log.break_mins, 0)}m / ${grossDisplay}</div></div>
          <div class="tray-kv-item"><div class="tray-k">Credited net</div><div class="tray-v" style="color:var(--bp-indigo);">${esc(netDisplay)}</div></div>
        </div>
        <div>
          <div style="font-size:0.8rem;font-weight:600;color:var(--vellum-muted);margin-bottom:0.25rem;">Daily accomplishment</div>
          <p class="tray-note">${esc(log.task_notes || 'No notes entered yet.')}</p>
        </div>
        ${callout}
        <div class="tray-utc">
          <span>UTC in: ${esc(log.time_in_utc || '—')}</span>
          ${log.time_out_utc ? `<span>UTC out: ${esc(log.time_out_utc)}</span>` : ''}
        </div>
        <div class="tray-actions">${actionsHtml}</div>
      </div>`;
  }).join('');

  const addAnotherHtml = state.selectedDateIso <= todayIso
    ? `<button type="button" class="btn-vellum btn-vellum-sm" id="tray-add-extra-btn">${ICONS.plus}Add another shift on ${esc(sd.month)} ${esc(sd.day)}</button>`
    : '';

  trayEl.innerHTML = `
    <div class="tray-head">
      <h3 class="tray-date">${esc(sd.full)}</h3>
      ${entries.length > 1 ? `<span class="tabular" style="font-size:0.8rem;color:var(--vellum-muted);">${entries.length} records</span>` : ''}
    </div>
    <div class="tray-shift-stack">${stackHtml}</div>
    ${addAnotherHtml}`;

  const logMap = new Map(entries.map((l) => [l.log_id, l]));
  trayEl.querySelectorAll('[data-edit-id]').forEach((btn) => {
    btn.onclick = (e) => {
      const target = logMap.get(btn.dataset.editId);
      if (target) openEditModal(target, e.currentTarget);
    };
  });
  trayEl.querySelectorAll('[data-void-id]').forEach((btn) => {
    btn.onclick = (e) => {
      const target = logMap.get(btn.dataset.voidId);
      if (target) openVoidModal(target, e.currentTarget);
    };
  });
  trayEl.querySelectorAll('[data-jump-active]').forEach((btn) => {
    btn.onclick = () => {
      const deck = document.getElementById('bp-clock-btn');
      if (deck) {
        deck.scrollIntoView({ behavior: 'smooth', block: 'center' });
        deck.focus();
      }
    };
  });
  const addExtra = document.getElementById('tray-add-extra-btn');
  if (addExtra) addExtra.onclick = (e) => openManualModal(state.selectedDateIso, e.currentTarget);
}

function renderQuickList() {
  const qEl = document.getElementById('quick-list');
  if (!qEl) return;
  const filtered = getFilteredLogs();
  const countEl = document.getElementById('quick-filter-count');
  if (countEl) {
    countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`;
  }
  qEl.setAttribute('aria-labelledby', `ftab-${state.filter}`);

  if (!filtered.length) {
    qEl.innerHTML = '<div style="padding:1rem;font-size:0.86rem;color:var(--vellum-muted);">No matching shifts. Adjust the filter above or click any date to add a manual entry.</div>';
    return;
  }

  qEl.innerHTML = filtered.map((r) => {
    const rsd = formatShortDate(r.work_date);
    const isCurrent = state.selectedLogId
      ? r.log_id === state.selectedLogId
      : r.work_date === state.selectedDateIso;
    const label = (r.log_status === 'Flagged')
      ? 'Flagged'
      : (r.log_status === 'Open'
        ? 'Open'
        : `${numOr(r.net_hours, 0).toFixed(2)}h`);
    return `<button type="button" class="quick-item" ${isCurrent ? 'aria-current="date"' : ''} data-jump-date="${esc(r.work_date)}" data-jump-log="${esc(r.log_id)}">
      <span>${esc(rsd.month)} ${esc(rsd.day)} (${esc(rsd.weekday)})</span>
      <span style="display:inline-flex;align-items:center;gap:0.48rem;">
        <span class="tabular" style="font-size:0.82rem;">${esc(label)}</span>
        <span class="cal-dot ${esc(String(r.log_status || 'completed').toLowerCase())}" aria-hidden="true"></span>
      </span>
    </button>`;
  }).join('');

  qEl.querySelectorAll('[data-jump-date]').forEach((btn) => {
    btn.onclick = () => {
      state.selectedDateIso = btn.dataset.jumpDate;
      state.selectedLogId = btn.dataset.jumpLog || '';
      const parts = state.selectedDateIso.split('-').map(Number);
      if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
        state.viewYear = parts[0];
        state.viewMonth = parts[1] - 1;
      }
      renderCalendarAndTray(window.matchMedia('(max-width: 960px)').matches);
    };
  });
}

/* =========================================================================
 * Persistent Dialogs Mounted Outside #app-root (FE-04, FE-10, FE-15)
 * ========================================================================= */
function ensureDialogsMounted() {
  if (state.dialogsMounted) return;
  const host = document.getElementById('dialogs-root');
  if (!host) return;
  state.dialogsMounted = true;

  host.innerHTML = `
    <dialog id="edit-modal" aria-modal="true" aria-labelledby="edit-title">
      <form id="edit-form" class="modal-form" novalidate>
        <div class="modal-head">
          <h2 id="edit-title">Edit shift entry</h2>
          <button type="button" class="btn-vellum btn-vellum-sm" data-close="edit-modal">Close</button>
        </div>
        <div class="modal-body">
          <input type="hidden" id="e-id" />
          <div class="tray-callout flagged" id="e-flag-info" style="margin-bottom:0.85rem;" hidden></div>
          <div class="form-grid">
            <div>
              <label class="v-label" for="e-date">Work date (PHT)</label>
              <input class="v-input tabular" type="date" id="e-date" name="work_date" required />
            </div>
            <div>
              <label class="v-label" for="e-break">Unpaid break (minutes)</label>
              <input class="v-input tabular" type="number" id="e-break" name="break_mins" min="0" max="240" step="5" inputmode="numeric" required />
            </div>
            <div>
              <label class="v-label" for="e-in">Time in (24-hour PHT)</label>
              <input class="v-input tabular" type="time" id="e-in" name="time_in_pht" required />
            </div>
            <div>
              <label class="v-label" for="e-out">Time out (24-hour PHT)</label>
              <input class="v-input tabular" type="time" id="e-out" name="time_out_pht" required />
            </div>
          </div>
          <label class="checkbox-row" for="e-overnight">
            <input type="checkbox" id="e-overnight" name="ends_next_day" />
            <span>Ends next day (+1d overnight shift)</span>
          </label>
          <div class="edit-preview" id="e-preview" aria-live="polite"></div>
          <div style="margin-bottom:0.85rem;">
            <label class="v-label" for="e-notes">Daily accomplishment note</label>
            <textarea class="v-textarea" id="e-notes" name="task_notes" placeholder="Summarize work completed during this shift…"></textarea>
          </div>
          <div>
            <label class="v-label" for="e-reason">Audit reason (required, min 8 characters)</label>
            <div class="reason-chips" id="e-reason-chips">
              ${EDIT_REASON_CHIPS.map((r) => `<button type="button" class="reason-chip" data-reason-target="e-reason" data-reason-text="${esc(r)}">${esc(r)}</button>`).join('')}
            </div>
            <input class="v-input" type="text" id="e-reason" name="reason" placeholder="Explain why this shift record is being added or corrected" required />
          </div>
          <div class="form-error" id="e-error" role="alert" hidden></div>
        </div>
        <div class="modal-foot modal-foot-split">
          <button type="button" class="btn-vellum btn-vellum-danger" id="e-void-btn" hidden>${ICONS.trash}Void this shift</button>
          <div class="modal-foot-right">
            <button type="button" class="btn-vellum" data-close="edit-modal">Cancel</button>
            <button type="submit" class="btn-bp-primary" id="e-submit">Save correction</button>
          </div>
        </div>
      </form>
    </dialog>

    <dialog id="clockout-modal" aria-modal="true" aria-labelledby="clockout-title">
      <div class="modal-head">
        <h2 id="clockout-title">Confirm clock-out</h2>
        <button type="button" class="btn-vellum btn-vellum-sm" data-close="clockout-modal">Close</button>
      </div>
      <div class="modal-body">
        <p class="modal-info-note">Review your shift totals before saving to your official DTR record.</p>
        <div class="tray-kv" id="co-summary-kv"></div>
        <div style="margin-top:0.85rem;">
          <div style="font-size:0.82rem;font-weight:600;color:var(--vellum-muted);margin-bottom:0.25rem;">Accomplishment note</div>
          <p class="tray-note" id="co-notes-preview"></p>
        </div>
        <div class="tray-callout flagged" id="co-empty-note-warn" style="margin-top:0.8rem;" hidden>
          No accomplishment note entered. You can still clock out now and add notes later via Edit shift.
        </div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn-vellum" data-close="clockout-modal">Back to shift</button>
        <button type="button" class="btn-bp-primary" id="co-confirm-btn">Confirm clock out</button>
      </div>
    </dialog>

    <dialog id="void-modal" aria-modal="true" aria-labelledby="void-title">
      <form id="void-form" class="modal-form" novalidate>
        <div class="modal-head">
          <h2 id="void-title">Void shift record</h2>
          <button type="button" class="btn-vellum btn-vellum-sm" data-close="void-modal">Close</button>
        </div>
        <div class="modal-body">
          <p class="modal-info-note">Voiding excludes this shift from your rendered hours and calendar totals while keeping an immutable audit trail.</p>
          <div class="tray-callout flagged" id="v-summary" style="margin-bottom:0.9rem;"></div>
          <label class="v-label" for="v-reason">Audit reason (required, min 8 characters)</label>
          <div class="reason-chips">
            ${VOID_REASON_CHIPS.map((r) => `<button type="button" class="reason-chip" data-reason-target="v-reason" data-reason-text="${esc(r)}">${esc(r)}</button>`).join('')}
          </div>
          <input class="v-input" type="text" id="v-reason" name="void_reason" placeholder="Why is this shift being voided?" required />
          <div class="form-error" id="v-error" role="alert" hidden></div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn-vellum" data-close="void-modal">Cancel</button>
          <button type="submit" class="btn-vellum btn-vellum-danger" id="v-submit">${ICONS.trash}Void shift</button>
        </div>
      </form>
    </dialog>

    <dialog id="profile-modal" aria-modal="true" aria-labelledby="profile-title">
      <form id="profile-form" class="modal-form" novalidate>
        <div class="modal-head">
          <h2 id="profile-title">Placement settings</h2>
          <button type="button" class="btn-vellum btn-vellum-sm" data-close="profile-modal">Close</button>
        </div>
        <div class="modal-body">
          <fieldset class="form-fieldset">
            <legend class="form-legend">Trainee &amp; school</legend>
            <div class="form-grid">
              <div><label class="v-label" for="p-name">Full name</label><input class="v-input" type="text" id="p-name" name="full_name" autocomplete="name" required /></div>
              <div><label class="v-label" for="p-school">School &amp; program</label><input class="v-input" type="text" id="p-school" name="school_program" placeholder="e.g., BSIT — State University" /></div>
            </div>
          </fieldset>
          <fieldset class="form-fieldset">
            <legend class="form-legend">Host company &amp; supervisor</legend>
            <div class="form-grid">
              <div><label class="v-label" for="p-company">Host company</label><input class="v-input" type="text" id="p-company" name="host_company" autocomplete="organization" /></div>
              <div><label class="v-label" for="p-dept">Department / branch</label><input class="v-input" type="text" id="p-dept" name="department" /></div>
              <div><label class="v-label" for="p-sup">Supervisor name</label><input class="v-input" type="text" id="p-sup" name="supervisor_name" /></div>
              <div><label class="v-label" for="p-supc">Supervisor contact</label><input class="v-input" type="text" id="p-supc" name="supervisor_contact" placeholder="0917… or email" /></div>
            </div>
          </fieldset>
          <fieldset class="form-fieldset">
            <legend class="form-legend">Required hours &amp; schedule</legend>
            <div class="form-grid">
              <div><label class="v-label" for="p-req">Required OJT hours</label><input class="v-input tabular" type="number" id="p-req" name="required_hours" min="1" max="2000" inputmode="numeric" required /></div>
              <div><label class="v-label" for="p-prior">Prior verified hours</label><input class="v-input tabular" type="number" id="p-prior" name="prior_verified_hours" min="0" max="2000" step="0.25" inputmode="decimal" required /></div>
              <div><label class="v-label" for="p-brk">Default break (mins)</label><input class="v-input tabular" type="number" id="p-brk" name="default_break_mins" min="0" max="240" step="5" inputmode="numeric" required /></div>
              <div><label class="v-label" for="p-days">Attendance days / week</label><input class="v-input tabular" type="number" id="p-days" name="weekly_days" min="1" max="7" inputmode="numeric" required /></div>
            </div>
            <div><label class="v-label" for="p-shift">Default shift schedule</label><input class="v-input" type="text" id="p-shift" name="default_shift" placeholder="09:00 - 18:00 PHT" /></div>
          </fieldset>
          <div id="p-sheet-section"></div>
          <div class="form-error" id="p-error" role="alert" hidden></div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn-vellum" data-close="profile-modal">Cancel</button>
          <button type="submit" class="btn-bp-primary" id="p-submit">Save settings</button>
        </div>
      </form>
    </dialog>

    <dialog id="disconnect-modal" aria-modal="true" aria-labelledby="disconnect-title">
      <div class="modal-head">
        <h2 id="disconnect-title">Disconnect Google Sheet?</h2>
        <button type="button" class="btn-vellum btn-vellum-sm" data-close="disconnect-modal">Close</button>
      </div>
      <div class="modal-body">
        <p class="modal-info-note">OJT Tracker will stop syncing new shifts to the linked spreadsheet. Your Google Sheet file stays safely in your Google Drive and will not be deleted.</p>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn-vellum" data-close="disconnect-modal">Keep connected</button>
        <button type="button" class="btn-vellum btn-vellum-danger" id="disconnect-confirm-btn">Disconnect Sheet</button>
      </div>
    </dialog>

    <dialog id="sheet-consent-modal" aria-modal="true" aria-labelledby="sheet-consent-title">
      <div class="modal-head">
        <h2 id="sheet-consent-title">Connect personal Google Sheet</h2>
        <button type="button" class="btn-vellum btn-vellum-sm" data-close="sheet-consent-modal">Close</button>
      </div>
      <div class="modal-body">
        <p class="modal-info-note">In the next Google popup, you will grant narrow Drive file permission (<code>drive.file</code>) so OJT Tracker can create and update one spreadsheet inside your Google Drive.</p>
        <ul class="confirm-list">
          <li>${ICONS.check}<span>OJT Tracker can only access the spreadsheet it creates — not your other Drive files.</span></li>
          <li>${ICONS.check}<span>Sync is a one-way mirror from Cloud Firestore to Sheets. Direct edits inside <code>DTR_Logs</code> are overwritten on sync.</span></li>
          <li>${ICONS.check}<span>You can disconnect anytime from Placement settings without deleting the file.</span></li>
        </ul>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn-vellum" data-close="sheet-consent-modal">Cancel</button>
        <button type="button" class="btn-bp-primary" id="sheet-consent-continue-btn">${ICONS.sheets}Continue to Google</button>
      </div>
    </dialog>

    <dialog id="csv-modal" class="wide" aria-modal="true" aria-labelledby="csv-title">
      <div class="modal-head">
        <h2 id="csv-title">Export CSV</h2>
        <button type="button" class="btn-vellum btn-vellum-sm" data-close="csv-modal">Close</button>
      </div>
      <div class="modal-body">
        <div class="range-pills" role="group" aria-label="Export date range" id="csv-range-pills">
          <button type="button" class="range-pill" data-range="week">This week</button>
          <button type="button" class="range-pill" data-range="month" id="csv-month-pill">Viewed month</button>
          <button type="button" class="range-pill" data-range="all">Full OJT period</button>
        </div>
        <div style="font-size:0.86rem;color:var(--vellum-muted);margin-bottom:0.5rem;" id="csv-meta" aria-live="polite"></div>
        <div class="csv-empty-warn" id="csv-empty-warn" hidden>No shift records exist in this date range. Pick a wider range to export.</div>
        <label class="v-label" for="csv-preview">CSV preview (UTF-8 with Excel BOM, CRLF)</label>
        <textarea class="csv-preview" id="csv-preview" readonly spellcheck="false"></textarea>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn-vellum" id="csv-share-btn" hidden>${ICONS.share}Share</button>
        <button type="button" class="btn-vellum" id="csv-copy-btn">${ICONS.copy}Copy CSV</button>
        <button type="button" class="btn-bp-primary" id="csv-download-btn">${ICONS.download}Download CSV</button>
      </div>
    </dialog>

    <dialog id="print-modal" class="wide" aria-modal="true" aria-labelledby="print-title">
      <div class="modal-head">
        <h2 id="print-title">Printable DTR summary</h2>
        <button type="button" class="btn-vellum btn-vellum-sm" data-close="print-modal">Close</button>
      </div>
      <div class="modal-body">
        <div class="range-pills" role="group" aria-label="Report date range" id="print-range-pills">
          <button type="button" class="range-pill" data-range="week">This week</button>
          <button type="button" class="range-pill" data-range="month" id="print-month-pill">Viewed month</button>
          <button type="button" class="range-pill" data-range="all">Full OJT period</button>
        </div>
        <div id="print-sheet-preview" class="print-preview-frame" tabindex="0" role="region" aria-label="Printable DTR summary preview"></div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn-vellum" id="print-newtab-btn">Open in new tab</button>
        <button type="button" class="btn-bp-primary" id="print-now-btn">${ICONS.printer}Print or save PDF</button>
      </div>
    </dialog>

    <dialog id="audit-modal" class="wide" aria-modal="true" aria-labelledby="audit-title">
      <div class="modal-head">
        <h2 id="audit-title">Full audit log</h2>
        <button type="button" class="btn-vellum btn-vellum-sm" data-close="audit-modal">Close</button>
      </div>
      <div class="modal-body" id="audit-modal-body"></div>
    </dialog>`;

  bindDialogEvents();
}

function getEditFormSnapshot() {
  return JSON.stringify({
    d: document.getElementById('e-date').value,
    b: document.getElementById('e-break').value,
    i: document.getElementById('e-in').value,
    o: document.getElementById('e-out').value,
    ov: document.getElementById('e-overnight').checked,
    n: document.getElementById('e-notes').value,
    r: document.getElementById('e-reason').value
  });
}

function getProfileFormSnapshot() {
  return JSON.stringify({
    n: document.getElementById('p-name').value,
    sc: document.getElementById('p-school').value,
    c: document.getElementById('p-company').value,
    dp: document.getElementById('p-dept').value,
    sp: document.getElementById('p-sup').value,
    spc: document.getElementById('p-supc').value,
    req: document.getElementById('p-req').value,
    pr: document.getElementById('p-prior').value,
    brk: document.getElementById('p-brk').value,
    dy: document.getElementById('p-days').value,
    sh: document.getElementById('p-shift').value
  });
}

function isDialogDirty(dlg) {
  if (!dlg || !dlg.open) return false;
  if (dlg.id === 'edit-modal') return getEditFormSnapshot() !== state.editInitialSnapshot;
  if (dlg.id === 'profile-modal') return getProfileFormSnapshot() !== state.profileInitialSnapshot;
  return false;
}

function requestCloseDialog(dlg) {
  if (!dlg || !dlg.open) return;
  if (isDialogDirty(dlg)) {
    const ok = window.confirm('Discard unsaved changes?');
    if (!ok) return;
  }
  dlg.close();
}

function closeAllDialogs() {
  document.querySelectorAll('#dialogs-root dialog[open]').forEach((d) => d.close());
}

function showModal(id, invoker, focusSelector) {
  ensureDialogsMounted();
  const dlg = document.getElementById(id);
  if (!dlg) return;
  state.lastInvoker = invoker || document.activeElement;
  dlg.showModal();
  if (focusSelector) {
    const target = dlg.querySelector(focusSelector);
    if (target) setTimeout(() => target.focus(), 10);
  }
}

function updateEditLivePreview() {
  const prev = document.getElementById('e-preview');
  if (!prev) return;
  const inVal = document.getElementById('e-in').value;
  const outVal = document.getElementById('e-out').value;
  const brkRaw = document.getElementById('e-break').value.trim();
  const overnight = document.getElementById('e-overnight').checked;
  const inM = parseHhmmToMins(inVal);
  const outM = parseHhmmToMins(outVal);
  const brk = brkRaw === '' ? NaN : Number(brkRaw);

  if (inM === null || outM === null) {
    prev.className = 'edit-preview';
    prev.textContent = 'Enter valid Time in and Time out to preview hours.';
    return;
  }
  let grossMins;
  if (outM <= inM) {
    if (!overnight) {
      prev.className = 'edit-preview is-error';
      prev.textContent = 'Time out is earlier than Time in. Tick "Ends next day (+1d)" for overnight shifts.';
      return;
    }
    grossMins = (1440 - inM) + outM;
    if (grossMins > STALE_SHIFT_HOURS * 60) {
      prev.className = 'edit-preview is-error';
      prev.textContent = `Overnight shift (${(grossMins / 60).toFixed(2)}h) exceeds ${STALE_SHIFT_HOURS}h safe limit.`;
      return;
    }
  } else {
    grossMins = outM - inM;
  }
  if (!Number.isInteger(brk) || brk < 0 || brk > 240) {
    prev.className = 'edit-preview is-error';
    prev.textContent = 'Break must be a whole number from 0 to 240 minutes.';
    return;
  }
  if (brk >= grossMins) {
    prev.className = 'edit-preview is-error';
    prev.textContent = `Break (${brk}m) must be less than gross duration (${grossMins}m).`;
    return;
  }
  const grossHrs = Number((grossMins / 60).toFixed(2));
  const netHrs = Number(Math.max(0, grossHrs - brk / 60).toFixed(2));
  prev.className = 'edit-preview';
  prev.textContent = `Preview: ${grossHrs.toFixed(2)}h gross - ${brk}m break = ${netHrs.toFixed(2)}h net${overnight && outM <= inM ? ' (+1d)' : ''}`;
}

function openEditModal(log, invoker) {
  ensureDialogsMounted();
  state.editOriginalLog = log;
  const errEl = document.getElementById('e-error');
  errEl.hidden = true;
  document.getElementById('e-date').max = getTodayPhtIso(new Date());
  const isFlagged = log.log_status === 'Flagged';
  document.getElementById('edit-title').textContent = isFlagged
    ? `Resolve missed clock-out (${log.log_id})`
    : `Edit shift (${log.log_id})`;
  document.getElementById('e-submit').textContent = isFlagged ? 'Resolve & save shift' : 'Save correction';

  const flagInfo = document.getElementById('e-flag-info');
  if (log.flag_reason) {
    flagInfo.textContent = log.flag_reason;
    flagInfo.hidden = false;
  } else {
    flagInfo.hidden = true;
  }

  const bounds = parseDefaultShiftBounds(state.dashboard.trainee.default_shift);
  document.getElementById('e-id').value = log.log_id;
  document.getElementById('e-date').value = log.work_date;
  document.getElementById('e-in').value = log.time_in_pht || bounds.start;
  document.getElementById('e-out').value = log.time_out_pht || bounds.end;
  document.getElementById('e-break').value = String(numOr(log.break_mins, numOr(state.dashboard.trainee.default_break_mins, 60)));
  document.getElementById('e-notes').value = log.task_notes || '';
  document.getElementById('e-reason').value = '';

  const inM = parseHhmmToMins(log.time_in_pht);
  const outM = parseHhmmToMins(log.time_out_pht);
  document.getElementById('e-overnight').checked = Boolean(inM !== null && outM !== null && outM <= inM);

  const voidBtn = document.getElementById('e-void-btn');
  voidBtn.hidden = log.log_status === 'Voided';

  updateEditLivePreview();
  state.editInitialSnapshot = getEditFormSnapshot();
  showModal('edit-modal', invoker, isFlagged ? '#e-out' : '#e-reason');
}

function openManualModal(dateIso, invoker) {
  ensureDialogsMounted();
  state.editOriginalLog = null;
  const errEl = document.getElementById('e-error');
  errEl.hidden = true;
  const todayIso = getTodayPhtIso(new Date());
  const safeDate = (dateIso && dateIso <= todayIso) ? dateIso : todayIso;
  const bounds = parseDefaultShiftBounds(state.dashboard.trainee.default_shift);

  document.getElementById('e-date').max = todayIso;
  document.getElementById('edit-title').textContent = `Add manual shift (${safeDate})`;
  document.getElementById('e-submit').textContent = 'Add shift';
  document.getElementById('e-flag-info').hidden = true;
  document.getElementById('e-id').value = '';
  document.getElementById('e-date').value = safeDate;
  document.getElementById('e-in').value = bounds.start;
  document.getElementById('e-out').value = bounds.end;
  document.getElementById('e-break').value = String(numOr(state.dashboard.trainee.default_break_mins, 60));
  document.getElementById('e-notes').value = '';
  document.getElementById('e-reason').value = '';
  document.getElementById('e-overnight').checked = false;
  document.getElementById('e-void-btn').hidden = true;

  updateEditLivePreview();
  state.editInitialSnapshot = getEditFormSnapshot();
  showModal('edit-modal', invoker, '#e-in');
}

function openClockOutModal(invoker) {
  ensureDialogsMounted();
  const shift = state.dashboard && state.dashboard.activeShift;
  if (!shift) return;
  const brkEl = document.getElementById('custom-break-input');
  const rawBrk = brkEl ? brkEl.value.trim() : String(state.breakMins);
  if (rawBrk === '' || !Number.isInteger(Number(rawBrk)) || Number(rawBrk) < 0 || Number(rawBrk) > 240) {
    updateShiftInlineErrorUi('Enter a whole-number break deduction between 0 and 240 minutes.');
    if (brkEl) brkEl.focus();
    return;
  }
  const brk = Number(rawBrk);
  const elapsedHrs = Math.max(0, (Date.now() - shift.started_at_ms) / 3600000);
  if (elapsedHrs >= STALE_SHIFT_HOURS) {
    updateShiftInlineErrorUi(`This shift has exceeded ${STALE_SHIFT_HOURS}h. Use Edit / Manual Entry to set the actual clock-out time.`);
    return;
  }
  if (brk > 0 && brk / 60 >= elapsedHrs) {
    updateShiftInlineErrorUi(`Validation blocked: ${brk}m break exceeds elapsed time (${elapsedHrs.toFixed(2)}h). Reduce break minutes.`);
    return;
  }
  updateShiftInlineErrorUi('');
  const notesEl = document.getElementById('bp-notes');
  const notes = notesEl ? notesEl.value.trim() : state.draftNotes.trim();
  state.breakMins = brk;
  state.draftNotes = notesEl ? notesEl.value : state.draftNotes;
  saveActiveDraft(shift.log_id, state.breakMins, state.draftNotes);

  const grossHrs = Number(elapsedHrs.toFixed(2));
  const netHrs = Number(Math.max(0, grossHrs - brk / 60).toFixed(2));

  document.getElementById('co-summary-kv').innerHTML = `
    <div class="tray-kv-item"><div class="tray-k">Time in</div><div class="tray-v">${esc(formatTime12(shift.time_in_pht))} PHT</div></div>
    <div class="tray-kv-item"><div class="tray-k">Gross elapsed</div><div class="tray-v">${grossHrs.toFixed(2)} h</div></div>
    <div class="tray-kv-item"><div class="tray-k">Break deduction</div><div class="tray-v">${brk} mins</div></div>
    <div class="tray-kv-item"><div class="tray-k">Credited net</div><div class="tray-v" style="color:var(--bp-indigo);">${netHrs.toFixed(2)} h</div></div>`;
  document.getElementById('co-notes-preview').textContent = notes || 'No note entered.';
  document.getElementById('co-empty-note-warn').hidden = Boolean(notes);
  showModal('clockout-modal', invoker, '#co-confirm-btn');
}

function openVoidModal(log, invoker) {
  ensureDialogsMounted();
  state.voidTargetLog = log;
  document.getElementById('v-error').hidden = true;
  document.getElementById('v-reason').value = '';
  document.getElementById('v-summary').textContent = `${log.log_id} on ${log.work_date} (${formatTime12(log.time_in_pht)} – ${log.time_out_pht ? formatTime12(log.time_out_pht) : 'Open'})`;
  showModal('void-modal', invoker, '#v-reason');
}

function openProfileModal(invoker) {
  ensureDialogsMounted();
  const t = state.dashboard.trainee;
  document.getElementById('p-error').hidden = true;
  document.getElementById('p-name').value = t.full_name || '';
  document.getElementById('p-school').value = isSentinel(t.school_program) ? '' : t.school_program;
  document.getElementById('p-company').value = isSentinel(t.host_company) ? '' : t.host_company;
  document.getElementById('p-dept').value = t.department || '';
  document.getElementById('p-sup').value = t.supervisor_name || '';
  document.getElementById('p-supc').value = t.supervisor_contact || '';
  document.getElementById('p-req').value = String(numOr(t.required_hours, 486));
  document.getElementById('p-prior').value = String(numOr(t.prior_verified_hours, 0));
  document.getElementById('p-brk').value = String(numOr(t.default_break_mins, 60));
  document.getElementById('p-days').value = String(numOr(t.weekly_days, 5));
  document.getElementById('p-shift').value = t.default_shift || '';

  const sheetSec = document.getElementById('p-sheet-section');
  const verifiedUrl = safeSheetUrl(t.sheet_url);
  if (t.sheet_id && verifiedUrl) {
    sheetSec.innerHTML = `
      <div class="sheet-settings-box">
        <div>
          <div style="font-size:0.88rem;font-weight:600;color:var(--vellum-ink);">Linked Google Sheet</div>
          <a href="${esc(verifiedUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:0.84rem;color:var(--status-done);">Open spreadsheet in Drive<span class="sr-only"> (opens in new tab)</span></a>
        </div>
        <button type="button" class="btn-vellum btn-vellum-danger btn-vellum-sm" id="disconnect-sheet-btn">Disconnect Sheet</button>
      </div>`;
    document.getElementById('disconnect-sheet-btn').onclick = (e) => {
      showModal('disconnect-modal', e.currentTarget, '#disconnect-confirm-btn');
    };
  } else {
    sheetSec.innerHTML = '';
  }

  state.profileInitialSnapshot = getProfileFormSnapshot();
  showModal('profile-modal', invoker, '#p-name');
}

function openAuditModal(invoker) {
  ensureDialogsMounted();
  const list = state.dashboard.auditLog || [];
  document.getElementById('audit-modal-body').innerHTML = list.length
    ? '<ul class="audit-entries">' + list.map((a) => {
        const ts = formatAuditTime(a.timestamp_utc);
        return `<li>
          <strong>${esc(a.action)}</strong> on <span class="tabular">${esc(a.target_log_id)}</span>: ${esc(a.details)}
          <div class="audit-time-row tabular">
            <span>${esc(ts.pht)}</span>
            ${ts.utc ? `<span class="audit-time-utc">UTC ${esc(ts.utc)}</span>` : ''}
          </div>
        </li>`;
      }).join('') + '</ul>'
    : '<p style="color:var(--vellum-muted);margin:0;">No audit events yet.</p>';
  showModal('audit-modal', invoker, '[data-close="audit-modal"]');
}

function refreshCsvModal() {
  const rows = getLogsForRange(state.exportRange);
  const monthPill = document.getElementById('csv-month-pill');
  if (monthPill) monthPill.textContent = getMonthLabel(state.viewYear, state.viewMonth);
  document.getElementById('csv-preview').value = buildCsvString(rows);
  document.getElementById('csv-meta').textContent = `${rows.length} shift ${rows.length === 1 ? 'row' : 'rows'} ready in Asia/Manila (UTC+8) with UTC and audit columns included.`;
  document.getElementById('csv-empty-warn').hidden = rows.length > 0;
  document.getElementById('csv-copy-btn').disabled = rows.length === 0;
  document.getElementById('csv-download-btn').disabled = rows.length === 0;
  const shareBtn = document.getElementById('csv-share-btn');
  const canShare = Boolean(navigator.canShare && typeof File === 'function' && rows.length > 0);
  shareBtn.hidden = !canShare;
  document.querySelectorAll('#csv-range-pills .range-pill').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.range === state.exportRange));
  });
}

function refreshPrintModal() {
  const rows = getLogsForRange(state.exportRange);
  const monthPill = document.getElementById('print-month-pill');
  if (monthPill) monthPill.textContent = getMonthLabel(state.viewYear, state.viewMonth);
  document.getElementById('print-sheet-preview').innerHTML = buildPrintableHtml(rows, getRangeTitle(state.exportRange));
  document.querySelectorAll('#print-range-pills .range-pill').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.range === state.exportRange));
  });
}

function bindDialogEvents() {
  document.querySelectorAll('#dialogs-root dialog').forEach((dlg) => {
    // Backdrop click closes dialog (with dirty guard)
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) requestCloseDialog(dlg);
    });
    // Escape / cancel guard for dirty forms
    dlg.addEventListener('cancel', (e) => {
      if (isDialogDirty(dlg)) {
        e.preventDefault();
        if (window.confirm('Discard unsaved changes?')) dlg.close();
      }
    });
    // Restore focus to invoker when dialog closes
    dlg.addEventListener('close', () => {
      if (state.lastInvoker && typeof state.lastInvoker.focus === 'function' && document.contains(state.lastInvoker)) {
        const inv = state.lastInvoker;
        state.lastInvoker = null;
        inv.focus();
      }
    });
  });

  document.querySelectorAll('#dialogs-root [data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = document.getElementById(btn.dataset.close);
      requestCloseDialog(dlg);
    });
  });

  document.querySelectorAll('#dialogs-root [data-reason-target]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const target = document.getElementById(chip.dataset.reasonTarget);
      if (target) {
        target.value = chip.dataset.reasonText || '';
        target.removeAttribute('aria-invalid');
        target.focus();
      }
    });
  });

  ['e-in', 'e-out', 'e-break', 'e-overnight'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateEditLivePreview);
    if (el) el.addEventListener('change', updateEditLivePreview);
  });

  document.getElementById('e-void-btn').addEventListener('click', () => {
    if (!state.editOriginalLog) return;
    const targetLog = state.editOriginalLog;
    document.getElementById('edit-modal').close();
    openVoidModal(targetLog, document.getElementById('tray-card'));
  });

  document.getElementById('edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('e-error');
    const btn = document.getElementById('e-submit');
    const reasonEl = document.getElementById('e-reason');
    const brkEl = document.getElementById('e-break');
    errEl.hidden = true;

    const brkRaw = brkEl.value.trim();
    if (brkRaw === '' || !Number.isInteger(Number(brkRaw))) {
      brkEl.setAttribute('aria-invalid', 'true');
      errEl.textContent = 'Break deduction must be a whole number between 0 and 240 minutes.';
      errEl.hidden = false;
      brkEl.focus();
      return;
    }
    brkEl.removeAttribute('aria-invalid');

    const reason = reasonEl.value.trim();
    if (reason.length < 8) {
      reasonEl.setAttribute('aria-invalid', 'true');
      errEl.textContent = 'Enter an audit reason with at least 8 characters.';
      errEl.hidden = false;
      reasonEl.focus();
      return;
    }
    reasonEl.removeAttribute('aria-invalid');

    const prevLabel = btn.textContent;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = 'Saving…';

    const payload = {
      log_id: document.getElementById('e-id').value,
      work_date: document.getElementById('e-date').value,
      time_in_pht: document.getElementById('e-in').value,
      time_out_pht: document.getElementById('e-out').value,
      ends_next_day: document.getElementById('e-overnight').checked,
      break_mins: Number(brkRaw),
      task_notes: document.getElementById('e-notes').value,
      reason
    };

    try {
      const res = await OJTBridge.saveShift(payload);
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = prevLabel;
      state.editInitialSnapshot = getEditFormSnapshot();
      document.getElementById('edit-modal').close();
      state.selectedDateIso = payload.work_date;
      const parts = payload.work_date.split('-').map(Number);
      if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
        state.viewYear = parts[0];
        state.viewMonth = parts[1] - 1;
      }
      if (res.sheetSyncWarning) state.sheetWarning = res.sheetSyncWarning;
      applyDashboard(res.dashboard);
      render();
      showToast(res.message || 'Shift saved.', res.sheetSyncWarning ? 'danger' : 'info');
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = prevLabel;
      errEl.textContent = err.message || 'Unable to save shift.';
      errEl.hidden = false;
    }
  });

  document.getElementById('co-confirm-btn').addEventListener('click', async () => {
    const btn = document.getElementById('co-confirm-btn');
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = 'Saving…';
    state.syncing = true;
    updateSyncStatusUi();

    try {
      const res = await OJTBridge.clockOut(state.breakMins, state.draftNotes);
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = 'Confirm clock out';
      state.syncing = false;
      if (state.activeDraftLogId) removeStorage(DRAFT_KEY_PREFIX + state.activeDraftLogId);
      state.draftDirty = false;
      document.getElementById('clockout-modal').close();
      if (res.sheetSyncWarning) state.sheetWarning = res.sheetSyncWarning;
      applyDashboard(res.dashboard);
      render();
      showToast(res.message || 'Shift saved.', res.sheetSyncWarning ? 'danger' : 'info');
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = 'Confirm clock out';
      state.syncing = false;
      updateSyncStatusUi();
      document.getElementById('clockout-modal').close();
      if (/STALE_SHIFT|break|negative|exceeds|duration/i.test(err.message || '')) {
        updateShiftInlineErrorUi((err.message || '').replace(/^STALE_SHIFT:\s*/, ''));
      } else {
        handleAsyncError(err, () => openClockOutModal());
      }
    }
  });

  document.getElementById('void-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const target = state.voidTargetLog;
    const errEl = document.getElementById('v-error');
    const reasonEl = document.getElementById('v-reason');
    const btn = document.getElementById('v-submit');
    errEl.hidden = true;

    const reason = reasonEl.value.trim();
    if (reason.length < 8) {
      reasonEl.setAttribute('aria-invalid', 'true');
      errEl.textContent = 'Enter an audit reason with at least 8 characters.';
      errEl.hidden = false;
      reasonEl.focus();
      return;
    }
    reasonEl.removeAttribute('aria-invalid');
    if (!target) return;

    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = 'Voiding…';
    try {
      const res = await OJTBridge.voidShift(target.log_id, reason);
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.innerHTML = `${ICONS.trash}Void shift`;
      if (state.activeDraftLogId === target.log_id) {
        removeStorage(DRAFT_KEY_PREFIX + target.log_id);
        state.draftDirty = false;
      }
      document.getElementById('void-modal').close();
      if (res.sheetSyncWarning) state.sheetWarning = res.sheetSyncWarning;
      applyDashboard(res.dashboard);
      render();
      showToast(res.message || 'Shift voided.', res.sheetSyncWarning ? 'danger' : 'info');
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.innerHTML = `${ICONS.trash}Void shift`;
      errEl.textContent = err.message || 'Unable to void shift.';
      errEl.hidden = false;
    }
  });

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('p-error');
    const btn = document.getElementById('p-submit');
    errEl.hidden = true;

    const nameEl = document.getElementById('p-name');
    if (!nameEl.value.trim()) {
      nameEl.setAttribute('aria-invalid', 'true');
      errEl.textContent = 'Full name is required.';
      errEl.hidden = false;
      nameEl.focus();
      return;
    }
    nameEl.removeAttribute('aria-invalid');

    const reqRaw = document.getElementById('p-req').value.trim();
    const priorRaw = document.getElementById('p-prior').value.trim();
    const brkRaw = document.getElementById('p-brk').value.trim();
    const daysRaw = document.getElementById('p-days').value.trim();

    if (reqRaw === '' || priorRaw === '' || brkRaw === '' || daysRaw === '') {
      errEl.textContent = 'Complete all numeric schedule and hours fields.';
      errEl.hidden = false;
      return;
    }

    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = 'Saving…';

    const patch = {
      full_name: nameEl.value.trim(),
      school_program: document.getElementById('p-school').value,
      host_company: document.getElementById('p-company').value,
      department: document.getElementById('p-dept').value,
      supervisor_name: document.getElementById('p-sup').value,
      supervisor_contact: document.getElementById('p-supc').value,
      required_hours: Number(reqRaw),
      prior_verified_hours: Number(priorRaw),
      default_break_mins: Number(brkRaw),
      weekly_days: Number(daysRaw),
      default_shift: document.getElementById('p-shift').value
    };

    try {
      const res = await OJTBridge.updateProfile(patch);
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = 'Save settings';
      state.profileInitialSnapshot = getProfileFormSnapshot();
      document.getElementById('profile-modal').close();
      if (res.sheetSyncWarning) state.sheetWarning = res.sheetSyncWarning;
      applyDashboard(res.dashboard);
      render();
      showToast(res.message || 'Placement settings updated.', res.sheetSyncWarning ? 'danger' : 'info');
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = 'Save settings';
      errEl.textContent = err.message || 'Unable to save settings.';
      errEl.hidden = false;
    }
  });

  document.getElementById('disconnect-confirm-btn').addEventListener('click', async () => {
    const btn = document.getElementById('disconnect-confirm-btn');
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = 'Disconnecting…';
    try {
      const res = await OJTBridge.disconnectGoogleSheet();
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = 'Disconnect Sheet';
      state.sheetWarning = '';
      document.getElementById('disconnect-modal').close();
      document.getElementById('profile-modal').close();
      applyDashboard(res.dashboard);
      render();
      showToast(res.message, 'info');
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = 'Disconnect Sheet';
      document.getElementById('disconnect-modal').close();
      const pErr = document.getElementById('p-error');
      pErr.textContent = err.message || 'Unable to disconnect sheet.';
      pErr.hidden = false;
    }
  });

  document.getElementById('sheet-consent-continue-btn').addEventListener('click', async () => {
    document.getElementById('sheet-consent-modal').close();
    if (state.sheetBusy) return;
    state.sheetBusy = true;
    updateSyncStatusUi();
    try {
      const res = await OJTBridge.connectGoogleSheet();
      state.sheetBusy = false;
      state.sheetWarning = '';
      applyDashboard(res.dashboard);
      render();
      showToast(res.message || 'Google Sheet connected.', 'info');
    } catch (err) {
      state.sheetBusy = false;
      updateSyncStatusUi();
      const cleanMsg = (err && err.message ? err.message : 'Unable to connect Google Sheet.').replace(/^[A-Z_]+:\s*/, '');
      state.sheetWarning = cleanMsg;
      showToast(cleanMsg, 'danger');
    }
  });

  document.querySelectorAll('#csv-range-pills .range-pill').forEach((b) => {
    b.addEventListener('click', () => { state.exportRange = b.dataset.range; refreshCsvModal(); });
  });
  document.querySelectorAll('#print-range-pills .range-pill').forEach((b) => {
    b.addEventListener('click', () => { state.exportRange = b.dataset.range; refreshPrintModal(); });
  });

  document.getElementById('csv-copy-btn').addEventListener('click', () => {
    const text = document.getElementById('csv-preview').value;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast('CSV copied to clipboard.', 'info');
        OJTBridge.recordExport('COPY_' + state.exportRange, getLogsForRange(state.exportRange).length).catch(() => {});
      }).catch(() => {
        document.getElementById('csv-preview').select();
        showToast('Press Ctrl+C to copy the selected CSV text.', 'info');
      });
    } else {
      document.getElementById('csv-preview').select();
      showToast('Press Ctrl+C to copy the selected CSV text.', 'info');
    }
  });

  document.getElementById('csv-download-btn').addEventListener('click', () => {
    const rows = getLogsForRange(state.exportRange);
    if (!rows.length) return;
    const csv = '\uFEFF' + buildCsvString(rows);
    const filename = getCsvFilename();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    OJTBridge.recordExport('CSV_' + state.exportRange, rows.length).catch(() => {});
    showToast(`CSV downloaded (${rows.length} rows).`, 'info');
  });

  document.getElementById('csv-share-btn').addEventListener('click', async () => {
    const rows = getLogsForRange(state.exportRange);
    if (!rows.length || !navigator.share || typeof File !== 'function') return;
    try {
      const csv = '\uFEFF' + buildCsvString(rows);
      const file = new File([csv], getCsvFilename(), { type: 'text/csv;charset=utf-8' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: 'OJT Tracker DTR CSV', files: [file] });
        OJTBridge.recordExport('SHARE_' + state.exportRange, rows.length).catch(() => {});
      }
    } catch (_ignore) { /* user cancelled share */ }
  });

  document.getElementById('print-now-btn').addEventListener('click', () => {
    const rows = getLogsForRange(state.exportRange);
    document.getElementById('print-root').innerHTML = buildPrintableHtml(rows, getRangeTitle(state.exportRange));
    OJTBridge.recordExport('PRINT_' + state.exportRange, rows.length).catch(() => {});
    const prevTitle = document.title;
    const safeName = String(state.dashboard.trainee.full_name || 'Trainee').replace(/[^a-zA-Z0-9_-]+/g, '_');
    document.title = `DTR_${safeName}_${getTodayPhtIso(new Date())}`;
    const restoreTitle = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);
    window.print();
    setTimeout(restoreTitle, 1500);
  });

  document.getElementById('print-newtab-btn').addEventListener('click', () => {
    const rows = getLogsForRange(state.exportRange);
    const bodyMarkup = buildPrintableHtml(rows, getRangeTitle(state.exportRange));
    const win = window.open('', '_blank');
    if (!win) {
      showToast('Popup blocked. Use "Print or save PDF".', 'danger');
      return;
    }
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>DTR Summary — ${esc(state.dashboard.trainee.full_name)}</title>
  <link rel="stylesheet" href="${esc(new URL('./styles.css?v=4', window.location.href).href)}" />
</head>
<body style="background:#ffffff;background-image:none;max-width:920px;margin:24px auto;padding:0 18px;">
  ${bodyMarkup}
  <div class="no-print" style="margin-top:24px;text-align:right;">
    <button type="button" id="popup-print-btn" class="btn-bp-primary">Print / Save PDF</button>
  </div>
</body>
</html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
    const popupBtn = win.document.getElementById('popup-print-btn');
    if (popupBtn) popupBtn.addEventListener('click', () => win.print());
    try { win.opener = null; } catch (_ignore) { /* noop */ }
  });
}

/* =========================================================================
 * Main App Events
 * ========================================================================= */
function bindAppEvents() {
  const hintBtn = document.getElementById('hint-profile-btn');
  if (hintBtn) hintBtn.onclick = (e) => openProfileModal(e.currentTarget);

  const sendVerifyBtn = document.getElementById('send-verify-btn');
  if (sendVerifyBtn) {
    sendVerifyBtn.onclick = async () => {
      if (state.verifyBusy) return;
      state.verifyBusy = true;
      sendVerifyBtn.disabled = true;
      sendVerifyBtn.textContent = 'Sending…';
      const res = await OJTBridge.sendVerificationEmail();
      state.verifyBusy = false;
      if (res.ok && res.alreadyVerified) {
        state.authEmailVerified = true;
        render();
        showToast(res.message, 'info');
        return;
      }
      sendVerifyBtn.disabled = false;
      sendVerifyBtn.textContent = 'Send verification email';
      showToast(res.ok ? (res.message || 'Verification email sent.') : (res.error || 'Could not send email.'), res.ok ? 'info' : 'danger');
    };
  }

  const dupBtn = document.getElementById('dup-open-review-btn');
  if (dupBtn) {
    dupBtn.onclick = () => {
      state.filter = 'all';
      const firstOpen = (state.dashboard.openShifts || [])[0];
      if (firstOpen) {
        state.selectedDateIso = firstOpen.work_date;
        const p = firstOpen.work_date.split('-').map(Number);
        state.viewYear = p[0];
        state.viewMonth = p[1] - 1;
      }
      renderCalendarAndTray(true);
    };
  }

  const fixBtn = document.getElementById('bp-fix-flag-btn');
  if (fixBtn) {
    fixBtn.onclick = (e) => {
      const flagged = computeMetrics().flaggedLogs[0];
      if (flagged) openEditModal(flagged, e.currentTarget);
    };
  }

  const bannerResync = document.getElementById('banner-resync-btn');
  if (bannerResync) bannerResync.onclick = runSyncGoogleSheet;
  const bannerDismissSheet = document.getElementById('banner-dismiss-sheet-btn');
  if (bannerDismissSheet) {
    bannerDismissSheet.onclick = () => {
      state.sheetWarning = '';
      render();
    };
  }

  const iosDismiss = document.getElementById('ios-tip-dismiss-btn');
  if (iosDismiss) {
    iosDismiss.onclick = () => {
      state.iosTipDismissed = true;
      writeStorage(IOS_TIP_DISMISSED_KEY, '1');
      iosDismiss.closest('.ios-tip-banner').remove();
    };
  }

  document.getElementById('open-profile-btn').onclick = (e) => openProfileModal(e.currentTarget);
  document.getElementById('open-audit-btn').onclick = (e) => openAuditModal(e.currentTarget);
  const footerAudit = document.getElementById('footer-audit-btn');
  if (footerAudit) footerAudit.onclick = (e) => openAuditModal(e.currentTarget);

  const installBtn = document.getElementById('install-app-btn');
  if (installBtn) installBtn.onclick = handleInstallApp;

  document.getElementById('sign-out-btn').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    try {
      const res = await OJTBridge.logout();
      resetSessionState();
      if (res && res.requiresReload) {
        window.location.reload();
        return;
      }
      state.mode = 'auth';
      render();
    } catch (err) {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      showToast(err.message || 'Unable to sign out.', 'danger');
    }
  };

  document.getElementById('bp-clock-btn').onclick = function onClockClick(e) {
    if (state.syncing) return;
    if (state.dashboard.activeShift) {
      openClockOutModal(e.currentTarget);
      return;
    }
    doClockIn();
  };

  document.getElementById('bp-manual-btn').onclick = (e) => {
    openManualModal(state.selectedDateIso || getTodayPhtIso(new Date()), e.currentTarget);
  };

  const voidActiveBtn = document.getElementById('bp-void-active-btn');
  if (voidActiveBtn) {
    voidActiveBtn.onclick = (e) => {
      if (state.dashboard.activeShift) openVoidModal(state.dashboard.activeShift, e.currentTarget);
    };
  }

  document.querySelectorAll('.break-choice').forEach((btn) => {
    btn.onclick = () => {
      state.breakMins = Number(btn.dataset.break);
      updateShiftInlineErrorUi('');
      const custom = document.getElementById('custom-break-input');
      if (custom) custom.value = String(state.breakMins);
      document.querySelectorAll('.break-choice').forEach((b) => {
        b.setAttribute('aria-pressed', String(Number(b.dataset.break) === state.breakMins));
      });
      if (state.activeDraftLogId) saveActiveDraft(state.activeDraftLogId, state.breakMins, state.draftNotes);
      updateShiftEstimateUi();
    };
  });

  const customBreak = document.getElementById('custom-break-input');
  if (customBreak) {
    customBreak.oninput = () => {
      const raw = customBreak.value.trim();
      updateShiftInlineErrorUi('');
      if (raw !== '' && Number.isFinite(Number(raw))) {
        state.breakMins = Number(raw);
        if (state.activeDraftLogId) saveActiveDraft(state.activeDraftLogId, state.breakMins, state.draftNotes);
      }
      document.querySelectorAll('.break-choice').forEach((b) => {
        b.setAttribute('aria-pressed', String(raw !== '' && Number(b.dataset.break) === Number(raw)));
      });
      updateShiftEstimateUi();
    };
  }

  const notesArea = document.getElementById('bp-notes');
  if (notesArea) {
    notesArea.oninput = () => {
      state.draftNotes = notesArea.value;
      const orig = (state.dashboard.activeShift && state.dashboard.activeShift.task_notes) || '';
      state.draftDirty = state.draftNotes !== orig;
      if (state.activeDraftLogId) saveActiveDraft(state.activeDraftLogId, state.breakMins, state.draftNotes);
    };
  }

  const filterTabs = Array.from(document.querySelectorAll('.filter-tab'));
  filterTabs.forEach((btn, idx) => {
    btn.onclick = () => {
      state.filter = btn.dataset.filter;
      updateFilterTabsUi();
    };
    btn.onkeydown = (e) => {
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % filterTabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + filterTabs.length) % filterTabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = filterTabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        state.filter = filterTabs[nextIdx].dataset.filter;
        updateFilterTabsUi();
        filterTabs[nextIdx].focus();
      }
    };
  });

  const connectSheetBtn = document.getElementById('connect-sheet-btn');
  if (connectSheetBtn) {
    connectSheetBtn.onclick = (e) => {
      showModal('sheet-consent-modal', e.currentTarget, '#sheet-consent-continue-btn');
    };
  }

  const syncSheetBtn = document.getElementById('sync-sheet-btn');
  if (syncSheetBtn) syncSheetBtn.onclick = runSyncGoogleSheet;

  document.getElementById('open-csv-btn').onclick = (e) => {
    ensureDialogsMounted();
    refreshCsvModal();
    showModal('csv-modal', e.currentTarget, '#csv-download-btn');
  };
  document.getElementById('open-print-btn').onclick = (e) => {
    ensureDialogsMounted();
    refreshPrintModal();
    showModal('print-modal', e.currentTarget, '#print-now-btn');
  };
}

async function doClockIn() {
  state.syncing = true;
  state.networkError = '';
  updateShiftInlineErrorUi('');
  updateSyncStatusUi();
  showNetworkBannerUi();
  try {
    const res = await OJTBridge.clockIn();
    state.syncing = false;
    if (res.sheetSyncWarning) state.sheetWarning = res.sheetSyncWarning;
    applyDashboard(res.dashboard);
    render();
    showToast(res.message || 'Clocked in.', res.sheetSyncWarning ? 'danger' : 'info');
  } catch (err) {
    handleAsyncError(err, doClockIn);
  }
}

async function runSyncGoogleSheet() {
  if (state.sheetBusy) return;
  state.sheetBusy = true;
  updateSyncStatusUi();
  try {
    const res = await OJTBridge.syncGoogleSheet(true);
    state.sheetBusy = false;
    state.sheetWarning = '';
    applyDashboard(res.dashboard);
    render();
    showToast(res.message || 'Google Sheet synced.', 'info');
  } catch (err) {
    state.sheetBusy = false;
    updateSyncStatusUi();
    const cleanMsg = (err && err.message ? err.message : 'Unable to sync Google Sheet.').replace(/^[A-Z_]+:\s*/, '');
    state.sheetWarning = cleanMsg;
    showToast(cleanMsg, 'danger');
  }
}

function runPendingShortcutAction() {
  const act = state.pendingAction;
  if (!act || state.mode !== 'app' || !state.dashboard) return;
  state.pendingAction = '';
  clearPendingActionFromUrl();
  if (act === 'manual') {
    openManualModal(state.selectedDateIso || getTodayPhtIso(new Date()));
  } else if (act === 'clock') {
    const btn = document.getElementById('bp-clock-btn');
    if (state.dashboard.activeShift) openClockOutModal(btn);
    else if (btn) { btn.scrollIntoView({ behavior: 'smooth', block: 'center' }); btn.focus(); }
  }
}

/* =========================================================================
 * Live Clock (Paused When Hidden) (FE-21)
 * ========================================================================= */
function updateClockTick() {
  if (document.hidden || state.mode !== 'app') return;
  const now = new Date();
  const cEl = document.getElementById('bp-pht-clock');
  const dEl = document.getElementById('bp-pht-date');
  const eEl = document.getElementById('bp-elapsed');
  if (cEl) cEl.textContent = `${formatPhtClock(now)} PHT`;
  if (dEl) dEl.textContent = `${formatPhtDateLong(now)} (UTC ${now.toISOString().slice(11, 19)}Z)`;
  if (eEl && state.dashboard && state.dashboard.activeShift) {
    eEl.textContent = formatElapsed(now.getTime() - state.dashboard.activeShift.started_at_ms);
    updateShiftEstimateUi();
  }
}

function startClockLoop() {
  clearInterval(state.clockInterval);
  state.clockInterval = setInterval(() => {
    if (!document.hidden && state.mode === 'app') updateClockTick();
  }, 1000);
}

/* =========================================================================
 * PWA Registration & SW Update Prompt (FE-04, FE-21)
 * ========================================================================= */
async function handleInstallApp() {
  if (!state.installPrompt) return;
  try {
    state.installPrompt.prompt();
    const choice = await state.installPrompt.userChoice;
    state.installPrompt = null;
    if (choice && choice.outcome === 'accepted') {
      state.isStandalone = true;
      showToast('OJT Tracker installed.', 'info');
    }
    updateInstallButtonUi();
  } catch (_ignore) {
    state.installPrompt = null;
    updateInstallButtonUi();
  }
}

function showSwUpdateBar(worker) {
  state.waitingSwWorker = worker;
  const bar = document.getElementById('sw-update-bar');
  if (bar) bar.hidden = false;
}

function registerPwa() {
  const swReloadBtn = document.getElementById('sw-reload-btn');
  const swDismissBtn = document.getElementById('sw-dismiss-btn');
  if (swReloadBtn) {
    swReloadBtn.onclick = () => {
      if (state.waitingSwWorker) {
        state.waitingSwWorker.postMessage({ type: 'SKIP_WAITING' });
      } else {
        window.location.reload();
      }
    };
  }
  if (swDismissBtn) {
    swDismissBtn.onclick = () => {
      const bar = document.getElementById('sw-update-bar');
      if (bar) bar.hidden = true;
    };
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.installPrompt = e;
    updateInstallButtonUi();
  });

  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    state.isStandalone = true;
    updateInstallButtonUi();
    showToast('OJT Tracker installed.', 'info');
  });

  window.addEventListener('online', () => {
    state.isOffline = false;
    updateSyncStatusUi();
    showToast('Back online.', 'info');
  });

  window.addEventListener('offline', () => {
    state.isOffline = true;
    updateSyncStatusUi();
    showToast('Offline — showing cached data.', 'info');
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.mode === 'app') updateClockTick();
  });

  window.addEventListener('beforeunload', (e) => {
    const editDlg = document.getElementById('edit-modal');
    const profDlg = document.getElementById('profile-modal');
    if (state.draftDirty || isDialogDirty(editDlg) || isDialogDirty(profDlg)) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  if ('serviceWorker' in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).then((reg) => {
        if (reg.waiting) showSwUpdateBar(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              showSwUpdateBar(nw);
            }
          });
        });
      }).catch(() => {
        // Non-blocking if SW registration fails
      });
    });
  }
}

/* =========================================================================
 * Boot (CSP-Safe Font Promotion + Auth Race Guard) (FE-06, FE-21)
 * ========================================================================= */
function enableWebFonts() {
  const link = document.getElementById('google-fonts-css');
  if (link) link.media = 'all';
}

function boot() {
  enableWebFonts();
  ensureDialogsMounted();

  const closeToastBtn = document.getElementById('bp-toast-close');
  if (closeToastBtn) closeToastBtn.addEventListener('click', hideToast);

  registerPwa();
  startClockLoop();

  let initialHandled = false;
  OJTBridge.onAuthReady(async (user) => {
    if (state.authActionInFlight) return;
    if (!user) {
      initialHandled = true;
      resetSessionState();
      state.mode = 'auth';
      render();
      return;
    }
    state.authEmailVerified = Boolean(user.emailVerified);
    state.authIsPasswordUser = (user.providerData || []).some((p) => p.providerId === 'password');
    if (initialHandled && state.mode === 'app') return;
    initialHandled = true;

    try {
      const dash = await OJTBridge.getDashboard();
      applyDashboard(dash);
      state.mode = 'app';
      render();
      runPendingShortcutAction();
    } catch (err) {
      if (state.isOffline && state.dashboard) {
        state.networkError = err.message || 'Offline — showing cached data.';
        showNetworkBannerUi();
        updateSyncStatusUi();
        return;
      }
      state.mode = 'auth';
      state.authError = err.message || 'Unable to load your profile.';
      render();
    }
  });
}

document.addEventListener('DOMContentLoaded', boot);
