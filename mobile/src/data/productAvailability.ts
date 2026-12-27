export function isPurchasablePricedVariant(
  variant: { availableForSale: boolean; price: { amount: string } },
): boolean {
  const amount = Number(variant.price.amount);
  return variant.availableForSale && Number.isFinite(amount) && amount > 0;
}
