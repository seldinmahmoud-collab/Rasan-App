import type { ConfigContext } from 'expo/config';

const isStaging =
  process.env.APP_VARIANT === 'staging' ||
  process.env.EXPO_PUBLIC_APP_VARIANT === 'staging';

export default ({ config }: ConfigContext) => ({
  ...config,
  android: {
    ...config.android,
    package: isStaging
      ? 'com.rasanuae.app.staging'
      : config.android?.package ?? 'com.rasanuae.app',
  },
});
