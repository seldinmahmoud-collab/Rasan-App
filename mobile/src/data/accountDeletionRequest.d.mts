import type { SupabaseClient } from '@supabase/supabase-js';

export function submitAccountDeletionRequest(client: SupabaseClient): Promise<string>;
