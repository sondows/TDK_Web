/** Keep unused categories and options editable even when no menu links them yet. */
export function unlinkedLocalizationItems<T extends {kind:string;menuIds?:number[]}>(items:readonly T[]):T[] {
  return items.filter(item=>["CATEGORY","GROUP","OPTION"].includes(item.kind) && Array.isArray(item.menuIds) && item.menuIds.length===0);
}
