import assert from "node:assert/strict";
import test from "node:test";
import {seoulBudgetDay,checkDailyBudgetReservation} from "../src/lib/ai-cost-reservation-model.ts";

test("daily boundaries use Seoul calendar across midnight, month, year and leap day",()=>{
  for(const [instant,day,start,end] of [
    ["2026-12-20T14:59:59Z","2026-12-20","2026-12-19T15:00:00.000Z","2026-12-20T15:00:00.000Z"],
    ["2026-12-20T15:00:00Z","2026-12-21","2026-12-20T15:00:00.000Z","2026-12-21T15:00:00.000Z"],
    ["2024-02-29T03:00:00Z","2024-02-29","2024-02-28T15:00:00.000Z","2024-02-29T15:00:00.000Z"],
    ["2026-12-31T15:00:00Z","2027-01-01","2026-12-31T15:00:00.000Z","2027-01-01T15:00:00.000Z"]]) {
    assert.deepEqual(seoulBudgetDay(new Date(instant)),{periodKey:day,startsAtUtc:start,endsAtUtc:end});
  }
  assert.throws(()=>seoulBudgetDay(new Date("invalid")),/INVALID_DATE/);
});
test("daily amounts use exact integers and distinguish unset, zero and equality",()=>{
  assert.equal(checkDailyBudgetReservation(null,"1","2","3"),"OK");
  assert.equal(checkDailyBudgetReservation("0","0","0","0"),"LIMIT");
  assert.equal(checkDailyBudgetReservation("10000000000000000001","1","2","9999999999999999998"),"OK");
  assert.equal(checkDailyBudgetReservation("10000000000000000000","1","2","9999999999999999998"),"LIMIT");
  assert.equal(checkDailyBudgetReservation(null,"-1","0","0"),"UNCONFIRMED");
  assert.equal(checkDailyBudgetReservation("1.0","0","0","0"),"UNCONFIRMED");
});
