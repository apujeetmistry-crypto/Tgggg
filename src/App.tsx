import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { PublicCatalog } from './components/PublicCatalog';
import { UnlockFlow } from './components/UnlockFlow';

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');
  const [adminToken, setAdminToken] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    const parsed = new URL(nextPath, window.location.origin);
    setPathname(parsed.pathname);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const unlockMatch = pathname.match(/^\/unlock\/(\d+)\/?$/);
  const isAdmin = pathname.startsWith('/admin');

  return (
    <div className="flex min-h-screen flex-col bg-[#090D16] text-slate-100">
      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090D16]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="font-display whitespace-nowrap shrink-0 text-lg font-bold tracking-tight text-white"
          >
            ভিডিও ভল্ট
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-300 md:flex">
            <button
              type="button"
              onClick={() => navigate('/')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                !isAdmin && !unlockMatch ? 'text-emerald-400' : ''
              }`}
            >
              ভিডিও লাইব্রেরি
            </button>
            <button
              type="button"
              onClick={() => navigate('/unlock/1')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                unlockMatch ? 'text-emerald-400' : ''
              }`}
            >
              ৩-ধাপ আনলক
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                isAdmin ? 'text-emerald-400' : ''
              }`}
            >
              অ্যাডমিন ড্যাশবোর্ড
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigate(isAdmin ? '/' : '/admin')}
              className="min-h-[40px] whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 transition-transform hover:brightness-105 active:scale-[0.98]"
            >
              {isAdmin ? 'পাবলিক পোর্টাল' : 'অ্যাডমিন প্যানেল'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {unlockMatch ? (
          <UnlockFlow
            videoId={Number(unlockMatch[1])}
            adminToken={adminToken}
            onNavigate={navigate}
          />
        ) : isAdmin ? (
          <AdminDashboard
            adminToken={adminToken}
            onSetAdminToken={setAdminToken}
            onNavigate={navigate}
          />
        ) : (
          <PublicCatalog onNavigate={navigate} />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <span>ভিডিও ভল্ট · টেলিগ্রাম ভিডিও শেয়ারিং ও ভেরিফিকেশন সিস্টেম</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="hover:text-slate-300"
            >
              হোম
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="hover:text-slate-300"
            >
              অ্যাডমিন
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
