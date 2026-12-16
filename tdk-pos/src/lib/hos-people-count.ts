export type HosPeopleCount = { personCount: number; babyCount: number };

export function formatHosPeopleCount(count: { personCount: number | null; babyCount: number | null } | null | undefined) {
  if (!count) return null;
  return [
    count.personCount !== null && count.personCount > 0 ? `성인${count.personCount}` : null,
    count.babyCount !== null && count.babyCount > 0 ? `아동${count.babyCount}` : null,
  ].filter((label): label is string => label !== null).join(".") || null;
}

export function resolveHosPeopleCount(input: {
  personCount: number | null | undefined;
  babyCount: number | null | undefined;
  stewOrderCount: number;
  savedOverride?: HosPeopleCount | null;
}): HosPeopleCount {
  const personCount = input.personCount ?? 0;
  const babyCount = input.babyCount ?? 0;
  const savedOverride = input.savedOverride;

  if (savedOverride && savedOverride.personCount === personCount && savedOverride.babyCount === babyCount) {
    return savedOverride;
  }

  // Existing POS/QR behavior treats 0/0 as not yet registered.
  if (personCount > 0 || babyCount > 0) return { personCount, babyCount };
  return { personCount: Math.max(0, input.stewOrderCount), babyCount: 0 };
}
