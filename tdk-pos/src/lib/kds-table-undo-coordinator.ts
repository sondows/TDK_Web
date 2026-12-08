export const KDS_TABLE_UNDO_MS = 3000;
export type KdsTableUndo = () => Promise<void>;

/** Tracks only operations launched by one table gesture. */
export class KdsTableUndoCoordinator {
  private readonly operations = new Map<string, {
    startedAt: number;
    sessionIds: readonly number[];
    cancelled: boolean;
    cancelling: boolean;
    requests: Promise<KdsTableUndo | null>[];
  }>();

  begin(key: string, now: number, sessionIds: readonly number[] = []) {
    this.operations.set(key, { startedAt: now, sessionIds, cancelled: false, cancelling: false, requests: [] });
  }

  track(key: string, request: Promise<KdsTableUndo | null>) {
    const operation = this.operations.get(key);
    if (!operation || operation.cancelled) throw new Error("Table operation is not accepting requests");
    operation.requests.push(request.catch(() => null));
  }

  expire(key: string, now: number) {
    const operation = this.operations.get(key);
    if (operation && !operation.cancelling && now - operation.startedAt > KDS_TABLE_UNDO_MS) this.operations.delete(key);
  }

  requestCancel(key: string, now: number, sessionIds: readonly number[]) {
    this.expire(key, now);
    const operation = this.operations.get(key);
    if (!operation || !sessionIds.some(id => operation.sessionIds.includes(id))) return null;
    return operation.cancelled ? "consumed" as const : this.cancel(key, now);
  }

  async cancel(key: string, now: number): Promise<"missing" | "expired" | "cancelled"> {
    const operation = this.operations.get(key);
    if (!operation) return "missing";
    const elapsed = now - operation.startedAt;
    if (operation.cancelling) return "cancelled";
    if (elapsed < 0 || elapsed > KDS_TABLE_UNDO_MS) {
      this.operations.delete(key);
      return "expired";
    }
    if (operation.cancelled) return "cancelled";
    operation.cancelled = true;
    operation.cancelling = true;
    // Do not let a slow sibling consume the server's undo window for a ready request.
    const cancelled = await Promise.allSettled(operation.requests.map(async request => {
      const undo = await request;
      if (undo) await undo();
    }));
    operation.cancelling = false;
    if (cancelled.some(result => result.status === "rejected")) throw new Error("일부 품목의 변경을 취소하지 못했습니다. 화면을 확인해 주세요.");
    return "cancelled";
  }
}
