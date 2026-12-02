# Mentorium Public Institutional Website (`/`) & MMS Administration Portal (`/mms-administration`)

Mentorium's public institutional website will live directly on the main root URL (`/`) for everyday mobile and desktop visitors—automatically syncing live active courses, public batches, class schedules, and administrator-managed admission offers from MMS without exposing any fee figures or private data. The entire **Mentorium Management System (MMS)** (Admin workspace, Attendance Scanner, and Student Portal) will move cleanly under a dedicated **`/mms-administration`** route namespace.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Updated per your feedback: the public website now owns `/` and the full MMS platform lives under `/mms-administration`. Please review and confirm to begin building.

- **Confirmed Decision 1 — Root Public Website (`/`) & Dedicated MMS Namespace (`/mms-administration`)**:
  - **`/`** serves the public Mentorium website immediately with zero login required—ideal for sharing on Facebook, banners, brochures, and parents' phones.
  - **`/mms-administration`** (and its nested routes like `/mms-administration/students`, `/mms-administration/fees`, `/mms-administration/portal`) hosts the complete MMS login, Admin/Super Admin dashboard, Attendance Operator scanner, and Student Portal.
  - Legacy internal bookmarks (such as `/students`, `/batches`, `/fees`, `/portal`) will seamlessly redirect to their `/mms-administration/...` equivalents so no existing links break, while keeping `/` strictly for the public website.
- **Confirmed Decision 2 — Live MMS Synchronization Scope**: Auto-syncs **Active Courses**, **Public Active Batches & Class Schedules**, **Admin-managed Admission Discounts/Offers & Notice Banner**, and a **Live Admission Inquiry Form** feeding leads straight into MMS. Individual teacher directories and private cohorts remain hidden from the public site.
- **Confirmed Decision 3 — Fee Privacy & Mobile Contact Flow**: Zero fee amounts appear anywhere on `/`. Every course, batch, and contact block replaces pricing with one-tap **Call for Fees** (`tel:`), **WhatsApp Inquiry** (with pre-filled program context), and the **Admission Inquiry Form**.
- **Confirmed Decision 4 — Bilingual Clean Academic Identity**: Full **Bangla / English** language switching with a refined, trustworthy institutional academic design optimized for smartphone visitors and desktop parents.
- **Recommended Default — Portal Access & Helpline Defaults**: A discreet **"Portal Login"** link sits quietly in the public website footer pointing to `/mms-administration` (keeping the top header uncluttered for prospective parents), and editable defaults for helpline phone, WhatsApp, campus address, office hours, and sample admission offers will be pre-loaded inside MMS Website Settings.

---

## 1. Overview & Core Concept

- **What It Does**: Turns the main domain (`/`) into Mentorium's official public institutional website backed directly by live MMS academic data, while isolating internal administration, finance, attendance, and student portal operations neatly under `/mms-administration`.
- **Target Audience / Persona**:
  - **Public Visitors (`/`)**: Parents and school/college students (Class 1–12) opening the main link on their smartphones to check active courses, batch schedules, and admission discounts, and immediately tap to call, message on WhatsApp, or submit an admission inquiry for fee details.
  - **Administrators & Students (`/mms-administration`)**: Super Admin, Admin staff, Attendance Operators, and enrolled Students accessing their secure management dashboard or Student Portal via `/mms-administration`.
- **Key Value**: Gives Mentorium a real, shareable institutional homepage at `/` that stays automatically synchronized with MMS courses and public batches—eliminating double data entry while keeping tuition structures, revenue shares, and private batches completely protected.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Mobile Visitor Discovery & Fee Call Flow (`/`)**:
   - Visitor opens the main site URL (`/`) on their phone (defaults to **বাংলা**, with an instant **বাংলা / EN** toggle).
   - If an active notice or admission discount banner is published in MMS, a compact dismissible announcement bar appears cleanly above the hero.
   - Visitor sees Mentorium's core academic value proposition and taps the primary **Call for Fees** button or browses **Active Courses** and **Public Batches**.
   - Visitor filters batches by class level (`All`, `Class 8`, `Class 10`, `HSC`, etc.) using clean segmented filter tabs, reviews subjects and class timings, and taps **Call for Fees**, **WhatsApp**, or **Inquire About This Batch** (smoothly scrolling to the Admission Inquiry form with that program pre-selected).
   - Visitor submits the short inquiry form (Student Name, Class, Phone Number, Course/Batch Interest, Optional Note) and receives instant confirmation with a reference ID (`INQ-XXXX`).
2. **MMS Administration & Lead Management Flow (`/mms-administration`)**:
   - Staff or Students navigate to `/mms-administration` (directly or via the subtle footer link on `/`), sign in, and work inside the full MMS workspace with every internal route scoped cleanly under `/mms-administration/*`.
   - Under the MMS sidebar, Admins open **Website & Admissions** (`/mms-administration/website-admin`), containing two tabs:
     - **Admission Inquiries**: View every visitor lead in real time, filter by status (`New`, `Contacted`, `Visited`, `Admitted`, `Closed`), tap one-click Call or WhatsApp follow-up, record follow-up notes, or delete spam/test leads.
     - **Website Content & Offers**: Edit Institution Tagline (BN/EN), About Summary, Helpline Phone, WhatsApp Number, Campus Address, Office Hours, Notice Banner, and manage **Admission Discount & Scholarship Offers** (add, edit, toggle active/inactive, delete), plus one-click **"Open Public Website (`/`)"** and **"Copy Website Link"** buttons.

### Visual Identity & Theme

- **Aesthetic Direction**: Refined, authoritative **Institutional Academic Editorial**—trustworthy, structured, and calm rather than crowded poster clutter. Generous whitespace, crisp hairline dividers, and human editorial numbering (`01.`, `02.`, `03.`) for institutional strengths.
- **Color Palette & Mood (60-30-10 Discipline)**:
  - **60% Neutral Canvas**: Soft cool alabaster (`--web-bg: #F8FAFC`) alternating with crisp white (`--web-surface: #FFFFFF`) sections.
  - **30% Structural Surfaces & Typography**: Deep academic navy (`--web-navy: #14233C`) for display headings and contrast framing, cool slate (`#475569`) for prose, subtle hairline borders (`#E2E8F0`).
  - **10% Focused Accent**: Institutional cobalt (`--web-primary: #2B50D8`, hover `#1E3FB3`) concentrated on primary Call/Submit CTAs and active filter states; restrained emerald (`#15803D`) exclusively for WhatsApp buttons; warm amber (`#B45309` on `#FFFBEB`) strictly for active admission discount offers.
- **Typography & Hierarchy**:
  - **Display & English Body**: `Plus Jakarta Sans` (weights 600–700, tight display tracking, `text-wrap: balance`) paired with `Hind Siliguri` for sharp, readable Bangla headings and copy.
  - **Tabular Figures**: `tabular-nums` for phone numbers, schedules, counts, and inquiry reference IDs.
  - **Scale**: Hero headline `clamp(2rem, 3.8vw, 3.25rem)`, section headings `24px–32px`, body `15px–16px` (`line-height: 1.65` in Bangla).
- **Layout, Top Bar & Mobile Governance**:
  - **Top Bar Contract (3 Zones)**: Single-line `Mentorium` wordmark — 4 clean single-line anchor links (`Courses`, `Batches`, `Offers`, `Contact`) — 1 primary CTA button (`Call Now`). The `বাংলা / EN` switcher sits cleanly inside the hero utility strip and mobile menu rather than overcrowding the header.
  - **Zero-Pill Discipline**: Course levels, batch categories, and schedule metadata render as clean unboxed text separated by `·` (no pill-badge sandwiches or thick left accent borders).
  - **15% Mobile Sticky Cap**: On mobile viewports (`< 768px`), the compact header (`56px`) plus a slim bottom action bar (`54px`) providing instant `Call` and `WhatsApp` access stay strictly under 15% of viewport height.
  - **Bespoke Visual Assets**: Two domain-authentic editorial photographs (`16:9` modern academic study hall hero visual and `4:3` focused classroom mentorship scene) with resilient CSS/SVG fallbacks so no broken image frame can ever appear.
- **Interactive Feedback & Motion**: Fast `150–200ms` compositor-only transitions (`transform`, `opacity`), immediate DOM content availability without scroll-reveal gating, loading skeletons, clear empty states, and accessible form validation feedback.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Public Website on `/` and Full MMS Under `/mms-administration`**
  - *Chosen Approach*: Mount the public website directly on `/` (zero auth required), and mount the entire MMS authentication gate, Admin AppShell, Attendance Scanner, and Student Portal under `/mms-administration/*` (with clean redirects from legacy internal paths like `/students` or `/portal` to `/mms-administration/...`).
  - *Why*: Matches real-world institutional expectations—anyone typing or sharing Mentorium's main domain lands immediately on the public coaching website rather than an internal login screen, while keeping administrative operations cleanly separated at `/mms-administration`.
  - *Alternatives Considered*: Keeping MMS at `/` and putting the website on `/website`—passed over because sharing a main domain should showcase the institution publicly, not expose the admin login portal by default.
- **Decision 2 — Strict Server-Side Public Projection (Never Filter Fees on the Frontend)**
  - *Chosen Approach*: Serve `/` from a dedicated unauthenticated endpoint (`GET /api/v1/public/website`) that builds an explicit allowlisted response on the server—physically omitting `monthlyFee`, per-subject fees, currency discounts, revenue splits, `PRIVATE` batches, students, and internal staff contact data.
  - *Why*: Guarantees zero leakage of tuition amounts or private data even in raw network inspection.
- **Decision 3 — MMS-Managed Website Content, Offers & Inquiries**
  - *Chosen Approach*: Store website contact info, bilingual copy, notice banner, admission offers, and submitted inquiries inside the MMS persistent store, managed from `/mms-administration/website-admin`.
  - *Why*: Allows staff to update admission offers, phone numbers, and follow up on leads without touching code or external tools.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                         PUBLIC VISITOR (MOBILE / DESKTOP)                 │
│                                     /                                     │
│  ┌──────────────┐  ┌─────────────────┐  ┌──────────────┐  ┌────────────┐ │
│  │ 3-Zone Header│  │ Hero + Notice & │  │ Courses &    │  │ Admission  │ │
│  │ (Call CTA)   │  │ Offers Showcase │  │ Public Batch │  │ Inquiry    │ │
│  └──────────────┘  └─────────────────┘  │ Explorer     │  │ Lead Form  │ │
│                                         │ (Zero Fees)  │  └─────┬──────┘ │
│  ┌──────────────────────────────────────┴──────────────┘        │        │
│  │ Mobile Sticky Call / WhatsApp Strip + Footer Portal Link     │        │
└──┴──────────────────────────┬───────────────────────────────────┼────────┘
                              │ GET /api/v1/public/website        │ POST /api/v1/public/inquiries
                              ▼                                   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                     EXPRESS API & PUBLIC SANITIZER LAYER                  │
│  ┌───────────────────────────────────┐  ┌──────────────────────────────┐  │
│  │ Public Website Serializer         │  │ Inquiry Validator & Limiter  │  │
│  │ • Active courses only             │  │ • Strict length/phone checks │  │
│  │ • PUBLIC active batches only      │  │ • Honeypot + per-IP rate cap │  │
│  │ • Strips ALL fee/revenue/PII data │  │ • Safe plain-text storage    │  │
│  └─────────────────┬─────────────────┘  └──────────────┬───────────────┘  │
│                    │                                   │                  │
│  ┌─────────────────┴───────────────────────────────────┴───────────────┐  │
│  │                   MMS PERSISTENT REPOSITORY                         │  │
│  │  Courses · Batches · Subjects · WebsiteConfig · AdmissionInquiries  │  │
│  └─────────────────────────────────┬───────────────────────────────────┘  │
└────────────────────────────────────┼──────────────────────────────────────┘
                                     │ Authenticated RBAC APIs
                                     │ GET/PATCH/DELETE /api/v1/inquiries
                                     │ GET/PATCH        /api/v1/system/website
                                     ▼
┌───────────────────────────────────────────────────────────────────────────┐
│               MMS ADMINISTRATION WORKSPACE (/mms-administration/*)        │
│  ┌──────────────────────┐  ┌───────────────────────────────────────────┐  │
│  │ Auth Gate & AppShell │  │ Website & Admissions Hub                  │  │
│  │ • Admin / Super Admin│  │ (/mms-administration/website-admin)       │  │
│  │ • Attendance Scanner │  │ • Admission Inquiries Inbox (Call/WA)     │  │
│  │ • Student Portal     │  │ • Website Profile, Notice & Offers CMS    │  │
│  └──────────────────────┘  └───────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Routing Architecture**:
  - `/` → Public Institutional Website (unauthenticated, zero redirects to login).
  - `/mms-administration` → MMS Auth Gate (when signed out) or Role-Appropriate Workspace (when signed in: Dashboard for Admin/Super Admin, `/mms-administration/attendance/scanner` for Attendance Operator, `/mms-administration/portal` for Student).
  - All internal MMS navigation links, breadcrumbs, quick-action buttons, search jumps, and role redirects are cleanly prefixed with `/mms-administration/...` so navigation never collides with `/`.
  - Unknown public paths outside `/mms-administration` redirect safely to `/`, while known legacy internal paths (`/students`, `/teachers`, `/batches`, `/fees`, `/portal`, etc.) redirect seamlessly to `/mms-administration/...`.
- **Website Configuration (`WebsiteSettings`)**: Persisted alongside MMS settings—stores bilingual tagline and about prose (`BN`/`EN`), `helplinePhone`, `secondaryPhone`, `whatsappNumber`, `email`, `addressEn` / `addressBn`, `officeHoursEn` / `officeHoursBn`, `noticeBanner` (active flag + BN/EN text), and `admissionOffers` (structured discount/scholarship cards with BN/EN title, description, offer label, validity note, and active toggle).
- **Admission Inquiry (`AdmissionInquiry`)**: Stores `inquiryId` (`INQ-0001`), `studentName`, `studentClass`, `phone`, `interestedCourseId` / `interestedCourseName`, `interestedBatchId` / `interestedBatchName`, `message`, `status` (`New` | `Contacted` | `Visited` | `Admitted` | `Closed`), `adminNotes`, `createdAt`, and `updatedAt`.
- **Testing Mode & Reset Compatibility**: Testing mode deep-clones website settings and inquiries with `_Demo` isolation, and demo data reset clears demo leads while preserving institution contact details.

### Interactive Component & State Mapping

- **Public Website (`/`)**:
  - Fetches sanitized `PublicWebsitePayload` via React Query with skeleton loaders and retry error state.
  - **Language Toggle (`বাংলা` / `EN`)**: Switches UI and bilingual MMS content immediately and remembers the visitor's choice.
  - **Courses & Public Batches Explorer**: Class filter tabs derived dynamically from active public batches + search bar; clicking `"Inquire for Fee"` pre-selects that course/batch in the Admission Inquiry form and scrolls smoothly to it.
  - **Tap-to-Call & WhatsApp**: Sanitized `tel:` and `https://wa.me/...` links dynamically generated from the configured helpline/WhatsApp numbers with contextual program text pre-filled for WhatsApp.
  - **Admission Inquiry Form**: Validates required name and phone format, submits to the public lead endpoint with loading state, and displays an inline confirmation card with the generated Inquiry ID (`INQ-XXXX`).
- **MMS Website & Admissions Hub (`/mms-administration/website-admin`)**:
  - **Inquiries Tab**: Status filter tabs, search input, status transition dropdown, follow-up notes modal, 1-click Call/WhatsApp links, and delete confirmation.
  - **Website Content & Offers Tab**: Controlled settings form for helpline, WhatsApp, address, office hours, bilingual copy, notice banner, and Add/Edit/Toggle/Delete modal for Admission Offers, plus quick buttons to open `/` or copy the public URL.

### Security & Data Protection Safeguards

- **Strict Server-Side Fee & Privacy Isolation**: The public website endpoint serializes only an explicit safe allowlist of public academic and contact fields—tuition fees, batch pricing, private cohorts, student PII, and financial ledgers are never included in public API responses.
- **Spam & Input Protection on Public Inquiry Form**: Public admission inquiry submissions enforce strict field length and phone format validation, an invisible spam-trap field, per-IP rate limiting on the server, and safe plain-text rendering to block abuse or script injection.
- **Protected Administrative Namespace & Audit Trail**: All `/mms-administration` data mutations—including updating public website content, toggling admission offers, and viewing or updating visitor inquiries—require authenticated administrative permissions on the server and are logged in the MMS audit trail.
