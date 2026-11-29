export type PendingCartComponent = {
  menuComponentId: number;
  componentMenuId: number;
  itemName: string;
  perMenuQty: number;
  qty: number;
  touched: boolean;
  unitPrice: number;
};
export type PendingCartItem = {
  menuId: number;
  menuName: string;
  unitPrice: number;
  qty: number;
  isComplimentary?: boolean;
  components?: PendingCartComponent[];
  options?: Array<{
    modifierGroupId: number;
    modifierOptionId: number;
    optionName: string;
    priceDelta: number;
    qty: number;
  }>;
};
export const pendingCartItemKey = (item: PendingCartItem) => {
  const componentSignature = (item.components ?? []).map(component => `${component.menuComponentId}:${component.touched ? `manual-${component.qty}` : "default"}`).join(",");
  return `${item.menuId}:${item.unitPrice}:${item.isComplimentary ? "complimentary" : "paid"}:${JSON.stringify(item.options ?? [])}:${componentSignature}`;
};

export function pendingCartTotal(cart: PendingCartItem[]) {
  return cart.reduce((sum, item) => sum + (item.isComplimentary ? 0 : item.unitPrice * item.qty)
    + (item.components ?? []).reduce((subtotal, component) => subtotal + component.unitPrice * component.qty, 0), 0);
}

export function pendingCartReceiptRows(cart: PendingCartItem[]) {
  return cart.flatMap(item => {
    const unitPrice = item.isComplimentary ? 0 : item.unitPrice;
    return [{
      name: item.menuName,
      detail: [
        item.isComplimentary ? "무료제공" : "",
        ...(item.options ?? []).map(option => option.qty === 1 ? option.optionName : `${option.optionName} ×${option.qty}`),
      ].filter(Boolean).join(", "),
      qty: item.qty,
      unitPrice,
      amount: unitPrice * item.qty,
    }, ...(item.components ?? []).filter(component => component.qty > 0).map(component => ({
      name: component.itemName,
      detail: "구성품",
      qty: component.qty,
      unitPrice: component.unitPrice,
      amount: component.unitPrice * component.qty,
    }))];
  });
}
