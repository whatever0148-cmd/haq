// Haq: a polite letter asking the employer for the dues, and where to go if they are not paid.
import { aed } from "./dues.js";

/** How to complain if the employer does not pay. Read on Gulf News, 2026-12-18. */
export const HELP = {
  source: { title: "Gulf News: how to file a labour complaint with MOHRE", url: "https://gulfnews.com/living-in-uae/ask-us/uae-labour-law-how-to-file-complaint-against-employer-mohre-1.500129382" },
  ways: ["the MOHRE app", "the MOHRE website", "the MOHRE call centre on 80060", "a Tawseel service centre"],
  advice: "MOHRE's labour claims and advice line is 80084.",
  limit: "A complaint has to be made within two years of the problem (Article 54 of Federal Decree-Law No. 33 of 2021).",
};

/**
 * Write the letter from a computeDues result. Names are optional; blanks are left to fill in.
 *
 * :param dues: A result from computeDues with ok true.
 * :param who: {workerName, employerName, endDate}.
 * :return: {ok, text} or {ok: false, reason}.
 */
export function draftLetter(dues, who = {}) {
  if (!dues || dues.ok !== true) return { ok: false, reason: "Work out the dues first." };
  const clean = (v, blank) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80).replace(/[<>]/g, "") : blank);
  const worker = clean(who.workerName, "[your name]");
  const employer = clean(who.employerName, "[company name]");
  const items = dues.lines.filter((l) => l.amount > 0).map((l) => `- ${l.label}: ${aed(l.amount)}`);
  const less = dues.deductions.map((d) => `- Less ${d.label.toLowerCase()}: ${aed(d.amount)}`);
  const end = clean(who.endDate, "[last day of work]");
  const text = [
    `To the HR department, ${employer}`,
    "",
    `My employment ended on ${end}. Under Federal Decree-Law No. 33 of 2021, I ask for my end-of-service dues, which I have worked out as:`,
    "",
    ...items,
    ...less,
    `- Total: ${aed(dues.net)}`,
    "",
    ...(dues.offer && dues.offer.gap >= 1 ? [`The settlement offered to me is ${aed(dues.offer.amount)}, which is ${aed(dues.offer.gap)} less. Please show me how it was worked out.`, ""] : []),
    `The law asks for these to be paid within 14 days of the contract ending, which is by ${dues.payBy}. If your figures are different, please send me the calculation so we can agree it.`,
    "",
    "Thank you,",
    worker,
  ].join("\n");
  return { ok: true, text };
}
