import type { ConfigContext } from 'expo/config';
import { resolveBuildVariant } from './src/lib/appVariant.mjs';

const appVariant = resolveBuildVariant(
  process.env.APP_VARIANT,
  process.env.EXPO_PUBLIC_APP_VARIANT,
);

if (!appVariant) {
  throw new Error(
    'APP_VARIANT and EXPO_PUBLIC_APP_VARIANT must match; production builds must explicitly set both to production.',
  );
}

const isStaging = appVariant === 'staging';

export default ({ config }: ConfigContext) => ({
  ...config,
  ios: {
    ...config.ios,
    bundleIdentifier: isStaging
      ? 'com.rasanuae.app.staging'
      : config.ios?.bundleIdentifier ?? 'com.rasanuae.app',
  },
  android: {
    ...config.android,
    package: isStaging
      ? 'com.rasanuae.app.staging'
      : config.android?.package ?? 'com.rasanuae.app',
  },
});
