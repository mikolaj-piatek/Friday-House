// Registers the service worker (needed for installing the PWA and offline mode).
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
    // Without HTTPS (or on localhost exceptions) registration may fail; the app still works online.
  });
}
