import "server-only";
import type { PoolConnection, RowDataPacket, ResultSetHeader } from "mysql2/promise";
import { pool } from "@/db";
import type { PromotionRule } from "@/lib/promotion-engine";
import { isPromotionToggle, parsePromotionInput, promotionAvailability, promotionPeriodsOverlap, PromotionError, type PromotionStatus } from "@/lib/promotion-admin-model";

export type PromotionRecord = PromotionRule & {
  name: string;
  menuName: string;
  menuPrice: number;
  menuActive: boolean;
  active: boolean;
  status: PromotionStatus;
};

const fields = `p.promotion_id AS id,p.name,p.menu_id AS menuId,p.kind,p.revision,p.enabled,
  DATE_FORMAT(p.starts_at,'%Y-%m-%dT%H:%i:%s') AS startsAt,
  DATE_FORMAT(p.ends_at,'%Y-%m-%dT%H:%i:%s') AS endsAt,
  p.buy_quantity AS buyQuantity,p.reward_quantity AS rewardQuantity,p.value,
  m.pos_name AS menuName,m.price AS menuPrice,m.is_active AS menuActive`;
function normalise(row: RowDataPacket, now: Date): PromotionRecord {
  const record = { id: Number(row.id), name: String(row.name), menuId: Number(row.menuId),
    kind: row.kind as PromotionRule["kind"], revision: Number(row.revision), enabled: Boolean(row.enabled),
    startsAt: row.startsAt ? row.startsAt + "+09:00" : null, endsAt: row.endsAt ? row.endsAt + "+09:00" : null,
    ...(row.kind === "N_PLUS_M" ? { buyQuantity: Number(row.buyQuantity), rewardQuantity: Number(row.rewardQuantity) }
      : { value: Number(row.value) }),
    menuName: String(row.menuName), menuPrice: Number(row.menuPrice), menuActive: Boolean(row.menuActive) };
  const status = promotionAvailability(record, { active: record.menuActive, price: record.menuPrice }, now);
  return { ...record, active: status === "ACTIVE", status };
}

async function getRecord(connection: PoolConnection, id: number, lock = false): Promise<PromotionRecord | null> {
  const [rows] = await connection.query<RowDataPacket[]>(`SELECT ${fields} FROM promotions p
    JOIN menus m ON m.menu_id=p.menu_id WHERE p.promotion_id=?${lock ? " FOR UPDATE" : ""}`, [id]);
  return rows[0] ? normalise(rows[0], new Date()) : null;
}
export async function listPromotions() {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${fields} FROM promotions p JOIN menus m ON m.menu_id=p.menu_id ORDER BY p.promotion_id DESC`);
  const now = new Date();
  return rows.map(row => normalise(row, now));
}
export async function readPromotion(id: number) {
  const c = await pool.getConnection();
  try { return await getRecord(c,id); } finally { c.release(); }
}
export async function listPromotionMenus() {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT menu_id id,pos_name name,price,is_active active FROM menus ORDER BY sort_order,menu_id");
  return rows.map(row => ({ id:Number(row.id), name:String(row.name), price:Number(row.price), active:Boolean(row.active) }));
}
export async function readPromotionMenu(menuId: unknown) {
  if (typeof menuId !== "number" || !Number.isSafeInteger(menuId) || menuId < 1) return null;
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT price,is_active FROM menus WHERE menu_id=?", [menuId]);
  const menu = rows[0];
  return menu ? { price: Number(menu.price), active: Number(menu.is_active) === 1 } : null;
}
const sqlDate = (date: string | null) => date ? date.slice(0,19).replace("T"," ") : null;
function snapshot(record: PromotionRule & { name: string }) {
  return JSON.stringify({ id:record.id, revision:record.revision, name:record.name, menuId:record.menuId,
    kind:record.kind, enabled:record.enabled, startsAt:record.startsAt, endsAt:record.endsAt,
    ...(record.kind === "N_PLUS_M" ? { buyQuantity:record.buyQuantity, rewardQuantity:record.rewardQuantity } : { value:record.value }) });
}
export async function savePromotion(body: unknown, id?: number, expectedRevision?: number) {
  const c = await pool.getConnection();
  try {
    // The menu row serializes writers. Avoid locking gaps shared by unrelated menus.
    await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await c.beginTransaction();
    const candidate = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
    if (!candidate) throw new PromotionError("INVALID_INPUT", "행사 정보를 확인해 주세요.");
    const toggle = id !== undefined && isPromotionToggle(candidate) ? candidate : null;
    // Lock menu rows in stable order so concurrent inserts and menu changes serialize.
    let oldMenu: number | null = null;
    if (id) {
      const [rows] = await c.query<RowDataPacket[]>("SELECT menu_id FROM promotions WHERE promotion_id=?", [id]);
      if (!rows[0]) throw new PromotionError("NOT_FOUND","행사를 찾을 수 없습니다.",404);
      oldMenu = Number(rows[0].menu_id);
    }
    const targetMenu = toggle ? oldMenu : candidate.menuId;
    if (typeof targetMenu !== "number" || !Number.isSafeInteger(targetMenu) || targetMenu <= 0)
      throw new PromotionError("INVALID_MENU", "메뉴를 선택해 주세요.");
    const ids = [...new Set([targetMenu, ...(oldMenu === null ? [] : [oldMenu])])].sort((a,b) => a-b);
    const [menus] = await c.query<RowDataPacket[]>("SELECT menu_id,price,is_active FROM menus WHERE menu_id IN (?) ORDER BY menu_id FOR UPDATE",[ids]);
    const menu = menus.find(row => Number(row.menu_id) === targetMenu);
    const prior = id ? await getRecord(c,id,true) : null;
    if (id && !prior) throw new PromotionError("NOT_FOUND","행사를 찾을 수 없습니다.",404);
    if (prior && prior.menuId !== oldMenu) throw new PromotionError("REVISION_CONFLICT","행사가 변경되었습니다. 다시 불러오세요.",409);
    if (prior && (toggle?.revision ?? expectedRevision) !== prior.revision)
      throw new PromotionError("REVISION_CONFLICT","행사가 변경되었습니다. 다시 불러오세요.",409);
    const stopping = toggle?.enabled === false && prior;
    if (!menu || (!stopping && Number(menu.is_active) !== 1))
      throw new PromotionError("INVALID_MENU", "사용 중인 메뉴를 선택해 주세요.");
    const input = toggle && prior ? { ...prior, enabled: toggle.enabled } : candidate;
    const parsed = stopping ? { ...stopping, enabled: false } : parsePromotionInput(input, Number(menu.price));
    if (parsed.enabled) {
      const [existing] = await c.query<RowDataPacket[]>(`SELECT
        DATE_FORMAT(starts_at,'%Y-%m-%dT%H:%i:%s+09:00') AS startsAt,
        DATE_FORMAT(ends_at,'%Y-%m-%dT%H:%i:%s+09:00') AS endsAt
        FROM promotions WHERE menu_id=? AND enabled=1 AND promotion_id<>?`, [targetMenu, id ?? 0]);
      if (existing.some(row => promotionPeriodsOverlap(parsed, { startsAt: row.startsAt, endsAt: row.endsAt })))
        throw new PromotionError("PROMOTION_OVERLAP","같은 메뉴에 기간이 겹치는 사용 중 행사가 있습니다.",409);
    }
    const params = [parsed.name,parsed.menuId,parsed.kind,parsed.enabled ? 1 : 0,sqlDate(parsed.startsAt),sqlDate(parsed.endsAt),
      parsed.buyQuantity ?? null,parsed.rewardQuantity ?? null,parsed.value ?? null];
    let promotionId = id, revision = 1;
    if (prior) {
      const priorSnapshot = snapshot(prior);
      const [savedVersions] = await c.query<RowDataPacket[]>(
        "SELECT rule_snapshot FROM promotion_versions WHERE promotion_id=? AND revision=? FOR UPDATE",
        [prior.id,prior.revision]);
      if (!savedVersions.length) {
        // Backfill the current revision of records that predate version storage.
        await c.execute("INSERT INTO promotion_versions (promotion_id,revision,rule_snapshot) VALUES (?,?,?)",
          [prior.id, prior.revision, priorSnapshot]);
      } else if (savedVersions[0].rule_snapshot !== priorSnapshot) {
        throw new PromotionError("VERSION_MISMATCH","저장된 행사 버전이 현재 설정과 다릅니다. 관리자에게 문의해 주세요.",409);
      }
      if (priorSnapshot === snapshot({ ...parsed, id: prior.id, revision: prior.revision })) {
        await c.commit();
        return prior;
      }
      revision = prior.revision + 1;
      await c.execute(`UPDATE promotions SET name=?,menu_id=?,kind=?,enabled=?,starts_at=?,ends_at=?,
        buy_quantity=?,reward_quantity=?,value=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE promotion_id=?`,
      [...params,revision,prior.id]);
    } else {
      const [result] = await c.execute<ResultSetHeader>(`INSERT INTO promotions
        (name,menu_id,kind,enabled,starts_at,ends_at,buy_quantity,reward_quantity,value)
        VALUES (?,?,?,?,?,?,?,?,?)`,params);
      promotionId = Number(result.insertId);
    }
    if (!promotionId) throw new Error("Missing saved promotion id");
    await c.execute("INSERT INTO promotion_versions (promotion_id,revision,rule_snapshot) VALUES (?,?,?)",
      [promotionId, revision, snapshot({ ...parsed, id: promotionId, revision })]);
    const record = await getRecord(c, promotionId);
    if (!record) throw new Error("Missing saved promotion");
    await c.commit();
    return record;
  } catch(error) { await c.rollback(); throw error; } finally { c.release(); }
}
