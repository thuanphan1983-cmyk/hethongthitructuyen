'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { setActiveTeacherId, type DatabaseHandle } from '@/lib/db';
import {
  clearBrowserSupabaseCredentials,
  getSupabaseClient,
  resolveSupabaseCredentials,
  saveBrowserSupabaseCredentials,
} from '@/lib/supabase';
import { getSavedGeminiKey } from '@/lib/geminiClientKey';
import { GeminiKeyModal } from './GeminiKeyModal';
import { isAdminRole, type TeacherSession } from '@/lib/types';

export type DbProviderKind = 'supabase' | 'neon' | 'local';

interface SupabaseContextValue {
  supabase: SupabaseClient | null;
  db: DatabaseHandle;
  dbProvider: DbProviderKind;
  blobConfigured: boolean;
  isConfigured: boolean;
  configSource: 'env' | 'browser' | null;
  configError: string | null;
  teacherSession: TeacherSession | null;
  authLoading: boolean;
  hasTeacherGeminiKey: boolean;
  hasEffectiveGeminiKey: boolean;
  openGeminiKeyModal: (reason?: string) => void;
  refreshTeacherSession: () => Promise<TeacherSession | null>;
  saveQuickCredentials: (url: string, anonKey: string) => void;
  clearQuickCredentials: () => void;
}

const SupabaseContext = createContext<SupabaseContextValue>({
  supabase: null,
  db: null,
  dbProvider: 'local',
  blobConfigured: false,
  isConfigured: false,
  configSource: null,
  configError: null,
  teacherSession: null,
  authLoading: true,
  hasTeacherGeminiKey: false,
  hasEffectiveGeminiKey: false,
  openGeminiKeyModal: () => {},
  refreshTeacherSession: async () => null,
  saveQuickCredentials: () => {},
  clearQuickCredentials: () => {},
});

interface ProviderProps {
  children: React.ReactNode;
  initialNeonConfigured?: boolean;
  initialBlobConfigured?: boolean;
}

function buildInitialState(
  neonActive: boolean,
  blobActive: boolean
): Omit<
  SupabaseContextValue,
  | 'teacherSession'
  | 'authLoading'
  | 'hasTeacherGeminiKey'
  | 'hasEffectiveGeminiKey'
  | 'openGeminiKeyModal'
  | 'refreshTeacherSession'
  | 'saveQuickCredentials'
  | 'clearQuickCredentials'
> {
  const creds = resolveSupabaseCredentials();
  if (creds) {
    try {
      const client = getSupabaseClient();
      return {
        supabase: client,
        db: client,
        dbProvider: 'supabase',
        blobConfigured: blobActive,
        isConfigured: true,
        configSource: creds.source === 'browser' ? 'browser' : 'env',
        configError: null,
      };
    } catch (error) {
      return {
        supabase: null,
        db: neonActive ? 'neon' : null,
        dbProvider: neonActive ? 'neon' : 'local',
        blobConfigured: blobActive,
        isConfigured: neonActive,
        configSource: neonActive ? 'env' : null,
        configError: error instanceof Error ? error.message : 'Lỗi kết nối cơ sở dữ liệu',
      };
    }
  }

  if (neonActive) {
    return {
      supabase: null,
      db: 'neon',
      dbProvider: 'neon',
      blobConfigured: blobActive,
      isConfigured: true,
      configSource: 'env',
      configError: null,
    };
  }

  return {
    supabase: null,
    db: null,
    dbProvider: 'local',
    blobConfigured: blobActive,
    isConfigured: false,
    configSource: null,
    configError:
      'Chưa cấu hình cơ sở dữ liệu Cloud (Neon Postgres / Supabase).',
  };
}

export function Provider({
  children,
  initialNeonConfigured = false,
  initialBlobConfigured = false,
}: ProviderProps) {
  const pathname = usePathname();
  const [neonConfigured, setNeonConfigured] = useState(initialNeonConfigured);
  const [blobConfigured, setBlobConfigured] = useState(initialBlobConfigured);
  const [teacherSession, setTeacherSession] = useState<TeacherSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [geminiModalOpen, setGeminiModalOpen] = useState(false);
  const [geminiModalReason, setGeminiModalReason] = useState<string | null>(null);
  const [state, setState] = useState(() =>
    buildInitialState(initialNeonConfigured, initialBlobConfigured)
  );

  const openGeminiKeyModal = useCallback((reason?: string) => {
    setGeminiModalReason(reason || null);
    setGeminiModalOpen(true);
  }, []);

  const refreshClient = useCallback(
    (neonOverride?: boolean, blobOverride?: boolean) => {
      const nextNeon = neonOverride ?? neonConfigured;
      const nextBlob = blobOverride ?? blobConfigured;
      setState(buildInitialState(nextNeon, nextBlob));
    },
    [neonConfigured, blobConfigured]
  );

  const refreshTeacherSession = useCallback(async (): Promise<TeacherSession | null> => {
    try {
      const res = await fetch('/api/admin/auth', { cache: 'no-store' });
      if (!res.ok) {
        setTeacherSession(null);
        setActiveTeacherId(null);
        return null;
      }
      const data = (await res.json()) as {
        authenticated?: boolean;
        session?: TeacherSession | null;
      };
      const sess = data.authenticated && data.session ? data.session : null;
      setTeacherSession(sess);
      setActiveTeacherId(sess?.teacherId || null);
      return sess;
    } catch {
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshClient();
  }, [refreshClient]);

  useEffect(() => {
    if (pathname?.startsWith('/exam/')) {
      setAuthLoading(false);
      return;
    }
    void refreshTeacherSession();
  }, [pathname, refreshTeacherSession]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          h: {
            neonConfigured?: boolean;
            neonConnected?: boolean;
            blobConfigured?: boolean;
          } | null
        ) => {
          if (cancelled || !h) return;
          const nextNeon = Boolean(h.neonConfigured && (h.neonConnected ?? true));
          const nextBlob = Boolean(h.blobConfigured);
          setNeonConfigured(nextNeon);
          setBlobConfigured(nextBlob);
          setState(buildInitialState(nextNeon, nextBlob));
        }
      )
      .catch(() => {
        // Ignore transient health check failure on client
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const saveQuickCredentials = useCallback(
    (url: string, anonKey: string) => {
      saveBrowserSupabaseCredentials(url, anonKey);
      refreshClient();
    },
    [refreshClient]
  );

  const clearQuickCredentials = useCallback(() => {
    clearBrowserSupabaseCredentials();
    refreshClient();
  }, [refreshClient]);

  const isExamOrLoginRoute =
    Boolean(pathname?.startsWith('/exam/')) || pathname === '/login';

  // Tự động nhắc cấu hình API Key nếu tài khoản giáo viên đồng nghiệp đăng nhập lần đầu chưa lưu key
  useEffect(() => {
    if (authLoading || isExamOrLoginRoute || !teacherSession) return;
    if (teacherSession.role === 'teacher' && !teacherSession.hasGeminiKey) {
      try {
        const storageFlag = `gemini_key_auto_prompted_${teacherSession.teacherId}`;
        if (!sessionStorage.getItem(storageFlag)) {
          sessionStorage.setItem(storageFlag, '1');
          openGeminiKeyModal(
            'Tài khoản giáo viên của bạn chưa cấu hình Google Gemini API Key cá nhân. Hãy làm theo 4 bước bên dưới (chỉ 1 phút, miễn phí) để kích hoạt Tạo đề AI & Chấm tự luận AI.'
          );
        }
      } catch {
        // Ignore sessionStorage error
      }
    }
  }, [authLoading, isExamOrLoginRoute, teacherSession, openGeminiKeyModal]);

  const localSavedKey =
    typeof window !== 'undefined' ? getSavedGeminiKey(teacherSession?.teacherId) : '';
  const hasTeacherGeminiKey = Boolean(
    teacherSession?.hasGeminiKey ||
      (isAdminRole(teacherSession?.role) && teacherSession?.serverGeminiConfigured)
  );
  const hasEffectiveGeminiKey = Boolean(
    hasTeacherGeminiKey ||
      Boolean(localSavedKey) ||
      Boolean(teacherSession?.allowSystemKeyFallback && teacherSession?.serverGeminiConfigured)
  );

  return (
    <SupabaseContext.Provider
      value={{
        ...state,
        teacherSession,
        authLoading,
        hasTeacherGeminiKey,
        hasEffectiveGeminiKey,
        openGeminiKeyModal,
        refreshTeacherSession,
        saveQuickCredentials,
        clearQuickCredentials,
      }}
    >
      {children}
      {!isExamOrLoginRoute && (
        <GeminiKeyModal
          isOpen={geminiModalOpen}
          reason={geminiModalReason}
          teacherSession={teacherSession}
          onClose={() => {
            setGeminiModalOpen(false);
            setGeminiModalReason(null);
          }}
          onUpdated={async () => {
            await refreshTeacherSession();
          }}
        />
      )}
    </SupabaseContext.Provider>
  );
}

export function useSupabase() {
  return useContext(SupabaseContext);
}
