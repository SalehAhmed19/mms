# MMS Supabase Backend — Deploy ও Cutover গাইড (বাংলা)

> অবস্থা: লোকাল build + test সম্পন্ন, **live deploy হয়নি**। পুরনো Google
> Sheets সিস্টেমই এখনো মূল (authoritative)। Cutover হবে কোচিং বন্ধ থাকার
> সময়ে, Saleh-এর অনুমতিতে।

## কী বদলাবে, কী বদলাবে না
- ওয়েবসাইটের চেহারা, লগইন, পাসওয়ার্ড, ছাত্র ID (MIE-S001…), QR কার্ড,
  NFC কার্ড — সব আগের মতোই।
- ভেতরে ডেটা থাকবে Supabase Postgres-এ (৪৫ টেবিল)। ট্যাপের উত্তর দ্রুত হবে।
- Drag করে সাজালে শুধু ক্রম বদলাবে, **ID কখনো বদলাবে না**।
- প্রতি রাতে Google Sheet-এ অটোমেটিক ব্যাকআপ যাবে + ম্যানুয়াল Sync বাটন।
  Sheet হবে ব্যাকআপ/দেখার জন্য, মূল ডেটা Supabase-এ।
- SMS আগের মতোই Greenweb দিয়ে, বাংলায়, nickname দিয়ে। LCD-তে English nickname।

## ফাইল কোথায় বসবে (repo-তে)
(Integration শেষে চূড়ান্ত তালিকা এখানে বসবে — কোন ফাইল কোন path-এ replace/add হবে।)

## Netlify environment variables (Saleh নিজে বসাবেন)
Netlify → Site → Site configuration → Environment variables:
- `SUPABASE_URL` = https://khgmnatqoiwakyfelriu.supabase.co
- `SUPABASE_SECRET_KEY` = Supabase Settings → API Keys → secret key
  (চ্যাটে পাঠাবেন না; শুধু Netlify-তে বসাবেন)
- `DEVICE_SECRET` = নতুন গোপন শব্দ (ফার্মওয়্যারেও একই বসবে)
- `GREENWEB_TOKEN`, `SMS_NOTIFY=ALL` (আগে থেকেই আছে কিনা যাচাই)
- Sheets ব্যাকআপের জন্য: `APPS_SCRIPT_URL`, `SYNC_SECRET` (আগের মানই)

## Cutover-এর ক্রম (কোচিং বন্ধের সময়)
1. পুরনো সিস্টেমে শেষবার Sync + Backup to Google Drive।
2. Refresh-import: সর্বশেষ backup থেকে Supabase-এ আবার import (upsert,
   নিরাপদ) → সংখ্যা/টাকা মিলিয়ে দেখা।
3. Netlify env বসানো → deploy preview-তে টেস্ট (লগইন, ফি, উপস্থিতি)।
4. Production deploy।
5. ESP32 ফার্মওয়্যারে নতুন URL + DEVICE_SECRET → ট্যাপ টেস্ট
   (ENTRY/EXIT, LCD English নাম, SMS বাংলা নাম, অজানা কার্ড reject,
   ৫ মিনিট tap gap)।
6. QR scan SMS টেস্ট, partial withdrawal টেস্ট, December fee টেস্ট।
7. সব ঠিক হলে পুরনো Apps Script ২ সপ্তাহ read-only রেখে দেওয়া।

## Rollback (সমস্যা হলে)
- Cutover-এর আগে: কিছুই বদলায়নি, পুরনো সিস্টেমই চলছে।
- Cutover-এর পরে: Netlify env/deploy আগের version-এ ফেরত + ফার্মওয়্যার
  পুরনো URL-এ ফেরত; মাঝের ডেটা audit log থেকে মিলিয়ে নেওয়া যাবে।

## চূড়ান্ত ফাইল তালিকা (backend/ = repo root overlay)
- `server/repositories/supabaseClient.ts`, `stateMapping.ts` — নতুন
- `server/repositories/supabaseRepository.ts` → repo-তে
  `server/repositories/mmsRepository.ts` নামে বসবে (তাহলে কোনো import
  path বদলাতে হবে না; mmsService/apiRouter/frontend অপরিবর্তিত)
- `server/device/deviceTap.ts`, `sms.ts` — নতুন (NFC fast path)
- `server/sheetsBackup/*` — নতুন (রাতের ব্যাকআপ + manual Sync)
- `netlify/functions/device-tap.ts` (/api/v1/device/tap + /directory),
  `keep-alive.ts` (প্রতি ৩ দিন), `sheets-backup.ts` (রাত ১১:৩০ ঢাকা)
- `src/lib/reorderHelpers.ts` — replace (ID স্থায়ী, শুধু ক্রম বদলায়)
- `src/lib/obligationSync.ts` — December fee rule (আগের patch থেকে)
- `firmware/` — ESP32-তে শুধু URL + DEVICE_SECRET বদলের নির্দেশনা
- আগের patchগুলো (partial-withdrawal mmsService, nickname-en types/forms)
  আগের মতোই বসবে; এই backend তার উপরেই তৈরি।

## Wiring নোট (deploy-এর সময় developer/Muse করবে)
1. `netlify.toml`-এ `/api/v1/*` force redirect আছে — device-tap function-এর
   path যাতে shadow না হয়, `/api/v1/device/*` redirect ব্যতিক্রম আগে বসাতে হবে
   (অথবা function config path যাচাই করে deploy preview-তে টেস্ট)।
2. apiRouter-এ manual Sync route-এর handler বদলে sheetsBackup-এর
   `createManualSheetsSyncHandler` বসবে (route/shape একই); pull route বন্ধ।
3. `SHEETS_BACKUP_ENABLED=true` শুধু cutover-এর পরেই — তার আগে চালু করলে
   পুরনো সিস্টেমের মূল Sheet overwrite হয়ে যাবে।

## ⚠️ জরুরি সতর্কতা (live সিস্টেম)
nickname-en patch-এর `Code.gs.final.txt`-এ security fix দুটো নেই
(MIN_TAP_GAP আবার 0, unknown-card reject নেই)। ওই ফাইল live Apps Script-এ
deploy করা থাকলে এখন অচেনা কার্ডে নাম-খালি হাজিরা রেকর্ড হতে পারে।
Cutover-এর আগেই live Code.gs-এ fix দুটো ফেরত বসানো দরকার কিনা যাচাই করুন।
নতুন device endpoint-এ secured আচরণই আছে।

## Test ফলাফল (local, 2026-12-12)
- mapping round-trip: 14/14 pass (fixture lossless, installment, nicknameEn,
  reorder-এ শুধু sort_order, dirty-diff)
- device tap simulation: 23/23 pass (ENTRY/EXIT, tap gap, unknown reject,
  MIE-T001 দুই item এক session, SMS fail-এও tap success)
- sheets backup: 21/21 pass (payload, column order, chunk round-trip, retry)
- reorder permanent-ID: pass; fee/settlement: pass
  (December 1500→500, revenue 66/33/1, partial withdrawal 9900−1100=8800)
- আসল ডেটা round-trip: শুধু documented normalisation diff (37টা)
