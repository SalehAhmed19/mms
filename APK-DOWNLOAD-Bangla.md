# Mentorium Android অ্যাপ (APK) ডাউনলোড — ওয়েবসাইটে যোগ

এই ফুল কোডবেজে আগের PWA Install App সেকশনের সঙ্গে আসল Android অ্যাপের
ডাউনলোড বাটন যোগ করা হয়েছে। আগের `mms-full-pwa.zip` আর apply করার দরকার
নেই — এই প্যাকেজটাই সর্বশেষ।

## যা বদলেছে (manifest)

| ফাইল | কাজ |
|---|---|
| `public/Mentorium.apk` | নতুন — আসল Android অ্যাপ (210 KB)। ওয়েবসাইটে `/Mentorium.apk` ঠিকানায় ডাউনলোড হবে |
| `src/pwa/InstallAppSection.tsx` | বদল — হোমপেজের footer-এর উপরে সবুজ “⬇ Android অ্যাপ ডাউনলোড (APK)” বাটন, APK install-এর ধাপ (Android ট্যাব), PWA বাটনের নাম “ব্রাউজার থেকে ইনস্টল করুন” |
| `netlify.toml` | বদল — `/Mentorium.apk`-এর জন্য সঠিক Content-Type ও download header |
| `README.md` | বদল — Android app-এর কথা features-এ যোগ |
| `APK-DOWNLOAD-Bangla.md` | নতুন — এই নির্দেশনা |

বাকি সব ফাইল আগের ফুল কোডবেজের মতোই (Exam Hub, MMS, PWA manifest/service
workerসহ)। কোনো নতুন dependency নেই।

## ব্যবহার

zip-এর ভেতরে `mms/` ফোল্ডার আছে।

```bash
yarn install
yarn build
```

Build সফল হলে commit/push করুন। Netlify deploy শেষ হলে হোমপেজের একদম
নিচে, footer-এর উপরে Install App সেকশনে সবুজ APK ডাউনলোড বাটন দেখা যাবে।
সরাসরি লিংক: https://mentoriumie.netlify.app/Mentorium.apk

নিজের `.env` থাকলে আগের ফোল্ডার থেকে রেখে দিন — zip-এ `.env`,
`node_modules` আর `dist` রাখা হয়নি।

## ⚠️ dist conflict এড়াতে (আগের PR-এ dist/index.html conflict হয়েছিল)

`dist/` `.gitignore`-এ আছে, কিন্তু আগে commit হয়ে থাকলে git সেটা ধরে রাখে।
একবার এই কমান্ড চালিয়ে dist git থেকে বাদ দিন (ফাইল ডিস্কে থাকবে):

```bash
git rm -r --cached dist
git add .gitignore
git status --short
```

`git status --short`-এ অপ্রত্যাশিত deletion দেখলে commit না করে আগে যাচাই করুন।

## APK সম্পর্কে

- মাত্র 210 KB, Android 7.0 বা নতুন ফোনে চলবে। Play Store/কার্ড/খরচ লাগবে না।
- ভেতরে লাইভ সাইট খোলে, তাই ওয়েবসাইট আপডেট হলে অ্যাপও আপডেট পাবে —
  নতুন APK লাগবে না।
- Install-এর সময় “Install unknown apps” allow করতে হতে পারে; Play Protect
  সতর্কবার্তা এলে “Install anyway” বেছে নিতে হবে।
- ভবিষ্যতে নতুন APK বানালে শুধু `public/Mentorium.apk` ফাইলটা বদলে push
  করলেই ওয়েবসাইটের ডাউনলোড আপডেট হয়ে যাবে।
