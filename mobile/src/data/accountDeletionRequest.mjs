export async function submitAccountDeletionRequest(client) {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('A signed-in user is required to request account deletion.');

  const { data: requestId, error: requestError } = await client.rpc('request_account_deletion');
  if (requestError) throw requestError;
  if (typeof requestId !== 'string' || requestId.length === 0) {
    throw new Error('The server did not confirm the account-deletion request.');
  }
  return requestId;
}
