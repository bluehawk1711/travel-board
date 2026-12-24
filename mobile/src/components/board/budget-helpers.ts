export function currencySymbol(currency: string) {
  try {
    const parts = new Intl.NumberFormat('en', { style: 'currency', currency }).formatToParts(0);
    return parts.find((part) => part.type === 'currency')?.value ?? currency[0] ?? currency;
  } catch {
    return currency[0] ?? currency;
  }
}

export function compactMoney(major: number, currency: string) {
  const symbol = currencySymbol(currency);
  const trim = (value: number) => (Math.round(value * 10) / 10).toString();
  if (major >= 100000) return `${symbol}${currency === 'INR' ? `${trim(major / 100000)}L` : `${trim(major / 1000)}k`}`;
  if (major >= 1000) return `${symbol}${trim(major / 1000)}k`;
  return `${symbol}${Math.round(major)}`;
}
