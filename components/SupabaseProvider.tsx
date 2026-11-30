'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DatabaseHandle } from '@/lib/db';
import {
  clearBrowserSupabaseCredentials,
  getSupabaseClient,
  resolveSupabaseCredentials,
  saveBrowserSupabaseCredentials,
} from '@/lib/supabase';

export type DbProviderKind = 'supabase' | 'neon' | 'local';

interface SupabaseContextValue {
  supabase: SupabaseClient | null;
  db: DatabaseHandle;
  dbProvider: DbProviderKind;
  blobConfigured: boolean;
  isConfigured: boolean;
  configSource: 'env' | 'browser' | null;
  configError: string | null;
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
): Omit<SupabaseContextValue, 'saveQuickCredentials' | 'clearQuickCredentials'> {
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
  const [neonConfigured, setNeonConfigured] = useState(initialNeonConfigured);
  const [blobConfigured, setBlobConfigured] = useState(initialBlobConfigured);
  const [state, setState] = useState<
    Omit<SupabaseContextValue, 'saveQuickCredentials' | 'clearQuickCredentials'>
  >(() => buildInitialState(initialNeonConfigured, initialBlobConfigured));

  const refreshClient = useCallback(
    (neonOverride?: boolean, blobOverride?: boolean) => {
      const nextNeon = neonOverride ?? neonConfigured;
      const nextBlob = blobOverride ?? blobConfigured;
      setState(buildInitialState(nextNeon, nextBlob));
    },
    [neonConfigured, blobConfigured]
  );

  useEffect(() => {
    refreshClient();
  }, [refreshClient]);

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

  return (
    <SupabaseContext.Provider
      value={{
        ...state,
        saveQuickCredentials,
        clearQuickCredentials,
      }}
    >
      {children}
    </SupabaseContext.Provider>
  );
}

export function useSupabase() {
  return useContext(SupabaseContext);
}
