'use client';

import React, { createContext, useContext, useMemo } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';

interface SupabaseContextValue {
  supabase: SupabaseClient | null;
  isConfigured: boolean;
  configError: string | null;
}

const SupabaseContext = createContext<SupabaseContextValue>({
  supabase: null,
  isConfigured: false,
  configError: null,
});

export function Provider({ children }: { children: React.ReactNode }) {
  const value = useMemo<SupabaseContextValue>(() => {
    if (!isSupabaseConfigured()) {
      return {
        supabase: null,
        isConfigured: false,
        configError:
          'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_ANON_KEY trong .env.local.',
      };
    }

    try {
      return {
        supabase: getSupabaseClient(),
        isConfigured: true,
        configError: null,
      };
    } catch (error) {
      return {
        supabase: null,
        isConfigured: false,
        configError: error instanceof Error ? error.message : 'Lỗi kết nối Supabase',
      };
    }
  }, []);

  return <SupabaseContext.Provider value={value}>{children}</SupabaseContext.Provider>;
}

export function useSupabase() {
  return useContext(SupabaseContext);
}
