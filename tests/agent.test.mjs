import test from "node:test";
import assert from "node:assert/strict";
import { runAgent, runTool, TOOLS, SYSTEM_PROMPT } from "../agent.js";

const settings = { baseUrl: "https://example.test/v1/", apiKey: "k", model: "m" };
function fakeModel(replies) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
    const msg = replies.shift();
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: msg }] }) };
  };
  return { fetchFn, calls };
}

test("needs settings before calling anything", async () => {
  const r = await runAgent([{ role: "user", content: "hi" }], {}, { fetchFn: () => { throw new Error("no"); } });
  assert.equal(r.ok, false);
  assert.match(r.reason, /Settings/);
});

test("runs the calculator for the model and hands back the result", async () => {
  const { fetchFn, calls } = fakeModel([
    { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "calculate_dues", arguments: JSON.stringify({ startDate: "2019-03-01", endDate: "2026-11-30", basicMonthly: 2000 }) } }] },
    { content: "Aap ka gratuity AED 12,517.81 banta hai." },
  ]);
  const seen = [];
  const r = await runAgent([{ role: "user", content: "gratuity?" }], settings, { fetchFn, onTool: (n, a, res) => seen.push([n, res.ok]) });
  assert.equal(r.ok, true);
  assert.equal(r.reply, "Aap ka gratuity AED 12,517.81 banta hai.");
  assert.equal(calls[0].url, "https://example.test/v1/chat/completions");
  assert.equal(calls[0].auth, "Bearer k");
  assert.equal(calls[0].body.messages[0].content, SYSTEM_PROMPT);
  const toolMsg = calls[1].body.messages.find((m) => m.role === "tool");
  assert.equal(JSON.parse(toolMsg.content).gratuity.amount, 12517.81);
  assert.deepEqual(seen, [["calculate_dues", true]]);
});

test("bad tool arguments come back as a refusal, not a crash", async () => {
  const { fetchFn, calls } = fakeModel([
    { content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "calculate_dues", arguments: "{bad" } }] },
    { content: "Sorry, let me ask again." },
  ]);
  const r = await runAgent([{ role: "user", content: "x" }], settings, { fetchFn });
  assert.equal(r.ok, true);
  assert.match(calls[1].body.messages.at(-1).content, /not valid JSON/);
});

test("a refused key gives a plain reason", async () => {
  const r = await runAgent([{ role: "user", content: "x" }], settings, { fetchFn: async () => ({ ok: false, status: 401 }) });
  assert.match(r.reason, /key/);
});

test("stops after too many steps", async () => {
  const loop = { content: "", tool_calls: [{ id: "c", type: "function", function: { name: "get_rules", arguments: "{}" } }] };
  const { fetchFn } = fakeModel(Array(10).fill(loop));
  const r = await runAgent([{ role: "user", content: "x" }], settings, { fetchFn, maxSteps: 3 });
  assert.equal(r.ok, false);
});

test("tools match what runTool knows, and the prompt keeps IDs out", () => {
  for (const t of TOOLS) assert.notEqual(runTool(t.function.name, {}).reason?.startsWith("There is no tool"), true);
  assert.equal(runTool("nope").ok, false);
  assert.match(SYSTEM_PROMPT, /Never ask for an Emirates ID/);
  assert.match(SYSTEM_PROMPT, /Never work out money yourself/);
  const letter = runTool("draft_letter", { startDate: "2019-03-01", endDate: "2026-11-30", basicMonthly: 2000, employerName: "SAMPLE Co" });
  assert.match(letter.text, /SAMPLE Co/);
});
