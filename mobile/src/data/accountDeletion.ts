import { requireSupabase } from '../lib/supabase';
import { submitAccountDeletionRequest } from './accountDeletionRequest.mjs';

export type AccountDeletionRequest = {
  id: string;
  user_id: string;
  requested_at: string;
};

export type AccountDeletionDecision = 'requires_manual_action' | 'rejected';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function requiredString(value: Record<string, unknown>, key: string): string {
  const field = value[key];
  if (typeof field !== 'string') throw new Error(`The account-deletion ${key} field was invalid.`);
  return field;
}

function parsePendingRequest(value: unknown): AccountDeletionRequest {
  if (!isRecord(value) || value.status !== 'pending') {
    throw new Error('The account-deletion request response was invalid.');
  }
  return {
    id: requiredString(value, 'id'),
    user_id: requiredString(value, 'user_id'),
    requested_at: requiredString(value, 'requested_at'),
  };
}

export async function requestAccountDeletion(): Promise<string> {
  return submitAccountDeletionRequest(requireSupabase());
}

export async function listPendingAccountDeletionRequests(): Promise<AccountDeletionRequest[]> {
  const { data, error } = await requireSupabase()
    .from('account_deletion_requests')
    .select('id, user_id, requested_at, status')
    .eq('status', 'pending')
    .order('requested_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(parsePendingRequest);
}

export async function reviewAccountDeletionRequest(
  requestId: string,
  decision: AccountDeletionDecision,
): Promise<void> {
  const { error } = await requireSupabase().rpc('review_account_deletion_request', {
    p_request_id: requestId,
    p_decision: decision,
  });
  if (error) throw error;
}
