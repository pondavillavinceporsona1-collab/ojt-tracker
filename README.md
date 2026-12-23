# OJT Tracker

An installable, offline-capable **On-the-Job Training (OJT) Daily Time Record & Hours Tracker PWA** built with a **Manila Archival Blueprint + Calendar Matrix** interface, **Firebase Auth & Cloud Firestore**, and **1-click personal Google Sheets sync**.

**Live App:** [https://ojt-dtr-tracker-ph.web.app](https://ojt-dtr-tracker-ph.web.app)

## Features

- **Manila Archival Blueprint UI** — Fixed Prussian indigo drafting grid header paired with warm vellum attendance workspace (`Bricolage Grotesque`, `Source Sans 3`, and tabular `Chivo Mono`).
- **Graduation Requirement Scale** — Graduated progress ruler showing rendered hours, remaining balance, estimated completion date (based on attendance days/week), and weekly total.
- **Calendar Matrix Logbook** — Multi-month interactive calendar with day detail tray, quick-jump filter tabs (`All shifts`, `This week`, `Flagged & corrected`), and click-to-add manual entries.
- **Dual-Timezone Precision** — Live `Asia/Manila (UTC+8)` clock with raw UTC ISO-8601 timestamps stored for audit integrity and automatic flagging of stale shifts (>16h open).
- **Firebase Auth & Owner-Only Firestore** — Google Sign-In and Email/Password auth backed by Cloud Firestore (`asia-southeast1`) with strict per-UID [firestore.rules](firestore.rules), schema validation, immutable identity fields, and an append-only `audit_log`.
- **1-Click Google Drive / Google Sheets Sync** — Uses the least-privilege `drive.file` scope to create and sync a formatted 3-tab spreadsheet (`DTR_Logs`, `Profile_Summary` with live `SUMIF`/balance formulas, and `Audit_Log`) inside each user's own Google Drive.
- **Installable Offline-Capable PWA** — Web App Manifest, custom blueprint PNG/SVG icons (including maskable & iOS touch icon), Network-First Service Worker (`sw.js`), multi-tab Firestore IndexedDB offline cache, in-app **Install app** prompt, and offline status indicator.
- **Coordinator-Ready Exports** — Filterable CSV export (with copy fallback) and printable DTR summary sheet with signature lines.
- **Legacy Local / Google Apps Script Bundle** — `src/` and `gas/` contain the optional dual-runtime local mock & Google Apps Script Web App version (build with `python build_gas.py`).

## Project Structure

```text
ojt-tracker-app/
├── public/                 # Production Firebase Hosting PWA
│   ├── index.html          # App shell & PWA metadata
│   ├── styles.css          # Manila Archival Blueprint + Calendar Matrix styles
│   ├── app.js              # UI controller, calendar matrix, modals, PWA install
│   ├── firebase-bridge.js  # Firebase Auth, Firestore (offline cache), Drive sync
│   ├── firebase-config.js  # Public Firebase Web SDK config
│   ├── sheets-sync.js      # Google Sheets REST API v4 sync (drive.file scope)
│   ├── sw.js               # Service Worker (Network-First + CDN SWR)
│   ├── manifest.webmanifest
│   └── icons/              # SVG, 192px, 512px, maskable 512px, 180px iOS icons
├── firestore.rules         # Strict owner-only Firestore Security Rules
├── firestore.indexes.json
├── firebase.json           # Hosting, Auth, Firestore config + cache headers
├── .firebaserc
├── src/                    # Local in-memory mock / GAS frontend
├── gas/                    # Google Apps Script backend
├── build_gas.py            # Builds gas/dist/ from src/ and gas/
└── DEPLOY_GOOGLE_SITES.md  # Guide for optional Apps Script / Google Sites setup
```

## Local Preview

Run a static HTTP server from the `public/` folder (required for ES modules and Service Workers):

```bash
python -m http.server 8770 --directory public
```

Or preview the standalone mock version in the repo root (no Firebase login required):

```bash
python -m http.server 8771
```

## Deploy to Firebase

```bash
npx -y firebase-tools@latest deploy --only hosting,firestore:rules
```

## Security Note

- `public/firebase-config.js` contains only the **public** Firebase Web SDK identifiers (designed to be shipped to browsers).
- All trainee profiles, shift logs, and audit trails are isolated per user via [firestore.rules](firestore.rules).
- Google Sheets sync requests only the `https://www.googleapis.com/auth/drive.file` scope — it can access only the spreadsheet created by OJT Tracker, never other files in Google Drive.

## License

[MIT](LICENSE)
