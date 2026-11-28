# Google Apps Script & Google Sheets Setup Guide (MMS)

This guide explains how to connect **any separate/dedicated institutional Google account** (completely free) to Mentorium Management System (MMS) for live Google Sheets sync and automated Google Drive backups.

> **Important Security Note**: Keep your institutional Google Sheet **Private** (never publish it publicly). Only your own Apps Script running as the sheet owner accesses it.

## 4-Step Setup (Zero-Cost, Separate Institutional Gmail)

1. **Create a Private Google Sheet (in your institutional Gmail)**
   - Sign in to your dedicated institutional Google account (it does **not** need to match the account logged into AI Studio).
   - Open [sheets.new](https://sheets.new) and name the spreadsheet `Mentorium_MMS`.
   - Keep the spreadsheet sharing set to **Restricted** (private to you).

2. **Paste the Included Apps Script Backend (`Code.gs`)**
   - Inside your new Google Sheet, click **Extensions → Apps Script**.
   - In MMS, open **Google Sheets Sync** and click **Copy Apps Script Code** (or copy `apps-script/src/Code.gs`).
   - Replace the default code in the Apps Script editor with the copied code and press **Ctrl+S / Cmd+S** to save.

3. **Deploy as a Web App**
   - Click **Deploy → New deployment**.
   - Select type: **Web app**.
   - Set **Execute as**: `Me` (your institutional Gmail).
   - Set **Who has access**: `Anyone`.
   - Click **Deploy**, grant the Spreadsheet & Drive permissions to your own script, and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).

4. **Connect Inside MMS**
   - Paste the Web App URL into **MMS → Google Sheets Sync** and click **Save & Test Connection**.
   - MMS automatically initializes all 29 institutional worksheets and verifies your connected Google account email and spreadsheet name.
   - Use **Sync All Data to Sheet** to push all institutional tables and **Backup to Google Drive** to save a timestamped spreadsheet copy inside your private `MMS_Backups` Drive folder.

## Optional Production Secret Hardening

To require a shared secret on every sync request:
1. In Apps Script **Project Settings → Script Properties**, add `SYNC_SECRET` with a strong random string.
2. In your server environment / Secrets panel, set `MMS_APPS_SCRIPT_SECRET` to the exact same value.
