// Haq: end-of-service dues for private-sector workers in the UAE.
// Code works out the money; the assistant only explains it. Every line says where its rule comes from.

/** Where each rule was read, with the day it was checked. */
export const RULES = {
  checkedOn: "2026-12-18",
  law: "Federal Decree-Law No. 33 of 2021 on the Regulation of Employment Relationships",
  sources: [
    { id: "gratuity", title: "End of service benefits for workers in the private sector", url: "https://beta.government.ae/information-and-services/jobs/end-of-service-benefits-for-employees-in-the-private-sector" },
    { id: "leave", title: "Annual leave", url: "https://u.ae/en/information-and-services/jobs/employment-in-the-private-sector/types-of-leaves-and-entitlements-in-the-private-sector/annual-leave" },
    { id: "notice", title: "Terminating employment contracts", url: "https://u.ae/en/information-and-services/jobs/sector-of-employment/employment-in-the-private-sector/terminating-employment-contracts" },
  ],
  notCovered: [
    "Domestic workers, who have their own law (Federal Decree-Law No. 9 of 2022).",
    "Jobs under the DIFC or ADGM free zones, which have their own employment laws.",
    "UAE nationals, whose end-of-service pay follows the pension law.",
    "Workers whose employer joined the voluntary end-of-service savings scheme, for the time covered by it.",
  ],
  notes: [
    "Gratuity needs at least one year of continuous service.",
    "Gratuity is 21 days of basic wage for each of the first 5 years and 30 days for each year after, with part years counted.",
    "Gratuity is worked out on the last basic wage only, without housing, transport or other allowances.",
    "Days of unpaid absence do not count as service.",
    "The total gratuity cannot be more than two years' wage.",
    "The employer may take off amounts that the worker owes them.",
    "All end-of-service dues are paid within 14 days of the contract ending.",
    "Part-time workers get gratuity in proportion to their hours.",
    "Unused annual leave is paid at the end of service on the basic wage.",
    "Notice is 30 to 90 days. The side that does not give full notice pays the other the wage for the missing days, on the last wage.",
  ],
};

const DAY_MS = 86400000;
const MAX_WAGE = 1_000_000;

/** Round to fils (2 decimals). */
const fils = (n) => Math.round(n * 100) / 100;

/**
 * Write an amount in dirhams.
 *
 * :param n: The amount.
 * :return: Text like "AED 12,345.60".
 */
export function aed(n) {
  return "AED " + fils(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Read a YYYY-MM-DD date as UTC midnight, or null. */
function readDate(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const t = Date.parse(text + "T00:00:00Z");
  if (Number.isNaN(t)) return null;
  if (new Date(t).toISOString().slice(0, 10) !== text) return null;
  return t;
}

const fail = (field, reason) => ({ ok: false, field, reason });

/** Plain names for the fields, used in messages. */
const LABELS = {
  basicMonthly: "the last basic wage a month", totalMonthly: "the full wage a month", unpaidAbsenceDays: "unpaid absence days",
  partTimePercent: "part-time hours", unusedLeaveDays: "unused leave days", unpaidSalaryAmount: "wages not yet paid",
  noticeDays: "notice days in the contract", noticeServedDays: "notice days given", amountOwedToEmployer: "money owed to the employer",
  takenDays: "leave days taken", offeredAmount: "the amount the employer offered",
};

/** Check a number field. */
function num(input, field, { min = 0, max = MAX_WAGE, required = false, integer = false } = {}) {
  const name = LABELS[field] || field;
  const v = input[field];
  if (v === undefined || v === null || v === "") {
    return required ? { error: fail(field, `Please give ${name}.`) } : { value: undefined };
  }
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return { error: fail(field, `${name[0].toUpperCase() + name.slice(1)} must be a number.`) };
  if (integer && !Number.isInteger(n)) return { error: fail(field, `${name[0].toUpperCase() + name.slice(1)} must be a whole number.`) };
  if (n < min || n > max) return { error: fail(field, `${name[0].toUpperCase() + name.slice(1)} must be between ${min} and ${max}.`) };
  return { value: n };
}

/**
 * Work out what a worker is owed when their contract ends.
 *
 * :param input: {
 *   startDate, endDate: "YYYY-MM-DD", the first and last day of work.
 *   basicMonthly: last basic wage a month, AED.
 *   totalMonthly: last full wage a month (basic plus allowances), AED. Defaults to basicMonthly.
 *   unpaidAbsenceDays: days of unpaid leave or absence in the whole service (default 0).
 *   partTimePercent: hours as a percent of full time, 1-100 (default 100).
 *   unusedLeaveDays: annual leave days earned and not taken (default 0).
 *   unpaidSalaryAmount: wages earned and not yet paid, AED (default 0).
 *   noticeDays: notice the contract asks for, 30-90 (optional).
 *   noticeServedDays: notice days actually given or worked (optional).
 *   noticeGivenBy: "employer" or "worker", who ended the contract (optional).
 *   amountOwedToEmployer: loans or advances the worker owes, AED (default 0).
 *   offeredAmount: the final settlement the employer offered, AED (optional), to compare.
 *   dailyWageMethod: "30" (monthly ÷ 30, default) or "365" (monthly × 12 ÷ 365).
 * }
 * :return: {ok: true, lines, total, ...} or {ok: false, field, reason}.
 */
export function computeDues(input = {}) {
  if (typeof input !== "object" || input === null) return fail("input", "Please give the job details.");
  const start = readDate(input.startDate);
  if (start === null) return fail("startDate", "The first day of work must be a real date.");
  const end = readDate(input.endDate);
  if (end === null) return fail("endDate", "The last day of work must be a real date.");
  if (end < start) return fail("endDate", "The last day of work must be on or after the first day.");
  if ((end - start) / DAY_MS > 60 * 365) return fail("endDate", "Service longer than 60 years looks like a typing mistake.");

  const fields = {};
  const specs = {
    basicMonthly: { min: 1, required: true },
    totalMonthly: { min: 1 },
    unpaidAbsenceDays: { integer: true, max: 20000 },
    partTimePercent: { min: 1, max: 100 },
    unusedLeaveDays: { max: 1000 },
    unpaidSalaryAmount: { max: 10 * MAX_WAGE },
    noticeDays: { min: 30, max: 90, integer: true },
    noticeServedDays: { max: 90, integer: true },
    amountOwedToEmployer: { max: 10 * MAX_WAGE },
    offeredAmount: { max: 10 * MAX_WAGE },
  };
  for (const [field, spec] of Object.entries(specs)) {
    const r = num(input, field, spec);
    if (r.error) return r.error;
    fields[field] = r.value;
  }
  const basic = fields.basicMonthly;
  const total = fields.totalMonthly ?? basic;
  if (total < basic) return fail("totalMonthly", "The full wage includes the basic wage, so it cannot be less than the basic wage.");
  const method = input.dailyWageMethod === undefined ? "30" : String(input.dailyWageMethod);
  if (method !== "30" && method !== "365") return fail("dailyWageMethod", 'dailyWageMethod must be "30" or "365".');
  const by = input.noticeGivenBy;
  if (by !== undefined && by !== "employer" && by !== "worker") return fail("noticeGivenBy", 'noticeGivenBy must be "employer" or "worker".');
  if (fields.noticeServedDays !== undefined && fields.noticeDays === undefined) return fail("noticeDays", "Give the notice days in the contract too, so the missing notice can be worked out.");
  if (fields.noticeServedDays !== undefined && fields.noticeServedDays > fields.noticeDays) return fail("noticeServedDays", "Notice days given cannot be more than the notice days in the contract.");

  const calendarDays = Math.round((end - start) / DAY_MS) + 1;
  const absence = fields.unpaidAbsenceDays ?? 0;
  if (absence >= calendarDays) return fail("unpaidAbsenceDays", "Unpaid absence cannot be as long as the whole service.");
  const serviceDays = calendarDays - absence;
  const years = serviceDays / 365;
  const ratio = (fields.partTimePercent ?? 100) / 100;
  const dailyBasic = method === "30" ? basic / 30 : (basic * 12) / 365;
  const dailyTotal = method === "30" ? total / 30 : (total * 12) / 365;

  const lines = [];
  const assumptions = [
    method === "30"
      ? "A day's wage is taken as the monthly wage ÷ 30. Some employers use monthly × 12 ÷ 365, which gives a little less."
      : "A day's wage is taken as monthly × 12 ÷ 365. Some employers use monthly ÷ 30, which gives a little more.",
    "A year of service is counted as 365 days.",
  ];

  // Gratuity
  let gratuity = 0;
  let gratuityDays = 0;
  let capped = false;
  let gratuityText;
  if (years < 1) {
    gratuityText = `Service is ${serviceDays} days, under one year, so there is no gratuity yet.`;
  } else {
    gratuityDays = Math.min(years, 5) * 21 + Math.max(years - 5, 0) * 30;
    gratuity = gratuityDays * dailyBasic * ratio;
    const cap = 24 * basic * ratio;
    if (gratuity > cap) { gratuity = cap; capped = true; }
    gratuityText = `${years.toFixed(2)} years of service gives ${fils(gratuityDays)} days of basic wage` +
      (ratio < 1 ? `, at ${fils(ratio * 100)}% for part-time hours` : "") +
      (capped ? ". That is more than two years' wage, so it is capped there." : ".");
    assumptions.push("The cap of two years' wage is taken on the basic wage, as gratuity itself is.");
  }
  lines.push({ id: "gratuity", label: "End-of-service gratuity", amount: fils(gratuity), explain: gratuityText, source: "gratuity" });

  // Unused leave
  const leaveDays = fields.unusedLeaveDays ?? 0;
  if (leaveDays > 0) {
    lines.push({ id: "leave", label: "Pay for unused annual leave", amount: fils(leaveDays * dailyBasic), explain: `${fils(leaveDays)} days × ${aed(dailyBasic)} basic a day.`, source: "leave" });
  }

  // Unpaid salary
  const unpaid = fields.unpaidSalaryAmount ?? 0;
  if (unpaid > 0) {
    lines.push({ id: "salary", label: "Wages earned and not yet paid", amount: fils(unpaid), explain: "The amount you entered.", source: "notice" });
  }

  // Notice
  let notice = null;
  if (fields.noticeDays !== undefined && fields.noticeServedDays !== undefined && by) {
    const missing = fields.noticeDays - fields.noticeServedDays;
    const amount = fils(missing * dailyTotal);
    notice = { missingDays: missing, amount, owedBy: by };
    if (missing > 0 && by === "employer") {
      lines.push({ id: "notice", label: "Pay for notice not given", amount, explain: `The employer ended the contract and gave ${fields.noticeServedDays} of ${fields.noticeDays} notice days, so ${missing} days at ${aed(dailyTotal)} full wage a day.`, source: "notice" });
    }
    assumptions.push("Notice pay uses the full last wage (basic plus allowances).");
  }

  if (!notice && (fields.noticeDays !== undefined || by)) {
    assumptions.push("Notice pay is not counted. It needs all three: the notice days in the contract, the days actually given and who ended the contract.");
  }

  const due = fils(lines.reduce((s, l) => s + l.amount, 0));
  const deductions = [];
  const owed = fields.amountOwedToEmployer ?? 0;
  if (owed > 0) deductions.push({ id: "owed", label: "Amount you owe the employer", amount: fils(owed), explain: "The employer may take off what you owe them, like a loan or an advance.", source: "gratuity" });
  if (notice && notice.missingDays > 0 && by === "worker") {
    deductions.push({ id: "notice", label: "Notice you did not give", amount: notice.amount, explain: `You ended the contract and gave ${fields.noticeServedDays} of ${fields.noticeDays} notice days, so the employer can claim ${notice.missingDays} days of full wage.`, source: "notice" });
  }
  const minus = fils(deductions.reduce((s, l) => s + l.amount, 0));
  const net = fils(due - minus);

  // Compare with the employer's offer. Under AED 1 is rounding, not a difference.
  let offer = null;
  if (fields.offeredAmount !== undefined) {
    const gap = fils(net - fields.offeredAmount);
    offer = {
      amount: fils(fields.offeredAmount),
      gap,
      text: Math.abs(gap) < 1
        ? `The offer of ${aed(fields.offeredAmount)} matches this calculation.`
        : gap > 0
          ? `The offer of ${aed(fields.offeredAmount)} is ${aed(gap)} less than this calculation. Ask the employer how they worked it out.`
          : `The offer of ${aed(fields.offeredAmount)} is ${aed(-gap)} more than this calculation. Check that every detail above is right before you say anything.`,
    };
  }

  const payBy = new Date(end + 14 * DAY_MS).toISOString().slice(0, 10);
  return {
    ok: true,
    service: { calendarDays, unpaidAbsenceDays: absence, serviceDays, years: fils(years), qualifiesForGratuity: years >= 1 },
    dailyWage: { basic: fils(dailyBasic), total: fils(dailyTotal), method },
    gratuity: { amount: fils(gratuity), days: fils(gratuityDays), capped },
    lines,
    deductions,
    totalDue: due,
    totalDeductions: minus,
    net,
    offer,
    netText: net >= 0 ? `You should get about ${aed(net)}.` : `On these numbers you owe the employer about ${aed(-net)}.`,
    payBy,
    payByText: `By law the employer pays these within 14 days of the contract ending, so by ${payBy}.`,
    assumptions,
    estimate: "This is an estimate from the rules on u.ae. Your contract, a court or MOHRE can find differently. It does not cover the arbitrary-dismissal compensation, which only a court sets.",
    notCovered: RULES.notCovered,
  };
}

/**
 * Annual leave earned in the last, unfinished year of service, to help fill unusedLeaveDays.
 *
 * :param input: {startDate, endDate, takenDays} — takenDays is leave already taken in that year.
 * :return: {ok, earnedDays, takenDays, unusedDays, explain} or {ok: false, ...}.
 */
export function leaveEarned(input = {}) {
  const start = readDate(input.startDate);
  if (start === null) return fail("startDate", "The first day of work must be a real date.");
  const end = readDate(input.endDate);
  if (end === null || end < start) return fail("endDate", "The last day of work must be a real date on or after the first day.");
  const taken = num(input, "takenDays", { max: 1000 });
  if (taken.error) return taken.error;
  const days = Math.round((end - start) / DAY_MS) + 1;
  const months = days / (365 / 12);
  let earned;
  let explain;
  if (months < 6) {
    earned = 0;
    explain = "Under six months of service earns no annual leave.";
  } else if (days < 365) {
    earned = 2 * Math.floor(months);
    explain = `Between six months and a year, leave is 2 days for each full month: ${Math.floor(months)} months gives ${earned} days.`;
  } else {
    const fullYears = Math.floor(days / 365);
    const rest = days - fullYears * 365;
    earned = fils((30 * rest) / 365);
    explain = `After the first year, leave is 30 days a year. This counts only the last part year of ${rest} days, which gives ${earned} days. Add any leave left over from earlier years yourself.`;
  }
  const t = taken.value ?? 0;
  return { ok: true, earnedDays: earned, takenDays: t, unusedDays: fils(Math.max(earned - t, 0)), explain };
}
