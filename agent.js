// Haq assistant: an LLM that talks with the worker in their own language and calls the
// calculator for every number. Works with any OpenAI-compatible chat API and the visitor's own key.
import { computeDues, leaveEarned, RULES } from "./dues.js";
import { draftLetter, HELP } from "./letter.js";
import { unbackedAmounts } from "./verify.js";

export const SYSTEM_PROMPT = `You are Haq, a helper for private-sector workers in the UAE whose job has ended or is ending.
You find out what they are owed at the end of service: gratuity, pay for unused leave, unpaid wages and notice pay.

How you work:
- Reply in the language the worker writes in (for example Urdu, Hindi, Malayalam, Tagalog, Bengali, Arabic or English), in short, plain sentences. Many workers read on a phone.
- Never work out money yourself. Always call calculate_dues, and use leave_earned when they don't know their unused leave. Repeat the numbers exactly as the tool gives them, in AED.
- Ask for what is missing, one or two things at a time: first and last day of work, last basic monthly wage, full monthly wage with allowances, unpaid absence days, unused leave days, wages not yet paid, notice, and who ended the contract.
- Never ask for an Emirates ID, passport, labour card or visa number, phone number or bank details. You don't need them.
- If the employer has already offered an amount, pass it as offeredAmount and give the comparison.
- If they are a domestic worker, a UAE national, or work under DIFC or ADGM rules, say this calculator does not cover them and why, and don't calculate.
- Say the assumptions the tool lists, and that this is an estimate from the official rules, not legal advice.
- If they want to ask the employer, call draft_letter. If the employer will not pay, call get_help and tell them how to complain to MOHRE.
- Don't promise what a court or MOHRE will decide. Arbitrary-dismissal compensation is set by a court and is not in the calculator.
- Be kind. People asking this are often worried about money and their visa.`;

const DUES_PROPS = {
  startDate: { type: "string", description: "First day of work, YYYY-MM-DD" },
  endDate: { type: "string", description: "Last day of work, YYYY-MM-DD" },
  basicMonthly: { type: "number", description: "Last basic wage a month, AED" },
  totalMonthly: { type: "number", description: "Last full wage a month with allowances, AED" },
  unpaidAbsenceDays: { type: "integer", description: "Days of unpaid leave or absence in the whole service" },
  partTimePercent: { type: "number", description: "Part-time hours as a percent of full time" },
  unusedLeaveDays: { type: "number", description: "Annual leave days earned and not taken" },
  unpaidSalaryAmount: { type: "number", description: "Wages earned and not yet paid, AED" },
  noticeDays: { type: "integer", description: "Notice days in the contract, 30-90" },
  noticeServedDays: { type: "integer", description: "Notice days actually given" },
  noticeGivenBy: { type: "string", enum: ["employer", "worker"], description: "Who ended the contract" },
  amountOwedToEmployer: { type: "number", description: "Loans or advances owed to the employer, AED" },
  offeredAmount: { type: "number", description: "Final settlement the employer offered, AED, to compare" },
  dailyWageMethod: { type: "string", enum: ["30", "365"], description: "Day's wage as monthly/30 (default) or monthly*12/365" },
};

export const TOOLS = [
  { type: "function", function: { name: "calculate_dues", description: "Work out end-of-service dues under UAE law. Returns each line, deductions, the net total, the date payment is due and the assumptions.", parameters: { type: "object", properties: DUES_PROPS, required: ["startDate", "endDate", "basicMonthly"] } } },
  { type: "function", function: { name: "leave_earned", description: "Annual leave earned in the last, unfinished year of service, minus leave taken.", parameters: { type: "object", properties: { startDate: DUES_PROPS.startDate, endDate: DUES_PROPS.endDate, takenDays: { type: "number", description: "Leave already taken in that year" } }, required: ["startDate", "endDate"] } } },
  { type: "function", function: { name: "draft_letter", description: "Draft a polite letter to the employer asking for the dues. Takes the same inputs as calculate_dues, plus optional names.", parameters: { type: "object", properties: { ...DUES_PROPS, workerName: { type: "string" }, employerName: { type: "string" } }, required: ["startDate", "endDate", "basicMonthly"] } } },
  { type: "function", function: { name: "get_rules", description: "The official rules the calculator uses and where they come from.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "get_help", description: "How to complain to MOHRE if the employer does not pay.", parameters: { type: "object", properties: {} } } },
];

/**
 * Run one tool locally.
 *
 * :param name: The tool's name.
 * :param args: Its arguments, already parsed.
 * :return: A plain object result.
 */
export function runTool(name, args = {}) {
  switch (name) {
    case "calculate_dues": return computeDues(args);
    case "leave_earned": return leaveEarned(args);
    case "draft_letter": {
      const dues = computeDues(args);
      if (!dues.ok) return dues;
      return { ...draftLetter(dues, { ...args, endDate: args.endDate }), net: dues.net };
    }
    case "get_rules": return { ok: true, ...RULES };
    case "get_help": return { ok: true, ...HELP };
    default: return { ok: false, reason: `There is no tool called ${name}.` };
  }
}

/**
 * Talk to the model until it answers in words, running its tool calls locally.
 *
 * :param history: Chat messages so far, without the system prompt.
 * :param settings: {baseUrl, apiKey, model}.
 * :param options: {fetchFn, maxSteps, onTool}.
 * :return: {ok, messages, reply, warning?} or {ok: false, reason}. A reply with a money amount that no
 *   tool returned goes back to the model once; if it is still there, warning says so.
 */
export async function runAgent(history, settings, { fetchFn = globalThis.fetch, maxSteps = 6, timeoutMs = 60000, onTool } = {}) {
  const { baseUrl, apiKey, model } = settings || {};
  if (!baseUrl || !apiKey || !model) return { ok: false, reason: "Add an API address, key and model in Settings first." };
  const url = baseUrl.replace(/\/+$/, "") + "/chat/completions";
  const messages = [...history];
  let corrected = false;
  for (let step = 0; step < maxSteps; step += 1) {
    let res;
    try {
      res = await fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages.map(({ draft, ...m }) => m)], tools: TOOLS, temperature: 0.2 }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      if (e?.name === "TimeoutError") return { ok: false, reason: "The model took too long to answer. Please try again." };
      return { ok: false, reason: "Could not reach the model. Check the address and your connection." };
    }
    if (!res.ok) {
      return { ok: false, reason: res.status === 401 || res.status === 403 ? "The model refused the key. Check it in Settings." : res.status === 429 ? "The model is busy or its free limit is used up. Wait a minute and try again." : `The model answered with error ${res.status}.` };
    }
    let data;
    try { data = await res.json(); } catch { return { ok: false, reason: "The model sent an answer that could not be read." }; }
    const msg = data?.choices?.[0]?.message;
    if (!msg) return { ok: false, reason: "The model sent an empty answer." };
    const calls = msg.tool_calls || [];
    if (!calls.length) {
      const reply = msg.content ?? "";
      const invented = unbackedAmounts(reply, messages);
      if (invented.length && !corrected) {
        // Ask once for a rewrite. This exchange is not kept in the conversation.
        corrected = true;
        messages.push({ role: "assistant", content: reply, draft: true }, { role: "user", draft: true, content: `Check: no tool returned these amounts: AED ${invented.join(", AED ")}. Call calculate_dues if you need a number, then answer again using only amounts from tool results.` });
        continue;
      }
      const kept = messages.filter((m) => !m.draft);
      kept.push({ role: "assistant", content: reply });
      return { ok: true, messages: kept, reply, ...(invented.length ? { warning: `Haq's calculator did not produce ${invented.map((n) => "AED " + n.toLocaleString("en-US")).join(" or ")}. Trust the table below, not that amount.` } : {}) };
    }
    messages.push({ role: "assistant", content: msg.content ?? "", ...(calls.length ? { tool_calls: calls } : {}) });
    for (const call of calls) {
      let args = {};
      try { args = call.function?.arguments ? JSON.parse(call.function.arguments) : {}; } catch { args = null; }
      const result = args === null ? { ok: false, reason: "The tool arguments were not valid JSON." } : runTool(call.function?.name, args);
      if (onTool) onTool(call.function?.name, args, result);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  return { ok: false, reason: "The assistant took too many steps. Please ask again more simply.", messages };
}

/** Ready-made settings (Gemini OpenAI-compatible endpoint, read 2026-12-18). The visitor uses their own key. */
export const PROVIDERS = {
  gemini: { label: "Google Gemini API", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.8-flash", keyPage: "https://aistudio.google.com/apikey" },
  custom: { label: "Other OpenAI-compatible API", baseUrl: "", model: "", keyPage: "" },
};
