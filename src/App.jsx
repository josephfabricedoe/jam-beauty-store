import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useAuth } from './hooks/useAuth';
import CustomerCatalog from './components/public/CustomerCatalog';

// Lazy-load Staff Portal & Login so public website visitors download a tiny, fast bundle
const LoginPage = lazy(() => import('./pages/LoginPage'));
const Shell = lazy(() => import('./components/layout/Shell'));

function PortalFallback() {
  return (
    <div className="min-h-screen bg-[#faf8f5] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 rounded-full border-4 border-[#efaa9b]/30 border-t-[#df9487] animate-spin" />
        <p className="text-stone-500 text-xs font-medium">Opening JAM Beauty...</p>
      </div>
    </div>
  );
}

function getInitialView() {
  const host = window.location.hostname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const path = window.location.pathname.toLowerCase();

  // Explicit hash or path commands (bookmark jambeautystore.com/staff or /admin)
  if (hash === '#catalog' || path.startsWith('/catalog')) return 'catalog';
  if (
    hash === '#staff' ||
    hash === '#admin' ||
    hash === '#pos' ||
    path.startsWith('/staff') ||
    path.startsWith('/admin') ||
    path.startsWith('/login') ||
    path.startsWith('/app')
  ) {
    return 'staff';
  }

  // Subdomain check: app.jambeautystore.com or pos.jambeautystore.com opens Staff portal
  if (host.startsWith('app.') || host.startsWith('pos.') || host.startsWith('admin.')) {
    return 'staff';
  }

  // Main domain (jambeautystore.com, www.jambeautystore.com, localhost) defaults to Customer Catalog!
  return 'catalog';
}

export default function App() {
  const { currentUser, loading } = useAuth();
  const [view, setView] = useState(getInitialView);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#catalog') setView('catalog');
      else if (hash === '#staff' || hash === '#login' || hash === '#app') setView('staff');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Public Customer Catalog View (Default for jambeautystore.com)
  // Renders IMMEDIATELY without waiting for Firebase Auth state!
  if (view === 'catalog') {
    return (
      <CustomerCatalog
        onGoToLogin={() => {
          window.location.hash = '#staff';
          setView('staff');
        }}
      />
    );
  }

  if (loading) {
    return <PortalFallback />;
  }

  // Staff & Admin Portal View (Default for app.jambeautystore.com or #staff)
  return (
    <Suspense fallback={<PortalFallback />}>
      {currentUser ? (
        <Shell
          onGoToCatalog={() => {
            window.location.hash = '#catalog';
            setView('catalog');
          }}
        />
      ) : (
        <LoginPage
          onOpenCatalog={() => {
            window.location.hash = '#catalog';
            setView('catalog');
          }}
        />
      )}
    </Suspense>
  );
}
