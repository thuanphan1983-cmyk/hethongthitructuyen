'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  clearBrowserSupabaseCredentials,
  getSupabaseClient,
  resolveSupabaseCredentials,
  saveBrowserSupabaseCredentials,
} from '@/lib/supabase';

interface SupabaseContextValue {
  supabase: SupabaseClient | null;
  isConfigured: boolean;
  configSource: 'env' | 'browser' | null;
  configError: string | null;
  saveQuickCredentials: (url: string, anonKey: string) => void;
  clearQuickCredentials: () => void;
}

const SupabaseContext = createContext<SupabaseContextValue>({
  supabase: null,
  isConfigured: false,
  configSource: null,
  configError: null,
  saveQuickCredentials: () => {},
  clearQuickCredentials: () => {},
});

export function Provider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{
    supabase: SupabaseClient | null;
    isConfigured: boolean;
    configSource: 'env' | 'browser' | null;
    configError: string | null;
  }>(() => {
    const creds = resolveSupabaseCredentials();
    if (!creds) {
      return {
        supabase: null,
        isConfigured: false,
        configSource: null,
        configError:
          'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_ANON_KEY.',
      };
    }
    try {
      return {
        supabase: getSupabaseClient(),
        isConfigured: true,
        configSource: creds.source === 'browser' ? 'browser' : 'env',
        configError: null,
      };
    } catch (error) {
      return {
        supabase: null,
        isConfigured: false,
        configSource: null,
        configError: error instanceof Error ? error.message : 'Lỗi kết nối Supabase',
      };
    }
  });

  const refreshClient = useCallback(() => {
    const creds = resolveSupabaseCredentials();
    if (!creds) {
      setState({
        supabase: null,
        isConfigured: false,
        configSource: null,
        configError:
          'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_ANON_KEY.',
      });
      return;
    }

    try {
      setState({
        supabase: getSupabaseClient(),
        isConfigured: true,
        configSource: creds.source === 'browser' ? 'browser' : 'env',
        configError: null,
      });
    } catch (error) {
      setState({
        supabase: null,
        isConfigured: false,
        configSource: null,
        configError: error instanceof Error ? error.message : 'Lỗi kết nối Supabase',
      });
    }
  }, []);

  useEffect(() => {
    refreshClient();
  }, [refreshClient]);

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
