import { formatMoney as money } from "@/lib/format-money";
import { pendingCartItemKey, type PendingCartItem, type PendingCartComponent } from "@/lib/pos-pending-cart";
import MeasuredMenuLabel from "./MeasuredMenuLabel";
import type { QrPromotionDiscount } from "@/lib/qr-promotion-preview-model";

export type PendingCartActions = {
  adjustCartItem: (item: PendingCartItem, delta: number) => void;
  adjustCartComponent: (item: PendingCartItem, component: PendingCartComponent, delta: number) => void;
};

export default function PendingCartRows({ cart, submitting = false, adjustCartItem, adjustCartComponent, discountsByLine }: PendingCartActions & {
  cart: PendingCartItem[];
  submitting?: boolean;
  discountsByLine?: ReadonlyMap<number, QrPromotionDiscount[]>;
}) {
  return cart.map((i, index) => (
    <div className="pos-display-copy space-y-1" key={pendingCartItemKey(i)}>
      <div className="grid grid-cols-[1fr_52px_76px_58px] items-center gap-1 text-sm">
        <MeasuredMenuLabel
          className="block min-w-0 overflow-hidden whitespace-nowrap font-medium"
          name={i.menuName}
          optionLabel={i.options?.map(option => `${option.optionName}${option.qty > 1 ? ` ×${option.qty}` : ""}`).join(", ") || undefined}
          tail={i.isComplimentary ? "무료제공" : undefined}
        />
        <span className="text-right text-slate-500">{new Intl.NumberFormat("ko-KR").format(i.isComplimentary ? 0 : i.unitPrice)}</span>
        <span className="grid grid-cols-3 text-center"><button aria-label={i.menuName + " 수량 감소"} disabled={submitting} onClick={() => adjustCartItem(i, -1)} type="button">−</button><b>{i.qty}</b><button aria-label={i.menuName + " 수량 증가"} disabled={submitting} onClick={() => adjustCartItem(i, 1)} type="button">+</button></span>
        <b className="text-right">{money(i.isComplimentary ? 0 : i.unitPrice * i.qty)}</b>
      </div>
      {(discountsByLine?.get(index) ?? []).map(discount => <div className="grid grid-cols-[1fr_52px_76px_58px] gap-1 text-xs text-red-700" key={discount.promotionId}>
        <span className="min-w-0 break-words">{discount.name}</span><span /><span /><span className="text-right">− {money(discount.amount)}</span>
      </div>)}
      {(i.components ?? []).map(component => <div className="grid grid-cols-[1fr_52px_76px_58px] items-center gap-1 pl-3 text-sm text-slate-600" key={component.menuComponentId}>
        <span className="truncate"><span aria-hidden="true" className="mr-1 text-slate-400">└</span>{component.itemName}</span><span className="text-right">{new Intl.NumberFormat("ko-KR").format(component.unitPrice)}</span>
        <span className="grid grid-cols-3 items-center text-center"><button aria-label={`${component.itemName} 수량 감소`} className="min-h-8" disabled={submitting || component.qty <= 0} onClick={() => adjustCartComponent(i, component, -1)} type="button">−</button><b>{component.qty}</b><button aria-label={`${component.itemName} 수량 증가`} className="min-h-8" disabled={submitting} onClick={() => adjustCartComponent(i, component, 1)} type="button">+</button></span>
        <b className="text-right">{money(component.unitPrice * component.qty)}</b>
      </div>)}
    </div>
  ));
}
