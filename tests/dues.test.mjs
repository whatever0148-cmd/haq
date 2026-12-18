import test from "node:test";
import assert from "node:assert/strict";
import { computeDues, leaveEarned } from "../dues.js";
import { draftLetter } from "../letter.js";
import { SAMPLES } from "../samples.js";

const near = (a, b, d = 0.02) => assert.ok(Math.abs(a - b) <= d, `${a} != ${b}`);

test("under one year gives no gratuity", () => {
  const r = computeDues({ startDate: "2026-01-01", endDate: "2026-12-30", basicMonthly: 3000 });
  assert.equal(r.ok, true);
  assert.equal(r.service.qualifiesForGratuity, false);
  assert.equal(r.gratuity.amount, 0);
});

test("exactly 365 days qualifies at 21 days of basic", () => {
  const r = computeDues({ startDate: "2025-01-01", endDate: "2025-12-31", basicMonthly: 3000 });
  assert.equal(r.service.serviceDays, 365);
  near(r.gratuity.amount, 21 * 100);
});

test("first five years at 21 days, then 30 days a year", () => {
  // 10 years of 365 days = 3650 days.
  const r = computeDues({ startDate: "2016-01-01", endDate: "2025-12-28", basicMonthly: 3000 });
  assert.equal(r.service.serviceDays, 3650);
  near(r.gratuity.days, 5 * 21 + 5 * 30);
  near(r.gratuity.amount, 255 * 100);
});

test("part years are counted", () => {
  const r = computeDues({ startDate: "2024-01-01", endDate: "2025-07-01", basicMonthly: 3000 });
  near(r.gratuity.days, 21 * (r.service.serviceDays / 365));
});

test("unpaid absence is taken out of service and can drop below a year", () => {
  const r = computeDues({ startDate: "2025-01-01", endDate: "2026-01-10", basicMonthly: 3000, unpaidAbsenceDays: 20 });
  assert.equal(r.service.serviceDays, 375 - 20);
  assert.equal(r.service.qualifiesForGratuity, false);
});

test("allowances do not raise gratuity", () => {
  const a = computeDues({ startDate: "2020-01-01", endDate: "2025-12-31", basicMonthly: 3000 });
  const b = computeDues({ startDate: "2020-01-01", endDate: "2025-12-31", basicMonthly: 3000, totalMonthly: 6000 });
  assert.equal(a.gratuity.amount, b.gratuity.amount);
});

test("gratuity is capped at two years of basic wage", () => {
  const r = computeDues(SAMPLES.find((s) => s.id === "foreman-25y").input);
  assert.equal(r.gratuity.capped, true);
  assert.equal(r.gratuity.amount, 24 * 6000);
});

test("part-time is pro-rata", () => {
  const full = computeDues({ startDate: "2020-01-01", endDate: "2025-12-31", basicMonthly: 3000 });
  const half = computeDues({ startDate: "2020-01-01", endDate: "2025-12-31", basicMonthly: 3000, partTimePercent: 50 });
  near(half.gratuity.amount, full.gratuity.amount / 2);
});

test("365 method gives a slightly smaller day's wage", () => {
  const r = computeDues({ startDate: "2020-01-01", endDate: "2025-12-31", basicMonthly: 3000, dailyWageMethod: "365" });
  near(r.dailyWage.basic, 3000 * 12 / 365);
  assert.ok(r.assumptions[0].includes("× 12 ÷ 365"));
});

test("leave is paid on basic, employer's short notice on full wage", () => {
  const r = computeDues(SAMPLES[0].input);
  const leave = r.lines.find((l) => l.id === "leave");
  const notice = r.lines.find((l) => l.id === "notice");
  near(leave.amount, 12 * 2000 / 30);
  near(notice.amount, 20 * 3200 / 30);
  near(r.net, r.totalDue - 500);
  assert.equal(r.payBy, "2026-12-14");
});

test("a worker who resigns without full notice has it taken off", () => {
  const r = computeDues({ startDate: "2020-01-01", endDate: "2025-12-31", basicMonthly: 3000, totalMonthly: 4500, noticeDays: 30, noticeServedDays: 0, noticeGivenBy: "worker" });
  assert.equal(r.lines.some((l) => l.id === "notice"), false);
  near(r.deductions.find((d) => d.id === "notice").amount, 4500);
});

test("bad input is refused with the field", () => {
  assert.equal(computeDues({ startDate: "2025-02-30", endDate: "2026-01-01", basicMonthly: 1 }).field, "startDate");
  assert.equal(computeDues({ startDate: "2025-01-01", endDate: "2024-01-01", basicMonthly: 1 }).field, "endDate");
  assert.equal(computeDues({ startDate: "2025-01-01", endDate: "2026-01-01" }).field, "basicMonthly");
  assert.equal(computeDues({ startDate: "2025-01-01", endDate: "2026-01-01", basicMonthly: 3000, totalMonthly: 2000 }).field, "totalMonthly");
  assert.equal(computeDues({ startDate: "2025-01-01", endDate: "2026-01-01", basicMonthly: 3000, noticeDays: 20 }).field, "noticeDays");
  assert.equal(computeDues({ startDate: "2025-01-01", endDate: "2026-01-01", basicMonthly: 3000, noticeGivenBy: "boss" }).field, "noticeGivenBy");
  assert.equal(computeDues({ startDate: "2025-01-01", endDate: "2026-01-01", basicMonthly: 3000, dailyWageMethod: "31" }).field, "dailyWageMethod");
});

test("leave earned follows the 6-month and 2-day rules", () => {
  assert.equal(leaveEarned({ startDate: "2026-01-01", endDate: "2026-05-20" }).earnedDays, 0);
  assert.equal(leaveEarned({ startDate: "2026-01-01", endDate: "2026-09-15" }).earnedDays, 16);
  const r = leaveEarned({ startDate: "2024-01-01", endDate: "2025-07-01", takenDays: 5 });
  near(r.earnedDays, 30 * (548 - 365) / 365);
  near(r.unusedDays, r.earnedDays - 5);
});

test("every sample computes", () => {
  for (const s of SAMPLES) assert.equal(computeDues(s.input).ok, true, s.id);
});

test("letter lists the lines, total and the 14-day date, with blanks for names", () => {
  const dues = computeDues(SAMPLES[0].input);
  const { text } = draftLetter(dues, { endDate: "2026-11-30" });
  assert.match(text, /\[company name\]/);
  assert.match(text, /AED 18,151\.14/);
  assert.match(text, /by 2026-12-14/);
  assert.equal(draftLetter({ ok: false }).ok, false);
  assert.doesNotMatch(draftLetter(dues, { employerName: "<script>" }).text, /<script>/);
});
