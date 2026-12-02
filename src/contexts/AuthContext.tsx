import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { Permission, PublicUser } from '../types/mms';
import { apiRequest, setAuthToken } from '../services/api/apiClient';
import { canAccessTab } from '../lib/tabAccess';

export interface ToastItem {
  id: string;
  variant: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}

interface AuthContextValue {
  user: PublicUser | null;
  needsSetup: boolean;
  loading: boolean;
  language: 'en' | 'bn';
  toasts: ToastItem[];
  bootstrapSuperAdmin: (input: { fullName: string; email: string; password: string }) => Promise<void>;
  login: (input: { email: string; password: string }) => Promise<void>;
  loginStudent: (input: { studentId: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  setLanguage: (lang: 'en' | 'bn') => void;
  can: (permission: Permission) => boolean;
  canTab: (tabId: string) => boolean;
  notify: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [language, setLanguageState] = useState<'en' | 'bn'>('en');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyLanguage = useCallback(
    (lang: 'en' | 'bn') => {
      setLanguageState(lang);
      i18n.changeLanguage(lang);
      document.documentElement.lang = lang;
    },
    [i18n]
  );

  const setLanguage = useCallback(
    (lang: 'en' | 'bn') => {
      applyLanguage(lang);
      if (user) {
        apiRequest('/auth/language', { method: 'PATCH', body: { language: lang } }).catch(() => {});
      }
    },
    [applyLanguage, user]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const statusRes = await apiRequest<{
          needsSetup: boolean;
          envConfigured: boolean;
          user?: PublicUser | null;
        }>('/auth/bootstrap-status');
        if (!active) return;
        const setupNeeded = Boolean(statusRes.data?.needsSetup);
        setNeedsSetup(setupNeeded);

        if (!setupNeeded && statusRes.data?.user) {
          setUser(statusRes.data.user);
          applyLanguage(statusRes.data.user.preferredLanguage || 'en');
        }
      } catch {
        // Ignore transient startup network errors
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyLanguage]);

  const bootstrapSuperAdmin = useCallback(
    async (input: { fullName: string; email: string; password: string }) => {
      const res = await apiRequest<{ user: PublicUser; token: string }>('/auth/bootstrap', {
        method: 'POST',
        body: input,
      });
      if (res.data) {
        setAuthToken(res.data.token);
        setUser(res.data.user);
        setNeedsSetup(false);
        applyLanguage(res.data.user.preferredLanguage || 'en');
        notify({ variant: 'success', title: res.message });
      }
    },
    [applyLanguage, notify]
  );

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      const res = await apiRequest<{ user: PublicUser; token: string }>('/auth/login', {
        method: 'POST',
        body: input,
      });
      if (res.data) {
        queryClient.clear();
        setAuthToken(res.data.token);
        setUser(res.data.user);
        applyLanguage(res.data.user.preferredLanguage || 'en');
        notify({ variant: 'success', title: res.message });
      }
    },
    [applyLanguage, notify, queryClient]
  );

  const loginStudent = useCallback(
    async (input: { studentId: string; password: string }) => {
      const res = await apiRequest<{ user: PublicUser; token: string }>('/auth/student-login', {
        method: 'POST',
        body: {
          studentId: input.studentId.trim().toUpperCase(),
          password: input.password,
        },
      });
      if (res.data) {
        queryClient.clear();
        setAuthToken(res.data.token);
        setUser(res.data.user);
        applyLanguage(res.data.user.preferredLanguage || 'en');
        notify({ variant: 'success', title: res.message });
      }
    },
    [applyLanguage, notify, queryClient]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    queryClient.clear();
    notify({ variant: 'info', title: 'Signed out successfully' });
  }, [notify, queryClient]);

  const can = useCallback(
    (permission: Permission) => {
      return Boolean(user?.permissions.includes(permission));
    },
    [user]
  );

  const canTab = useCallback(
    (tabId: string) => {
      return canAccessTab(user, tabId);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        needsSetup,
        loading,
        language,
        toasts,
        bootstrapSuperAdmin,
        login,
        loginStudent,
        logout,
        setLanguage,
        can,
        canTab,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
