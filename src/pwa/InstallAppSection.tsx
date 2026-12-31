import { useEffect, useState } from 'react';

// Always-visible "অ্যাপ ইনস্টল করুন" section for the public website.
// Android visitors get the real Mentorium APK (public/Mentorium.apk,
// served at /Mentorium.apk) as the primary download. The PWA install also
// works on Android, iPhone/iPad, Windows and Mac — no Play Store /
// App Store, no card, no extra cost. The PWA install button appears when
// the browser offers it (Chrome/Edge on Android, Windows and Mac);
// otherwise step-by-step instructions for the visitor's platform are shown.
// No dependencies; styling is inline so it cannot clash with site CSS.

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type Platform = 'android' | 'ios' | 'windows' | 'mac';

const PLATFORMS: { id: Platform; label: string }[] = [
  { id: 'android', label: 'Android' },
  { id: 'ios', label: 'iPhone / iPad' },
  { id: 'windows', label: 'Windows' },
  { id: 'mac', label: 'Mac' },
];

const STEPS: Record<Platform, string[]> = {
  android: [
    'উপরে “Android অ্যাপ ডাউনলোড (APK)” বোতামে চাপ দিয়ে অ্যাপটি ডাউনলোড করুন।',
    'ডাউনলোড হওয়া Mentorium.apk ফাইলে চাপ দিন। প্রথমবার “Install unknown apps” allow করতে বললে allow করুন, তারপর Install চাপুন।',
    'Play Protect সতর্কবার্তা এলে “Install anyway” বেছে নিন।',
    'হোম স্ক্রিনে Mentorium আইকন আসবে — সেখান থেকে আসল অ্যাপের মতো খুলবে, ব্রাউজারের address bar থাকবে না।',
  ],
  ios: [
    'Safari ব্রাউজারে এই ওয়েবসাইট খুলুন।',
    'নিচের Share বোতামে চাপ দিন।',
    '“Add to Home Screen” বেছে নিয়ে Add চাপুন।',
    'হোম স্ক্রিনে Mentorium আইকন আসবে — সেখান থেকে অ্যাপের মতো খুলবে।',
  ],
  windows: [
    'Chrome বা Edge ব্রাউজারে এই ওয়েবসাইট খুলুন।',
    'উপরে “অ্যাপ ইনস্টল করুন” বোতাম এলে সেটিতে ক্লিক করুন।',
    'বোতাম না এলে address bar-এর ডানদিকের install আইকনে, অথবা ⋮ মেনু → “Install Mentorium” / Apps → “Install this site as an app”-এ ক্লিক করুন।',
    'Desktop ও Start Menu-তে Mentorium আইকন আসবে — আলাদা উইন্ডোতে অ্যাপের মতো খুলবে।',
  ],
  mac: [
    'Chrome বা Edge ব্রাউজারে এই ওয়েবসাইট খুলুন।',
    'উপরে “অ্যাপ ইনস্টল করুন” বোতাম এলে সেটিতে ক্লিক করুন।',
    'বোতাম না এলে address bar-এর install আইকনে, অথবা ⋮ মেনু → “Install Mentorium”-এ ক্লিক করুন। Safari হলে (macOS Sonoma বা নতুন): File → “Add to Dock”।',
    'Dock ও Launchpad-এ Mentorium আইকন আসবে — আলাদা উইন্ডোতে অ্যাপের মতো খুলবে।',
  ],
};

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  if (/macintosh|mac os x/i.test(ua)) {
    // iPad in desktop mode reports as Mac but has touch points.
    return navigator.maxTouchPoints > 1 ? 'ios' : 'mac';
  }
  return 'windows';
}

export default function InstallAppSection() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [platform, setPlatform] = useState<Platform>('android');

  useEffect(() => {
    setPlatform(detectPlatform());
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone
    ) {
      setInstalled(true);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  return (
    <section
      aria-label="Mentorium অ্যাপ ইনস্টল করুন"
      style={{
        background: '#fff8ee',
        borderTop: '1px solid rgba(17,24,39,0.08)',
        padding: '48px 16px',
        fontFamily: "'Hind Siliguri', system-ui, sans-serif",
      }}
    >
      <div style={{ maxWidth: 760, margin: '0 auto', textAlign: 'center' }}>
        <img
          src="/icons/icon-192.png"
          alt="Mentorium"
          width={72}
          height={72}
          style={{ borderRadius: 18, boxShadow: '0 10px 24px rgba(17,24,39,0.18)' }}
        />
        <h2 style={{ margin: '16px 0 8px', fontSize: 28, fontWeight: 800, color: '#111827' }}>
          Mentorium অ্যাপ ইনস্টল করুন
        </h2>
        <p style={{ margin: '0 auto 20px', maxWidth: 560, fontSize: 16, color: '#4b5563' }}>
          Android ফোনের জন্য আসল Mentorium অ্যাপ (APK) ডাউনলোড করুন। Play Store বা
          App Store ছাড়াই ফোন, Windows ও Mac-এও অ্যাপ হিসেবে ব্যবহার করা যাবে —
          ক্লাস, অনলাইন পরীক্ষা ও ছাত্র পোর্টাল এক আইকনেই। কোনো খরচ নেই।
        </p>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <a
            href="/Mentorium.apk"
            download="Mentorium.apk"
            style={{
              display: 'inline-block',
              background: 'linear-gradient(135deg,#16a34a,#15803d)',
              color: '#fff',
              borderRadius: 999,
              padding: '14px 34px',
              fontWeight: 800,
              fontSize: 17,
              textDecoration: 'none',
              boxShadow: '0 10px 24px rgba(22,163,74,0.35)',
              fontFamily: 'inherit',
            }}
          >
            ⬇ Android অ্যাপ ডাউনলোড (APK)
          </a>

        {installed ? (
          <p
            style={{
              display: 'inline-block',
              background: '#ecfdf5',
              color: '#065f46',
              border: '1px solid #a7f3d0',
              borderRadius: 999,
              padding: '10px 22px',
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            ✓ অ্যাপটি এই ডিভাইসে ইনস্টল করা আছে
          </p>
        ) : deferred ? (
          <button
            type="button"
            onClick={async () => {
              await deferred.prompt();
              const choice = await deferred.userChoice;
              if (choice.outcome === 'accepted') setInstalled(true);
              setDeferred(null);
            }}
            style={{
              background: 'linear-gradient(135deg,#ff6b4a,#ff4d7e)',
              color: '#fff',
              border: 0,
              borderRadius: 999,
              padding: '14px 34px',
              fontWeight: 800,
              fontSize: 17,
              cursor: 'pointer',
              boxShadow: '0 10px 24px rgba(255,107,74,0.35)',
              fontFamily: 'inherit',
            }}
          >
            ব্রাউজার থেকে ইনস্টল করুন
          </button>
        ) : null}
        </div>

        <p style={{ margin: '12px auto 0', maxWidth: 560, fontSize: 13, color: '#6b7280' }}>
          APK মাত্র 210 KB, Android 7.0 বা নতুন ফোনে চলবে। ইনস্টলের সময়
          “Install unknown apps” allow করতে হতে পারে।
        </p>

        <div
          role="tablist"
          aria-label="ডিভাইস বেছে নিন"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            justifyContent: 'center',
            margin: '26px 0 14px',
          }}
        >
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={platform === p.id}
              onClick={() => setPlatform(p.id)}
              style={{
                border: platform === p.id ? '1px solid #ff6b4a' : '1px solid rgba(17,24,39,0.15)',
                background: platform === p.id ? '#ff6b4a' : '#fff',
                color: platform === p.id ? '#fff' : '#374151',
                borderRadius: 999,
                padding: '8px 18px',
                fontWeight: 700,
                fontSize: 14,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <ol
          style={{
            textAlign: 'left',
            maxWidth: 560,
            margin: '0 auto',
            paddingLeft: 22,
            color: '#374151',
            fontSize: 15,
            lineHeight: 1.75,
          }}
        >
          {STEPS[platform].map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}
