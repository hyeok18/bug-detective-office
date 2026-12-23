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

function b64encode(str) { return btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function b64decode(b64) {
  const s = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

// ------------------------------------------------------------------
// 1. 파이썬 엔진 (Web Worker)
// ------------------------------------------------------------------
const engine = {
  worker: null, ready: null, seq: 0, pending: new Map(),
  start() {
    this.worker = new Worker("worker.js", { type: "module" });
    this.worker.onerror = (ev) => setStatus("err", "파이썬 엔진을 불러오지 못했어요. 최신 크롬이나 엣지에서 열어 주세요. (" + (ev.message || "worker error") + ")");
    this.ready = new Promise((resolve, reject) => {
      this.worker.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === "ready") { resolve(); setStatus("ok"); }
        else if (m.type === "fatal") { reject(new Error(m.message)); setStatus("err", "파이썬 엔진을 불러오지 못했어요. 새로고침해 보세요. (" + m.message + ")"); }
        else if (m.type === "result") {
          const p = this.pending.get(m.id);
          if (!p) return;
          this.pending.delete(m.id);
          clearTimeout(p.timer);
          m.error ? p.reject(new Error(m.error)) : p.resolve(m.data);
        }
      };
    });
  },
  async call(req, timeoutMs = 10000) {
    await this.ready;
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // 화면이 멈추지 않게 일꾼을 새로 띄운다
        this.pending.delete(id);
        this.worker.terminate();
        for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error("timeout")); }
        this.pending.clear();
        setStatus("load");
        this.start();
        reject(new Error("timeout"));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, req });
    });
  },
};

function setStatus(kind, text) {
  const el = $("#engine-status");
  el.className = "engine-status" + (kind === "ok" ? " ok" : kind === "err" ? " err" : "");
  if (text) el.textContent = text;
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
    this.data.stats ||= {}; this.data.errorsMet ||= {}; this.data.myPrograms ||= []; this.data.history ||= [];
    return this;
  },
  save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(this.data)); } catch { /* 저장 공간 없음 */ } },
  kindStat(kind) { return (this.data.stats[kind] ||= { attempts: 0, solo: 0, helped: 0, wrongPicks: 0, wrongMotives: 0 }); },
};

// ------------------------------------------------------------------
// 3. 상태
// ------------------------------------------------------------------
const state = {
  programs: [], kinds: {}, errorGuide: [], buildCache: new Map(),
  cur: null,          // 지금 풀고 있는 사건
  makerLast: null,    // 메이커에서 마지막으로 만든 결과
};

// ------------------------------------------------------------------
// 4. 화면 이동
// ------------------------------------------------------------------
function show(view, arg) {
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
  $$(".menu a").forEach((a) => a.classList.toggle("active", a.dataset.nav === view));
  window.scrollTo({ top: 0 });
  if (view !== "case") document.body.classList.remove("practice");
  emit("view", { view });
  if (view === "hack") { if (typeof hackEnter === "function") hackEnter(); } else if (typeof hackLeave === "function") hackLeave();
  if (view === "home") bootHome();
  if (view === "class") renderClass(arg);
  if (view === "cases") renderPrograms();
  if (view === "journal") renderJournal();
  if (view === "dictionary") renderDictionary();
}

function route() {
  const h = location.hash.slice(1);
  if (h.startsWith("share=")) { openShared(h.slice(6)); return; }
  if (h === "class" || h.startsWith("class/")) { show("class", h.slice(6)); return; }
  const view = ["home", "cases", "maker", "journal", "dictionary", "hack"].includes(h) ? h : (h === "case" && state.cur ? "case" : "home");
  show(view);
}

// ------------------------------------------------------------------
// 5. 사건 고르기
// ------------------------------------------------------------------
function programKey(p) { return p.id || ("my:" + p.title + ":" + p.code.length); }

async function buildFor(prog) {
  const key = programKey(prog) + "|" + prog.code;
  if (state.buildCache.has(key)) return state.buildCache.get(key);
  const res = await engine.call({ action: "build", code: prog.code, inputs: prog.inputs || [], files: prog.files || {} }, 20000);
  state.buildCache.set(key, res);
  return res;
}

function totalSolved() {
  return Object.values(store.data.stats).reduce((a, s) => a + s.solo + s.helped, 0);
}

function kindWeight(kind, weakMode) {
  const s = store.kindStat(kind);
  const miss = s.wrongPicks + s.wrongMotives + s.helped * 2;
  if (weakMode) return 0.2 + miss * 2 / (s.attempts + 1) + (s.attempts === 0 ? 0.3 : 0);
  return 1 + miss / (s.attempts + 1) + (s.attempts === 0 ? 0.5 : 0) - Math.min(0.6, s.solo * 0.1);
}

async function startCase(prog, opts = {}) {
  showLoadingCase(prog);
  let res;
  try { res = await buildFor(prog); } catch (e) { alert("사건을 만들지 못했어요. 다시 시도해 주세요."); show("cases"); return; }
  if (!res.ok || !res.cases.length) { alert("이 코드로는 사건을 만들 수 없었어요."); show("cases"); return; }
  let pool = res.cases;
  if (opts.kind) pool = pool.filter((c) => c.kind === opts.kind);
  // 처음 몇 사건은 에러가 나는 쉬운 사건부터
  if (!opts.kind && totalSolved() < 3 && pool.some((c) => c.level === 1)) pool = pool.filter((c) => c.level === 1);
  if (!pool.length) pool = res.cases;
  const kinds = [...new Set(pool.map((c) => c.kind))];
  const kind = weightedPick(kinds, (k) => kindWeight(k, opts.weak));
  const c = pick(pool.filter((x) => x.kind === kind));
  openCase(prog, c, opts);
}

async function randomCase(weak = false) {
  const all = state.programs.concat(store.data.myPrograms);
  if (!weak) { startCase(pick(all), {}); return; }
  // 약점 모드: 약한 종류를 먼저 고르고 그 종류가 나오는 코드를 찾는다
  const kindsByWeak = Object.keys(state.kinds).sort((a, b) => kindWeight(b, true) - kindWeight(a, true));
  for (const k of kindsByWeak.slice(0, 4)) {
    const shuffled = all.slice().sort(() => Math.random() - 0.5);
    for (const p of shuffled) {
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
const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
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
function say(html) { typeInto($("#brown-say"), glossHTML(html)); }
// 다른 파일(길잡이, 수업 자료)이 사건 진행을 알 수 있게 알린다.
const emit = (type, detail = {}) => document.dispatchEvent(new CustomEvent("bdo:" + type, { detail }));

// 홈 화면의 부팅 로그
let booted = false;
function bootHome() {
  if (booted) return; booted = true;
  const lines = [
    '<span class="muted">$</span> ssh doilnam@bug-office',
    '<span class="ok">[ OK ]</span> 사건 파일 14건 불러옴',
    '<span class="ok">[ OK ]</span> 파이썬 엔진 연결 (브라우저 안에서 실행)',
    '<span class="warn-t">[ !! ]</span> 고장 난 코드 발견. 탐정 호출 중…',
  ];
  typeInto($("#boot"), lines.join("\n"), 140);
  const t = $("#hero-title");
  setTimeout(() => typeInto(t, t.dataset.text, 40), REDUCED ? 0 : 1300);
}

function setStep(n) {
  state.cur.step = n;
  $$("#case-steps li").forEach((li) => {
    const s = Number(li.dataset.step);
    li.className = s < n ? "done" : s === n ? "now" : "";
  });
}

function openCase(prog, c, opts = {}) {
  state.cur = {
    prog, c, opts, step: 1, clue: 0, wrongPicks: 0, wrongMotives: 0, helped: false, ran: false,
    tutorial: !!opts.tutorial, practice: !!opts.practice, solved: false, motives: null,
  };
  location.hash = "case";
  show("case");
  document.body.classList.toggle("practice", !!opts.practice);
  $("#case-title").textContent = opts.practice ? prog.title : c.name + " · " + prog.title;
  $("#case-concept").textContent = prog.concept || c.concept;
  $("#case-level").textContent = c.level === 1 ? "쉬운 문제 · 실행하면 에러가 나요" : "다음 문제 · 에러 없이 결과만 틀려요";
  $("#case-level").className = "tag" + (c.level === 2 ? " lv2" : "");
  $("#case-story").innerHTML = "<b>" + esc(prog.client || "의뢰인") + "</b>: " + esc(prog.story || "이 코드가 제대로 돌아가지 않아요. 범인을 찾아 주세요!");
  $("#expected-wrap").classList.remove("hidden");
  $("#case-expected").textContent = c.expected || "(출력 없음)";
  $("#clue-list").innerHTML = "";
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
  const lines = code.replace(/\n$/, "").split("\n");
  $("#code-view").innerHTML = lines.map((t, i) => {
    const n = i + 1;
    const cls = ["code-line"];
    if (marks.err === n) cls.push("err");
    if ((marks.wrong || []).includes(n)) cls.push("wrong");
    if ((marks.culprit || []).includes(n)) cls.push("culprit");
    if ((marks.hint || []).includes(n)) cls.push("hint");
    return `<div class="${cls.join(" ")}" data-line="${n}"><span class="ln">${n}</span><span class="tx">${esc(t) || " "}</span></div>`;
  }).join("");
}

function currentMarks() {
  const cur = state.cur;
  return { err: cur.errLine, wrong: cur.wrongLines || [], culprit: cur.step >= 4 ? cur.c.culprits : [], hint: cur.hintLines || [] };
}

function firstDiff(a, b) {
  const al = a.split("\n"), bl = b.split("\n");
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
    if (explain) html += '<div class="ko">🦆 쉽게 말하면: <b>' + esc(explain.title) + "</b><br>" + glossHTML(esc(explain.body)) + "</div>";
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

async function runCase() {
  const cur = state.cur;
  if (!cur) return;
  const c = cur.c;
  const run = { ok: !c.error, output: c.actual, error: c.error };
  if (!cur.practice) recordError(run, c.explain);
  $("#scene").innerHTML = sceneHTML(run, c.expected, c.explain);
  cur.errLine = c.error ? c.error.line : null;
  cur.ran = true;
  renderCode(c.code, currentMarks());
  emit("ran");
  if (cur.step < 3) {
    setStep(3);
    $("#code-view").classList.add("pickable");
    const lead = c.error
      ? "에러가 났어요! 빨갛게 표시된 줄은 파이썬이 문제를 <b>발견한</b> 곳이에요. 진짜 틀린 줄(범인)은 그 줄일 수도, 그보다 위에 있는 줄일 수도 있어요."
      : "에러는 없는데 결과가 달라요. 나와야 할 결과와 실제 결과를 비교해 보세요.";
    say(lead + "<br><br>틀렸다고 생각하는 줄을 <b>코드에서 눌러</b> 주세요.");
  }
}

const WRONG_RETORTS = [
  "음… 그 줄을 고쳐도 같은 문제가 남을 것 같아요. 다시 살펴봐요.",
  "그 줄은 알리바이가 있어요! 다른 줄을 의심해 봐요.",
  "그 줄은 무죄 같아요. 에러 메시지나 결과가 달라진 곳을 다시 봐요.",
];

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

async function showMotives() {
  const cur = state.cur;
  if (!cur.motives) cur.motives = await engine.call({ action: "motives", kind: cur.c.kind });
  $("#motive-panel").classList.remove("hidden");
  $("#motive-options").innerHTML = cur.motives.map((m, i) =>
    `<button class="option" data-motive="${i}">${esc(m.text)}</button>`).join("");
  $("#motive-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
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
  $("#code-title").textContent = "직접 고치기 (" + cur.c.culprits[0] + "번째 줄이 틀렸어요)";
  const ed = $("#editor");
  ed.value = cur.c.code;
  syncGutter(ed, $("#editor-gutter"));
  renderCode(cur.c.code, currentMarks());
  say(message);
  if (!cur.practice) setTimeout(() => ed.focus(), 50);
  emit("arrest");
}

async function checkFix() {
  const cur = state.cur;
  if (!cur || cur.solved) return;
  const code = $("#editor").value;
  say("고친 코드를 실행해 볼게요…");
  emit("checking");
  let res;
  try {
    res = await engine.call({ action: "check", code, expected: cur.c.expected, inputs: cur.prog.inputs || [], files: cur.prog.files || {} });
  } catch (e) {
    say("실행이 너무 오래 걸려서 멈췄어요. 혹시 끝나지 않는 반복을 만들지 않았나요?");
    emit("fix-fail");
    return;
  }
  if (!cur.practice) recordError(res.run, res.explain);
  $("#scene").innerHTML = sceneHTML(res.run, cur.c.expected, res.explain);
  if (res.solved) { cur.practice ? solvePractice() : solve(code); return; }
  emit("fix-fail");
  if (!res.run.ok) say("아직 에러가 나요. 아래 <b>실행 결과</b>를 보고 다시 고쳐 봐요.");
  else say("에러는 사라졌는데 결과가 아직 달라요. 나와야 할 결과와 비교해 보세요.");
}

// 연습 사건은 기록에 남기지 않는다.
function solvePractice() {
  state.cur.solved = true;
  const p = $("#solved-panel");
  p.classList.remove("hidden");
  p.innerHTML = `<h3>연습 사건 해결!</h3>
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
  store.save();
  emit("case-solved", { opts: cur.opts, prog: cur.prog, kind: cur.c.kind });
  const info = state.kinds[cur.c.kind] || {};
  const bugLine = cur.c.code.replace(/\n$/, "").split("\n")[cur.c.culprits[0] - 1] || "";
  const p = $("#solved-panel");
  p.classList.remove("hidden");
  p.innerHTML = `
    <h3>사건 해결! ${cur.helped ? "(브라운과 함께 해결)" : "탐정 도일남 단독 해결"}</h3>
    <p><b>${esc(cur.c.name)}</b>의 범인을 잡았어요.</p>
    <div class="label">틀린 줄 (범인)</div><div class="fixline before">${esc(bugLine)}</div>
    <div class="label">바르게 고친 줄</div><div class="fixline after">${esc(cur.c.original)}</div>
    <p><b>기억할 것:</b> ${glossHTML(esc(info.lesson || ""))}</p>
    <div class="editor-actions">
      <button class="btn primary" data-action="next-case">다음 사건 받기</button>
      <button class="btn" data-action="same-code">같은 코드로 다른 사건</button>
      ${cur.opts.back ? `<button class="btn ghost" data-nav="${cur.opts.back}">${cur.opts.week || cur.opts.review}주차 공부로 돌아가기</button>` : '<button class="btn ghost" data-nav="journal">수사 일지 보기</button>'}
    </div>`;
  say(cur.helped
    ? "해결했어요! 이번엔 제가 조금 도와드렸으니, 이런 종류의 사건은 나중에 다시 가져올게요."
    : pick(["완벽한 추리였어요, 탐정 도일남!", "역시 탐정 도일남! 사건 종결이에요.", "범인 체포 완료! 이 실수는 이제 안 하실 거예요."]));
  setStep(6);
  p.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function giveClue() {
  const cur = state.cur;
  if (!cur || cur.solved) return;
  const info = state.kinds[cur.c.kind] || {};
  if (!cur.ran) { say("먼저 <b>▶ 실행해 보기</b>를 눌러야 단서를 드릴 수 있어요."); return; }
  cur.clue++;
  const list = $("#clue-list");
  if (cur.clue === 1) {
    list.insertAdjacentHTML("beforeend", `<div class="clue"><b>단서 1</b> · ${glossHTML(esc(info.clue1))}</div>`);
    say("첫 번째 힌트를 단서함에 넣었어요.");
  } else if (cur.clue === 2) {
    list.insertAdjacentHTML("beforeend", `<div class="clue"><b>단서 2</b> · ${glossHTML(esc(info.clue2))}</div>`);
    // 범인 근처 줄에 표시
    const n = cur.c.culprits[0];
    cur.hintLines = [Math.max(1, n - 1), n, n + 1];
    renderCode(cur.c.code, currentMarks());
    say("두 번째 단서예요. 파란 선으로 표시한 세 줄 중에 범인이 있어요.");
  } else if (cur.clue === 3) {
    cur.helped = true;
    const n = cur.c.culprits[0];
    list.insertAdjacentHTML("beforeend", `<div class="clue"><b>정답</b> · 범인은 <b>${n}번째 줄</b>이에요. ${esc(info.motive)}.<br>원래 코드: <code>${esc(cur.c.original.trim())}</code></div>`);
    cur.hintLines = [];
    if (cur.step < 5) goArrest("정답을 알려 드렸어요. 이제 직접 고쳐 봐요! 고치는 건 탐정 도일남의 몫이에요.");
    else $("#code-title").textContent = "직접 고치기 (" + n + "번째 줄이 틀렸어요)";
  } else {
    say("더 드릴 단서가 없어요. 단서함의 정답을 보고 편집기에서 고쳐 봐요!");
  }
}

// ------------------------------------------------------------------
// 7. 사건 목록
// ------------------------------------------------------------------
function renderPrograms() {
  $("#program-list").innerHTML = state.programs.map((p, i) => `
    <button class="card" data-prog="${i}">
      <div class="concept">${esc(p.concept)}</div>
      <div class="title">${esc(p.title)}</div>
      <div class="meta">의뢰인: ${esc(p.client)}</div>
    </button>`).join("");
  const mine = store.data.myPrograms;
  $("#my-files-title").classList.toggle("hidden", !mine.length);
  $("#my-program-list").innerHTML = mine.map((p, i) => `
    <div class="card" data-myprog="${i}" role="button" tabindex="0">
      <button class="del" data-delmy="${i}" title="삭제">삭제</button>
      <div class="concept">내 코드</div>
      <div class="title">${esc(p.title)}</div>
      <div class="meta">${new Date(p.created).toLocaleDateString("ko-KR")} 저장</div>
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
  { re: /\t/g, to: "    ", what: "탭 문자(스페이스 4칸으로 바꿈)" },
];

function checkPaste() {
  const code = $("#maker-code").value;
  const found = SUSPICIOUS.filter((s) => { s.re.lastIndex = 0; return s.re.test(code); });
  const w = $("#maker-warn");
  if (!found.length) { w.classList.add("hidden"); return; }
  w.classList.remove("hidden");
  w.innerHTML = "🦆 PPT나 한글 문서에서 복사하면 생기는 글자가 있어요: " + found.map((f) => "<b>" + esc(f.what) + "</b>").join(", ") +
    '. 파이썬은 이 글자를 못 읽어요. <button class="btn small" data-action="fix-paste">자동으로 고치기</button>';
}

function fixPaste() {
  let code = $("#maker-code").value;
  for (const s of SUSPICIOUS) code = code.replace(s.re, s.to);
  $("#maker-code").value = code;
  syncGutter($("#maker-code"), $("#maker-gutter"));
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
  if (!code.trim()) { box.innerHTML = '<h4>만들어진 사건</h4><p class="muted">먼저 코드를 붙여 넣어 주세요.</p>'; return; }
  box.innerHTML = '<h4>만들어진 사건</h4><p class="muted">브라운이 코드를 실행해 보고 실수를 심는 중이에요…</p>';
  let res;
  try {
    res = await engine.call({ action: "build", code, inputs }, 30000);
  } catch (e) {
    box.innerHTML = '<h4>만들어진 사건</h4><div class="errbox">실행이 너무 오래 걸려서 멈췄어요. 끝나지 않는 반복이 있는지, 예시 입력이 충분한지 확인해 주세요.</div>';
    return;
  }
  if (!res.ok) {
    const e = res.error;
    const ex = res.explain;
    let extra = "";
    if (e.type === "InputShortage") extra = "<p>코드에 input()이 있어요. 아래 <b>예시 입력</b> 칸에 input()이 부르는 횟수만큼 값을 한 줄에 하나씩 적어 주세요.</p>";
    if (e.type === "FileNotFoundError") extra = "<p>이 코드는 미리 있는 파일을 읽어요. 파일을 만드는(쓰는) 코드를 앞에 함께 붙여 넣어 주세요.</p>";
    box.innerHTML = `<h4>만들어진 사건</h4>
      <p>붙여 넣은 코드가 <b>먼저 제대로 돌아가야</b> 사건을 만들 수 있어요. 지금은 에러가 나요.</p>
      <div class="errbox"><div class="en">${esc(e.text)}</div>${ex ? `<div class="ko">🦆 <b>${esc(ex.title)}</b><br>${esc(ex.body)}</div>` : ""}</div>${extra}`;
    return;
  }
  if (!res.cases.length) {
    box.innerHTML = '<h4>만들어진 사건</h4><p>이 코드에서는 사건을 만들 수 없었어요. 조건문이나 반복문, 문자열이 들어 있는 조금 더 긴 코드를 넣어 보세요.</p>';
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
  box.innerHTML = `<h4>만들어진 사건</h4>
    <p>사건 <b>${res.cases.length}개</b>를 만들었어요! 이 코드에 들어 있는 문법으로만 만들었으니, 안 배운 내용은 나오지 않아요.</p>
    <div class="kind-chips">${Object.entries(counts).map(([k, n]) => `<span class="chip">${esc((state.kinds[k] || {}).name || k)} ${n}</span>`).join("")}</div>
    <div class="editor-actions"><button class="btn primary" data-action="play-made">이 코드로 사건 풀기</button></div>
    <div class="share"><div class="label">친구에게 이 사건 파일 보내기 (링크에 코드가 담겨 있어요)</div>
      <input type="text" readonly value="${esc(link)}" onclick="this.select()">
      <button class="btn small" data-action="copy-link">링크 복사</button></div>
    <p class="note">사건 파일은 <b>사건 받기</b> 화면의 <b>내가 만든 사건 파일</b>에도 저장돼요.</p>`;
}

function openShared(b64) {
  try {
    const d = JSON.parse(b64decode(b64));
    show("maker");
    $("#maker-title").value = d.t || "친구가 보낸 사건 파일";
    $("#maker-code").value = d.c || "";
    $("#maker-inputs").value = (d.i || []).join("\n");
    syncGutter($("#maker-code"), $("#maker-gutter"));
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
    <div class="stat"><div class="num">${helped}</div><div class="cap">브라운과 함께 해결</div></div>
    <div class="stat"><div class="num">${wrong}</div><div class="cap">잘못 지목·추리</div></div>`;
  const rows = Object.keys(kinds).map((k) => {
    const s = stats[k] || { attempts: 0, solo: 0, helped: 0, wrongPicks: 0, wrongMotives: 0 };
    const rate = s.attempts ? Math.round((s.solo / s.attempts) * 100) : null;
    return { k, s, rate };
  });
  const tried = rows.filter((r) => r.s.attempts);
  const weakest = tried.slice().sort((a, b) => (a.rate - b.rate) || ((b.s.wrongPicks + b.s.wrongMotives) - (a.s.wrongPicks + a.s.wrongMotives))).slice(0, 3)
    .filter((r) => r.rate < 100 || r.s.wrongPicks + r.s.wrongMotives > 0).map((r) => r.k);
  rows.sort((a, b) => (b.s.attempts - a.s.attempts));
  $("#journal-table").innerHTML = `<table class="jt"><thead><tr><th>사건 종류</th><th>개념</th><th>푼 사건</th><th>혼자 해결 비율</th><th>잘못 지목·추리</th></tr></thead><tbody>` +
    rows.map(({ k, s, rate }) => `<tr>
      <td>${weakest.includes(k) ? '<span class="weak">약점 · </span>' : ""}${esc(kinds[k].name)}</td>
      <td>${esc(kinds[k].concept)}</td>
      <td>${s.attempts}</td>
      <td>${rate === null ? '<span class="muted">아직 없음</span>' : `<div class="bar"><i style="width:${rate}%"></i></div> ${rate}%`}</td>
      <td>${s.wrongPicks + s.wrongMotives}</td></tr>`).join("") + "</tbody></table>" +
    (weakest.length ? `<p class="note">약점: ${weakest.map((k) => "<b>" + esc(kinds[k].name) + "</b>").join(", ")}. 시험 전에 <b>약점 사건 받기</b>로 모아서 풀어 보세요.</p>` : "");
}

// ------------------------------------------------------------------
// 10. 에러 사전
// ------------------------------------------------------------------
function renderDictionary() {
  renderTerms();
  const q = ($("#dict-search").value || "").trim().toLowerCase();
  const met = store.data.errorsMet;
  const items = state.errorGuide.filter((g) => {
    if (!q) return true;
    const hay = (g.type + " " + g.needle + " " + g.title + " " + g.body).toLowerCase();
    if (hay.includes(q)) return true;
    // 에러 메시지를 통째로 붙여 넣은 경우: "TypeError: can only concatenate..."
    return q.includes(g.type.toLowerCase()) && (!g.needle || q.includes(g.needle.toLowerCase()));
  });
  $("#dict-list").innerHTML = items.map((g) => {
    const m = met[g.type + "|" + g.title];
    return `<div class="dict-item"><div class="head">${m ? '<span class="met-dot"></span>' : ""}
      <span class="type">${esc(g.type)}</span>${g.needle ? `<span class="needle">"${esc(g.needle)}"</span>` : ""}
      <span class="title">${esc(g.title)}</span>${m ? `<span class="met">사건에서 ${m.count}번 만남</span>` : ""}</div>
      <p>${esc(g.body)}</p></div>`;
  }).join("") || '<p class="muted">찾는 에러가 없어요. 에러 종류(예: TypeError)로 검색해 보세요.</p>';
}

// ------------------------------------------------------------------
// 11. 편집기 줄 번호
// ------------------------------------------------------------------
function syncGutter(ta, gutter) {
  const n = ta.value.split("\n").length;
  gutter.textContent = Array.from({ length: Math.max(n, 1) }, (_, i) => i + 1).join("\n");
  gutter.scrollTop = ta.scrollTop;
}

function bindEditor(ta, gutter) {
  ta.addEventListener("input", () => syncGutter(ta, gutter));
  // 휴대폰 자판은 따옴표를 둥글게(“ ”) 바꿔 넣는다. 직접 친 따옴표는 파이썬이 읽는 곧은 따옴표로 넣는다.
  ta.addEventListener("beforeinput", (e) => {
    if (e.inputType !== "insertText" || !/^[\u2018\u2019\u201c\u201d]$/.test(e.data || "")) return;
    e.preventDefault();
    ta.setRangeText(/[\u2018\u2019]/.test(e.data) ? "'" : '"', ta.selectionStart, ta.selectionEnd, "end");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
  ta.addEventListener("scroll", () => { gutter.scrollTop = ta.scrollTop; });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const s = ta.selectionStart, en = ta.selectionEnd;
      ta.value = ta.value.slice(0, s) + "    " + ta.value.slice(en);
      ta.selectionStart = ta.selectionEnd = s + 4;
      syncGutter(ta, gutter);
    } else if (e.key === "Enter") {
      // 자동 들여쓰기: 윗줄 들여쓰기 유지, 콜론으로 끝나면 4칸 더
      const s = ta.selectionStart;
      const lineStart = ta.value.lastIndexOf("\n", s - 1) + 1;
      const line = ta.value.slice(lineStart, s);
      let indent = (line.match(/^[ ]*/) || [""])[0];
      if (/:\s*$/.test(line)) indent += "    ";
      e.preventDefault();
      ta.value = ta.value.slice(0, s) + "\n" + indent + ta.value.slice(ta.selectionEnd);
      ta.selectionStart = ta.selectionEnd = s + 1 + indent.length;
      syncGutter(ta, gutter);
    }
  });
  syncGutter(ta, gutter);
}

// ------------------------------------------------------------------
// 12. 클릭 연결
// ------------------------------------------------------------------
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-action],[data-nav],[data-prog],[data-myprog],[data-delmy],[data-motive],.code-line");
  if (!t) return;
  if (t.dataset.delmy !== undefined) {
    e.stopPropagation();
    store.data.myPrograms.splice(Number(t.dataset.delmy), 1); store.save(); renderPrograms(); return;
  }
  if (t.dataset.nav) { e.preventDefault(); location.hash = t.dataset.nav; return; }
  if (t.dataset.prog !== undefined) { startCase(state.programs[Number(t.dataset.prog)]); return; }
  if (t.dataset.myprog !== undefined) { startCase(store.data.myPrograms[Number(t.dataset.myprog)]); return; }
  if (t.dataset.motive !== undefined) { chooseMotive(Number(t.dataset.motive)); return; }
  if (t.classList.contains("code-line")) { pickLine(Number(t.dataset.line)); return; }
  const a = t.dataset.action;
  if (a === "first-case") {
    const cafe = state.programs.find((p) => p.id === "cafe") || state.programs[0];
    if (store.data.firstDone) startCase(pick(state.programs));
    else startCase(cafe, { kind: "colon", tutorial: true });
  }
  else if (a === "random-case") randomCase(false);
  else if (a === "weak-case") randomCase(true);
  else if (a === "run-case") runCase();
  else if (a === "clue") giveClue();
  else if (a === "check-fix") checkFix();
  else if (a === "reset-editor") { $("#editor").value = state.cur.c.code; syncGutter($("#editor"), $("#editor-gutter")); }
  else if (a === "next-case") state.cur.opts.next ? state.cur.opts.next() : randomCase(false);
  else if (a === "same-code") startCase(state.cur.prog, { ...state.cur.opts, kind: undefined });
  else if (a === "make-cases") makeCases();
  else if (a === "maker-sample") { $("#maker-title").value = "예시: 큰 수 고르기"; $("#maker-code").value = SAMPLE; $("#maker-inputs").value = ""; syncGutter($("#maker-code"), $("#maker-gutter")); checkPaste(); }
  else if (a === "fix-paste") fixPaste();
  else if (a === "play-made") { if (state.makerLast) startCase(state.makerLast); }
  else if (a === "copy-link") { const inp = $(".share input"); inp.select(); navigator.clipboard?.writeText(inp.value); t.textContent = "복사했어요!"; }
  else if (a === "reset-journal") { if (confirm("수사 일지와 에러 사전 기록을 모두 지울까요?")) { store.data.stats = {}; store.data.errorsMet = {}; store.data.history = []; store.save(); renderJournal(); } }
});

document.addEventListener("keydown", (e) => {
  const card = e.target.closest?.("[data-myprog]");
  if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); startCase(store.data.myPrograms[Number(card.dataset.myprog)]); }
});

// ------------------------------------------------------------------
// 13. 시작
// ------------------------------------------------------------------
(async function init() {
  store.load();
  bindEditor($("#editor"), $("#editor-gutter"));
  bindEditor($("#maker-code"), $("#maker-gutter"));
  $("#maker-code").addEventListener("input", checkPaste);
  $("#dict-search").addEventListener("input", renderDictionary);
  window.addEventListener("hashchange", route);
  engine.start();
  try {
    state.programs = await (await fetch("data/programs.json")).json();
  } catch { state.programs = []; }
  $$("[data-gloss]").forEach((el) => (el.innerHTML = glossHTML(el.innerHTML)));
  route();
  try {
    await engine.ready;
    state.kinds = await engine.call({ action: "kinds" });
    state.errorGuide = await engine.call({ action: "errors" });
    if ($("#view-dictionary").classList.contains("active")) renderDictionary();
    if ($("#view-journal").classList.contains("active")) renderJournal();
  } catch { /* 상태 표시줄에 이미 알림 */ }
})();
