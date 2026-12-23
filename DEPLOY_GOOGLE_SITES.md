# Free Deployment Guide: Google Sheets + Apps Script + Google Sites

This app runs **100% free, 24/7** using Google's managed cloud stack with zero idle spin-downs and no monthly hosting fees.

---

## Step 1: Build the Apps Script Bundle
Whenever you edit files inside `src/` or `gas/`, run:

```powershell
python build_gas.py
```

This generates 5 ready-to-paste files inside `gas/dist/`:
- `Code.gs`
- `appsscript.json`
- `Index.html`
- `Styles.html`
- `AppScript.html`

---

## Step 2: Create the Private Google Sheet & Apps Script Project
1. Create a brand-new **Google Sheet** (e.g., `OJT Tracker Database`).
   - Keep sharing set to **Restricted** (admin only). Trainees never touch the Sheet directly.
2. In the Sheet, click **Extensions → Apps Script**.
3. Open **Project Settings** (gear icon) and check **Show "appsscript.json" manifest file in editor**.
4. Paste each file from `gas/dist/` into the Apps Script editor:
   - Replace `Code.gs` with `gas/dist/Code.gs`.
   - Replace `appsscript.json` with `gas/dist/appsscript.json`.
   - Click **+** next to Files → **HTML** and create `Index` (`Index.html`), `Styles` (`Styles.html`), and `AppScript` (`AppScript.html`).
5. Select **`setupWorkbook`** in the top function dropdown and click **Run** (approve Google's permission prompt once).
   - This creates and formats the 3 tabs: **`Trainees`**, **`DTR_Logs`**, and **`Audit_Log`**.

---

## Step 3: Add Trainees (Multi-User Isolation)
Open the **`Trainees`** tab in your Google Sheet and add one row per trainee:
- `trainee_id`: unique code (e.g., `OJT-2026-001`)
- `email`: trainee's email address (lowercase)
- `access_code`: private sign-in code you assign to that trainee (used for secure login on external `@gmail.com` or `.edu` accounts)
- `required_hours`: distinct target hours per trainee (e.g., `486`, `400`, `600`)
- `prior_verified_hours`: hours already completed before using this app (e.g., `0` or `120.5`)
- `default_break_mins`: default unpaid break (e.g., `60`)
- `weekly_days`: expected onsite days per week (e.g., `5`)
- `status`: **`Active`**

> Every trainee can only see and edit **their own** rows. The backend checks session identity on every read and write and rejects cross-user edits.

---

## Step 4: Deploy as a Web App
1. In Apps Script, click **Deploy → New deployment**.
2. Choose type: **Web app**.
3. Set:
   - **Execute as:** `Me` (your admin account owning the private Sheet)
   - **Who has access:** `Anyone` (allows personal Gmail and external `.edu` school accounts to reach the app's sign-in gate cleanly)
4. Click **Deploy** and copy the **`/exec`** Web App URL.

---

## Step 5: Embed in Google Sites (Free Hosting)
1. Go to [sites.google.com](https://sites.google.com) and create a site (e.g., `OJT Tracker`).
2. Add a **Full page embed** (or **Insert → Embed → By URL**) and paste your Apps Script **`/exec`** URL.
3. **Important Mobile Fallback:** Add a small banner or button right below/above the embed linking directly to the **`/exec`** URL labeled *"Open Fullscreen (Mobile Safari / Blocked Frames)"* so friends on iOS Safari or strict privacy browsers always have guaranteed access.
4. Click **Publish**!

---

## Step 6: Optional Weekly Automated Backups (RA 10173)
1. In Apps Script, open **Triggers** (clock icon) → **Add Trigger**.
2. Choose function: **`createWeeklyBackup`**, event source: **Time-driven**, type: **Week timer**.
3. Snapshots are saved automatically into a private **`OJT_Tracker_Backups`** folder in your Google Drive.

---

## Known Google Sites / Apps Script Quirks (Already Handled)
- **Iframe sandboxing & `localStorage`:** This app uses **zero** browser `localStorage`, `sessionStorage`, or cookies. All state lives in Google Sheets + Apps Script `CacheService`.
- **Iframe printing & CSV downloads:** Both **Copy CSV to clipboard** and **Open DTR in new tab** fallbacks are built into the Export & Print dialogs in case a browser restricts downloads/printing inside Google Sites iframes.
- **External `.edu` / `@gmail.com` sign-in:** Apps Script returns a blank `Session.getActiveUser().getEmail()` for external consumer accounts; the built-in **Access Code Sign-In Gate** handles them securely server-side.
- **Fixed background tiles:** CSS `background-attachment: fixed` works cleanly on desktop Chrome/Edge/Firefox and inside direct `/exec` tabs; note that mobile Safari occasionally scrolls `fixed` backgrounds normally, which degrades gracefully with zero visual breakage.
