export type AppVariant = 'staging' | 'production';

export function resolveBuildVariant(
  appVariant: string | undefined,
  publicAppVariant: string | undefined,
): AppVariant | null;

export function resolveRuntimeVariant(
  publicAppVariant: string | undefined,
): AppVariant | null;

export function getSupabaseCredentials(
  variant: AppVariant | null,
  environment: Record<string, string | undefined>,
): { url: string; publishableKey: string } | null;
