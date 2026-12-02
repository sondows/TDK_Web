import { sql } from "drizzle-orm";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { db } from "@/db";
import { partyGroups } from "@/db/schema";

type Executor = Pick<typeof db, "execute">;
type PartyGroupRow = RowDataPacket & {
  status: "ACTIVE" | "RELEASED";
  party_customer_id?: number | string | null;
};

export async function readPartyGroup(executor: Executor, groupId: number, lock = false) {
  // The optional party customer column is only present after its migration.
  const [rows] = await executor.execute(sql`
    SELECT g.* FROM ${partyGroups} AS g
    WHERE g.group_id=${groupId} LIMIT 1 ${lock ? sql`FOR UPDATE` : sql.empty()}
  `);
  if (!Array.isArray(rows)) throw new Error("Party group lookup did not return rows");
  const row = (rows as PartyGroupRow[])[0];
  if (!row) return null;
  return {
    status: row.status,
    hasCustomerColumn: row.party_customer_id !== undefined,
    customerId: row.party_customer_id == null ? null : Number(row.party_customer_id),
  };
}

export async function createPartyGroup(executor: Executor, staffId: number | null) {
  const [result] = await executor.execute<ResultSetHeader>(sql`
    INSERT INTO ${partyGroups} (status, created_by_staff_id) VALUES ('ACTIVE', ${staffId})
  `);
  return Number(result.insertId);
}
