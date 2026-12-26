'use client';

import React, { useEffect, useState } from 'react';
import { Download, X, Smartphone } from 'lucide-react';

// Global event bus so QRScanner (or any component) can also trigger the native install prompt
let deferredInstallPromptGlobal = null;
const installListeners = new Set();

export const canTriggerPwaInstall = () => Boolean(deferredInstallPromptGlobal);

export const triggerPwaInstall = async () => {
  if (!deferredInstallPromptGlobal) return false;
  try {
    deferredInstallPromptGlobal.prompt();
    const choice = await deferredInstallPromptGlobal.userChoice;
    deferredInstallPromptGlobal = null;
    installListeners.forEach((cb) => cb(false));
    return choice?.outcome === 'accepted';
  } catch {
    return false;
  }
};

export const subscribePwaInstallAvailable = (cb) => {
  installListeners.add(cb);
  cb(Boolean(deferredInstallPromptGlobal));
  return () => installListeners.delete(cb);
};

export default function PwaManager() {
  const [showBanner, setShowBanner] = useState(false);
  const [isIosHint, setIsIosHint] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 1. Register Service Worker for full offline installable app support
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          // Warm-cache key scanner routes once active
          const warm = (worker) => {
            try {
              worker?.postMessage({
                type: 'PRECACHE_ROUTES',
                urls: ['/admin/qr-scanner', '/teacher/attendance'],
              });
            } catch {}
          };
          if (reg.active) warm(reg.active);
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'activated') warm(nw);
            });
          });
        })
        .catch(() => {});
    }

    // Already running as installed standalone app? Don't show install banner.
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator?.standalone === true;
    if (isStandalone) return;

    // Respect recent dismissal (7 days)
    try {
      const dismissedAt = Number(window.localStorage.getItem('pwa_install_dismissed_at') || 0);
      if (dismissedAt && Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000) {
        // Still capture beforeinstallprompt for the QR Scanner's Install button
        const quietCapture = (e) => {
          e.preventDefault();
          deferredInstallPromptGlobal = e;
          installListeners.forEach((cb) => cb(true));
        };
        window.addEventListener('beforeinstallprompt', quietCapture);
        return () => window.removeEventListener('beforeinstallprompt', quietCapture);
      }
    } catch {}

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      deferredInstallPromptGlobal = e;
      installListeners.forEach((cb) => cb(true));
      setShowBanner(true);
    };

    const handleAppInstalled = () => {
      deferredInstallPromptGlobal = null;
      installListeners.forEach((cb) => cb(false));
      setShowBanner(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    // Detect iOS Safari (no beforeinstallprompt; user installs via Share -> Add to Home Screen)
    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|Chrome/.test(ua);
    if (isIos && isSafari && window.location.pathname.includes('qr-scanner')) {
      setIsIosHint(true);
      setShowBanner(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    setShowBanner(false);
    try {
      window.localStorage.setItem('pwa_install_dismissed_at', String(Date.now()));
    } catch {}
  };

  const handleInstallClick = async () => {
    const accepted = await triggerPwaInstall();
    if (accepted) setShowBanner(false);
  };

  if (!showBanner) return null;

  return (
    <div className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-sm z-50 bg-slate-900/95 text-white border border-blue-500/40 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md flex items-center gap-3">
      <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0">
        <Smartphone className="w-5 h-5 text-blue-400" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-black truncate">አፕሊኬሽኑን በስልክዎ ላይ ይጫኑ</p>
        <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
          {isIosHint
            ? 'Share (↑) → «Add to Home Screen» በመንካት ያለ ኢንተርኔት ይጠቀሙ።'
            : 'ያለ ኢንተርኔትም በፍጥነት QR ለመቃኘት Home Screen ላይ ይጫኑት።'}
        </p>
      </div>
      {!isIosHint && (
        <button
          type="button"
          onClick={handleInstallClick}
          className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>ጫን</span>
        </button>
      )}
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Close"
        className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
