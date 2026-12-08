import { and, desc, eq, lt, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { auditLogs, cashOpeningFunds, dailyClosingSnapshots, staff, systemSettings } from "@/db/schema";
import { getCurrentStaff } from "@/lib/auth";
import { cashOpeningFundTotal, parseCashOpeningFund, type CashOpeningFund } from "@/lib/cash-opening-fund";
import { getPosLoginMode } from "@/lib/pos-login-mode";
import { lockBusinessMutex, OPENING_CASH_ENABLED_KEY } from "@/lib/business-session";
import { dailyOpeningCashStatus, databaseToday } from "@/lib/daily-opening-cash";

async function authorizedStaffId() {
  const current = await getCurrentStaff();
  if (current) return current.staffId;
  if (await getPosLoginMode() !== "SHARED") return null;
  const [shared] = await db.select({ staffId: staff.staffId }).from(staff)
    .where(and(eq(staff.staffCode, "000"), eq(staff.isActive, 1))).limit(1);
  return shared?.staffId ?? null;
}

async function businessDates() {
  const [rows] = await pool.query<Array<{ today: string; yesterday: string }> & import("mysql2").RowDataPacket[]>(
    "SELECT DATE_FORMAT(CURRENT_DATE(), '%Y-%m-%d') AS today, DATE_FORMAT(CURRENT_DATE() - INTERVAL 1 DAY, '%Y-%m-%d') AS yesterday"
  );
  return rows[0];
}

function fundFromRow(row: typeof cashOpeningFunds.$inferSelect): CashOpeningFund {
  return {
    otherAmount: row.otherAmount,
    counts: { 50_000: row.count50000, 10_000: row.count10000, 5_000: row.count5000, 1_000: row.count1000, 500: row.count500, 100: row.count100 },
  };
}

export async function GET() {
  const staffId = await authorizedStaffId();
  if (!staffId) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });
  try {
    const [dates, openingStatus] = await Promise.all([businessDates(), dailyOpeningCashStatus()]);
    const [today, previousOpening, previousClosing] = await Promise.all([
      db.select().from(cashOpeningFunds).where(eq(cashOpeningFunds.businessDate, dates.today)).limit(1),
      db.select({ businessDate: cashOpeningFunds.businessDate }).from(cashOpeningFunds)
        .where(lt(cashOpeningFunds.businessDate, dates.today)).orderBy(desc(cashOpeningFunds.businessDate)).limit(1),
      db.select({ salesDate: dailyClosingSnapshots.salesDate, snapshot: dailyClosingSnapshots.snapshot }).from(dailyClosingSnapshots)
        .where(lt(dailyClosingSnapshots.salesDate, dates.today)).orderBy(desc(dailyClosingSnapshots.salesDate), desc(dailyClosingSnapshots.revision)).limit(1),
    ]);
    let previousFund: CashOpeningFund | null = null;
    const closing = previousClosing[0];
    if (closing && (!previousOpening[0] || previousOpening[0].businessDate <= closing.salesDate)) {
      try {
        const snapshot = JSON.parse(closing.snapshot) as { actualCash?: unknown; actualCashFund?: unknown };
        const fund = parseCashOpeningFund(snapshot.actualCashFund);
        if (fund && typeof snapshot.actualCash === "number" && cashOpeningFundTotal(fund) === snapshot.actualCash) previousFund = fund;
      } catch { /* Ignore unusable historical snapshots. */ }
    }
    return Response.json({ success: true, businessDate: dates.today, today: today[0] ? fundFromRow(today[0]) : null, yesterday: previousFund,
      openingStatus: { enabled: openingStatus.enabled, registered: openingStatus.registered },
      openingCashRequired: openingStatus.enabled && !openingStatus.registered }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("영업준비금 조회 실패:", error);
    return Response.json({ success: false, message: "영업준비금을 불러오지 못했습니다." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const staffId = await authorizedStaffId();
  if (!staffId) return Response.json({ success: false, message: "로그인이 필요합니다." }, { status: 401 });
  try {
    const body = await request.json();
    if (body?.initialize === true) {
      const result = await db.transaction(async tx => {
        await lockBusinessMutex(tx);
        const today = await databaseToday(tx);
        const [setting] = await tx.select({ value: systemSettings.settingValue }).from(systemSettings).where(eq(systemSettings.settingKey, OPENING_CASH_ENABLED_KEY)).limit(1);
        const [existing] = await tx.select().from(cashOpeningFunds).where(eq(cashOpeningFunds.businessDate, today)).limit(1);
        if (existing || setting?.value !== "1") return { carried: false, registered: Boolean(existing) };
        const [opening] = await tx.select({ date: cashOpeningFunds.businessDate }).from(cashOpeningFunds).where(lt(cashOpeningFunds.businessDate, today)).orderBy(desc(cashOpeningFunds.businessDate)).limit(1);
        const [closing] = await tx.select({ date: dailyClosingSnapshots.salesDate, snapshot: dailyClosingSnapshots.snapshot, closed: dailyClosingSnapshots.closedAt }).from(dailyClosingSnapshots).where(lt(dailyClosingSnapshots.salesDate, today)).orderBy(desc(dailyClosingSnapshots.salesDate), desc(dailyClosingSnapshots.revision)).limit(1);
        if (!closing || (opening && opening.date > closing.date)) return { carried: false, registered: false };
        let fund: CashOpeningFund | null = null;
        try {
          const parsed = JSON.parse(closing.snapshot) as { actualCash?: unknown; actualCashFund?: unknown };
          const candidate = parseCashOpeningFund(parsed.actualCashFund);
          if (candidate && typeof parsed.actualCash === "number" && cashOpeningFundTotal(candidate) === parsed.actualCash) fund = candidate;
        } catch { /* An invalid closing cannot be carried forward. */ }
        if (!fund) return { carried: false, registered: false };
        const activity = await tx.execute(sql`SELECT
          EXISTS(SELECT 1 FROM payments p JOIN payment_methods m ON m.payment_method_id=p.payment_method_id WHERE m.method_type='CASH' AND (p.paid_at >= ${closing.closed} OR p.cancelled_at >= ${closing.closed})) AS cash_payment,
          EXISTS(SELECT 1 FROM customer_prepaid_ledger l WHERE l.method_code='CASH' AND l.transaction_at >= ${closing.closed}) AS cash_ledger,
          EXISTS(SELECT 1 FROM payment_other_details d JOIN payments p ON p.payment_id=d.payment_id WHERE d.cash_change_amount <> 0 AND (p.paid_at >= ${closing.closed} OR p.cancelled_at >= ${closing.closed})) AS cash_change,
          EXISTS(SELECT 1 FROM table_sessions s WHERE s.opened_at >= ${closing.closed} AND s.opened_at < ${`${today} 00:00:00`}) AS later_business`);
        const flags = activity[0] as unknown as Array<{ cash_payment: number; cash_ledger: number; cash_change: number; later_business: number }>;
        if (!flags[0] || Object.values(flags[0]).some(value => Number(value) !== 0)) return { carried: false, registered: false };
        const totalAmount = cashOpeningFundTotal(fund);
        await tx.insert(cashOpeningFunds).values({ businessDate: today, otherAmount: fund.otherAmount,
          count50000: fund.counts[50000], count10000: fund.counts[10000], count5000: fund.counts[5000], count1000: fund.counts[1000], count500: fund.counts[500], count100: fund.counts[100],
          totalAmount, createdByStaffId: staffId, updatedByStaffId: staffId });
        const [saved] = await tx.select({ id: cashOpeningFunds.cashOpeningFundId }).from(cashOpeningFunds).where(eq(cashOpeningFunds.businessDate, today)).limit(1);
        await tx.insert(auditLogs).values({ staffId, actionType: "CREATE", entityType: "CASH_OPENING_FUND", entityId: saved.id,
          description: JSON.stringify({ businessDate: today, sourceClosingDate: closing.date, after: fund, totalAmount, automaticCarry: true }) });
        return { carried: true, registered: true };
      });
      return Response.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
    }
    const fund = parseCashOpeningFund(body);
    if (!fund) return Response.json({ success: false, message: "준비금 수량과 금액을 확인해 주세요." }, { status: 400 });
    const totalAmount = cashOpeningFundTotal(fund);
    if (!Number.isSafeInteger(totalAmount)) return Response.json({ success: false, message: "합계금액이 너무 큽니다." }, { status: 400 });
    const savedState = await db.transaction(async tx => {
      await lockBusinessMutex(tx);
      const dates = { today: await databaseToday(tx) };
      const [previous] = await tx.select().from(cashOpeningFunds).where(eq(cashOpeningFunds.businessDate, dates.today)).limit(1);
      if (body?.createOnly === true && previous) return { businessDate: dates.today, alreadyRegistered: true, totalAmount: previous.totalAmount };
      await tx.insert(cashOpeningFunds).values({
        businessDate: dates.today,
        otherAmount: fund.otherAmount,
        count50000: fund.counts[50_000], count10000: fund.counts[10_000], count5000: fund.counts[5_000],
        count1000: fund.counts[1_000], count500: fund.counts[500], count100: fund.counts[100],
        totalAmount, createdByStaffId: staffId, updatedByStaffId: staffId,
      }).onDuplicateKeyUpdate({ set: {
        otherAmount: fund.otherAmount,
        count50000: fund.counts[50_000], count10000: fund.counts[10_000], count5000: fund.counts[5_000],
        count1000: fund.counts[1_000], count500: fund.counts[500], count100: fund.counts[100],
        totalAmount, updatedByStaffId: staffId, updatedAt: sql`CURRENT_TIMESTAMP`,
      } });
      const [saved] = await tx.select({ id: cashOpeningFunds.cashOpeningFundId }).from(cashOpeningFunds).where(eq(cashOpeningFunds.businessDate, dates.today)).limit(1);
      await tx.insert(auditLogs).values({
        staffId, actionType: previous ? "UPDATE" : "CREATE", entityType: "CASH_OPENING_FUND", entityId: saved.id,
        description: JSON.stringify({ businessDate: dates.today, before: previous ? fundFromRow(previous) : null, after: fund, totalAmount }),
      });
      return { businessDate: dates.today, alreadyRegistered: false, totalAmount };
    });
    return Response.json({ success: true, ...savedState });
  } catch (error) {
    console.error("영업준비금 저장 실패:", error);
    return Response.json({ success: false, message: "영업준비금을 저장하지 못했습니다." }, { status: 500 });
  }
}
