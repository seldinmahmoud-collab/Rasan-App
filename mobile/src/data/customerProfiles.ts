import { requireSupabase } from '../lib/supabase';
import { marketplaceCountries } from './marketplaceCountries';
import type { CountryCode } from './types';

export type CustomerProfile = {
  user_id: string;
  full_name: string;
  phone_number: string;
  country_code: CountryCode | null;
  city: string;
};

export type CustomerProfileInput = Omit<CustomerProfile, 'user_id'>;

const profileColumns = 'user_id, full_name, phone_number, country_code, city';

function isCustomerProfile(value: unknown, userId: string): value is CustomerProfile {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return row.user_id === userId
    && typeof row.full_name === 'string'
    && typeof row.phone_number === 'string'
    && (row.country_code === null
      || (typeof row.country_code === 'string'
        && marketplaceCountries.some(({ flag }) => flag === row.country_code)))
    && typeof row.city === 'string';
}

function requireCustomerProfile(value: unknown, userId: string): CustomerProfile {
  if (!isCustomerProfile(value, userId)) {
    throw new Error('The customer profile response was invalid.');
  }
  return value;
}

async function readCustomerProfile(userId: string): Promise<CustomerProfile | null> {
  const { data, error } = await requireSupabase()
    .from('customer_profiles')
    .select(profileColumns)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data ? requireCustomerProfile(data, userId) : null;
}

export async function getOrCreateCustomerProfile(userId: string): Promise<CustomerProfile> {
  const existing = await readCustomerProfile(userId);
  if (existing) return existing;

  const { error } = await requireSupabase()
    .from('customer_profiles')
    .insert({ user_id: userId });

  if (error && error.code !== '23505') throw error;

  const createdOrRaced = await readCustomerProfile(userId);
  if (!createdOrRaced) {
    throw new Error('The customer profile could not be created.');
  }
  return createdOrRaced;
}

export async function updateCustomerProfile(
  userId: string,
  profile: CustomerProfileInput,
): Promise<CustomerProfile> {
  const client = requireSupabase();
  const update = () => client
    .from('customer_profiles')
    .update({
      full_name: profile.full_name,
      phone_number: profile.phone_number,
      country_code: profile.country_code,
      city: profile.city,
    })
    .eq('user_id', userId)
    .select(profileColumns)
    .maybeSingle();

  let result = await update();
  if (result.error) throw result.error;
  if (result.data) return requireCustomerProfile(result.data, userId);

  await getOrCreateCustomerProfile(userId);
  result = await update();
  if (result.error) throw result.error;
  return requireCustomerProfile(result.data, userId);
}
