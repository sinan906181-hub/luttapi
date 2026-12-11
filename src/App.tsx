/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AdminLoginView } from './components/AdminLoginView';
import { AdminPanel } from './components/AdminPanel';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { StudentChatApp } from './components/StudentChatApp';
import { StudentLoginView } from './components/StudentLoginView';
import { apiFetch, setAuthToken } from './lib/api';
import { applyThemeToDocument, DEFAULT_APP_SETTINGS } from './lib/theme';
import { realtimeClient } from './lib/ws';
import type { AppSettings, AuthUser } from './types';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-3">
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Please reload the page to reconnect to MAGIC CHAT.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function normalizePath(pathname: string): '/' | '/admin' | '/admin/login' {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/admin/login') return '/admin/login';
  if (clean === '/admin') return '/admin';
  return '/';
}

function MagicChatShell() {
  const [route, setRoute] = useState<'/' | '/admin' | '/admin/login'>(() =>
    normalizePath(window.location.pathname)
  );
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const navigate = useCallback((nextPath: '/' | '/admin' | '/admin/login') => {
    setRoute((prev) => {
      if (prev !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      return nextPath;
    });
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRoute(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    applyThemeToDocument(settings);
    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (!mq) return;
    const onSchemeChange = () => applyThemeToDocument(settings);
    mq.addEventListener('change', onSchemeChange);
    return () => mq.removeEventListener('change', onSchemeChange);
  }, [settings]);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      try {
        const [pubRes, meRes] = await Promise.all([
          apiFetch<{ settings: AppSettings }>('/api/public/settings').catch(() => null),
          apiFetch<{ user: AuthUser }>('/api/auth/me').catch(() => null),
        ]);

        if (!active) return;

        if (pubRes?.settings) {
          setSettings(pubRes.settings);
        }
        if (meRes?.user) {
          setUser(meRes.user);
        }
      } finally {
        if (active) setBootstrapping(false);
      }
    }

    hydrate();
    return () => {
      active = false;
    };
  }, []);

  // Enforce strict role-based route protection
  useEffect(() => {
    if (bootstrapping) return;

    if (user?.role === 'student') {
      if (route !== '/') {
        navigate('/');
      }
    } else if (user?.role === 'admin') {
      if (route !== '/admin') {
        navigate('/admin');
      }
    } else {
      if (route === '/admin') {
        navigate('/admin/login');
      }
    }
  }, [bootstrapping, user, route, navigate]);

  const handleLogout = useCallback(
    async (forcedMessage?: string, redirectPath?: '/' | '/admin/login') => {
      realtimeClient.disconnect();
      const wasAdmin = user?.role === 'admin';
      try {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      } catch {
        // Clear local session regardless
      }
      setAuthToken(null);
      setUser(null);
      setNoticeBanner(forcedMessage || null);
      navigate(redirectPath ?? (wasAdmin ? '/admin/login' : '/'));
    },
    [user?.role, navigate]
  );

  // Keyboard shortcut: Ctrl+Shift+E opens Admin Login / Admin Panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isShortcut =
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        !e.altKey &&
        (e.code === 'KeyE' || e.key.toLowerCase() === 'e');

      if (!isShortcut) return;

      e.preventDefault();
      if (user?.role === 'admin') {
        navigate('/admin');
      } else if (user?.role === 'student') {
        void handleLogout(undefined, '/admin/login');
      } else {
        navigate('/admin/login');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user?.role, navigate, handleLogout]);

  if (bootstrapping) {
    return (
      <div
        className="min-h-screen w-full flex flex-col items-center justify-center p-6"
        style={{ backgroundColor: 'var(--mc-bg)' }}
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-9 h-9 rounded-full border-2 border-slate-300 border-t-blue-600 animate-spin" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            Loading MAGIC CHAT...
          </p>
        </div>
      </div>
    );
  }

  // Authenticated Administrator -> strictly Admin Panel
  if (user && user.role === 'admin') {
    return (
      <AdminPanel
        user={user}
        settings={settings}
        onUserUpdated={setUser}
        onSettingsUpdated={setSettings}
        onLogout={() => handleLogout()}
      />
    );
  }

  // Authenticated Student -> Force Password Change or Student Chat App (never Admin routes)
  if (user && user.role === 'student') {
    if (user.mustChangePassword) {
      return (
        <ForcePasswordChangeModal
          user={user}
          onUpdated={(updated) => setUser(updated)}
          onLogout={() => handleLogout()}
        />
      );
    }

    return (
      <StudentChatApp
        user={user}
        settings={settings}
        onUserUpdated={setUser}
        onSettingsUpdated={setSettings}
        onForcedLogout={(msg) => handleLogout(msg)}
        onLogout={() => handleLogout()}
      />
    );
  }

  // Unauthenticated routes
  if (route === '/admin/login' || route === '/admin') {
    return (
      <AdminLoginView
        settings={settings}
        onSuccess={(adminUser) => {
          setNoticeBanner(null);
          setUser(adminUser);
          navigate('/admin');
        }}
        onBackToStudent={() => navigate('/')}
      />
    );
  }

  return (
    <StudentLoginView
      settings={settings}
      noticeBanner={noticeBanner}
      onSuccess={(studentUser) => {
        setNoticeBanner(null);
        setUser(studentUser);
        navigate('/');
      }}
      onGoAdminLogin={() => navigate('/admin/login')}
    />
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MagicChatShell />
    </AppErrorBoundary>
  );
}
