import { useEffect, useState } from 'react';

// "অ্যাপ ইনস্টল করুন" button. Shows only when the browser offers install
// (Android Chrome) or on iPhone Safari (manual Add to Home Screen steps).
// Hidden when already running as an installed app. No dependencies.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export default function InstallAppButton() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setInstalled(true);
      return;
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
    if (isIos && isSafari) setShowIosHint(true);

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  if (deferred) {
    return (
      <button
        type="button"
        onClick={async () => {
          await deferred.prompt();
          await deferred.userChoice;
          setDeferred(null);
        }}
        style={{
          background: 'linear-gradient(135deg,#ff6b4a,#ff4d7e)',
          color: '#fff',
          border: 0,
          borderRadius: 999,
          padding: '12px 26px',
          fontWeight: 700,
          fontSize: 16,
          cursor: 'pointer',
          boxShadow: '0 8px 20px rgba(255,107,74,.35)',
        }}
      >
        অ্যাপ ইনস্টল করুন
      </button>
    );
  }

  if (showIosHint) {
    return (
      <p style={{ fontSize: 14, color: '#555' }}>
        অ্যাপ হিসেবে পেতে Safari-র Share বোতাম চেপে “Add to Home Screen” বেছে নিন।
      </p>
    );
  }

  return null;
}
