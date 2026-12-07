export function normalizeAddress(value?: string | null) {
  return value?.toLowerCase() ?? null;
}

export function walletAddressMatches(a?: string | null, b?: string | null) {
  const aNorm = normalizeAddress(a);
  const bNorm = normalizeAddress(b);
  if (!aNorm || !bNorm) return false;

  if (aNorm.includes("...")) {
    const [start, end] = aNorm.split("...");
    return Boolean(start && end && bNorm.startsWith(start) && bNorm.endsWith(end));
  }

  return aNorm === bNorm;
}
