export function qrOrderSummaryPeopleLabel(people: { adult: number; child: number } | null): string {
  if (people === null) return "인원 확인 불가";
  const counts = [
    people.adult > 0 ? `성인${people.adult}` : null,
    people.child > 0 ? `아동${people.child}` : null,
  ].filter((count): count is string => count !== null);
  return counts.length ? `(${counts.join(", ")})` : "";
}

export function qrOrderSummaryPanelTranslate(open: boolean, height: number, peekHeight: number, dragDelta = 0): number {
  const collapsedTranslate = Math.max(0, height - peekHeight);
  return Math.max(0, Math.min(collapsedTranslate, (open ? 0 : collapsedTranslate) + dragDelta));
}

export function qrOrderSummaryPanelIsOpen(translate: number, height: number, peekHeight: number): boolean {
  return translate < Math.max(0, height - peekHeight) / 2;
}
