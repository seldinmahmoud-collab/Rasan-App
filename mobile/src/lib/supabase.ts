import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import {
  getSupabaseCredentials,
  resolveRuntimeVariant,
} from './appVariant.mjs';

const appVariant = resolveRuntimeVariant(process.env.EXPO_PUBLIC_APP_VARIANT);
const supabaseCredentials = getSupabaseCredentials(appVariant, process.env);

export const isSupabaseConfigured = Boolean(supabaseCredentials);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseCredentials!.url, supabaseCredentials!.publishableKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    if (!appVariant) {
      throw new Error('EXPO_PUBLIC_APP_VARIANT must be staging or production.');
    }
    throw new Error(appVariant === 'staging'
      ? 'Customer authentication is not configured for staging. Add EXPO_PUBLIC_STAGING_SUPABASE_URL and EXPO_PUBLIC_STAGING_SUPABASE_PUBLISHABLE_KEY to the EAS preview environment.'
      : 'Customer authentication is not configured for production. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to the EAS production environment.');
  }
  return supabase;
}
