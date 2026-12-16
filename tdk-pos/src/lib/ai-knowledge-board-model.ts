const clean = (value: unknown, max: number): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
export function parseBoardEntry(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (!clean(v.category, 60) || !clean(v.title, 200) || !clean(v.content, 10000) || typeof v.enabled !== "boolean") return null;
  return {category:v.category.trim(),title:v.title.trim(),content:v.content.trim(),enabled:v.enabled};
}
export function parseBoardCategory(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v=value as Record<string,unknown>;
  if (!clean(v.name,60) || !Number.isSafeInteger(v.sortOrder) || Math.abs(Number(v.sortOrder)) > 1000000) return null;
  return {name:v.name.trim(),sortOrder:Number(v.sortOrder)};
}
export function filterKnowledgeBoard<T extends {category:string;title:string;content:string}>(entries:T[],category:string,search:string):T[] {
  const query=search.trim().toLocaleLowerCase("ko-KR");
  return entries.filter(entry=>(!category||entry.category===category)&&`${entry.title}\n${entry.content}`.toLocaleLowerCase("ko-KR").includes(query));
}
