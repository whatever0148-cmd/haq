import test from "node:test";
import assert from "node:assert/strict";
import { runAgent } from "../agent.js";
import { computeDues } from "../dues.js";
import { draftLetter } from "../letter.js";
import { SAMPLES } from "../samples.js";
import { amountsIn, unbackedAmounts } from "../verify.js";

const settings = { baseUrl: "https://example.test/v1", apiKey: "k", model: "m" };
const call = { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "calculate_dues", arguments: JSON.stringify(SAMPLES[0].input) } }] };
function fakeModel(replies) {
  const bodies = [];
  return { bodies, fetchFn: async (u, init) => { bodies.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ choices: [{ message: replies.shift() }] }) }; } };
}

test("amounts are found in every script the assistant writes", () => {
  assert.deepEqual(amountsIn("You get AED 18,151.14 in all."), [18151.14]);
  assert.deepEqual(amountsIn("Aap ko 18,151.14 dirham milenge"), [18151.14]);
  assert.deepEqual(amountsIn("آپ کو ۱۸٬۱۵۱٫۱۴ درہم ملیں گے"), [18151.14]);
  assert.deepEqual(amountsIn("आपको १२,५१७ दिरहम मिलेंगे"), [12517]);
  assert.deepEqual(amountsIn("আপনি ৮০০ দিরহাম পাবেন"), [800]);
  assert.deepEqual(amountsIn("Notice was 30 days over 7.76 years"), []);
});

test("an amount is backed by a tool result, its rounding, or the worker's own words", () => {
  const messages = [{ role: "user", content: "Basic 2000 thi" }, { role: "tool", content: JSON.stringify(computeDues(SAMPLES[0].input)) }];
  assert.deepEqual(unbackedAmounts("Gratuity AED 12,517.81, about AED 12,518. Basic AED 2,000.", messages), []);
  assert.deepEqual(unbackedAmounts("You should get AED 21,000.", messages), [21000]);
});

test("a reply with an invented amount is sent back once and corrected", async () => {
  const { fetchFn, bodies } = fakeModel([call, { content: "Aap ko AED 21,000 milna chahiye." }, { content: "Aap ko AED 18,151.14 milna chahiye." }]);
  const r = await runAgent([{ role: "user", content: "kitna?" }], settings, { fetchFn });
  assert.equal(r.reply, "Aap ko AED 18,151.14 milna chahiye.");
  assert.equal(r.warning, undefined);
  assert.match(bodies[2].messages.at(-1).content, /AED 21000/);
  assert.ok(bodies[2].messages.every((m) => !("draft" in m)), "no private fields go to the model");
  assert.doesNotMatch(JSON.stringify(r.messages), /21,?000/, "the wrong draft is not kept");
});

test("if the model insists, the worker is warned", async () => {
  const wrong = { content: "You get AED 21,000." };
  const { fetchFn } = fakeModel([call, wrong, wrong]);
  const r = await runAgent([{ role: "user", content: "how much?" }], settings, { fetchFn });
  assert.equal(r.ok, true);
  assert.match(r.warning, /AED 21,000/);
});

test("slow, busy and garbled models end in a plain reason", async () => {
  const ask = (fetchFn) => runAgent([{ role: "user", content: "x" }], settings, { fetchFn, timeoutMs: 20 });
  const slow = await ask((u, init) => new Promise((_, bad) => { const t = setTimeout(() => {}, 1000); init.signal.addEventListener("abort", () => { clearTimeout(t); bad(init.signal.reason); }); }));
  assert.match(slow.reason, /too long/);
  assert.match((await ask(async () => ({ ok: false, status: 429 }))).reason, /busy/);
  assert.match((await ask(async () => ({ ok: true, json: async () => { throw new Error("html"); } }))).reason, /could not be read/);
});

test("the employer's offer is compared, and the letter asks about the gap", () => {
  const input = { ...SAMPLES[0].input, offeredAmount: 15000 };
  const dues = computeDues(input);
  assert.equal(dues.offer.gap, 3151.14);
  assert.match(dues.offer.text, /AED 3,151\.14 less/);
  assert.match(draftLetter(dues, input).text, /offered to me is AED 15,000\.00, which is AED 3,151\.14 less/);
  assert.match(computeDues({ ...input, offeredAmount: 18151 }).offer.text, /matches/);
  const more = computeDues({ ...input, offeredAmount: 20000 });
  assert.match(more.offer.text, /more than this calculation/);
  assert.doesNotMatch(draftLetter(more, input).text, /offered to me/);
  assert.equal(computeDues(SAMPLES[0].input).offer, null);
});

test("half-given notice details are pointed out, not dropped", () => {
  const { noticeGivenBy, ...rest } = SAMPLES[0].input;
  const dues = computeDues(rest);
  assert.equal(dues.lines.some((l) => l.id === "notice"), false);
  assert.ok(dues.assumptions.some((a) => /Notice pay is not counted/.test(a)));
});

test("gratuity matches a separate day-by-day sum for services up to 30 years", () => {
  // Written apart from dues.js: add 21/365 of a day's wage for each of the first 1,825 days, then 30/365.
  let owed = 0;
  const start = Date.UTC(1996, 0, 1);
  for (let day = 1; day <= 30 * 365; day += 1) {
    owed += ((day <= 5 * 365 ? 21 : 30) / 365) * (3000 / 30);
    if (day % 97 && day !== 364 && day !== 365) continue;
    const endDate = new Date(start + (day - 1) * 86400000).toISOString().slice(0, 10);
    const got = computeDues({ startDate: "1996-01-01", endDate, basicMonthly: 3000 }).gratuity.amount;
    const want = day < 365 ? 0 : Math.min(owed, 72000);
    assert.ok(Math.abs(got - want) < 0.02, `day ${day}: ${got} and ${want}`);
  }
});
