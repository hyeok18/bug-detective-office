/* 탐정 도일남의 버그 사무소 - 화면 */
"use strict";

// ------------------------------------------------------------------
// 0. 작은 도우미
// ------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function weightedPick(items, weightOf) {
  const ws = items.map((it) => Math.max(0.01, weightOf(it)));
  let r = Math.random() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}

const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
const SMOOTH = REDUCED ? "auto" : "smooth"; // 움직임 줄이기를 켠 사람에게는 바로 이동한다
async function loadJSON(url) {
  for (let again = 0; ; again++) { // 잠깐 끊긴 것이면 조금 뒤에는 된다
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url + " " + r.status);
      return await r.json();
    } catch (e) {
      if (again === 2) throw e;
      await new Promise((ok) => setTimeout(ok, 600 + again * 1200));
    }
  }
}
let toastTimer = 0;
const BROWN_FACE = '<img class="face" src="assets/brown-small.png" alt="브라운:" width="20" height="20"> ';
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 4500);
}

function b64encode(str) { return btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function b64decode(b64) {
  const s = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

// ------------------------------------------------------------------
// 1. 파이썬 엔진 (Web Worker)
// ------------------------------------------------------------------
const OLD_BROWSER = "이 브라우저는 오래돼서 파이썬을 켤 수 없어요. 휴대폰이나 브라우저를 업데이트하거나, 최신 크롬·사파리·엣지에서 열어 주세요.";
const engine = {
  worker: null, ready: null, seq: 0, pending: new Map(),
  start() {
    this.worker = new Worker("worker.js", { type: "module" });
    this.ready = new Promise((resolve, reject) => {
      const fail = (text, why = "") => { // 다음에 부를 때 처음부터 다시 받아 본다
        // 파일은 받았는데 브라우저가 못 읽는 경우: 인터넷 탓이 아니다
        const old = /CompileError|LinkError|SyntaxError|is not a (function|constructor)|is not defined/.test(why) && !/network|fetch|HTTP/i.test(why);
        if (old) text = OLD_BROWSER;
        setStatus("err", text + " (" + why + ")");
        this.ready = null;
        this.worker.terminate();
        reject(Object.assign(new Error("load"), { load: true, old }));
      };
      this.worker.onerror = (ev) => fail("파이썬 엔진을 불러오지 못했어요. 인터넷 연결을 확인하고, 계속 안 되면 최신 크롬이나 엣지에서 열어 주세요.", ev.message || "worker error");
      this.worker.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === "ready") { resolve(); setStatus("ok"); }
        else if (m.type === "fatal") fail("파이썬 엔진을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 보세요.", m.message);
        else if (m.type === "result") {
          const p = this.pending.get(m.id);
          if (!p) return;
          this.pending.delete(m.id);
          clearTimeout(p.timer);
          if (m.error) { p.reject(new Error(m.error)); this.restart(); } // 파이썬 자체가 쓰러졌으니 새로 켠다
          else p.resolve(m.data);
        }
      };
    });
    this.ready.catch(() => { /* 부르는 쪽에서 알린다 */ });
  },
  restart() {
    this.worker.terminate();
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error("restart")); }
    this.pending.clear();
    setStatus("load");
    this.start();
  },
  async call(req, timeoutMs = 10000) {
    if (!this.ready) { if (this.worker) setStatus("load"); this.start(); }
    await this.ready;
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // 화면이 멈추지 않게 일꾼을 새로 띄운다
        this.pending.delete(id);
        this.restart();
        reject(new Error("timeout"));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, req });
    });
  },
};
// 실행이 안 된 까닭: 파이썬을 못 받았으면 그렇게 말하고, 아니면 코드 이야기를 한다
const whyStopped = (e, text) => (e.old ? OLD_BROWSER : e.load ? "파이썬을 아직 불러오지 못했어요. 인터넷 연결을 확인하고 잠시 뒤에 다시 눌러 주세요." : text);

function setStatus(kind, text) {
  const el = $("#engine-status");
  el.className = "engine-status" + (kind === "ok" ? " ok" : kind === "err" ? " err" : "");
  if (text) el.textContent = text;
  else if (kind === "ok") el.textContent = "파이썬 준비 끝";
  else if (kind === "load") el.textContent = "파이썬 엔진을 다시 불러오는 중이에요…";
}

// ------------------------------------------------------------------
// 2. 저장 (이 브라우저에만)
// ------------------------------------------------------------------
const STORE_KEY = "bug-detective-office-v1";
const store = {
  data: null,
  load() {
    try { this.data = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { this.data = {}; }
    // 저장된 글이 망가졌어도 사이트는 열려야 한다. 모양이 다른 칸만 버린다.
    const d = this.data = Object(this.data), good = (v) => v && typeof v === "object" && !Array.isArray(v);
    for (const k of ["stats", "errorsMet", "solved", "quiz", "team"]) if (d[k] !== undefined && !good(d[k])) delete d[k];
    for (const k of ["stats", "errorsMet", "quiz"]) for (const x in d[k]) if (!good(d[k][x])) delete d[k][x];
    for (const x in d.stats) for (const n of ["attempts", "solo", "helped", "wrongPicks", "wrongMotives"]) d.stats[x][n] = Number(d.stats[x][n]) || 0;
    for (const k of ["myPrograms", "history", "exams", "weeks", "again"]) if (d[k] !== undefined) d[k] = Array.isArray(d[k]) ? d[k].filter(good) : [];
    d.weeks = d.weeks?.filter((w) => [w.snippets, w.concepts, w.files, w.solved, w.ran].every(Array.isArray));
    if (d.team && !Array.isArray(d.team.done)) delete d.team;
    this.data.stats ||= {}; this.data.errorsMet ||= {}; this.data.myPrograms ||= []; this.data.history ||= [];
    this.data.again ||= []; // 틀리거나 도움받아 푼 사건: { key, kind, why }. 혼자 한 번에 풀면 빠진다
    this.data.solved ||= {}; // 기본 사건 코드 id → 해결한 횟수
    return this;
  },
  save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.data)); this.failed = false; }
    catch { if (!this.failed) toast("기록을 저장하지 못했어요. 브라우저의 저장 공간이 꽉 찼거나 막혀 있어요."); this.failed = true; }
  },
  // 다른 탭에서 푼 기록을 받아 온다. 그러지 않으면 이 탭이 저장할 때 다른 탭의 기록을 덮어쓴다.
  sync() {
    if (this.failed || JSON.stringify(this.data) === keep.get(STORE_KEY)) return;
    this.load();
    emit("synced");
  },
  kindStat(kind) { return (this.data.stats[kind] ||= { attempts: 0, solo: 0, helped: 0, wrongPicks: 0, wrongMotives: 0 }); },
};

// ------------------------------------------------------------------
// 3. 상태
// ------------------------------------------------------------------
const state = {
  programs: [], course: [], kinds: {}, similar: {}, errorGuide: [], buildCache: new Map(),
  cur: null,          // 지금 풀고 있는 사건
  makerLast: null,    // 메이커에서 마지막으로 만든 결과
};

// ------------------------------------------------------------------
// 4. 화면 이동
// ------------------------------------------------------------------
const TITLES = { cases: "사건 받기", case: "수사 중", team: "합동 수사", predict: "결과 맞히기", class: "수업 자료로 공부", maker: "내 코드로 사건 만들기", journal: "수사 일지", dictionary: "에러 사전", hack: "해커 놀이터" };
function show(view, arg) {
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
  $$(".menu a").forEach((a) => a.classList.toggle("active", a.dataset.nav === (view === "team" ? "cases" : view)));
  document.title = (TITLES[view] ? TITLES[view] + " - " : "") + "탐정 도일남의 버그 사무소";
  window.scrollTo({ top: 0 });
  if (view !== "case") document.body.classList.remove("practice");
  emit("view", { view });
  if (view === "hack") { if (typeof hackEnter === "function") hackEnter(); } else if (typeof hackLeave === "function") hackLeave();
  if (view === "home") { bootHome(); renderHome(); }
  if (view === "class") renderClass(arg);
  if (view === "cases") renderPrograms();
  if (view === "team") renderTeam(arg);
  if (view === "journal") renderJournal();
  if (view === "dictionary") renderDictionary();
}

function route() {
  const h = location.hash.slice(1);
  if (h.startsWith("share=")) { openShared(h.slice(6)); return; }
  if (h === "team" || h.startsWith("team/")) { show("team", h.slice(5)); return; }
  if (h === "class" || h.startsWith("class/")) { show("class", h.slice(6)); return; }
  const view = ["home", "cases", "predict", "maker", "journal", "dictionary", "hack"].includes(h) ? h : (h === "case" && state.cur ? "case" : "home");
  show(view);
}

// ------------------------------------------------------------------
// 5. 사건 고르기
// ------------------------------------------------------------------
function programKey(p) { return p.id || ("my:" + p.title + ":" + p.code.length); }

const caseFiles = {};
const caseFile = (id) => (caseFiles[id] ||= loadJSON(`data/cases/${id}.json`).catch((e) => { delete caseFiles[id]; throw e; }));
async function buildFor(prog) {
  const key = programKey(prog) + "|" + prog.code;
  if (state.buildCache.has(key)) return state.buildCache.get(key);
  // 기본 사건은 미리 만들어 둔 파일을 읽는다. 파이썬 엔진을 기다리지 않고 바로 시작할 수 있다.
  const res = prog.kinds
    ? await caseFile(prog.id)
    : await engine.call({ action: "build", code: prog.code, inputs: prog.inputs || [], files: prog.files || {} }, 20000);
  state.buildCache.set(key, res);
  return res;
}

function totalSolved() {
  return Object.values(store.data.stats).reduce((a, s) => a + s.solo + s.helped, 0);
}

// 어느 코드에서나 나오는 기호 실수. 익숙해지면 그 개념에서만 나오는 실수를 더 자주 낸다.
const COMMON_KINDS = new Set(["curly_quote", "quote_pair", "paren", "comma", "capital", "name_typo", "indent_in", "quoted_var"]);
function kindWeight(kind, weakMode) {
  const s = store.data.stats[kind] || { attempts: 0, solo: 0, helped: 0, wrongPicks: 0, wrongMotives: 0 };
  const miss = s.wrongPicks + s.wrongMotives + s.helped * 2;
  if (weakMode) return 0.2 + miss * 2 / (s.attempts + 1) + (s.attempts === 0 ? 0.3 : 0);
  const w = 1 + miss / (s.attempts + 1) + (s.attempts === 0 ? 0.5 : 0) - Math.min(0.6, s.solo * 0.1);
  return COMMON_KINDS.has(kind) && totalSolved() >= 5 ? w * 0.35 : w;
}

// 다음에 풀 코드: 지금 개념을 두 개 풀 때까지 이어 가고, 그다음 개념으로 넘어간다.
const CONCEPT_GOAL = 2;
const programsOf = (concept) => state.programs.filter((p) => p.concept === concept);
const solvedIn = (concept) => programsOf(concept).filter((p) => store.data.solved[p.id]).length;
function nextProgram(from) {
  const start = Math.max(0, state.course.indexOf(from));
  const order = state.course.slice(start).concat(state.course.slice(0, start));
  const concept = order.find((c) => solvedIn(c) < CONCEPT_GOAL);
  const pool = concept ? programsOf(concept).filter((p) => !store.data.solved[p.id]) : state.programs;
  const least = Math.min(...pool.map((p) => store.data.solved[p.id] || 0));
  return pick(pool.filter((p) => (store.data.solved[p.id] || 0) === least));
}

// 날짜로 정하는 오늘의 사건: 같은 날에는 누구나 같은 사건을 받는다.
const todayKey = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
async function dailyCase() {
  const day = todayKey();
  const n = (day * 7919) % 100003;
  const prog = state.programs[n % state.programs.length];
  const res = await buildFor(prog).catch(() => null);
  if (!res) { toast("오늘의 사건을 불러오지 못했어요. 인터넷 연결을 확인해 주세요."); return; }
  const logic = res.cases.filter((c) => !COMMON_KINDS.has(c.kind));
  const pool = logic.length ? logic : res.cases;
  openCase(prog, pool[n % pool.length], { daily: day });
}

const RANKS = [[0, "견습 탐정"], [3, "새내기 탐정"], [10, "동네 탐정"], [25, "베테랑 탐정"], [50, "버그 전문 탐정"], [100, "명탐정"]];
function rankInfo(n = totalSolved()) {
  const i = RANKS.findLastIndex(([need]) => n >= need);
  return { name: RANKS[i][1], next: RANKS[i + 1]?.[1], left: RANKS[i + 1] ? RANKS[i + 1][0] - n : 0, from: RANKS[i][0], to: RANKS[i + 1]?.[0] };
}

async function startCase(prog, opts = {}) {
  showLoadingCase(prog);
  let res;
  try { res = await buildFor(prog); } catch (e) { toast("사건을 만들지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요."); location.hash = "cases"; show("cases"); return; }
  if (!res.ok || !res.cases.length) { toast("이 코드로는 사건을 만들 수 없었어요."); location.hash = "cases"; show("cases"); return; }
  let pool = res.cases;
  if (opts.kind) pool = pool.filter((c) => c.kind === opts.kind);
  // 처음 몇 사건은 에러가 나는 쉬운 사건부터
  if (!opts.kind && totalSolved() < 3 && pool.some((c) => c.level === 1)) pool = pool.filter((c) => c.level === 1);
  if (!pool.length) pool = res.cases;
  const kinds = [...new Set(pool.map((c) => c.kind))];
  const kind = weightedPick(kinds, (k) => kindWeight(k, opts.weak));
  const c = { ...pick(pool.filter((x) => x.kind === kind)), present: [...new Set(res.cases.map((x) => x.kind))] };
  openCase(prog, c, opts);
}

async function kindCase(kind) {
  const all = state.programs.filter((p) => p.kinds.includes(kind));
  if (all.length) startCase(pick(all), { kind });
}

async function randomCase(weak = false) {
  const all = state.programs.concat(store.data.myPrograms);
  if (!all.length) { toast("사건 파일을 불러오지 못했어요. 새로고침해 주세요."); return; }
  if (!weak) { startCase(pick(all), {}); return; }
  // 약점 모드: 약한 종류를 먼저 고르고 그 종류가 나오는 코드를 찾는다
  const kindsByWeak = Object.keys(state.kinds).sort((a, b) => kindWeight(b, true) - kindWeight(a, true));
  for (const k of kindsByWeak.slice(0, 4)) {
    const shuffled = all.slice().sort(() => Math.random() - 0.5);
    for (const p of shuffled) {
      if (p.kinds && !p.kinds.includes(k)) continue;
      const res = await buildFor(p).catch(() => null);
      if (res && res.ok && res.cases.some((c) => c.kind === k)) { startCase(p, { kind: k, weak: true }); return; }
    }
  }
  startCase(pick(all), { weak: true });
}

// ------------------------------------------------------------------
// 6. 사건 화면
// ------------------------------------------------------------------
function showLoadingCase(prog) {
  show("case");
  $("#case-title").textContent = prog.title + " — 사건 준비 중…";
  $("#case-concept").textContent = prog.concept || "내 코드";
  $("#case-level").textContent = "";
  say("사건 파일을 정리하고 있어요. 잠깐만요!");
  $("#code-view").innerHTML = "";
  $("#scene").innerHTML = '<p class="muted">준비 중…</p>';
}

// 따다닥 타자 효과: HTML 태그는 그대로 두고 글자만 한 자씩 보여 준다.
const typingJobs = new WeakMap();
function typeInto(el, html, cps = 90) {
  const prev = typingJobs.get(el); if (prev) prev.stop();
  el.innerHTML = html;
  if (REDUCED) return;
  const nodes = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) nodes.push([walk.currentNode, walk.currentNode.textContent]);
  nodes.forEach(([n]) => (n.textContent = ""));
  let i = 0, done = false, timer = 0;
  const total = nodes.reduce((a, [, t]) => a + t.length, 0);
  const finish = () => { if (done) return; done = true; clearInterval(timer); nodes.forEach(([n, t]) => (n.textContent = t)); el.classList.remove("typing"); el.removeEventListener("click", finish); typingJobs.delete(el); };
  const step = Math.max(1, Math.round(cps / 30));
  el.classList.add("typing");
  el.addEventListener("click", finish);
  timer = setInterval(() => {
    i += step;
    let left = i;
    for (const [n, t] of nodes) { const k = Math.min(t.length, Math.max(0, left)); n.textContent = t.slice(0, k); left -= t.length; }
    if (i >= total) finish();
  }, 33);
  typingJobs.set(el, { stop: finish });
}
function say(html) {
  typeInto($("#brown-say"), glossHTML(html));
  $("#brown-live").textContent = html.replace(/<br>/g, " ").replace(/<[^>]*>/g, ""); // 화면 읽어 주는 프로그램용
}
// 다른 파일(길잡이, 수업 자료)이 사건 진행을 알 수 있게 알린다.
const emit = (type, detail = {}) => document.dispatchEvent(new CustomEvent("bdo:" + type, { detail }));

// 키보드로 풀 때, 누른 단추가 사라지면 초점이 화면 맨 위로 튄다. 다음에 할 일로 옮겨 준다.
let byKeyboard = false, focusTimer = 0;
document.addEventListener("keydown", () => { byKeyboard = true; }, true);
document.addEventListener("pointerdown", () => { byKeyboard = false; }, true);
function focusNext(selector, always = false) {
  clearTimeout(focusTimer);
  if (!byKeyboard) return;
  focusTimer = setTimeout(() => {
    const el = $(selector), now = document.activeElement;
    if (!el || (!always && now && now !== document.body && now.offsetParent && !now.disabled)) return;
    if (el.tabIndex < 0) el.tabIndex = -1;
    el.focus({ preventScroll: true });
  }, 60);
}
document.addEventListener("bdo:view", () => focusNext(".view.active :is(h1, h2)"));
document.addEventListener("bdo:ran", () => focusNext('#code-view .code-line[role="button"]'));
document.addEventListener("bdo:picked", () => focusNext("#motive-options .option"));
document.addEventListener("bdo:solved", () => focusNext("#solved-panel h3", true));
document.addEventListener("bdo:case-solved", () => focusNext("#solved-panel h3", true));

function setStep(n) {
  state.cur.step = n;
  $("#view-case").dataset.step = n;
  $$("#case-steps li").forEach((li) => {
    const s = Number(li.dataset.step);
    li.className = s < n ? "done" : s === n ? "now" : "";
    if (s === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  });
  saveSession();
}

// 새로고침하거나 실수로 뒤로 가도 풀던 사건을 이어 할 수 있게, 이 탭에만 잠깐 적어 둔다.
const SESSION_KEY = "bug-detective-office-case";
function saveSession() {
  const cur = state.cur;
  if (!cur || cur.practice) return;
  try {
    if (cur.solved) { sessionStorage.removeItem(SESSION_KEY); return; }
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      prog: cur.prog, c: cur.c, opts: cur.opts, step: cur.step, ran: cur.ran, clue: cur.clue, helped: cur.helped,
      wrongPicks: cur.wrongPicks, wrongMotives: cur.wrongMotives, edit: cur.step === 5 ? $("#editor").value : null,
    }));
  } catch { /* 저장이 안 되면 이어 하기만 안 될 뿐이다 */ }
}
// 풀다가 다른 화면으로 간 사건. 메뉴를 눌렀다고 풀던 것을 잃지 않게 한다.
function pendingCase() {
  if (state.cur) return state.cur.solved || state.cur.practice || state.cur.opts.team ? null : state.cur;
  try { const s = JSON.parse(sessionStorage.getItem(SESSION_KEY)); return s?.c?.culprits && !s.opts?.team ? s : null; } catch { return null; }
}
const continueLabel = (next) => {
  const left = pendingCase();
  return left ? `풀던 사건 계속: ${left.prog.title}` : !totalSolved() ? "첫 사건 맡기" : next ? `이어서 수사하기: ${next}` : "이어서 수사하기";
};
function resumeCase() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch { /* 없음 */ }
  if (!saved?.c?.culprits) return false;
  openCase(saved.prog, saved.c, saved.opts);
  const cur = state.cur;
  if (saved.ran) runCase(true);
  for (let i = 0; i < Math.min(saved.clue, 2); i++) giveClue();
  Object.assign(cur, { clue: saved.clue, wrongPicks: saved.wrongPicks, wrongMotives: saved.wrongMotives, helped: saved.helped });
  if (saved.step === 4) pickLine(cur.c.culprits[0]);
  if (saved.step === 5) {
    goArrest("풀던 사건을 이어서 해요. 틀린 줄을 고치고 <b>▶ 고친 코드 실행하기</b>를 눌러요.");
    if (saved.edit) setEditor($("#editor"), saved.edit);
  } else say("풀던 사건을 이어서 해요. " + (saved.ran ? "틀렸다고 생각하는 줄을 <b>코드에서 눌러</b> 주세요." : "먼저 <b>▶ 실행해 보기</b>를 눌러 봐요."));
  saveSession();
  return true;
}

function openCase(prog, c, opts = {}) {
  state.cur = {
    prog, c, opts, step: 1, clue: 0, wrongPicks: 0, wrongMotives: 0, helped: false, ran: false,
    tutorial: !!opts.tutorial, practice: !!opts.practice, solved: false, motives: null,
  };
  location.hash = "case";
  show("case");
  document.body.classList.toggle("practice", !!opts.practice);
  $("#case-title").textContent = prog.title; // 사건 이름은 답을 알려 주므로 해결한 뒤에 밝힌다
  $("#case-concept").textContent = prog.concept || c.concept;
  $("#case-level").textContent = c.level === 1 ? "실행하면 에러가 나요" : "에러 없이 결과만 틀려요";
  $("#case-level").className = "tag" + (c.level === 2 ? " lv2" : "");
  if (opts.team) $("#case-level").textContent += ` · 합동 수사 ${(store.data.team?.done.length || 0) + 1}/${TEAM_SIZE}`;
  $("#case-story").innerHTML = "<b>" + esc(prog.client || "의뢰인") + "</b>: " + esc(prog.story || "이 코드가 제대로 돌아가지 않아요. 범인을 찾아 주세요!");
  $("#expected-wrap").classList.remove("hidden");
  $("#case-expected").textContent = c.expected || "(출력 없음)";
  $("#clue-list").innerHTML = "";
  $("#btn-clue").textContent = "브라운, 단서 줘!";
  $("#btn-clue").classList.remove("hidden");
  $("#clue-panel").classList.remove("hidden");
  $("#scene").innerHTML = '<p class="muted">아직 실행하지 않았어요. 실행 버튼을 눌러 조사를 시작해요.</p>';
  $("#motive-panel").classList.add("hidden");
  $("#solved-panel").classList.add("hidden");
  $("#editor-wrap").classList.add("hidden");
  $("#code-view").classList.remove("hidden");
  $("#btn-run").classList.remove("hidden");
  $("#code-title").innerHTML = "사건 코드 <i>고장 난 코드</i>";
  renderCode(c.code);
  setStep(1);
  const intro = state.cur.tutorial
    ? "탐정 도일남, 첫 사건이에요! 먼저 <b>의뢰서</b>(문제 설명)를 읽고, <b>▶ 실행해 보기</b> 버튼을 눌러 보세요. 실행하면 무엇이 잘못됐는지 나와요."
    : pick([
      "새 사건이에요! 먼저 <b>▶ 실행해 보기</b>를 눌러 무슨 일이 생기는지 봐요.",
      "의뢰가 들어왔어요. 실행해서 무슨 일이 벌어지는지 봐요!",
      "탐정 도일남, 출동할 시간이에요. 먼저 코드를 실행해 봐요.",
    ]);
  say(intro);
}

function renderCode(code, marks = {}) {
  const raw = code.replace(/\n$/, "").split("\n"), lines = highlightPy(raw.join("\n"));
  const pickable = state.cur?.step === 3;
  const focused = document.activeElement?.closest?.("#code-view .code-line")?.dataset.line; // 키보드로 고르던 자리
  $("#code-view").innerHTML = lines.map((t, i) => {
    const n = i + 1;
    const cls = ["code-line"];
    if (marks.err === n) cls.push("err");
    if ((marks.wrong || []).includes(n)) cls.push("wrong");
    if ((marks.culprit || []).includes(n)) cls.push("culprit");
    if ((marks.hint || []).includes(n)) cls.push("hint");
    return `<div class="${cls.join(" ")}" data-line="${n}"${pickable ? ` role="button" tabindex="0" aria-label="${n}번째 줄 지목하기: ${esc(raw[i].trim() || "빈 줄")}"` : ""}><span class="ln">${n}</span><span class="tx">${t || " "}</span></div>`;
  }).join("");
  if (focused) $(`#code-view [data-line="${focused}"][tabindex]`)?.focus({ preventScroll: true });
  renderSpots();
}

// ── 다섯 곳 중에서 고르기 ──
// 줄 전체에서 찾기 어려울 때, 의심스러운 조각 다섯 곳만 칠해 두고 그중에서 고르게 한다. 한 줄에 한 곳만 칠한다.
const CHUNK = /(?:"[^"]*"|'[^']*'|\S)+/g; // 따옴표 속 빈칸에서는 끊지 않는다
const chunksOf = (line) => [...line.replace(/\s+#.*$/, "").matchAll(CHUNK)].map((m) => [m.index, m.index + m[0].length]);
const indentOf = (line) => line.length - line.trimStart().length;
function changedSpot(bad, good) { // 틀린 줄에서 고칠 곳이 들어 있는 조각
  const whole = [indentOf(bad), bad.trimEnd().length], all = chunksOf(bad);
  if (!all.length || good.includes("\n")) return whole;
  if (indentOf(bad) !== indentOf(good)) return [0, all[0][1]]; // 들여쓰기가 틀렸으면 빈칸까지
  let a = 0, z = 0;
  while (a < bad.length && bad[a] === good[a]) a++;
  while (z < Math.min(bad.length, good.length) - a && bad[bad.length - 1 - z] === good[good.length - 1 - z]) z++;
  const hit = all.filter(([s, e]) => s <= bad.length - z && e >= a);
  return hit.length ? [hit[0][0], hit[hit.length - 1][1]] : whole;
}
const TRAITS = [/["']/, /\d/, /[([]/, /:$/, /^[^\w가-힣"']+$/, /^[\w가-힣.]+$/];
function makeSpots(c) {
  const lines = c.code.trimEnd().split("\n"), n = c.culprits[0], bad = lines[n - 1];
  const from = (l) => [indentOf(l), l.trimEnd().length];
  // 빠진 줄이나 자리가 바뀐 줄은 조각이 아니라 줄 전체가 답이다
  const [s, e] = ["global", "reset", "order"].includes(c.kind) ? from(bad) : changedSpot(bad, c.original);
  const indent = indentOf(bad) !== indentOf(c.original) && s === 0, whole = s === from(bad)[0] && e === from(bad)[1];
  const want = TRAITS.map((re) => re.test(bad.slice(s, e)));
  const rest = lines.flatMap((l, i) => {
    const all = chunksOf(l);
    if (!all.length || /^\s*#/.test(l) || c.culprits.includes(i + 1)) return [];
    const at = ([a, b]) => [{ line: i + 1, s: a, e: b }];
    if (indent) return at([0, all[0][1]]);
    if (whole) return at(from(l));
    // 틀린 조각과 생김새가 비슷한 조각이라야 눈에 띄지 않는다
    const score = ([a, b]) => TRAITS.filter((re, k) => re.test(l.slice(a, b)) === want[k]).length - Math.abs(b - a - (e - s)) / 40;
    return at(all.reduce((x, y) => (score(y) > score(x) ? y : x)));
  });
  if (rest.length < 2) return null; // 줄이 너무 적으면 고를 것이 없다
  return [{ line: n, s, e }, ...shuffle(rest).slice(0, 4)].sort((x, y) => x.line - y.line);
}
function toggleSpots() {
  const cur = state.cur;
  cur.spotsOn = !cur.spotsOn;
  renderCode(cur.c.code, currentMarks());
  if (cur.spotsOn) say(`의심스러운 <b>${cur.spots.length}곳</b>을 칠해 뒀어요. 그중 한 곳이 틀렸어요. 빠진 기호나 빠진 줄 때문일 수도 있으니 <b>칠한 곳의 바로 옆</b>도 봐요.`);
}
function renderSpots() {
  const cur = state.cur, usable = cur && !cur.practice && !cur.opts.team && cur.step === 3; // 합동 수사는 조건이 같아야 해서 뺀다
  if (usable && cur.spots === undefined) cur.spots = makeSpots(cur.c);
  $("#spots").classList.toggle("hidden", !usable || !cur.spots);
  if (!usable || !cur.spots) return;
  const raw = cur.c.code.split("\n"), wrong = cur.wrongLines || [];
  $("#btn-spots").textContent = cur.spotsOn ? "칠한 곳 지우기" : `어려우면 ${cur.spots.length}곳 중에서 고르기`;
  $("#btn-spots").setAttribute("aria-expanded", String(!!cur.spotsOn));
  $("#spot-options").innerHTML = !cur.spotsOn ? "" : cur.spots.map((p, i) =>
    `<button class="option" data-spot="${i}"${wrong.includes(p.line) ? " disabled" : ""}><b>${i + 1}</b> <span class="muted">${p.line}번째 줄</span> <code>${highlightLine(raw[p.line - 1].slice(p.s, p.e).trim())}</code></button>`).join("");
  if (cur.spotsOn) cur.spots.forEach((p, i) => { if (!wrong.includes(p.line)) paintSpot($(`#code-view [data-line="${p.line}"] .tx`), p.s, p.e, i + 1); });
}
// 색을 입힌 줄의 s~e번째 글자를 칠한다. 색 구분 때문에 여러 토막일 수 있다.
function paintSpot(el, s, e, n) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  let at = 0, first = true;
  for (const node of nodes) {
    const size = node.length, from = Math.max(s - at, 0), to = Math.min(e - at, size);
    at += size;
    if (from >= to) continue;
    const range = document.createRange(), mark = document.createElement("mark");
    range.setStart(node, from);
    range.setEnd(node, to);
    mark.className = "spot";
    if (first) mark.dataset.n = n;
    first = false;
    range.surroundContents(mark);
  }
}

function currentMarks() {
  const cur = state.cur;
  return { err: cur.errLine, wrong: cur.wrongLines || [], culprit: cur.step >= 4 ? cur.c.culprits : [], hint: cur.hintLines || [] };
}

function firstDiff(a, b) {
  // 줄 끝의 빈칸과, 실행할 때마다 바뀌는 메모리 주소는 다른 것으로 치지 않는다 (채점과 같은 기준)
  const [al, bl] = [a, b].map((t) => t.replace(/ at 0x[0-9a-f]+/gi, "").split("\n").map((l) => l.trimEnd()));
  for (let i = 0; i < Math.max(al.length, bl.length); i++) if (al[i] !== bl[i]) return i;
  return -1;
}

function sceneHTML(run, expected, explain) {
  let html = "";
  const out = run.output || "";
  if (run.ok) {
    if (out === expected) {
      html += '<div class="label">실행 결과</div><pre class="out">' + esc(out || "(출력 없음)") + "</pre>";
    } else {
      const d = firstDiff(expected, out);
      const outLines = out.replace(/\n$/, "").split("\n").map((l, i) => `<span class="dl${i === d ? " diffline" : ""}">${esc(l) || " "}</span>`).join("");
      html += '<div class="compare"><div><div class="label">원래 나와야 할 결과</div><pre class="out">' + esc(expected) +
        '</pre></div><div><div class="label">실제 결과 (처음 달라진 줄 표시)</div><pre class="out">' + outLines + "</pre></div></div>";
    }
  } else {
    if (out) html += '<div class="label">에러가 나기 전까지 출력</div><pre class="out">' + esc(out) + "</pre>";
    const e = run.error;
    html += '<div class="errbox"><div class="label">파이썬이 남긴 에러 (영어 원문)</div><div class="en">' + esc(e.text) + "</div>";
    if (explain) html += '<div class="ko">' + BROWN_FACE + '쉽게 말하면: <b>' + esc(explain.title) + "</b><br>" + glossHTML(esc(explain.body)) + "</div>";
    html += "</div>";
  }
  return html;
}

function recordError(run, explain) {
  if (run.ok || !run.error || !explain) return;
  const key = run.error.type + "|" + explain.title;
  const m = (store.data.errorsMet[key] ||= { count: 0, example: "" });
  m.count++;
  m.example = run.error.type + ": " + run.error.message;
  store.save();
}

async function runCase(quiet = false) {
  const cur = state.cur;
  if (!cur) return;
  const c = cur.c;
  const run = { ok: !c.error, output: c.actual, error: c.error };
  if (!cur.practice && !quiet) recordError(run, c.explain);
  $("#scene").innerHTML = sceneHTML(run, c.expected, c.explain) +
    (cur.practice || ["SyntaxError", "IndentationError", "TabError"].includes(c.error?.type) ? ""
      : '<button class="btn small" data-action="cctv-case">CCTV로 한 줄씩 돌려 보기</button>');
  cur.errLine = c.error ? c.error.line : null;
  cur.ran = true;
  if (cur.step < 3) setStep(3);
  renderCode(c.code, currentMarks());
  emit("ran");
  if (cur.step === 3) {
    $("#code-view").classList.add("pickable");
    const lead = c.error
      ? "에러가 났어요! 빨간 줄은 파이썬이 문제를 <b>발견한</b> 곳이에요. 진짜 범인은 그 줄이거나 그 위에 있어요."
      : "에러는 없는데 결과가 달라요. 나와야 할 결과와 실제 결과를 비교해 보세요.";
    if (COARSE && !quiet && !cur.practice) $("#scene-panel").scrollIntoView({ behavior: SMOOTH, block: "nearest" });
    say(lead + "<br>틀린 것 같은 줄을 <b>코드에서 눌러</b> 주세요.");
  }
}

const WRONG_RETORTS = [
  "음… 그 줄을 고쳐도 같은 문제가 남을 것 같아요. 다시 살펴봐요.",
  "그 줄은 알리바이가 있어요! 다른 줄을 의심해 봐요.",
  "그 줄은 무죄 같아요. 에러 메시지나 결과가 달라진 곳을 다시 봐요.",
];

// 순서가 뒤바뀐 사건은 두 줄이 함께 범인이다
const culpritText = (c) => (c.culprits.length > 1 ? `${c.culprits.join("번째, ")}번째 줄의 순서가 바뀌었어요` : `${c.culprits[0]}번째 줄이 틀렸어요`);
function pickLine(n) {
  const cur = state.cur;
  if (!cur || cur.step !== 3) return;
  if (cur.c.culprits.includes(n)) {
    cur.wrongLines = [];
    setStep(4);
    $("#code-view").classList.remove("pickable");
    renderCode(cur.c.code, currentMarks());
    say("맞아요, <b>" + n + "번째 줄</b>이 범인이에요! 왜 틀렸을까요? 아래에서 이유(동기)를 골라 주세요.");
    showMotives().then(() => emit("picked"));
    return;
  }
  cur.wrongPicks++;
  emit("wrong-pick", { line: n });
  cur.wrongLines = [...new Set([...(cur.wrongLines || []), n])];
  renderCode(cur.c.code, currentMarks());
  if (cur.errLine === n) {
    say("에러가 <b>발견된</b> 곳은 여기가 맞아요. 하지만 원인은 다른 줄일 수 있어요. 이 줄에서 쓰는 값이나 이름이 <b>어디서 왔는지</b> 위로 거슬러 올라가 봐요.");
  } else {
    say(pick(WRONG_RETORTS) + (cur.clue === 0 ? " 막히면 <b>브라운, 단서 줘!</b>를 눌러 힌트를 받아요." : ""));
  }
}

// '왜 틀렸을까' 보기 3개. 뜻이 겹치는 이유(답이 둘이 되는 것)는 같이 내지 않고, 이 코드에서 생길 법한 이유를 고른다.
const shuffle = (arr) => arr.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
function motivesFor(kind, present) {
  const all = Object.keys(state.kinds), near = (k) => state.similar[k] || [k];
  const wrong = [];
  for (const k of shuffle((present || []).filter((x) => state.kinds[x])).concat(shuffle(all))) {
    if (wrong.length < 2 && !near(kind).includes(k) && !wrong.some((w) => near(w).includes(k))) wrong.push(k);
  }
  return shuffle([kind, ...wrong]).map((k) => ({ text: state.kinds[k].motive, correct: k === kind }));
}

async function showMotives() {
  const cur = state.cur;
  if (!cur.motives) cur.motives = motivesFor(cur.c.kind, cur.c.present || cur.prog.kinds);
  $("#motive-panel").classList.remove("hidden");
  $("#motive-options").innerHTML = cur.motives.map((m, i) =>
    `<button class="option" data-motive="${i}">${esc(m.text)}</button>`).join("");
  $("#motive-panel").scrollIntoView({ behavior: SMOOTH, block: "nearest" });
}

function chooseMotive(i) {
  const cur = state.cur;
  if (!cur || cur.step !== 4) return;
  const m = cur.motives[i];
  const btn = $(`[data-motive="${i}"]`);
  if (m.correct) {
    btn.classList.add("right");
    goArrest("정확해요! 이제 <b>직접 고칠</b> 차례예요. 코드에서 틀린 줄을 고치고 <b>▶ 고친 코드 실행하기</b>를 눌러요.");
  } else {
    cur.wrongMotives++;
    emit("wrong-motive");
    btn.classList.add("no");
    btn.disabled = true;
    say("그건 다른 사건 이야기 같아요. 에러 메시지와 범인 줄을 다시 비교해 봐요.");
  }
}

function goArrest(message) {
  const cur = state.cur;
  setStep(5);
  $$("#motive-options .option").forEach((b) => (b.disabled = true));
  $("#editor-wrap").classList.remove("hidden");
  $("#btn-run").classList.add("hidden");
  $("#code-view").classList.add("hidden");
  $("#code-title").textContent = "직접 고치기 (" + culpritText(cur.c) + ")";
  const ed = $("#editor");
  setEditor(ed, cur.c.code);
  renderCode(cur.c.code, currentMarks());
  say(message);
  // 휴대폰에서는 자판이 갑자기 올라와 화면을 가리지 않게, 커서를 넣지 않고 편집기만 보여 준다.
  if (!cur.practice) setTimeout(() => (COARSE ? $("#editor-wrap").scrollIntoView({ behavior: SMOOTH, block: "center" }) : ed.focus()), 50);
  emit("arrest");
}

async function checkFix() {
  const cur = state.cur;
  if (!cur || cur.solved) return;
  const code = $("#editor").value;
  saveSession();
  say($("#engine-status").classList.contains("ok") ? "고친 코드를 실행해 볼게요…" : "파이썬 엔진을 준비하고 있어요. 준비되면 바로 실행할게요…");
  emit("checking");
  let res;
  try {
    res = await engine.call({ action: "check", code, expected: cur.c.expected, inputs: cur.prog.inputs || [], files: cur.prog.files || {} });
  } catch (e) {
    say(whyStopped(e, "실행이 너무 오래 걸려서 멈췄어요. 혹시 끝나지 않는 반복을 만들지 않았나요?"));
    emit("fix-fail");
    return;
  }
  if (cur.solved) return; // 버튼을 두 번 눌렀을 때
  if (!cur.practice) recordError(res.run, res.explain);
  $("#scene").innerHTML = sceneHTML(res.run, res.solved ? res.run.output : cur.c.expected, res.explain) +
    (res.solved || cur.practice ? "" : '<button class="btn small" data-action="cctv-edit">내가 고친 코드를 CCTV로 보기</button>');
  if (res.solved) { cur.practice ? solvePractice() : solve(code); return; }
  emit("fix-fail");
  const filled = (t) => t.replace(/[ \t\r]+$/gm, "").replace(/\n+/g, "\n").trim();
  const same = filled(code) === filled(cur.c.code); // 고친 데가 없으면 편집기에 머문다
  if (COARSE && !same) $("#scene-panel").scrollIntoView({ behavior: SMOOTH, block: "center" });
  say(fixAdvice(cur.c, code, res.run));
}

// 아직 덜 고친 코드에, 어디까지 맞았는지 알려 준다. 정답은 말하지 않는다.
function fixAdvice(c, code, run) {
  const tidy = (t) => t.replace(/\s+$/, "").split("\n").map((l) => l.trimEnd());
  const before = tidy(c.code), now = tidy(code), squash = (t) => t.replace(/\s+/g, "");
  if (before.join("\n") === now.join("\n")) return `아직 바뀐 곳이 없어요. <b>${c.culprits.join(", ")}번째 줄</b>을 고친 다음 실행해요.`;
  const filled = (ls) => ls.filter((l) => l.trim()).join("\n");
  if (filled(before) === filled(now)) return "빈 줄만 달라졌어요. 빈 줄은 있어도 없어도 결과가 같아요. <b>틀린 줄</b>을 고쳐 봐요.";
  const without = filled(before.filter((_, i) => i !== c.culprits[0] - 1));
  if (c.culprits.length === 1 && filled(now.filter((l) => !/^\s*#/.test(l) || before.includes(l))) === without) return "틀린 줄을 통째로 없애면 <b>그 줄이 하던 일</b>도 사라져요. 줄은 그대로 두고 틀린 곳만 고쳐 봐요.";
  if (before.length === now.length) {
    const touched = now.flatMap((l, i) => (l !== before[i] ? [i + 1] : []));
    const extra = touched.filter((n) => !c.culprits.includes(n));
    if (extra.length === touched.length && c.culprits.length === 1 && c.kind !== "reset") return `<b>${extra.join(", ")}번째 줄</b>을 바꾸셨는데, 범인은 <b>${c.culprits[0]}번째 줄</b>이에요. 처음 코드로 되돌리고 그 줄을 고쳐 봐요.`;
    if (extra.length && !run.ok && extra.includes(run.error?.line)) return `범인 줄은 고쳤는데, 함께 바뀐 <b>${run.error.line}번째 줄</b>에서 에러가 나요. 그 줄은 원래대로 두어도 돼요.`;
  }
  if (!run.ok) {
    const at = (ls, e) => (ls[e.line - 1] || "").trim(); // 줄을 더하거나 빼면 번호는 밀리니 줄의 글자로 견준다
    const same = c.error && run.error?.type === c.error.type && run.error.message.replace(/\d+/g, "") === c.error.message.replace(/\d+/g, "") && at(now, run.error) === at(before, c.error);
    if (!same && run.error?.type === "IndentationError" && run.error.line) return `<b>${run.error.line}번째 줄</b> 근처에서 <b>들여쓰기</b>가 어긋났어요. 줄 앞의 빈칸이 위아래 줄과 맞는지 봐요.`;
    return same ? "처음과 <b>똑같은 에러</b>가 나요. 아직 원인이 그대로 남아 있다는 뜻이에요. 단서를 하나 받아 봐도 좋아요."
      : c.error ? "에러가 <b>다른 것으로 바뀌었어요</b>. 하나는 움직였다는 뜻이에요! 아래 새 에러를 읽어 봐요."
        : "이번에는 새 에러가 생겼어요. 아래 <b>실행 결과</b>를 보고, 방금 고친 줄을 다시 봐요.";
  }
  const out = run.output || "";
  if (squash(out) === squash(c.expected)) return "거의 다 왔어요! 글자는 모두 맞고 <b>띄어쓰기나 줄 바꿈</b>만 달라요.";
  if (squash(out).toLowerCase() === squash(c.expected).toLowerCase()) return "거의 다 왔어요! <b>대문자와 소문자</b>만 달라요.";
  if (!c.error && out === c.actual) return "결과가 처음과 <b>똑같아요</b>. 방금 바꾼 곳은 결과에 영향을 주지 않았어요.";
  return `${c.error ? "에러는 사라졌어요! 그런데 " : ""}결과의 <b>${firstDiff(c.expected, out) + 1}번째 줄</b>부터 달라요. 그 줄을 만드는 코드를 찾아봐요.`;
}

// 연습 사건은 기록에 남기지 않는다.
function solvePractice() {
  state.cur.solved = true;
  const p = $("#solved-panel");
  p.classList.remove("hidden");
  p.innerHTML = `<h3 aria-level="2">연습 사건 해결!</h3>
    <p>방금 한 순서가 전부예요: <b>읽기 → 실행 → 틀린 줄 → 이유 → 고치기</b>.</p>
    <div class="editor-actions"><button class="btn primary" data-action="first-case">진짜 첫 사건 맡기</button></div>`;
  setStep(6);
  emit("solved");
}

function solve(code) {
  const cur = state.cur;
  cur.solved = true;
  const s = store.kindStat(cur.c.kind);
  s.attempts++;
  if (cur.helped) s.helped++; else s.solo++;
  s.wrongPicks += cur.wrongPicks;
  s.wrongMotives += cur.wrongMotives;
  store.data.history.unshift({ t: Date.now(), kind: cur.c.kind, prog: cur.prog.title, helped: cur.helped });
  store.data.history = store.data.history.slice(0, 200);
  store.data.firstDone = true;
  if (cur.prog.id && state.programs.some((p) => p.id === cur.prog.id)) store.data.solved[cur.prog.id] = (store.data.solved[cur.prog.id] || 0) + 1;
  const key = programKey(cur.prog), miss = cur.wrongPicks + cur.wrongMotives;
  store.data.again = store.data.again.filter((a) => a.key !== key || a.kind !== cur.c.kind);
  if (cur.helped || miss) store.data.again = [{ key, kind: cur.c.kind, why: cur.helped ? "정답을 보고 풀었어요" : `헛다리 ${miss}번` }, ...store.data.again].slice(0, 30);
  if (cur.opts.daily) store.data.daily = cur.opts.daily;
  store.save();
  const before = rankInfo(totalSolved() - 1), rank = rankInfo();
  emit("case-solved", { opts: cur.opts, prog: cur.prog, kind: cur.c.kind });
  const info = state.kinds[cur.c.kind] || {};
  const codeLines = cur.c.code.split("\n"), bugLines = cur.c.culprits.map((n) => codeLines[n - 1] || "");
  const fixLines = (kind, lines) => lines.map((l) => `<div class="fixline ${kind}">${highlightLine(l)}</div>`).join("");
  $("#motive-panel").classList.add("hidden");
  $("#btn-clue").classList.add("hidden");
  if (!cur.clue) $("#clue-panel").classList.add("hidden");
  const p = $("#solved-panel");
  p.classList.remove("hidden");
  p.innerHTML = `
    <h3 aria-level="2">사건 해결!</h3>
    <p class="by">${cur.helped ? "브라운과 함께 해결" : "탐정 도일남 단독 해결"}</p>
    <p>사건 이름은 <b>${esc(cur.c.name)}</b>이었어요.${s.attempts === 1 ? " 처음 잡은 버그라 현상수배 명단에 체포 도장을 찍었어요." : ""}</p>
    ${rank.name !== before.name ? `<p class="rankup">승진! 이제 <b>${rank.name}</b>이에요.</p>` : ""}
    <div class="label">틀린 줄 (범인)</div>${fixLines("before", bugLines)}
    <div class="label">바르게 고친 줄</div>${fixLines("after", cur.c.original.split("\n"))}
    <p><b>동기:</b> ${esc(info.motive || "")}.</p>
    <p><b>기억할 것:</b> ${glossHTML(esc(info.lesson || ""))}</p>
    <div class="editor-actions">
      <button class="btn primary" data-action="next-case">${!cur.opts.team ? "다음 사건 받기" : store.data.team.done.length < TEAM_SIZE ? `다음 사건 (${store.data.team.done.length + 1} / ${TEAM_SIZE})` : "내 기록 보기"}</button>
      ${cur.opts.team ? "" : `<button class="btn" data-action="same-code">같은 코드로 다른 사건</button>
      <button class="btn" data-action="line-quiz">브라운의 질문 받기</button>`}
      ${cur.opts.team ? "" : cur.opts.back ? `<button class="btn ghost" data-nav="${cur.opts.back}">${cur.opts.week || cur.opts.review}주차 공부로 돌아가기</button>` : '<button class="btn ghost" data-nav="journal">수사 일지 보기</button>'}
    </div>
    <div id="flow-check"></div>
    <div id="line-quiz"></div>`;
  if (!cur.opts.team) flowCheck(cur);
  $("#case-title").textContent = cur.c.name;
  $("#case-concept").textContent = `${cur.prog.title}, ${cur.prog.concept || cur.c.concept}`;
  say(cur.helped
    ? "해결했어요! 이번엔 제가 조금 도와드렸으니, 이런 종류의 사건은 나중에 다시 가져올게요."
    : pick(["완벽한 추리였어요, 탐정 도일남!", "역시 탐정 도일남! 사건 종결이에요.", "범인 체포 완료! 이 실수는 이제 안 하실 거예요."]));
  setStep(6);
  p.scrollIntoView({ behavior: SMOOTH, block: "nearest" });
}

// 고친 뒤의 한 줄 확인: 고친 코드에서 조건이나 변수의 값이 어떻게 흐르는지 묻는다. 답은 실제로 실행해서 만든다.
async function flowCheck(cur) {
  const q = await engine.call({ action: "flow", code: cur.prog.code, inputs: cur.prog.inputs || [], files: cur.prog.files || {}, line: cur.c.culprits[0] }, 20000).catch(() => null);
  const box = $("#flow-check");
  if (state.cur !== cur || !box || !q?.ok) return; // 물어볼 값이 없는 코드이거나, 벌써 다음 사건으로 넘어갔다
  cur.flow = q;
  box.innerHTML = `<h4 aria-level="2">한 줄 확인 <i>고친 코드에서 값이 어떻게 흐를까요?</i></h4>
    <div class="code-view"><div class="code-line culprit"><span class="ln">${q.line}</span><span class="tx">${highlightLine(q.text)}</span></div></div>
    <p>${camCode(q.ask)}</p>
    <div class="options">${q.options.map((o, i) => `<button class="option" data-flow="${i}"><code>${esc(o.text)}</code></button>`).join("")}</div>
    <p id="flow-why" class="hidden" aria-live="polite"></p>`;
}
function answerFlow(i) {
  const q = state.cur.flow, btn = $(`[data-flow="${i}"]`), right = q.options[i].correct;
  btn.classList.add(right ? "right" : "no");
  btn.disabled = true;
  if (!right) { say("그 값은 아니에요. 위의 코드를 보면서 값이 바뀌는 순서를 손으로 적어 봐요."); return; }
  $$("[data-flow]").forEach((b) => (b.disabled = true));
  $("#flow-why").innerHTML = camCode(q.flow) + ' <button class="btn small" data-action="cctv-edit">CCTV로 한 줄씩 보기</button>';
  $("#flow-why").classList.remove("hidden");
  say("맞아요! 고친 다음에 값이 어떻게 바뀌는지까지 보면 진짜로 이해한 거예요.");
}

// 해결한 뒤의 덤: 정상 코드에서 한 줄을 빼면 어떻게 될지 묻는다. 답은 실제로 실행해서 만든다.
async function lineQuiz() {
  const cur = state.cur, box = $("#line-quiz");
  box.innerHTML = '<p class="muted">질문을 만드는 중이에요…</p>';
  const code = cur.prog.code;
  const q = await engine.call({ action: "without", code, inputs: cur.prog.inputs || [], files: cur.prog.files || {} }, 20000).catch(() => null);
  if (!q?.ok) { box.innerHTML = '<p class="muted">이 코드로는 낼 질문이 없어요. 다음 사건으로 가 볼까요?</p>'; return; }
  cur.lineQuiz = q;
  const lines = highlightPy(code.replace(/\n$/, ""));
  box.innerHTML = `<h4 aria-level="2">브라운의 질문 <i>고친 코드에서 이 줄이 없으면 어떻게 될까요?</i></h4>
    <div class="code-view">${lines.map((h, i) => `<div class="code-line${i + 1 === q.line ? " culprit" : ""}"><span class="ln">${i + 1}</span><span class="tx">${h || " "}</span></div>`).join("")}</div>
    <div class="options">${q.options.map((o, i) => `<button class="option" data-lineq="${i}">${o.kind === "out" ? "이렇게 나와요<pre>" + esc(o.text.replace(/\n$/, "")) + "</pre>" : esc(o.text)}</button>`).join("")}</div>
    <p id="line-quiz-why" class="hidden"></p>`;
  box.scrollIntoView({ behavior: SMOOTH, block: "nearest" });
}
function answerLineQuiz(i) {
  const q = state.cur.lineQuiz, btn = $(`[data-lineq="${i}"]`);
  if (!q.options[i].correct) { btn.classList.add("no"); btn.disabled = true; say("음, 아니에요. 그 줄에서 만든 값이나 하는 일이 뒤에서 어떻게 쓰이는지 봐요."); return; }
  btn.classList.add("right");
  $$("[data-lineq]").forEach((b) => (b.disabled = true));
  const why = $("#line-quiz-why");
  why.classList.remove("hidden");
  why.innerHTML = camCode(q.why) + ' <button class="btn small" data-action="line-quiz">하나 더</button>';
  say("맞아요! 줄마다 맡은 일을 알면 남의 코드도 읽을 수 있어요.");
}

function giveClue() {
  const cur = state.cur;
  if (!cur || cur.solved) return;
  const info = state.kinds[cur.c.kind] || {};
  if (!cur.ran) { say("먼저 <b>▶ 실행해 보기</b>를 눌러야 단서를 드릴 수 있어요."); return; }
  cur.clue++;
  const list = $("#clue-list");
  if (cur.clue === 1) {
    const clue1 = (cur.c.level === 2 ? info.clue1_logic : info.clue1_error) || info.clue1;
    list.insertAdjacentHTML("beforeend", `<div class="clue"><b>단서 1</b> · ${glossHTML(esc(clue1))}</div>`);
    say("첫 번째 힌트를 단서함에 넣었어요.");
  } else if (cur.clue === 2) {
    list.insertAdjacentHTML("beforeend", `<div class="clue"><b>단서 2</b> · ${glossHTML(esc(info.clue2))}</div>`);
    if (cur.step >= 4) say("두 번째 힌트를 단서함에 넣었어요."); // 틀린 줄은 이미 찾았다
    else {
      // 범인 근처 줄에 표시
      const n = cur.c.culprits[0], total = cur.c.code.trimEnd().split("\n").length;
      const from = Math.max(1, Math.min(total - 2, n - (cur.c.code.length % 3))); // 범인이 늘 가운데면 답이 보인다
      cur.hintLines = [from, from + 1, from + 2].filter((l) => l <= total);
      renderCode(cur.c.code, currentMarks());
      const first = $(`#code-view [data-line="${from}"]`);
      if (first && first.getBoundingClientRect().top < 150) first.scrollIntoView({ behavior: SMOOTH, block: "center" });
      say(`두 번째 단서예요. 파랗게 칠한 ${["", "한", "두", "세"][cur.hintLines.length]} 줄 중에 범인이 있어요.`);
    }
  } else if (cur.clue === 3) {
    cur.helped = true;
    const n = cur.c.culprits[0];
    list.insertAdjacentHTML("beforeend", `<div class="clue"><b>정답</b> · 범인은 <b>${cur.c.culprits.join(", ")}번째 줄</b>이에요. ${esc(info.motive)}.<br>원래 코드: ${cur.c.original.split("\n").map((l) => `<code>${esc(l.trim())}</code>`).join("<br>")}</div>`);
    cur.hintLines = [];
    if (cur.step < 5) goArrest("정답을 알려 드렸어요. 이제 직접 고쳐 봐요! 고치는 건 탐정 도일남의 몫이에요.");
    else $("#code-title").textContent = "직접 고치기 (" + culpritText(cur.c) + ")";
  } else {
    cur.clue = 3;
    say("더 드릴 단서가 없어요. 단서함의 정답을 보고 편집기에서 고쳐 봐요!");
  }
  $("#btn-clue").textContent = ["브라운, 단서 줘!", "단서 하나 더!", "정답 알려 줘", "단서 끝"][cur.clue];
  saveSession();
}

// ------------------------------------------------------------------
// 7. 사건 목록
// ------------------------------------------------------------------
const againList = () => store.data.again.map((a) => ({ ...a, prog: state.programs.concat(store.data.myPrograms).find((p) => programKey(p) === a.key) })).filter((a) => a.prog && state.kinds[a.kind]);
function renderPrograms() {
  const next = state.course.find((c) => solvedIn(c) < CONCEPT_GOAL);
  $("#cases-next").textContent = continueLabel(next);
  // 틀렸던 사건만 모아 다시 풀기. 어떤 실수였는지는 답이 되므로 적지 않는다.
  const again = againList();
  $("#again-list").innerHTML = !again.length ? "" : `<details class="stage again"><summary><h3 aria-level="2">틀렸던 사건 다시 풀기</h3><span class="prog">${again.length}건</span></summary>
      <div class="card-grid">${again.map((a, i) => `<button class="card" data-again="${i}"><span class="title">${esc(a.prog.title)}</span><span class="meta">${esc(a.why)}</span><span class="state"></span></button>`).join("")}</div></details>`;
  $("#program-list").innerHTML = state.course.map((concept, ci) => {
    const list = programsOf(concept), done = solvedIn(concept);
    const open = concept === next || (!next && !ci); // 지금 할 곳만 펼친다
    return `<details class="stage${done >= CONCEPT_GOAL ? " done" : ""}${concept === next ? " next" : ""}"${open ? " open" : ""}>
      <summary><h3 aria-level="2">${esc(concept)}</h3>
        <span class="prog">${concept === next ? "여기부터 해요, " : ""}${done ? `${list.length}건 중 ${done}건 해결` : `${list.length}건`}</span></summary>
      <div class="card-grid">${list.map((p) => `
        <button class="card" data-prog="${state.programs.indexOf(p)}">
          <span class="title">${esc(p.title)}</span>
          <span class="meta">${esc(p.client)}</span>
          <span class="state">${store.data.solved[p.id] ? "해결함" : ""}</span>
        </button>`).join("")}</div>
    </details>`;
  }).join("");
  const mine = store.data.myPrograms;
  $("#my-files-title").classList.toggle("hidden", !mine.length);
  $("#my-program-list").innerHTML = mine.map((p, i) => `
    <div class="card" data-myprog="${i}" role="button" tabindex="0">
      <span class="title">${esc(p.title)}</span>
      <span class="meta">${new Date(p.created).toLocaleDateString("ko-KR")} 저장</span>
      <button class="del" data-delmy="${i}">지우기</button>
    </div>`).join("");
}

// ------------------------------------------------------------------
// 8. 내 코드로 사건 만들기
// ------------------------------------------------------------------
const SUSPICIOUS = [
  { re: /[\u2018\u2019]/g, to: "'", what: "둥근 작은따옴표(‘ ’)" },
  { re: /[\u201c\u201d]/g, to: '"', what: "둥근 큰따옴표(“ ”)" },
  { re: /\u00a0/g, to: " ", what: "보이지 않는 특수 공백(PPT에서 복사할 때 생김)" },
  { re: /\u3000/g, to: " ", what: "전각 공백" },
  { re: /：/g, to: ":", what: "한글 자판 콜론(：)" },
  { re: /，/g, to: ",", what: "한글 자판 쉼표(，)" },
  { re: /（/g, to: "(", what: "한글 자판 괄호(（)" },
  { re: /）/g, to: ")", what: "한글 자판 괄호(）)" },
  { re: /＝/g, to: "=", what: "한글 자판 등호(＝)" },
  { re: /＋/g, to: "+", what: "한글 자판 더하기(＋)" },
  { re: /[₩￦](?=[nt])/g, to: "\\", what: "역슬래시 대신 들어간 원화 기호(₩n)" },
  { re: /^[ \t]*(?:!|%{1,2}[a-z]+(?:[ \t]|$)|get_ipython\(|from google\.colab\b|import google\.colab\b|drive\.mount\(|(?:\w+\s*=\s*)?files\.(?:upload|download)\().*\n?/gm, to: "", what: "코랩 전용 명령(!pip, 드라이브 연결 같은 줄)" },
  { re: /(["'])\/content\/(?:[^"'\n/]*\/)*/g, to: "$1", what: "코랩 폴더 경로(/content/)" },
  { re: /\t/g, to: "    ", what: "탭 문자(스페이스 4칸으로 바꿈)" },
];

function checkPaste() {
  const code = $("#maker-code").value;
  const found = SUSPICIOUS.filter((s) => { s.re.lastIndex = 0; return s.re.test(code); });
  $("#maker-inputs-wrap").classList.toggle("hidden", !/\binput\s*\(/.test(code)); // input()이 있는 코드에만 물어본다
  const w = $("#maker-warn");
  if (!found.length) { w.classList.add("hidden"); return; }
  w.classList.remove("hidden");
  w.innerHTML = BROWN_FACE + "파이썬이 못 읽는 것이 섞여 있어요: " + found.map((f) => "<b>" + esc(f.what) + "</b>").join(", ") +
    '. PPT, 한글 문서, 코랩에서 복사하면 생겨요. <button class="btn small" data-action="fix-paste">자동으로 고치기</button>';
}

function fixPaste() {
  let code = $("#maker-code").value;
  for (const s of SUSPICIOUS) code = code.replace(s.re, s.to);
  setEditor($("#maker-code"), code);
  checkPaste();
}

const SAMPLE = `numbers = [3, 8, 12, 5, 20]
big = []
for n in numbers:
    if n > 6:
        big.append(n)
print("6보다 큰 수:", big)
print("개수:", len(big))
`;

async function makeCases(prefill) {
  const title = ($("#maker-title").value || "").trim() || "내 사건 파일";
  const code = $("#maker-code").value;
  const inputs = $("#maker-inputs").value.split("\n").map((s) => s.replace(/\r$/, ""));
  while (inputs.length && inputs[inputs.length - 1] === "") inputs.pop();
  const box = $("#maker-result");
  if (!code.trim()) { box.innerHTML = '<h4 aria-level="2">만들어진 사건</h4><p class="muted">먼저 코드를 붙여 넣어 주세요.</p>'; return; }
  box.innerHTML = '<h4 aria-level="2">만들어진 사건</h4><p class="muted">브라운이 코드를 실행해 보고 실수를 심는 중이에요…</p>';
  let res;
  try {
    res = await engine.call({ action: "build", code, inputs }, 30000);
  } catch (e) {
    box.innerHTML = '<h4 aria-level="2">만들어진 사건</h4><div class="errbox">' + whyStopped(e, "실행이 너무 오래 걸려서 멈췄어요. 끝나지 않는 반복이 있는지, 예시 입력이 충분한지 확인해 주세요.") + "</div>";
    return;
  }
  if (!res.ok) {
    const e = res.error, ex = res.explain;
    if (!e) { box.innerHTML = `<h4 aria-level="2">만들어진 사건</h4><p><b>${esc(ex.title)}</b><br>${esc(ex.body)}</p>`; return; }
    let extra = "";
    if (e.type === "InputShortage") extra = "<p>코드에 input()이 있어요. 아래 <b>예시 입력</b> 칸에 input()이 부르는 횟수만큼 값을 한 줄에 하나씩 적어 주세요.</p>";
    if (e.type === "FileNotFoundError") extra = "<p>이 코드는 미리 있는 파일을 읽어요. 파일을 만드는(쓰는) 코드를 앞에 함께 붙여 넣어 주세요.</p>";
    box.innerHTML = `<h4 aria-level="2">만들어진 사건</h4>
      <p>붙여 넣은 코드가 <b>먼저 제대로 돌아가야</b> 사건을 만들 수 있어요. 지금은 에러가 나요.</p>
      <div class="errbox"><div class="en">${esc(e.text)}</div>${ex ? `<div class="ko">${BROWN_FACE}<b>${esc(ex.title)}</b><br>${esc(ex.body)}</div>` : ""}</div>${extra}`;
    return;
  }
  if (!res.cases.length) {
    box.innerHTML = '<h4 aria-level="2">만들어진 사건</h4><p>이 코드에서는 사건을 만들 수 없었어요. 조건문이나 반복문, 문자열이 들어 있는 조금 더 긴 코드를 넣어 보세요.</p>';
    return;
  }
  const prog = { title, code, inputs, concept: "내 코드", client: "탐정 도일남 본인", story: "수업에서 받은 코드에 누군가 몰래 실수를 심었어요! 범인을 찾아 주세요." };
  state.buildCache.set(programKey(prog) + "|" + prog.code, res);
  // 저장 (같은 코드는 한 번만)
  const mine = store.data.myPrograms;
  if (!mine.some((p) => p.code === code)) { mine.unshift({ ...prog, created: Date.now() }); store.data.myPrograms = mine.slice(0, 30); store.save(); }
  state.makerLast = prog;
  const counts = {};
  for (const c of res.cases) counts[c.kind] = (counts[c.kind] || 0) + 1;
  const link = location.origin + location.pathname + "#share=" + b64encode(JSON.stringify({ t: title, c: code, i: inputs }));
  box.innerHTML = `<h4 aria-level="2">만들어진 사건</h4>
    <p>사건 <b>${res.cases.length}개</b>를 만들었어요! 이 코드에 들어 있는 문법으로만 만들었으니, 안 배운 내용은 나오지 않아요.</p>
    <div class="kind-chips">${Object.entries(counts).map(([k, n]) => `<span class="chip">${esc((state.kinds[k] || {}).name || k)} ${n}</span>`).join("")}</div>
    <div class="editor-actions"><button class="btn primary" data-action="play-made">이 코드로 사건 풀기</button>
      <button class="btn" data-action="cctv-made">CCTV로 한 줄씩 보기</button></div>
    <div class="share"><div class="label">친구에게 이 사건 파일 보내기 (링크에 코드가 담겨 있어요)</div>
      <input type="text" readonly aria-label="이 사건을 여는 링크" value="${esc(link)}" data-action="select-link">
      <button class="btn small" data-action="copy-link">링크 복사</button></div>
    <p class="note">사건 파일은 <b>사건 받기</b> 화면의 <b>내가 만든 사건 파일</b>에도 저장돼요.</p>`;
}

function openShared(b64) {
  try {
    const d = JSON.parse(b64decode(b64));
    show("maker");
    $("#maker-title").value = d.t || "친구가 보낸 사건 파일";
    setEditor($("#maker-code"), d.c || "");
    $("#maker-inputs").value = (d.i || []).join("\n");
    checkPaste();
    history.replaceState(null, "", location.pathname + "#maker");
    makeCases();
  } catch {
    show("home");
  }
}

// ------------------------------------------------------------------
// 9. 수사 일지
// ------------------------------------------------------------------
function renderJournal() {
  const stats = store.data.stats;
  const kinds = state.kinds;
  let solo = 0, helped = 0, wrong = 0;
  for (const s of Object.values(stats)) { solo += s.solo; helped += s.helped; wrong += s.wrongPicks + s.wrongMotives; }
  $("#journal-summary").innerHTML = `
    <div class="stat"><div class="num">${solo + helped}</div><div class="cap">해결한 사건</div></div>
    <div class="stat"><div class="num">${solo}</div><div class="cap">혼자 해결</div></div>
    <div class="stat"><div class="num">${helped}</div><div class="cap">브라운과 함께</div></div>
    <div class="stat"><div class="num">${wrong}</div><div class="cap">헛다리</div></div>`;
  const rank = rankInfo();
  $("#journal-rank").innerHTML = `<b>${rank.name}</b> ${rank.next ? `<span class="muted">· ${rank.next}까지 ${rank.left}건 남았어요</span>` : ""}`;
  const tried = Object.keys(kinds).filter((k) => stats[k]?.attempts).map((k) => {
    const s = stats[k];
    return { k, miss: s.wrongPicks + s.wrongMotives, rate: Math.round((s.solo / s.attempts) * 100) };
  });
  const weakest = tried.filter((r) => r.rate < 100 || r.miss > 0).sort((a, b) => a.rate - b.rate || b.miss - a.miss).slice(0, 3).map((r) => r.k);
  $("#journal-weak").innerHTML = weakest.length
    ? `약점: ${weakest.map((k) => "<b>" + esc(kinds[k].name) + "</b>").join(", ")}. 시험 전에 <b>약점 사건 받기</b>로 모아서 풀어 보세요.`
    : tried.length ? "아직 약점이 없어요. 새로운 버그를 잡으러 가 볼까요?" : "아직 잡은 버그가 없어요. 첫 사건을 풀면 여기에 체포 도장이 찍혀요.";
  // 잡은 버그 먼저, 약점은 표시해서
  const order = Object.keys(kinds).sort((a, b) => !!stats[b]?.attempts - !!stats[a]?.attempts);
  $("#wanted-count").textContent = `${tried.length} / ${order.length}종 체포`;
  $("#wanted").innerHTML = order.map((k) => {
    const s = stats[k], got = s?.attempts;
    return `<button class="wanted${got ? " got" : ""}" data-kind="${k}">
      <span class="glyph" aria-hidden="true">${esc(GLYPHS[k] || "?")}</span>
      <span class="who">${esc(kinds[k].name.replace(/ 사건$/, ""))}</span>
      <span class="meta">${got ? `체포 ${s.attempts}회 · 혼자 ${s.solo}회` : "수배 중"}${weakest.includes(k) ? ' · <span class="weak">약점</span>' : ""}</span></button>`;
  }).join("");
  const quiz = Object.values(store.data.quiz || {});
  $("#journal-quiz").innerHTML = quiz.some((q) => q.ok) ? `결과 맞히기: <b>${quiz.filter((q) => q.ok).length}문제</b>를 한 번에 맞혔어요. <a href="#predict">더 풀기</a>` : "";
}
// 현상수배 사진 대신 쓰는, 그 실수를 나타내는 기호
const GLYPHS = {
  colon: ":", curly_quote: "“ ”", quote_pair: "\" '", paren: "( ", comma: ",", capital: "Pp", indent_out: "⇤", indent_in: "⇥", indent_logic: "↲",
  bracket: "[ )", eq_assign: "= ?", convert: "str", name_typo: "abd", quoted_var: "\"x\"", boundary: ">=", and_or: "&|", elif_if: "elif",
  division: "//", range_end: "n-1", range_step: "-1", accum: "+=", reset: "=0", infinite: "∞", index_over: "[n]", key_typo: "{k}",
  no_call: "f", arg_missing: "f(_)", return_print: "None", global: "global", readline: "line", file_mode: "r/w", except_type: "try",
  self: "self.", self_param: "(self)", init_name: "__",
  compare_flip: "> <", wrong_op: "+ -", start_value: "0 1", index_one: "[1]", return_early: "ret", line_order: "↑↓",
};

// ------------------------------------------------------------------
// 10. 에러 사전
// ------------------------------------------------------------------
const changedLine = (bad, good) => { const b = bad.split("\n"), n = good.split("\n").findIndex((l, i) => l !== b[i]); return n + 1; };
const exampleHTML = (code, line, mark) => `<div class="label">${mark === "bad" ? "에러가 나는 코드" : "고친 코드"}</div><div class="code-view">` +
  highlightPy(code.replace(/\n$/, "")).map((h, i) => `<div class="code-line${i + 1 === line ? " " + mark : ""}"><span class="ln">${i + 1}</span><span class="tx">${h || " "}</span></div>`).join("") + "</div>";
// 코랩의 파이썬은 이 사이트의 파이썬보다 조금 옛것이라 같은 에러를 다르게 말하기도 한다. [코랩의 말, 여기의 말]
const OLD_WORDS = [["is an invalid keyword argument", "unexpected keyword argument"], ["arg is an empty sequence", "is empty"],
  ["keyboardinterrupt", "toolong"]]; // 끝나지 않는 코드를 코랩에서 정지 버튼으로 멈추면 KeyboardInterrupt가 나온다
function findErrors(text) {
  let q = (text || "").trim().toLowerCase();
  for (const [theirs, ours] of OLD_WORDS) q = q.replace(theirs, ours);
  const pasted = new Set(); // 메시지를 통째로 붙여 넣으면 가장 꼭 맞는 풀이 하나만
  return state.errorGuide.filter((g) => {
    if (!q) return true;
    const hay = (g.type + " " + g.needle + " " + g.title + " " + g.body).toLowerCase();
    if (hay.includes(q)) return true;
    // 에러 메시지를 통째로 붙여 넣은 경우: "TypeError: can only concatenate..."
    if (pasted.has(g.type) || !q.includes(g.type.toLowerCase()) || !q.includes(g.needle.toLowerCase())) return false;
    pasted.add(g.type);
    return true;
  });
}
// 에러 종류를 초보자가 겪는 상황으로 묶는다
const ERROR_GROUPS = [
  ["읽다가 멈췄어요", "글자를 잘못 써서 파이썬이 실행을 시작도 못 했어요.", ["SyntaxError", "IndentationError", "TabError"]],
  ["종류가 안 맞아요", "글자와 숫자처럼, 함께 쓸 수 없는 값을 함께 썼어요.", ["TypeError"]],
  ["찾는 게 없어요", "그런 이름, 번호, 열쇠(key)가 없어요.", ["NameError", "UnboundLocalError", "AttributeError", "IndexError", "KeyError", "LookupError"]],
  ["값이 이상해요", "종류는 맞는데 그 값으로는 할 수 없는 일이에요.", ["ValueError", "ZeroDivisionError", "OverflowError"]],
  ["파일이나 도구를 못 열어요", "파일 이름, 여는 방법, import를 봐요.", ["FileNotFoundError", "UnsupportedOperation", "ModuleNotFoundError", "ImportError"]],
  ["그 밖에", "끝나지 않는 반복과 재귀, 모자란 입력이 여기 있어요.", null],
];
function renderDictionary() {
  renderTerms();
  const q = $("#dict-search").value, items = findErrors(q), met = store.data.errorsMet;
  const known = ERROR_GROUPS.flatMap((x) => x[2] || []);
  let last = "";
  const row = (g) => {
    const m = met[g.type + "|" + g.title], same = g.type === last; // 같은 종류가 이어지면 이름은 처음 한 번만 보여 준다
    last = g.type;
    return `<details class="dict-item"${q.trim() ? " open" : ""}><summary class="head"><span class="type${same ? " same" : ""}">${esc(g.type)}</span>
      <span><span class="title">${esc(g.title)}</span>${g.needle ? `<span class="needle">${esc(g.needle)}</span>` : ""}</span>${m ? `<span class="met">사건에서 ${m.count}번 만남</span>` : ""}</summary>
      <p>${glossHTML(esc(g.body))}</p>${g.bad ? `<div class="dict-ex"><div>${exampleHTML(g.bad, g.line, "bad")}</div><div>${exampleHTML(g.good, changedLine(g.bad, g.good), "good")}</div></div>` : ""}</details>`;
  };
  $("#dict-list").innerHTML = ERROR_GROUPS.map(([name, say, types]) => {
    const list = items.filter((g) => (types ? types.includes(g.type) : !known.includes(g.type)));
    if (types) list.sort((x, y) => types.indexOf(x.type) - types.indexOf(y.type));
    return list.length ? `<section class="dict-group"><h3 aria-level="2">${name}</h3><p class="sub">${say}</p>${list.map(row).join("")}</section>` : "";
  }).join("") || '<p class="muted">찾는 에러가 없어요. 에러 종류(예: TypeError)로 검색해 보세요.</p>';
}

// ------------------------------------------------------------------
// 11. 편집기 줄 번호
// ------------------------------------------------------------------
const COARSE = !!window.matchMedia?.("(pointer: coarse)").matches;
function syncGutter(ta, gutter) {
  const n = ta.value.split("\n").length;
  gutter.textContent = Array.from({ length: Math.max(n, 1) }, (_, i) => i + 1).join("\n");
  const hl = ta.parentElement.querySelector(".hl");
  if (hl) {
    hl.innerHTML = highlightPy(ta.value).join("\n") + "\n";
    // 안쪽 스크롤 없이 코드가 다 보이게 높이를 맞춘다
    ta.style.height = "auto";
    ta.style.height = ta.scrollHeight + 2 + "px";
    hl.scrollLeft = ta.scrollLeft;
  }
  gutter.scrollTop = ta.scrollTop;
}
// 화면에서 값을 바꿀 때는 항상 이 함수를 쓴다 (줄 번호와 색이 같이 바뀐다).
function setEditor(ta, code) {
  ta.value = code.replace(/\n$/, ""); // 끝의 빈 줄 번호가 하나 더 보이지 않게
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

// 휴대폰 자판에서 찾기 어려운 기호를 한 번에 넣는 줄
const SYMBOLS = ["들여쓰기", "내어쓰기", ":", "(", ")", "[", "]", "\"", "'", "=", "+", "-", "*", "/", "%", "<", ">", ",", ".", "_", "{", "}", "#", "\\"];
// from~to 사이를 text로 바꾼다. 브라우저의 입력 명령을 써야 되돌리기(Ctrl+Z)가 끊기지 않는다.
function typeAt(ta, text, from, to) {
  if (from === to && !text) return;
  ta.focus();
  ta.setSelectionRange(from, to);
  if (document.execCommand(text ? "insertText" : "delete", false, text)) return;
  ta.setRangeText(text, from, to, "end");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}
function symbolBar(ta) {
  const bar = document.createElement("div");
  bar.className = "symbols";
  bar.setAttribute("aria-label", "기호 넣기");
  bar.innerHTML = SYMBOLS.map((x) => `<button type="button" tabindex="-1">${esc(x)}</button>`).join("");
  bar.addEventListener("pointerdown", (e) => { if (e.target.closest("button") && document.activeElement === ta) e.preventDefault(); }); // 자판이 내려가지 않게
  bar.addEventListener("click", (e) => {
    const x = e.target.closest("button")?.textContent;
    if (!x) return;
    const at = ta.selectionStart, start = ta.value.lastIndexOf("\n", at - 1) + 1;
    if (x === "들여쓰기") { typeAt(ta, "    ", start, start); ta.setSelectionRange(at + 4, at + 4); }
    else if (x === "내어쓰기") {
      const n = ta.value.slice(start).match(/^ {0,4}/)[0].length;
      typeAt(ta, "", start, start + n);
      const back = Math.max(start, at - n); ta.setSelectionRange(back, back);
    } else typeAt(ta, x, at, ta.selectionEnd);
    ta.focus();
  });
  return bar;
}

// 코드 칸에 직접 친 글자를 파이썬이 읽는 글자로 바꿔 넣는다.
document.addEventListener("beforeinput", (e) => {
  const ta = e.target;
  if (e.inputType !== "insertText" || !e.data || !ta.matches?.("#editor, #maker-code, #class-code, .snip-code")) return;
  const at = ta.selectionStart;
  // 휴대폰 자판은 따옴표를 둥글게(“ ”) 바꿔 넣는다.
  if (/^[\u2018\u2019\u201c\u201d]$/.test(e.data)) {
    e.preventDefault();
    typeAt(ta, /[\u2018\u2019]/.test(e.data) ? "'" : '"', at, ta.selectionEnd);
  // 맥과 아이폰의 한글 자판은 역슬래시 자리에 ₩를 넣는다. ₩n, ₩t는 \n, \t로 바꾼다.
  } else if (/^[nt]$/.test(e.data) && /[₩￦]$/.test(ta.value.slice(0, at))) {
    e.preventDefault();
    typeAt(ta, "\\" + e.data, at - 1, ta.selectionEnd);
  }
});

function bindEditor(ta, gutter) {
  // 글자는 투명하게 두고, 뒤에 깔린 색칠된 글자를 보여 준다
  const wrap = document.createElement("div");
  wrap.className = "ed";
  const hl = document.createElement("pre");
  hl.className = "hl";
  hl.setAttribute("aria-hidden", "true");
  ta.replaceWith(wrap);
  wrap.append(hl, ta);
  if (COARSE) ta.closest(".editor").after(symbolBar(ta));
  ta.addEventListener("input", () => syncGutter(ta, gutter));
  ta.addEventListener("scroll", () => { gutter.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; });
  ta.addEventListener("keydown", (e) => {
    if (e.isComposing) return; // 한글을 조합하는 중
    const s = ta.selectionStart, start = ta.value.lastIndexOf("\n", s - 1) + 1;
    if (e.key === "Tab") {
      e.preventDefault();
      const end = ta.selectionEnd;
      if (s === end && !e.shiftKey) { typeAt(ta, "    ", s, s); return; }
      // 고른 줄 전체를 들여쓰거나 내어쓴다
      const block = ta.value.slice(start, end);
      const moved = e.shiftKey ? block.replace(/^ {1,4}/gm, "") : block.replace(/^/gm, "    ");
      if (moved === block) return;
      typeAt(ta, moved, start, end);
      if (s !== end) ta.setSelectionRange(start, start + moved.length);
    } else if (e.key === "Escape") {
      ta.blur(); // Tab이 들여쓰기로 쓰이므로, 자판만으로 편집기를 나갈 길을 남긴다
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      ta.closest(".panel, .wk")?.querySelector(".editor-actions .btn.primary")?.click();
    } else if (e.key === "Enter") {
      // 자동 들여쓰기: 윗줄 들여쓰기 유지, 콜론으로 끝나면 4칸 더
      const line = ta.value.slice(start, s);
      const indent = line.match(/^ */)[0] + (/:\s*$/.test(line) ? "    " : "");
      e.preventDefault();
      typeAt(ta, "\n" + indent, s, ta.selectionEnd);
    }
  });
  syncGutter(ta, gutter);
}

// ------------------------------------------------------------------
// 12. 클릭 연결
// ------------------------------------------------------------------
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-action],[data-nav],[data-again],[data-prog],[data-myprog],[data-delmy],[data-motive],[data-lineq],[data-flow],[data-spot],[data-kind],#code-view .code-line");
  if (!t) return;
  if (t.dataset.delmy !== undefined) {
    e.stopPropagation();
    const p = store.data.myPrograms[Number(t.dataset.delmy)];
    if (p && confirm(`"${p.title}" 사건 파일을 지울까요?`)) { store.data.myPrograms.splice(Number(t.dataset.delmy), 1); store.save(); renderPrograms(); }
    return;
  }
  if (t.dataset.nav) { e.preventDefault(); if (location.hash === "#" + t.dataset.nav) route(); else location.hash = t.dataset.nav; return; }
  if (t.dataset.again !== undefined) { const a = againList()[Number(t.dataset.again)]; startCase(a.prog, { kind: a.kind }); return; }
  if (t.dataset.prog !== undefined) { startCase(state.programs[Number(t.dataset.prog)]); return; }
  if (t.dataset.myprog !== undefined) { startCase(store.data.myPrograms[Number(t.dataset.myprog)]); return; }
  if (t.dataset.motive !== undefined) { chooseMotive(Number(t.dataset.motive)); return; }
  if (t.dataset.flow !== undefined) { answerFlow(Number(t.dataset.flow)); return; }
  if (t.dataset.spot !== undefined) { pickLine(state.cur.spots[Number(t.dataset.spot)].line); return; }
  if (t.dataset.lineq !== undefined) { answerLineQuiz(Number(t.dataset.lineq)); return; }
  if (t.dataset.kind) { kindCase(t.dataset.kind); return; }
  if (t.classList.contains("code-line")) { pickLine(Number(t.dataset.line)); return; }
  const a = t.dataset.action;
  if (a === "reload") { location.reload(); return; }
  if (!state.programs.length && ["first-case", "random-case", "weak-case", "daily-case"].includes(a)) {
    toast("사건 파일을 아직 못 받았어요. 인터넷 연결을 확인하고 잠시 뒤에 다시 눌러 주세요.");
    return;
  }
  if (a === "first-case") {
    if (pendingCase()) { if (state.cur) location.hash = "case"; else resumeCase(); }
    else if (store.data.firstDone) startCase(nextProgram());
    else startCase(state.programs.find((p) => p.id === "receipt") || state.programs[0], { kind: "paren", tutorial: true });
  }
  else if (a === "random-case") randomCase(false);
  else if (a === "weak-case") randomCase(true);
  else if (a === "run-case") runCase();
  else if (a === "clue") giveClue();
  else if (a === "check-fix") checkFix();
  else if (a === "reset-editor") setEditor($("#editor"), state.cur.c.code);
  else if (a === "next-case") {
    const { week, review } = state.cur.opts;
    if (state.cur.opts.team) teamGo(state.cur.opts.team);
    else if (week && findWeek(week)) weekCase(findWeek(week));
    else if (review && findWeek(review)) reviewCase(findWeek(review));
    else startCase(nextProgram(state.cur.prog.concept));
  }
  else if (a === "daily-case") dailyCase();
  else if (a === "line-quiz") lineQuiz();
  else if (a === "spots") toggleSpots();
  else if (a === "cctv-case") openCctv({ code: state.cur.c.code, inputs: state.cur.prog.inputs, files: state.cur.prog.files, title: state.cur.prog.title, expected: state.cur.c.expected });
  else if (a === "cctv-edit") openCctv({ code: $("#editor").value, inputs: state.cur.prog.inputs, files: state.cur.prog.files, title: "내가 고친 코드", expected: state.cur.c.expected });
  else if (a === "cctv-made") openCctv({ code: state.makerLast.code, inputs: state.makerLast.inputs, title: state.makerLast.title });
  else if (a === "same-code") startCase(state.cur.prog, { ...state.cur.opts, kind: undefined, daily: undefined, tutorial: undefined });
  else if (a === "make-cases") makeCases();
  else if (a === "maker-sample") { $("#maker-title").value = "예시: 큰 수 고르기"; setEditor($("#maker-code"), SAMPLE); $("#maker-inputs").value = ""; checkPaste(); }
  else if (a === "fix-paste") fixPaste();
  else if (a === "play-made") { if (state.makerLast) startCase(state.makerLast); }
  else if (a === "select-link") t.select();
  else if (a === "copy-link") { const inp = $(".share input"); inp.select(); (navigator.clipboard?.writeText(inp.value) || Promise.reject()).then(() => (t.textContent = "복사했어요!"), () => toast("링크를 길게 눌러 직접 복사해 주세요.")); }
  else if (a === "reset-journal") { if (confirm("수사 일지, 에러 사전, 결과 맞히기 기록을 모두 지울까요? 되돌릴 수 없어요.")) { store.data.stats = {}; store.data.errorsMet = {}; store.data.history = []; store.data.solved = {}; store.data.quiz = {}; store.data.again = []; store.data.exams = []; delete store.data.daily; store.save(); renderJournal(); } }
});

document.addEventListener("keydown", (e) => {
  const line = e.target.closest?.('#code-view .code-line[role="button"]');
  if (line && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickLine(Number(line.dataset.line)); return; }
  const card = e.target.closest?.("[data-myprog]");
  if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); startCase(store.data.myPrograms[Number(card.dataset.myprog)]); }
});

// ------------------------------------------------------------------
// 13. 시작
// ------------------------------------------------------------------
const allLoaded = new Promise((ok) => document.addEventListener("DOMContentLoaded", ok, { once: true })); // defer로 부른 파일이 모두 실행된 뒤
(async function init() {
  $("#fonts").media = "all"; // 첫 화면을 막지 않으려고 여기서 켠다
  store.load();
  bindEditor($("#editor"), $("#editor-gutter"));
  bindEditor($("#maker-code"), $("#maker-gutter"));
  $("#maker-code").addEventListener("input", checkPaste);
  $("#dict-search").addEventListener("input", renderDictionary);
  window.addEventListener("hashchange", route);
  window.addEventListener("storage", (e) => { if (e.key === STORE_KEY || e.key === null) store.sync(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) store.sync(); });
  // 다른 탭에서 사건 파일을 더하거나 지우면 목록의 번호가 달라진다
  document.addEventListener("bdo:synced", () => { if ($("#view-cases").classList.contains("active")) renderPrograms(); });
  $("#editor").addEventListener("input", () => { if (state.cur?.step === 5) saveSession(); });
  // 처음 온 사람이 누를 첫 사건 (index.html이 먼저 받아 둔 것을 쓴다)
  const firstCase = store.data.firstDone ? Promise.resolve() : caseFile("receipt").catch(() => {});
  try {
    const [programs, info] = await Promise.all([loadJSON("data/programs.json"), loadJSON("data/engine.json")]);
    state.programs = programs;
    Object.assign(state, { course: info.course, kinds: info.kinds, similar: info.similar, errorGuide: info.errors });
    // 예전 기록에는 코드 제목만 있다. 제목으로 찾아 '해결함' 표시를 살린다.
    if (!store.data.solvedMoved) {
      for (const h of store.data.history) { const p = programs.find((x) => x.title === h.prog); if (p) store.data.solved[p.id] ||= 1; }
      store.data.solvedMoved = true; store.save();
    }
  } catch {
    $("#load-fail").classList.remove("hidden");
    window.addEventListener("online", () => location.reload());
  }
  // 파이썬(약 13MB)은 맨 나중에 받아야 느린 인터넷에서도 첫 사건이 빨리 열린다.
  firstCase.then(() => { if (!engine.ready) engine.start(); });
  // 느린 인터넷에서는 사건 파일이 뒤쪽 스크립트(class.js, team.js)보다 먼저 온다. 다 읽힌 다음에 화면을 연다.
  await allLoaded;
  $$("[data-gloss]").forEach((el) => (el.innerHTML = glossHTML(el.innerHTML)));
  if (location.hash === "#case" && resumeCase()) return;
  route();
})();
