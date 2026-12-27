export function createStorefrontHeaders(publicStorefrontAccessToken) {
  const token = publicStorefrontAccessToken?.trim();
  if (!token) {
    throw new Error(
      'Shopify Storefront access is not configured. Set EXPO_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN to a public Storefront API token.',
    );
  }

  return {
    'Content-Type': 'application/json',
    'X-Shopify-Storefront-Access-Token': token,
  };
}
