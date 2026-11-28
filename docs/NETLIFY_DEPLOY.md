# Free Netlify + Google Sheets Deployment Guide (Mentorium MMS)

You can host **Mentorium Management System (MMS)** 100% free on **Netlify** (frontend + Netlify Functions backend) using your **separate institutional Gmail's private Google Sheet & Google Drive** for permanent storage!

---

## ধাপ ১: আপনার ভিন্ন Gmail-এ Google Sheet & Apps Script সেটআপ (ফ্রি)

1. আপনার প্রতিষ্ঠানের **ভিন্ন Gmail অ্যাকাউন্টে** লগইন করে [sheets.new](https://sheets.new) খুলে একটি নতুন প্রাইভেট শিট তৈরি করুন (যেমন: `Mentorium_MMS`)।
2. শিটের মেনু থেকে **Extensions → Apps Script** খুলুন।
3. MMS-এর **Google Sheets Integration** পেজ থেকে **Copy Apps Script Code** বাটনে ক্লিক করে (অথবা `apps-script/src/Code.gs` ফাইল থেকে) পুরো কোড পেস্ট করে **Save (Ctrl+S)** করুন।
4. **Deploy → New deployment → Web app** সিলেক্ট করুন:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - **Deploy** ক্লিক করে পাওয়া **Web App URL** (`https://script.google.com/macros/s/.../exec`) কপি করে রাখুন।

---

## ধাপ ২: Netlify-তে ডিপ্লয় করুন (১০০% ফ্রি)

1. এই প্রজেক্টটি আপনার **GitHub** রিপোজিটরিতে আপলোড করুন।
2. [app.netlify.com](https://app.netlify.com)-এ লগইন করে **Add new site → Import an existing project → GitHub** সিলেক্ট করুন।
3. `netlify.toml` ফাইলটি স্বয়ংক্রিয়ভাবে সব সেটআপ করে দেবে:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`

---

## ধাপ ৩: Netlify Environment Variables সেট করুন (সবচেয়ে জরুরি!)

Netlify ড্যাশবোর্ডে **Site configuration → Environment variables → Add a variable**-এ গিয়ে নিচের ৩টি ভ্যারিয়েবল যোগ করে **Trigger deploy** করুন:

| Variable Name | Value | কেন প্রয়োজন? |
|---|---|---|
| `MMS_APPS_SCRIPT_URL` | `https://script.google.com/macros/s/.../exec` | প্রতিবার সার্ভারলেস কল্ড-স্টার্টে আপনার Google Sheet থেকে ডেটা অটো-লোড ও সেভ করার জন্য |
| `MMS_SESSION_SECRET` | যেকোনো ৩২+ অক্ষরের র‍্যান্ডম পাসফ্রেজ | Netlify Functions-এ লগইন সেশন স্থায়ী রাখার জন্য |
| `MMS_ADMIN_PASSWORD` | আপনার পছন্দের শক্তিশালী Super Admin পাসওয়ার্ড *(ঐচ্ছিক)* | না দিলে প্রথমবার ওয়েবসাইট খুলে UI থেকে নিজের Super Admin অ্যাকাউন্ট তৈরি করতে পারবেন |

*(ঐচ্ছিক নিরাপত্তা: আপনি চাইলে Apps Script-এর **Script Properties**-এ `SYNC_SECRET` এবং Netlify-তে একই মান দিয়ে `MMS_APPS_SCRIPT_SECRET` সেট করতে পারেন।)*

---

## ডিপ্লয়ের পর প্রথম কাজ
- আপনার Netlify সাইট খুলে লগইন করুন।
- **Google Sheets Integration** পেজে গিয়ে **Save & Test Connection** ও **Sync All Data to Sheet** ক্লিক করুন — সাথে সাথে আপনার Google Sheet-এ সব ২৯টি ট্যাব এবং `_MMS_State` রিকভারি স্টোর সেভ হয়ে যাবে!
