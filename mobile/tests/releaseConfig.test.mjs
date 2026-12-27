import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getSupabaseCredentials,
  resolveBuildVariant,
  resolveRuntimeVariant,
} from '../src/lib/appVariant.mjs';
import { createStorefrontHeaders } from '../src/data/shopifyStorefrontAuth.mjs';

const mobileRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

test('build variants default to staging and reject conflicting production markers', () => {
  assert.equal(resolveBuildVariant(undefined, undefined), 'staging');
  assert.equal(resolveBuildVariant('staging', 'staging'), 'staging');
  assert.equal(resolveBuildVariant('production', 'production'), 'production');
  assert.equal(resolveBuildVariant('production', undefined), null);
  assert.equal(resolveBuildVariant(undefined, 'production'), null);
  assert.equal(resolveBuildVariant('staging', 'production'), null);
});

test('runtime defaults to staging and only selects an explicit public variant', () => {
  assert.equal(resolveRuntimeVariant(undefined), 'staging');
  assert.equal(resolveRuntimeVariant('staging'), 'staging');
  assert.equal(resolveRuntimeVariant('production'), 'production');
  assert.equal(resolveRuntimeVariant('preview'), null);
});

test('staging credentials never fall back to production credentials', () => {
  const credentials = getSupabaseCredentials('staging', {
    EXPO_PUBLIC_SUPABASE_URL: 'https://production.example',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'production-public-key',
    EXPO_PUBLIC_STAGING_SUPABASE_URL: 'https://staging.example',
    EXPO_PUBLIC_STAGING_SUPABASE_PUBLISHABLE_KEY: 'staging-public-key',
  });

  assert.deepEqual(credentials, {
    url: 'https://staging.example',
    publishableKey: 'staging-public-key',
  });
  assert.equal(getSupabaseCredentials('staging', {
    EXPO_PUBLIC_SUPABASE_URL: 'https://production.example',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'production-public-key',
  }), null);
});

test('production credentials are selected only for the production variant', () => {
  const credentials = getSupabaseCredentials('production', {
    EXPO_PUBLIC_SUPABASE_URL: ' https://production.example ',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ' production-public-key ',
    EXPO_PUBLIC_STAGING_SUPABASE_URL: 'https://staging.example',
    EXPO_PUBLIC_STAGING_SUPABASE_PUBLISHABLE_KEY: 'staging-public-key',
  });

  assert.deepEqual(credentials, {
    url: 'https://production.example',
    publishableKey: 'production-public-key',
  });
  assert.equal(getSupabaseCredentials(null, {
    EXPO_PUBLIC_SUPABASE_URL: 'https://production.example',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'production-public-key',
  }), null);
  assert.equal(getSupabaseCredentials('preview', {
    EXPO_PUBLIC_SUPABASE_URL: 'https://production.example',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'production-public-key',
  }), null);
});

test('Storefront requests use only the public Storefront access-token header', () => {
  assert.deepEqual(createStorefrontHeaders(' public-storefront-token '), {
    'Content-Type': 'application/json',
    'X-Shopify-Storefront-Access-Token': 'public-storefront-token',
  });
  assert.throws(() => createStorefrontHeaders(undefined), /public Storefront API token/);
  assert.throws(() => createStorefrontHeaders('   '), /public Storefront API token/);
});

test('production EAS profiles select production and Android produces an AAB', async () => {
  const eas = JSON.parse(await readFile(resolve(mobileRoot, 'eas.json'), 'utf8'));
  const app = JSON.parse(await readFile(resolve(mobileRoot, 'app.json'), 'utf8'));

  assert.equal(eas.build.preview.env.APP_VARIANT, 'staging');
  assert.equal(eas.build.staging.env.EXPO_PUBLIC_APP_VARIANT, 'staging');
  assert.equal(eas.build.production.environment, 'production');
  assert.equal(eas.build.production.env.APP_VARIANT, 'production');
  assert.equal(eas.build['production-android'].extends, 'production');
  assert.equal(eas.build['production-android'].android.buildType, 'app-bundle');
  assert.equal(eas.build['production-ios'].extends, 'production');
  assert.equal(eas.build.production.distribution, 'store');
  assert.equal(app.expo.android.package, 'com.rasanuae.app');
  assert.equal(app.expo.ios.bundleIdentifier, 'com.rasanuae.app');
});
