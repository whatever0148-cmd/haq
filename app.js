// Haq page: the calculator form, the letter, and the chat. All text from the model is shown as text.
import { computeDues, aed, RULES } from "./dues.js";
import { draftLetter, HELP } from "./letter.js";
import { runAgent, PROVIDERS } from "./agent.js";
import { SAMPLES } from "./samples.js";

const $ = (id) => document.getElementById(id);
const FIELDS = ["startDate", "endDate", "basicMonthly", "totalMonthly", "unpaidAbsenceDays", "partTimePercent", "unusedLeaveDays", "unpaidSalaryAmount", "noticeDays", "noticeServedDays", "noticeGivenBy", "amountOwedToEmployer", "offeredAmount", "dailyWageMethod"];
const NUMERIC = new Set(["basicMonthly", "totalMonthly", "unpaidAbsenceDays", "partTimePercent", "unusedLeaveDays", "unpaidSalaryAmount", "noticeDays", "noticeServedDays", "amountOwedToEmployer", "offeredAmount"]);
let lastDues = null;
let sampleIndex = 0;

function readForm() {
  const input = {};
  for (const f of FIELDS) {
    const v = $("f-" + f).value.trim();
    if (v === "") continue;
    input[f] = NUMERIC.has(f) ? Number(v) : v;
  }
  return input;
}

function writeForm(input) {
  for (const f of FIELDS) $("f-" + f).value = input[f] ?? (f === "dailyWageMethod" ? "30" : "");
}

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function showDues(input) {
  const dues = computeDues(input);
  $("dues-error").hidden = true;
  if (!dues.ok) {
    $("dues-error").textContent = dues.reason;
    $("dues-error").hidden = false;
    return dues;
  }
  lastDues = { dues, input };
  $("net").textContent = dues.netText;
  $("offer").textContent = dues.offer ? dues.offer.text : "";
  $("offer").hidden = !dues.offer;
  const body = $("lines");
  body.replaceChildren();
  const row = (label, explain, amount, minus) => {
    const tr = el("tr");
    const td = el("td", label);
    td.append(el("small", explain));
    tr.append(td, el("td", (minus ? "− " : "") + aed(amount), "amt"));
    body.append(tr);
  };
  for (const l of dues.lines) row(l.label, l.explain, l.amount, false);
  for (const d of dues.deductions) row(d.label, d.explain, d.amount, true);
  $("payby").textContent = dues.payByText;
  $("assumptions").replaceChildren(...dues.assumptions.map((a) => el("li", a)));
  $("estimate").textContent = dues.estimate;
  updateLetter();
  $("result").hidden = false;
  return dues;
}

function updateLetter() {
  if (!lastDues) return;
  const r = draftLetter(lastDues.dues, { workerName: $("l-worker").value, employerName: $("l-employer").value, endDate: lastDues.input.endDate });
  $("letter").textContent = r.ok ? r.text : r.reason;
}

// Settings live in sessionStorage only, so the key goes when the tab closes.
function loadSettings() {
  const sel = $("s-provider");
  for (const [id, p] of Object.entries(PROVIDERS)) sel.append(Object.assign(el("option", p.label), { value: id }));
  const saved = JSON.parse(sessionStorage.getItem("haq-settings") || "null");
  const apply = (id, keep) => {
    const p = PROVIDERS[id] || PROVIDERS.custom;
    sel.value = id;
    $("s-base").value = keep?.baseUrl ?? p.baseUrl;
    $("s-model").value = keep?.model ?? p.model;
    $("s-keypage").textContent = p.keyPage ? `Make a key at ${p.keyPage}` : "";
  };
  apply(saved?.provider || "gemini", saved);
  $("s-key").value = saved?.apiKey || "";
  sel.addEventListener("change", () => { apply(sel.value); saveSettings(); });
  for (const id of ["s-base", "s-model", "s-key"]) $(id).addEventListener("change", saveSettings);
  $("s-clear").addEventListener("click", () => { $("s-key").value = ""; saveSettings(); });
}

function saveSettings() {
  sessionStorage.setItem("haq-settings", JSON.stringify({ provider: $("s-provider").value, baseUrl: $("s-base").value.trim(), model: $("s-model").value.trim(), apiKey: $("s-key").value.trim() }));
}

function settings() {
  return { baseUrl: $("s-base").value.trim(), model: $("s-model").value.trim(), apiKey: $("s-key").value.trim() };
}

const history = [];
function addMsg(text, cls) {
  const m = el("div", text, "msg " + cls);
  $("log").append(m);
  $("log").scrollTop = $("log").scrollHeight;
  return m;
}

async function send(text) {
  $("chat-error").hidden = true;
  history.push({ role: "user", content: text });
  addMsg(text, "user");
  const waiting = addMsg("Working it out…", "tool");
  const r = await runAgent(history, settings(), {
    onTool: (name, args, result) => {
      addMsg(`Used ${name}${result.ok === false ? ": " + result.reason : ""}`, "tool");
      if (name === "calculate_dues" && result.ok) { writeForm({ dailyWageMethod: "30", ...args }); showDues(args); }
    },
  });
  waiting.remove();
  if (!r.ok) {
    history.pop();
    $("chat-error").textContent = r.reason;
    $("chat-error").hidden = false;
    if (/Settings/.test(r.reason)) $("settings").open = true;
    return;
  }
  history.splice(0, history.length, ...r.messages);
  addMsg(r.reply, "bot");
  if (r.warning) addMsg(r.warning, "warn");
}

function start() {
  $("sources").replaceChildren(...RULES.sources.map((s) => {
    const li = el("li");
    const a = el("a", s.title);
    a.href = s.url; a.rel = "noopener"; a.target = "_blank";
    li.append(a, document.createTextNode(` (checked ${RULES.checkedOn})`));
    return li;
  }));
  $("not-covered").replaceChildren(...RULES.notCovered.map((t) => el("li", t)));
  $("help").textContent = `Complain to MOHRE through ${HELP.ways.join(", ")}. ${HELP.advice} ${HELP.limit}`;
  $("dues-form").addEventListener("submit", (e) => { e.preventDefault(); showDues(readForm()); });
  $("sample").addEventListener("click", () => {
    const s = SAMPLES[sampleIndex++ % SAMPLES.length];
    writeForm(s.input);
    showDues(s.input);
    $("net").textContent = s.title + ". " + $("net").textContent;
  });
  for (const id of ["l-worker", "l-employer"]) $(id).addEventListener("input", updateLetter);
  $("copy").addEventListener("click", () => navigator.clipboard?.writeText($("letter").textContent));
  loadSettings();
  addMsg("Assalam o alaikum, namaste, hello. Tell me when you started and finished your job and your basic wage, and I will work out what you are owed.", "bot");
  $("chat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const t = $("chat-input").value.trim();
    if (!t) return;
    $("chat-input").value = "";
    send(t);
  });
}

if (typeof document !== "undefined") start();
