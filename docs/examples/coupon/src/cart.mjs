export const subtotalCents = 4900;
const discounts = new Map([['SAVE10', 10], ['HALF', 50]]);

export function cartTotal(coupon) {
  const percent = discounts.get(coupon) ?? 0;
  return Math.round(subtotalCents + (subtotalCents * percent) / 100);
}
