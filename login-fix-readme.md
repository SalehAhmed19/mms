# Login Fix — বসানোর নির্দেশনা

সমস্যা ছিল: ডাটাবেজের সময়ের লেখার ধরন আলাদা হওয়ায় লগইনের সময়
হাজার হাজার রেকর্ড আবার সেভ হতে যাচ্ছিল, সময় শেষ হয়ে লগইন ব্যর্থ হচ্ছিল।
এই fix-এ শুধু বদলানো রেকর্ডই সেভ হবে।

## ধাপ
1. zip-এর ফাইলগুলো প্রজেক্টের একই জায়গায় বসান (replace):
   - server/repositories/supabaseRepository.ts
   - server/repositories/stateMapping.ts
   - netlify/functions/api.ts
2. তারপর টার্মিনালে:
   git checkout supabase-cutover
   cp server/repositories/supabaseRepository.ts server/repositories/mmsRepository.ts
   git add -A
   git commit -m "Fix login timeout: normalised baseline"
   git push
3. Netlify preview তৈরি হলে preview লিংকে লগইন করে দেখুন।
   লাইভ সাইটে (main) এখনই তুলবেন না — preview-তে ঠিক হলে তবেই।
