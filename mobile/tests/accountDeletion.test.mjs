import assert from 'node:assert/strict';
import { test } from 'node:test';
import { submitAccountDeletionRequest } from '../src/data/accountDeletionRequest.mjs';
import { getConfiguredLegalUrl } from '../src/lib/legalPolicyLinks.mjs';

function createClient({ user, authError = null, rpcResult = { data: 'request-id', error: null } }) {
  const calls = [];
  return {
    calls,
    client: {
      auth: {
        async getUser() {
          calls.push(['getUser']);
          return { data: { user }, error: authError };
        },
      },
      async rpc(...args) {
        calls.push(args);
        return rpcResult;
      },
    },
  };
}

test('deletion requests verify the current user and call a no-argument server RPC', async () => {
  const { client, calls } = createClient({ user: { id: 'authenticated-user' } });

  assert.equal(await submitAccountDeletionRequest(client), 'request-id');
  assert.deepEqual(calls, [
    ['getUser'],
    ['request_account_deletion'],
  ]);
});

test('unauthenticated users cannot submit a deletion request', async () => {
  const { client, calls } = createClient({ user: null });

  await assert.rejects(submitAccountDeletionRequest(client), /signed-in user is required/);
  assert.deepEqual(calls, [['getUser']]);
});

test('authentication and request failures are surfaced without success-shaped fallbacks', async () => {
  const authError = new Error('Auth lookup failed');
  const authFailure = createClient({ user: null, authError });
  await assert.rejects(submitAccountDeletionRequest(authFailure.client), (error) => error === authError);
  assert.deepEqual(authFailure.calls, [['getUser']]);

  const requestError = new Error('Request RPC failed');
  const requestFailure = createClient({
    user: { id: 'authenticated-user' },
    rpcResult: { data: null, error: requestError },
  });
  await assert.rejects(submitAccountDeletionRequest(requestFailure.client), (error) => error === requestError);

  const missingConfirmation = createClient({
    user: { id: 'authenticated-user' },
    rpcResult: { data: null, error: null },
  });
  await assert.rejects(submitAccountDeletionRequest(missingConfirmation.client), /did not confirm/);
});

test('legal links accept only owner-configured HTTPS URLs', () => {
  assert.equal(getConfiguredLegalUrl(undefined), null);
  assert.equal(getConfiguredLegalUrl(''), null);
  assert.equal(getConfiguredLegalUrl('javascript:alert(1)'), null);
  assert.equal(getConfiguredLegalUrl('http://policy.example'), null);
  assert.equal(getConfiguredLegalUrl('https://policy.example/privacy'), 'https://policy.example/privacy');
});
