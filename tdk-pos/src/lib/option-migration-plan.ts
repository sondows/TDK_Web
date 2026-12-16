/** Read-only comparison used to plan a migration; it never changes links or translations. */
export type OptionMigrationTranslation = {
  field: string;
  locale: string;
  text: string | null;
  sourceHash: string | null;
  sourceKind: string | null;
  manuallyEdited: number;
};

export type OptionMigrationCandidate = {
  groupId: number;
  title: string;
  minSelect: number;
  maxSelect: number;
  required: number;
  active: number;
  sortOrder: number;
  defaultIndex: number;
  translations: OptionMigrationTranslation[];
  options: Array<{
    name: string;
    qrDescription: string;
    kitchenDescription: string;
    priceDelta: string;
    active: number;
    sortOrder: number;
    linkedMenuId: number | null;
    translations: OptionMigrationTranslation[];
  }>;
};

function translationKey(rows: OptionMigrationTranslation[]) {
  return rows.map(row => [row.field, row.locale, row.text, row.sourceHash, row.sourceKind, row.manuallyEdited])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b), "en"));
}

/** IDs are deliberately omitted, but every customer, kitchen, default and translation value must agree. */
export function optionMigrationSignature(candidate: OptionMigrationCandidate): string {
  return JSON.stringify({ title: candidate.title, minSelect: candidate.minSelect, maxSelect: candidate.maxSelect,
    required: candidate.required, active: candidate.active, sortOrder: candidate.sortOrder, defaultIndex: candidate.defaultIndex,
    translations: translationKey(candidate.translations), options: candidate.options.map(option => ({
      name: option.name, qrDescription: option.qrDescription, kitchenDescription: option.kitchenDescription,
      priceDelta: option.priceDelta, active: option.active, sortOrder: option.sortOrder, linkedMenuId: option.linkedMenuId, translations: translationKey(option.translations),
    })) });
}

/** The result is a proposal only. Callers must separately validate source versions before any write. */
export function planEquivalentOptions(candidates: OptionMigrationCandidate[]) {
  const groups = new Map<string, number[]>();
  for (const candidate of candidates) {
    const signature = optionMigrationSignature(candidate);
    const ids = groups.get(signature) ?? [];
    ids.push(candidate.groupId);
    groups.set(signature, ids);
  }
  return [...groups.values()].map(ids => ids.sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
}
