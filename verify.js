// Checks what the model wrote before the worker sees it. The prompt tells the model never to work
// out money itself; this makes sure of it. Every dirham amount in a reply must be one a tool
// returned or one the worker typed.

const DIGITS = "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹०१२३४५६७८९০১২৩৪৫৬৭৮৯൦൧൨൩൪൫൬൭൮൯";

/** Arabic, Urdu, Hindi, Bengali and Malayalam digits become 0-9, and their separators become . and , */
export function plainDigits(text) {
  return [...String(text)].map((ch) => {
    const i = DIGITS.indexOf(ch);
    return i >= 0 ? String(i % 10) : ch === "٫" ? "." : ch === "٬" ? "," : ch;
  }).join("");
}

const CURRENCY = "(?:AED|Dhs?\\.?|dirhams?|درہم|دراهم|درهم|दिरहम|দিরহাম|ദിർഹം|dirham)";
const NUMBER = "\\d[\\d,]*(?:\\.\\d+)?";
const MONEY = new RegExp(`${CURRENCY}\\s*(${NUMBER})|(${NUMBER})\\s*${CURRENCY}`, "giu");

const toNumber = (t) => Number(t.replace(/,/g, "").replace(/\.$/, ""));

/**
 * Money amounts in a text, in dirhams.
 *
 * :param text: Any text, in any of the supported scripts.
 * :return: A list of numbers.
 */
export function amountsIn(text) {
  return [...plainDigits(text).matchAll(MONEY)].map((m) => toNumber(m[1] ?? m[2])).filter(Number.isFinite);
}

/** Every number in a tool result or a message. */
function numbersIn(text) {
  return (plainDigits(text).match(/\d[\d,]*(?:\.\d+)?/g) || []).map(toNumber);
}

/**
 * Amounts in the model's reply that no tool returned and the worker never typed.
 *
 * :param reply: The model's text.
 * :param messages: The conversation, with tool results.
 * :return: A list of amounts, empty when all are backed.
 */
export function unbackedAmounts(reply, messages) {
  const known = [];
  for (const m of messages) if (!m.draft && (m.role === "tool" || m.role === "user")) known.push(...numbersIn(m.content));
  const backed = (n) => known.some((k) => Math.abs(k - n) < 0.006 || (Number.isInteger(n) && (Math.round(k) === n || Math.floor(k) === n)));
  return [...new Set(amountsIn(reply).filter((n) => !backed(n)))];
}
