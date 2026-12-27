export function resolveBuildVariant(appVariant, publicAppVariant) {
  if (appVariant && publicAppVariant && appVariant !== publicAppVariant) return null;

  if (appVariant === 'production' || publicAppVariant === 'production') {
    return appVariant === 'production' && publicAppVariant === 'production'
      ? 'production'
      : null;
  }

  const variant = appVariant ?? publicAppVariant ?? 'staging';
  return variant === 'staging' ? 'staging' : null;
}

export function resolveRuntimeVariant(publicAppVariant) {
  if (publicAppVariant === undefined || publicAppVariant === '') return 'staging';
  return publicAppVariant === 'staging' || publicAppVariant === 'production'
    ? publicAppVariant
    : null;
}

export function getSupabaseCredentials(variant, environment) {
  let urlName;
  let keyName;

  if (variant === 'staging') {
    urlName = 'EXPO_PUBLIC_STAGING_SUPABASE_URL';
    keyName = 'EXPO_PUBLIC_STAGING_SUPABASE_PUBLISHABLE_KEY';
  } else if (variant === 'production') {
    urlName = 'EXPO_PUBLIC_SUPABASE_URL';
    keyName = 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY';
  } else {
    return null;
  }

  const url = environment[urlName]?.trim();
  const publishableKey = environment[keyName]?.trim();

  return url && publishableKey ? { url, publishableKey } : null;
}
