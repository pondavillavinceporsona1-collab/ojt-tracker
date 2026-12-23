/**
 * OJT Tracker System — Firebase Auth & Cloud Firestore Bridge (v11 ES Modules)
 *
 * Collections:
 *   users/{uid}
 *   users/{uid}/dtr_logs/{logId}
 *   users/{uid}/audit_log/{auditId}
 *
 * Uses zero browser localStorage for domain data; Firebase Auth persists only
 * the authenticated session token internally.
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
  linkWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile as updateAuthProfile,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  getDocs
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import {
  DRIVE_FILE_SCOPE,
  createOjtSpreadsheet,
  syncDashboardToSpreadsheet
} from './sheets-sync.js?v=3';

const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
const STALE_SHIFT_HOURS = 16;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
} catch (_fallback) {
  db = getFirestore(app);
}
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Short-lived in-memory Drive OAuth token (~55m TTL; never stored in localStorage)
let driveSession = { token: '', uid: '', expiresAtMs: 0 };

function setDriveToken(uid, accessToken) {
  if (!accessToken) return;
  driveSession = {
    token: accessToken,
    uid: uid || '',
    expiresAtMs: Date.now() + 55 * 60 * 1000
  };
}

function clearDriveToken() {
  driveSession = { token: '', uid: '', expiresAtMs: 0 };
}

export function hasActiveSheetToken() {
  const user = auth.currentUser;
  return Boolean(
    user &&
    driveSession.token &&
    driveSession.uid === user.uid &&
    Date.now() < driveSession.expiresAtMs
  );
}

async function authorizeGoogleDrive() {
  const user = requireUser();
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_FILE_SCOPE);
  provider.setCustomParameters({ prompt: 'consent', include_granted_scopes: 'true' });

  const hasGoogleLinked = (user.providerData || []).some((p) => p.providerId === 'google.com');
  let cred;
  try {
    cred = hasGoogleLinked
      ? await reauthenticateWithPopup(user, provider)
      : await linkWithPopup(user, provider);
  } catch (err) {
    const code = (err && err.code) || '';
    if (code === 'auth/credential-already-in-use') {
      throw new Error('This Google account is already linked to another OJT Tracker login. Sign out and use Continue with Google instead.');
    }
    if (code === 'auth/user-mismatch') {
      throw new Error('Select the same Google account you signed in with.');
    }
    throw new Error(mapFirebaseAuthError(err));
  }

  const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
  if (!oauthCred || !oauthCred.accessToken) {
    throw new Error('Google did not return a Drive access token. Please try again and approve file permission.');
  }
  setDriveToken(user.uid, oauthCred.accessToken);
  return oauthCred.accessToken;
}

async function tryAutoSyncSheet(dashboard) {
  if (!dashboard || !dashboard.trainee || !dashboard.trainee.sheet_id) {
    return { synced: false, warning: '' };
  }
  if (!hasActiveSheetToken()) {
    return { synced: false, warning: '' };
  }
  const user = auth.currentUser;
  if (!user) return { synced: false, warning: '' };
  try {
    const syncedAtUtc = await syncDashboardToSpreadsheet(driveSession.token, dashboard.trainee.sheet_id, dashboard);
    await updateDoc(doc(db, 'users', user.uid), {
      sheet_last_sync_utc: syncedAtUtc,
      updated_at_utc: syncedAtUtc
    });
    dashboard.trainee.sheet_last_sync_utc = syncedAtUtc;
    return { synced: true, warning: '' };
  } catch (err) {
    const msg = (err && err.message) ? err.message : 'Unable to sync Google Sheet.';
    if (msg.indexOf('SHEET_TOKEN_EXPIRED:') === 0) {
      clearDriveToken();
    }
    return {
      synced: false,
      warning: msg.replace(/^[A-Z_]+:\s*/, '')
    };
  }
}

export function isFirebaseEnvironment() {
  return Boolean(firebaseConfig && firebaseConfig.projectId);
}

/* =========================================================================
 * Timezone & Validation Helpers
 * ========================================================================= */

function getPhtDateIso(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date || new Date());
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  return `${map.year}-${map.month}-${map.day}`;
}

function getPhtTime24(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(date || new Date());
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  return `${map.hour}:${map.minute}`;
}

function phtToUtcIso(workDate, hhmm) {
  const dp = workDate.split('-').map(Number);
  const tp = hhmm.split(':').map(Number);
  return new Date(Date.UTC(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0) - PHT_OFFSET_MS).toISOString();
}

function parseHhmm(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function clampStr(val, maxLen) {
  return String(val == null ? '' : val).trim().slice(0, maxLen);
}

function makeId(prefix, dateObj) {
  const datePart = getPhtDateIso(dateObj || new Date()).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

function formatTraineeId(uid) {
  const year = getPhtDateIso(new Date()).slice(0, 4);
  return `OJT-${year}-${String(uid || '').slice(0, 4).toUpperCase()}`;
}

function requireUser() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('AUTH_REQUIRED: Please sign in to continue.');
  }
  return user;
}

async function writeAudit(uid, email, action, targetLogId, details) {
  const auditId = makeId('AUD');
  const record = {
    audit_id: auditId,
    timestamp_utc: new Date().toISOString(),
    actor_email: clampStr(email, 200),
    action: action,
    target_log_id: clampStr(targetLogId || 'SYSTEM', 60),
    details: clampStr(details, 600)
  };
  await setDoc(doc(db, 'users', uid, 'audit_log', auditId), record);
  return record;
}

async function ensureTraineeDoc(user, preferredName) {
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    return snap.data();
  }
  const nowIso = new Date().toISOString();
  const displayName = clampStr(
    preferredName || user.displayName || (user.email ? user.email.split('@')[0] : 'OJT Trainee'),
    120
  );
  const profile = {
    trainee_id: formatTraineeId(user.uid),
    email: clampStr(user.email || '', 200),
    full_name: displayName || 'OJT Trainee',
    school_program: 'Update in Placement settings',
    host_company: 'Update in Placement settings',
    department: '',
    supervisor_name: '',
    supervisor_contact: '',
    required_hours: 486,
    prior_verified_hours: 0,
    default_break_mins: 60,
    weekly_days: 5,
    default_shift: '09:00 - 18:00 PHT',
    status: 'Active',
    sheet_id: '',
    sheet_url: '',
    sheet_last_sync_utc: '',
    created_at_utc: nowIso,
    updated_at_utc: nowIso
  };
  await setDoc(userRef, profile);
  await writeAudit(user.uid, profile.email, 'PROFILE_UPDATE', profile.trainee_id, 'Initialized trainee placement profile.');
  return profile;
}

function mapFirebaseAuthError(err) {
  const code = (err && err.code) || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Try again or create an account.';
    case 'auth/email-already-in-use':
      return 'An account already exists for this email. Switch to Sign in.';
    case 'auth/weak-password':
      return 'Use a password with at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Popup blocked by browser. Allow popups for this site and retry.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled yet in Firebase Console.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase Auth.';
    case 'auth/network-request-failed':
      return 'Network error reaching Firebase Auth. Check your connection and retry.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.';
    default:
      return (err && err.message) ? err.message : 'Unable to complete authentication.';
  }
}

/* =========================================================================
 * Auth API
 * ========================================================================= */

export function onAuthReady(callback) {
  let settled = false;
  return onAuthStateChanged(auth, (user) => {
    if (!settled) {
      settled = true;
      callback(user);
    } else {
      callback(user);
    }
  });
}

export async function signInWithGoogle() {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    await ensureTraineeDoc(cred.user);
    const dashboard = await getDashboard();
    return { ok: true, dashboard };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function signInEmailPassword(email, password) {
  try {
    const norm = String(email || '').trim().toLowerCase();
    if (!norm || !password) {
      return { ok: false, error: 'Enter both your email and password.' };
    }
    const cred = await signInWithEmailAndPassword(auth, norm, password);
    await ensureTraineeDoc(cred.user);
    const dashboard = await getDashboard();
    return { ok: true, dashboard };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function signUpEmailPassword(fullName, email, password) {
  try {
    const name = clampStr(fullName, 120);
    const norm = String(email || '').trim().toLowerCase();
    if (name.length < 2) {
      return { ok: false, error: 'Enter your full name to create an account.' };
    }
    if (!norm || !password) {
      return { ok: false, error: 'Enter both your email and a password (6+ characters).' };
    }
    const cred = await createUserWithEmailAndPassword(auth, norm, password);
    try {
      await updateAuthProfile(cred.user, { displayName: name });
    } catch (_ignore) {
      // Non-blocking if displayName update fails
    }
    await ensureTraineeDoc(cred.user, name);
    const dashboard = await getDashboard();
    return { ok: true, dashboard };
  } catch (err) {
    return { ok: false, error: mapFirebaseAuthError(err) };
  }
}

export async function logout() {
  clearDriveToken();
  await signOut(auth);
  return { ok: true };
}

/* =========================================================================
 * Google Drive / Google Sheets 1-Click Setup & Live Sync
 * ========================================================================= */

export async function connectGoogleSheet() {
  const user = requireUser();
  const token = await authorizeGoogleDrive();
  const currentDash = await getDashboard();
  const created = await createOjtSpreadsheet(token, currentDash);

  await updateDoc(doc(db, 'users', user.uid), {
    sheet_id: created.spreadsheetId,
    sheet_url: created.spreadsheetUrl,
    sheet_last_sync_utc: created.syncedAtUtc,
    updated_at_utc: created.syncedAtUtc
  });
  await writeAudit(
    user.uid,
    currentDash.trainee.email,
    'SHEET_CONNECT',
    created.spreadsheetId.slice(0, 60),
    'Created and linked personal Google Sheet in Drive.'
  );

  const dashboard = await getDashboard();
  return {
    ok: true,
    message: 'Google Sheet created in your Drive and synced.',
    sheetUrl: created.spreadsheetUrl,
    dashboard
  };
}

export async function syncGoogleSheet(interactive = true) {
  const user = requireUser();
  const currentDash = await getDashboard();
  const sheetId = currentDash.trainee && currentDash.trainee.sheet_id;
  if (!sheetId) {
    throw new Error('No Google Sheet is connected yet.');
  }

  let token = hasActiveSheetToken() ? driveSession.token : '';
  if (!token) {
    if (!interactive) {
      throw new Error('SHEET_TOKEN_EXPIRED: Click Sync Sheet to re-authorize Drive access.');
    }
    token = await authorizeGoogleDrive();
  }

  let syncedAtUtc;
  try {
    syncedAtUtc = await syncDashboardToSpreadsheet(token, sheetId, currentDash);
  } catch (err) {
    const msg = (err && err.message) || '';
    if (msg.indexOf('SHEET_TOKEN_EXPIRED:') === 0 && interactive) {
      clearDriveToken();
      token = await authorizeGoogleDrive();
      syncedAtUtc = await syncDashboardToSpreadsheet(token, sheetId, currentDash);
    } else {
      throw err;
    }
  }

  await updateDoc(doc(db, 'users', user.uid), {
    sheet_last_sync_utc: syncedAtUtc,
    updated_at_utc: syncedAtUtc
  });
  await writeAudit(
    user.uid,
    currentDash.trainee.email,
    'SHEET_SYNC',
    sheetId.slice(0, 60),
    `Synced ${currentDash.logs.length} shift logs to Google Sheet.`
  );

  return {
    ok: true,
    message: 'Google Sheet synced.',
    dashboard: await getDashboard()
  };
}

export async function disconnectGoogleSheet() {
  const user = requireUser();
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, 'users', user.uid), {
    sheet_id: '',
    sheet_url: '',
    sheet_last_sync_utc: '',
    updated_at_utc: nowIso
  });
  return {
    ok: true,
    message: 'Google Sheet disconnected. Your file stays safely in Google Drive.',
    dashboard: await getDashboard()
  };
}

/* =========================================================================
 * Dashboard & DTR Data Operations
 * ========================================================================= */

export async function getDashboard() {
  const user = requireUser();
  const trainee = await ensureTraineeDoc(user);
  const logsSnap = await getDocs(collection(db, 'users', user.uid, 'dtr_logs'));
  const auditSnap = await getDocs(collection(db, 'users', user.uid, 'audit_log'));

  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  let activeShift = null;
  const logs = [];
  const staleUpdates = [];

  logsSnap.forEach((docSnap) => {
    const r = Object.assign({}, docSnap.data());
    if (r.log_status === 'Open') {
      const startMs = new Date(r.time_in_utc).getTime();
      const elapsedHrs = (nowMs - startMs) / 3600000;
      if (Number.isFinite(elapsedHrs) && elapsedHrs >= STALE_SHIFT_HOURS) {
        const hrsWhole = Math.floor(elapsedHrs);
        const minsRem = Math.floor((elapsedHrs - hrsWhole) * 60);
        const flagReason = clampStr(
          `Exceeded 16h safe threshold without clock-out (${hrsWhole}h ${minsRem}m elapsed). Enter actual end time.`,
          300
        );
        r.log_status = 'Flagged';
        r.flag_reason = flagReason;
        r.updated_at_utc = nowIso;
        staleUpdates.push(
          updateDoc(doc(db, 'users', user.uid, 'dtr_logs', r.log_id), {
            log_status: 'Flagged',
            flag_reason: flagReason,
            updated_at_utc: nowIso
          }).then(() => writeAudit(user.uid, trainee.email, 'FLAG_STALE', r.log_id, flagReason))
        );
        logs.push(r);
      } else {
        activeShift = {
          log_id: r.log_id,
          work_date: r.work_date,
          time_in_pht: r.time_in_pht,
          time_in_utc: r.time_in_utc,
          started_at_ms: startMs,
          break_mins: Number(r.break_mins || trainee.default_break_mins || 60),
          task_notes: r.task_notes || ''
        };
      }
    } else {
      logs.push(r);
    }
  });

  if (staleUpdates.length) {
    await Promise.all(staleUpdates);
  }

  logs.sort((a, b) => {
    if (b.work_date !== a.work_date) return String(b.work_date).localeCompare(String(a.work_date));
    return String(b.time_in_utc).localeCompare(String(a.time_in_utc));
  });

  const auditLog = [];
  auditSnap.forEach((docSnap) => {
    auditLog.push(Object.assign({}, docSnap.data()));
  });
  auditLog.sort((a, b) => String(b.timestamp_utc).localeCompare(String(a.timestamp_utc)));

  return {
    trainee: trainee,
    activeShift: activeShift,
    logs: logs,
    auditLog: auditLog,
    serverNowUtc: nowIso,
    appUrl: window.location.href
  };
}

export async function clockIn() {
  const user = requireUser();
  const trainee = await ensureTraineeDoc(user);

  const logsSnap = await getDocs(collection(db, 'users', user.uid, 'dtr_logs'));
  let existingOpen = null;
  logsSnap.forEach((d) => {
    const data = d.data();
    if (data.log_status === 'Open') existingOpen = data;
  });
  if (existingOpen) {
    throw new Error(`Duplicate clock-in blocked: you already have an open shift (${existingOpen.log_id}).`);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const logId = makeId('LOG', now);
  const workDate = getPhtDateIso(now);
  const timeInPht = getPhtTime24(now);

  const record = {
    log_id: logId,
    work_date: workDate,
    time_in_utc: nowIso,
    time_out_utc: '',
    time_in_pht: timeInPht,
    time_out_pht: '',
    break_mins: Math.min(240, Math.max(0, Math.round(Number(trainee.default_break_mins || 60)))),
    gross_hours: 0,
    net_hours: 0,
    task_notes: '',
    log_status: 'Open',
    flag_reason: '',
    correction_reason: '',
    updated_at_utc: nowIso
  };

  await setDoc(doc(db, 'users', user.uid, 'dtr_logs', logId), record);
  await writeAudit(user.uid, trainee.email, 'CLOCK_IN', logId, `Opened shift at ${timeInPht} PHT (${nowIso}).`);

  const dashboard = await getDashboard();
  const syncRes = await tryAutoSyncSheet(dashboard);
  return {
    ok: true,
    message: `Clocked in (${logId}) at ${timeInPht} PHT.`,
    sheetSyncWarning: syncRes.warning,
    dashboard
  };
}

export async function clockOut(breakMinsInput, taskNotesInput) {
  const user = requireUser();
  const trainee = await ensureTraineeDoc(user);

  const logsSnap = await getDocs(collection(db, 'users', user.uid, 'dtr_logs'));
  let open = null;
  logsSnap.forEach((d) => {
    const data = d.data();
    if (data.log_status === 'Open') open = data;
  });
  if (!open) {
    throw new Error('No active open shift to close.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const elapsedHrs = Math.max(0.02, (now.getTime() - new Date(open.time_in_utc).getTime()) / 3600000);
  const brk = Number(breakMinsInput);
  if (!Number.isFinite(brk) || brk < 0 || brk > 240) {
    throw new Error('Break deduction must be between 0 and 240 minutes.');
  }
  if (brk / 60 >= elapsedHrs) {
    throw new Error(`Validation blocked: ${Math.round(brk)}m break exceeds gross shift (${elapsedHrs.toFixed(2)}h). Reduce break minutes.`);
  }

  const grossHrs = Math.min(48, round2(elapsedHrs));
  const netHrs = Math.max(0, Math.min(48, round2(elapsedHrs - brk / 60)));
  const cleanNotes = clampStr(taskNotesInput || open.task_notes || 'Daily onsite OJT tasks completed.', 2000);

  await updateDoc(doc(db, 'users', user.uid, 'dtr_logs', open.log_id), {
    time_out_pht: getPhtTime24(now),
    time_out_utc: nowIso,
    break_mins: Math.round(brk),
    gross_hours: grossHrs,
    net_hours: netHrs,
    task_notes: cleanNotes,
    log_status: 'Completed',
    flag_reason: '',
    updated_at_utc: nowIso
  });

  await writeAudit(
    user.uid,
    trainee.email,
    'CLOCK_OUT',
    open.log_id,
    `Gross ${grossHrs.toFixed(2)}h minus ${Math.round(brk)}m break = ${netHrs.toFixed(2)}h net.`
  );

  const dashboard = await getDashboard();
  const syncRes = await tryAutoSyncSheet(dashboard);
  return {
    ok: true,
    message: `Shift ${open.log_id} saved (+${netHrs.toFixed(2)} net hrs).`,
    sheetSyncWarning: syncRes.warning,
    dashboard
  };
}

export async function saveShift(payload) {
  const user = requireUser();
  const trainee = await ensureTraineeDoc(user);

  const workDate = String(payload.work_date || '').trim();
  const timeInPht = String(payload.time_in_pht || '').trim();
  const timeOutPht = String(payload.time_out_pht || '').trim();
  const brk = Number(payload.break_mins);
  const taskNotes = clampStr(payload.task_notes, 2000);
  const reason = clampStr(payload.reason, 500);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
    throw new Error('Work date must use YYYY-MM-DD format.');
  }
  const todayIso = getPhtDateIso(new Date());
  if (workDate > todayIso) {
    throw new Error('Future dates cannot be logged. Choose today or an earlier date.');
  }
  const inM = parseHhmm(timeInPht);
  const outM = parseHhmm(timeOutPht);
  if (inM === null || outM === null) {
    throw new Error('Valid 24-hour Time in and Time out are required.');
  }
  if (outM <= inM) {
    throw new Error('Duration rejected: Time out must be later than Time in.');
  }
  const grossMins = outM - inM;
  if (!Number.isFinite(brk) || brk < 0 || brk > 240) {
    throw new Error('Break deduction must be between 0 and 240 minutes.');
  }
  if (brk >= grossMins) {
    throw new Error(`Duration rejected: ${Math.round(brk)}m break must be less than gross shift (${grossMins}m).`);
  }
  if (reason.length < 8) {
    throw new Error('Mandatory audit reason required (at least 8 characters).');
  }

  const timeInUtc = phtToUtcIso(workDate, timeInPht);
  const timeOutUtc = phtToUtcIso(workDate, timeOutPht);
  if (new Date(timeOutUtc).getTime() > Date.now() + 60000) {
    throw new Error('Time out cannot be in the future.');
  }

  const grossHrs = round2(grossMins / 60);
  const netHrs = round2((grossMins - brk) / 60);
  const nowIso = new Date().toISOString();
  const targetId = String(payload.log_id || '').trim();

  if (targetId) {
    const ref = doc(db, 'users', user.uid, 'dtr_logs', targetId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('Shift record not found.');
    }
    const existing = snap.data();
    await updateDoc(ref, {
      work_date: workDate,
      time_in_pht: timeInPht,
      time_out_pht: timeOutPht,
      time_in_utc: timeInUtc,
      time_out_utc: timeOutUtc,
      break_mins: Math.round(brk),
      gross_hours: grossHrs,
      net_hours: netHrs,
      task_notes: taskNotes || existing.task_notes || 'Manual DTR shift entry.',
      log_status: 'Corrected',
      flag_reason: '',
      correction_reason: reason,
      updated_at_utc: nowIso
    });
    await writeAudit(
      user.uid,
      trainee.email,
      'MANUAL_EDIT',
      targetId,
      `${workDate} ${timeInPht}-${timeOutPht} (${netHrs.toFixed(2)}h net) Reason: ${reason}`
    );
    const dashboard = await getDashboard();
    const syncRes = await tryAutoSyncSheet(dashboard);
    return {
      ok: true,
      message: `${targetId} updated (${netHrs.toFixed(2)}h net).`,
      sheetSyncWarning: syncRes.warning,
      dashboard
    };
  }

  const newId = makeId('LOG', new Date(timeInUtc));
  const record = {
    log_id: newId,
    work_date: workDate,
    time_in_utc: timeInUtc,
    time_out_utc: timeOutUtc,
    time_in_pht: timeInPht,
    time_out_pht: timeOutPht,
    break_mins: Math.round(brk),
    gross_hours: grossHrs,
    net_hours: netHrs,
    task_notes: taskNotes || 'Manual DTR shift entry.',
    log_status: 'Corrected',
    flag_reason: '',
    correction_reason: reason,
    updated_at_utc: nowIso
  };
  await setDoc(doc(db, 'users', user.uid, 'dtr_logs', newId), record);
  await writeAudit(
    user.uid,
    trainee.email,
    'MANUAL_EDIT',
    newId,
    `Added manual shift ${workDate} (${netHrs.toFixed(2)}h net) Reason: ${reason}`
  );
  const dashboard = await getDashboard();
  const syncRes = await tryAutoSyncSheet(dashboard);
  return {
    ok: true,
    message: `Added ${newId} (${netHrs.toFixed(2)}h net).`,
    sheetSyncWarning: syncRes.warning,
    dashboard
  };
}

export async function updateProfile(patch) {
  const user = requireUser();
  const current = await ensureTraineeDoc(user);

  const reqHrs = Number(patch.required_hours);
  const defBrk = Number(patch.default_break_mins);
  const wkDays = Number(patch.weekly_days);
  const priorHrs = Number(patch.prior_verified_hours);

  if (!Number.isFinite(reqHrs) || reqHrs < 1 || reqHrs > 2000) {
    throw new Error('Required hours must be between 1 and 2000.');
  }
  if (!Number.isFinite(defBrk) || defBrk < 0 || defBrk > 240) {
    throw new Error('Default break must be between 0 and 240.');
  }
  if (!Number.isFinite(wkDays) || wkDays < 1 || wkDays > 7) {
    throw new Error('Weekly days must be between 1 and 7.');
  }
  if (!Number.isFinite(priorHrs) || priorHrs < 0 || priorHrs > 2000) {
    throw new Error('Prior verified hours must be between 0 and 2000.');
  }

  const nowIso = new Date().toISOString();
  const updated = {
    full_name: clampStr(patch.full_name || current.full_name, 120) || current.full_name,
    school_program: clampStr(patch.school_program, 160),
    host_company: clampStr(patch.host_company, 160),
    department: clampStr(patch.department, 120),
    supervisor_name: clampStr(patch.supervisor_name, 120),
    supervisor_contact: clampStr(patch.supervisor_contact, 160),
    required_hours: round2(reqHrs),
    prior_verified_hours: round2(priorHrs),
    default_break_mins: Math.round(defBrk),
    weekly_days: Math.round(wkDays),
    default_shift: clampStr(patch.default_shift, 80),
    updated_at_utc: nowIso
  };

  await updateDoc(doc(db, 'users', user.uid), updated);
  await writeAudit(
    user.uid,
    current.email,
    'PROFILE_UPDATE',
    current.trainee_id,
    `Updated placement profile (${updated.required_hours}h target, ${updated.weekly_days}d/wk).`
  );

  const dashboard = await getDashboard();
  const syncRes = await tryAutoSyncSheet(dashboard);
  return {
    ok: true,
    message: 'Placement settings saved.',
    sheetSyncWarning: syncRes.warning,
    dashboard
  };
}

export async function recordExport(rangeLabel, rowCount) {
  const user = requireUser();
  const current = await ensureTraineeDoc(user);
  await writeAudit(
    user.uid,
    current.email,
    'EXPORT',
    String(rangeLabel || 'ALL').toUpperCase(),
    `Exported ${Number(rowCount || 0)} shift rows (Asia/Manila).`
  );
  return { ok: true };
}
