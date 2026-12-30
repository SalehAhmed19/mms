// Registers the PWA service worker. Loaded from index.html.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // PWA is an enhancement only — the site must work without it.
    });
  });
}
