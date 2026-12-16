/** Parse a complete, explicitly project-scoped Costs API result without assuming missing data is zero. */
export function parseOpenAiCostsPage(value: unknown, projectId: string, start: number, end: number): string {
  if (!/^proj_[A-Za-z0-9_-]+$/.test(projectId) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) throw new Error("COST_SCOPE_UNVERIFIED");
  const page = value as { object?: unknown; has_more?: unknown; next_page?: unknown; data?: unknown } | null;
  if (!page || page.object !== "page" || page.has_more !== false || page.next_page != null || !Array.isArray(page.data)) throw new Error("COST_PAGE_UNVERIFIED");
  let total = BigInt(0);
  const intervals: Array<[number,number]> = [];
  for (const item of page.data) {
    const bucket = item as { object?: unknown; start_time?: unknown; end_time?: unknown; results?: unknown };
    if (bucket.object !== "bucket" || !Number.isSafeInteger(bucket.start_time) || !Number.isSafeInteger(bucket.end_time) || Number(bucket.start_time) < start || Number(bucket.end_time) > end || Number(bucket.start_time) >= Number(bucket.end_time) || !Array.isArray(bucket.results)) throw new Error("COST_SCOPE_UNVERIFIED");
    intervals.push([Number(bucket.start_time),Number(bucket.end_time)]);
    for (const entry of bucket.results) {
      const row = entry as { project_id?: unknown; amount?: { value?: unknown; currency?: unknown } };
      const raw = row?.amount?.value;
      if (row?.project_id !== projectId || row.amount?.currency !== "usd" || typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || !/^(0|[1-9]\d*)(?:\.\d{1,9})?$/.test(String(raw))) throw new Error("COST_AMOUNT_UNVERIFIED");
      const [whole, fraction = ""] = String(raw).split(".");
      total += BigInt(whole) * BigInt(1000000000) + BigInt(fraction.padEnd(9, "0"));
    }
  }
  intervals.sort((a,b)=>a[0]-b[0]);
  if (!intervals.length || intervals[0][0] !== start || intervals[intervals.length-1][1] !== end || intervals.some((range,i)=>i>0 && intervals[i-1][1] !== range[0])) throw new Error("COST_SCOPE_UNVERIFIED");
  return total.toString();
}
/** Request shape for a single project's daily buckets; no credential is accepted here. */
export function openAiCostsPath(projectId: string, start: number, end: number): string {
  if (!/^proj_[A-Za-z0-9_-]+$/.test(projectId) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) throw new Error("COST_SCOPE_UNVERIFIED");
  const query = new URLSearchParams({ start_time: String(start), end_time: String(end), bucket_width: "1d", limit: "180" });
  query.append("project_ids[]", projectId); query.append("group_by[]", "project_id");
  return `/v1/organization/costs?${query.toString()}`;
}
