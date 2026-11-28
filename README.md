# Mentorium Management System (MMS)

**Organization:** Mentorium: Institute of Excellence (`মেন্টোরিয়াম: ইনস্টিটিউট অফ এক্সিলেন্স`)  
**Currency:** Bangladeshi Taka (`BDT` / `৳`) · **Timezone:** `Asia/Dhaka` · **Languages:** English (`Inter`) & Bangla (`Hind Siliguri`)

## Architecture Overview
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, TanStack Table, React Hook Form + Zod, Recharts, i18next, `qrcode`, `jsqr`, `xlsx`.
- **Backend (Controller → Service → Repository):** Express API (`/api/v1/*`) backed by an atomic file-backed local storage adapter (`data/mms-store.json`) for zero-cost local/sandbox persistence, cleanly decoupled so storage can target Google Apps Script / Google Sheets (`apps-script/`) or PostgreSQL without rewriting frontend modules.
- **Google Apps Script Package:** Complete deployable Apps Script backend (`apps-script/src/Code.gs`, `apps-script/appsscript.json`) and step-by-step deployment guide (`docs/APPS_SCRIPT_SETUP.md`) including 28-worksheet schema initialization, `LockService` ID sequencing, and `DriveApp` verified backups.

## Implemented Institutional Business Rules
1. **Permanent Institutional IDs:** Automatic, non-reused `MIE-S001`, `MIE-T001`, `MIE-ST001`.
2. **Monthly Fee & Late Fine Policy:** Payment window **5th–15th inclusive**; late fines start on the **16th** at **৳50/chargeable day**; partial payments do not stop fine accumulation while principal remains unpaid; delay applications mark fines **Provisional** without auto-waiver; exemptions require admin approval (full or partial) storing original fine, exemption, and final fine separately.
3. **66:33:1 Revenue Sharing:** Deterministic reconciliation (**Teacher 66% · Mentorium 33% · Charity 1%**) applied only to eligible collected revenue from designated revenue-sharing cohorts, with separate Charity Fund Ledger, Teacher Settlements, and auditable reversals.
4. **QR Attendance:** Opaque revocable QR tokens (zero PII), manual **ENTRY / EXIT** mode selector (never auto-alternates), Browser Camera API + manual fallback, backend state validation, and decoupled Google Sheets sync queue.
5. **Security & RBAC:** Server-enforced roles (`SUPER_ADMIN`, `ADMIN`, `ATTENDANCE_OPERATOR`), `scrypt` password hashing, in-memory Bearer tokens (never `localStorage`), first-run Super Admin claim flow, rate-limited login, and immutable audit logging.

## Scripts
- `npm run dev` — Start Express + Vite dev server on port 3000.
- `npm run build` — Production Vite bundle.
- `npm run lint` — TypeScript strict check (`tsc --noEmit`).
- `npm test` — Run deterministic institutional business rule unit tests (`tests/business-rules.test.ts`).
