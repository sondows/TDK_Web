import assert from "node:assert/strict";
import test from "node:test";
import { businessWeekday, effectiveHolidayRules, getBusinessHoursStatus, getBusinessScheduleForDate, parseBusinessHours, serializeBusinessHours } from "./qr-business-hours.ts";
import { evaluateQrOrderingAvailability } from "./qr-ordering-policy.ts";
import { qrText } from "./qr-copy.ts";

const day = (openTime, closeTime, breakStart = "", breakEnd = "") => ({ closed:false, openTime, closeTime, breakStart, breakEnd });
const weekday = day("10:00", "20:00");
const sunday = day("11:00", "19:00");
const holiday = day("12:00", "18:00", "14:00", "15:00");
const weekly = [sunday, weekday, weekday, weekday, weekday, weekday, day("09:00", "21:00")];
const known = [{ date:"2027-03-01" }, { date:"2027-05-05" }, { date:"2027-08-15" }, { date:"2027-08-16" }];
const rules = effectiveHolidayRules(known, [], holiday);
const forDate = (date, special = [], closure = [], applied = rules) => getBusinessScheduleForDate(weekly, special, date, businessWeekday(date), closure, applied);

test("holiday settings round-trip independently, while an absent setting can copy Sunday", () => {
  assert.deepEqual(parseBusinessHours(serializeBusinessHours(holiday)), { ...holiday });
  const fallback = { ...weekly[0] };
  const saved = parseBusinessHours(serializeBusinessHours(fallback));
  const editedSunday = day("08:00", "09:00");
  assert.notDeepEqual(saved, editedSunday);
  assert.deepEqual(effectiveHolidayRules(known, [], fallback)[0].hours, sunday);
  assert.equal(parseBusinessHours(serializeBusinessHours({ ...day("", ""), closed:true })).closed, true);
});

test("recognized holidays override weekdays, weekends and substitutes; unrelated days retain their weekday", () => {
  assert.deepEqual(forDate("2027-03-01"), holiday);
  assert.deepEqual(forDate("2027-08-15"), holiday);
  assert.deepEqual(forDate("2027-08-16"), holiday);
  assert.deepEqual(forDate("2027-03-06"), weekly[6]);
  assert.deepEqual(forDate("2027-03-07"), sunday);
  assert.deepEqual(forDate("2027-03-08"), weekday);
  assert.deepEqual(forDate("2027-03-02"), weekday);
  assert.equal(effectiveHolidayRules([{ date:"2027-03-07", name:"일요일" }], [], holiday).length, 0);
  assert.equal(effectiveHolidayRules([{ date:"2027-08-15", name:"일요일 · 광복절" }], [], holiday).length, 1);
});

test("date-specific closures and schedules take precedence over the holiday schedule", () => {
  const custom = day("08:00", "10:00");
  assert.deepEqual(forDate("2027-03-01", [{ date:"2027-03-01", hours:custom }]), custom);
  assert.equal(forDate("2027-03-01", [], [{ id:"c", startDate:"2027-03-01", endDate:"2027-03-01", reason:"" }]).closed, true);
  const explicit = [{ id:"r", startDate:"2027-03-01", endDate:"2027-03-01", mode:"CUSTOM", hours:custom }];
  assert.deepEqual(forDate("2027-03-01", [], [], effectiveHolidayRules(known, explicit, holiday)), custom);
});

test("Seoul opening and break boundaries drive status and order availability together", () => {
  const status = hour => getBusinessHoursStatus(weekly, [], new Date(`2027-03-01T${hour}:00+09:00`), [], rules).state;
  assert.equal(status("11:59"), "BEFORE");
  assert.equal(status("12:00"), "OPEN");
  assert.equal(status("14:00"), "BREAK");
  assert.equal(status("15:00"), "OPEN");
  assert.equal(status("18:00"), "CLOSED");
  const settings = { timeMode:"BUSINESS_HOURS", manualEnabled:true, startTime:"", endTime:"", authEnabled:true };
  const schedule = { weekly, specialHours:[], closedDates:[], holidayRules:rules, todayOverride:null };
  assert.equal(evaluateQrOrderingAvailability(settings, new Date("2027-03-01T12:00:00+09:00"), schedule).allowed, true);
  assert.equal(evaluateQrOrderingAvailability(settings, new Date("2027-03-01T14:00:00+09:00"), schedule).allowed, false);
  const closed = effectiveHolidayRules(known, [], { ...day("", ""), closed:true });
  assert.equal(getBusinessHoursStatus(weekly, [], new Date("2027-03-01T12:00:00+09:00"), [], closed).state, "CLOSED");
});

test("holiday label has the requested text in all five languages", () => {
  assert.deepEqual(["ko", "en", "ja", "zh-CN", "zh-TW"].map(locale => qrText(locale, "holiday")), ["공휴일", "Public Holidays", "祝日", "法定节假日", "國定假日"]);
});
