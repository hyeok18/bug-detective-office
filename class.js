// 탐정 도일남의 버그 사무소 — 수업 자료로 공부 (주차별 묶음)
// class-extract.js(글자·코드 뽑기)와 concepts.js(개념 쪽지)를 써서
// 자료 넣기 → 찾은 코드 확인 → 주차별 공부 화면을 만든다.
"use strict";

const GOAL_CASES = 3;
const weeks = () => (store.data.weeks ||= []);
const findWeek = (n) => weeks().find((w) => w.week === n);
const klass = { files: [], busy: false, run: null };

// ------------------------------------------------------------------
// 1. 자료 넣기
// ------------------------------------------------------------------
async function addMaterials(fileList) {
  const files = Array.from(fileList);
  if (!files.length) return;
  if (klass.busy) { toast("앞에 넣은 자료를 아직 읽고 있어요. 다 읽으면 다시 넣어 주세요."); return; }
  klass.busy = true;
  $("#class-sample").classList.add("hidden");
  const msg = (t) => { $("#class-msg").innerHTML = t; };
  const bad = [];
  let photoWeek = null; // 한꺼번에 넣은 사진은 같은 주차로 본다
  let nextWeek = Math.max(0, ...weeks().filter((w) => !isSample(w)).map((w) => w.week), ...klass.files.filter((f) => f.name !== SAMPLE_FILE).map((f) => f.week)) + 1;
  for (const file of files) {
    msg(`<b>${esc(file.name)}</b> 읽는 중…`);
    try {
      const m = await readMaterial(file, (s) => msg(`<b>${esc(file.name)}</b> 읽는 중… ${esc(s)}`));
      const photo = m.kind === "photo";
      m.week = guessWeek(m.name, m.pages, !photo);
      m.guessed = m.week !== null;
      if (!m.guessed) m.week = photo && photoWeek ? photoWeek : Math.min(20, nextWeek++);
      if (photo) photoWeek = m.week;
      msg(`<b>${esc(file.name)}</b> 에서 찾은 코드를 실행해 보는 중…`);
      await checkSnippets(m);
      klass.files.push(m);
      renderReview();
    } catch (e) {
      bad.push(`<b>${esc(file.name)}</b>: ${e instanceof ReadError ? e.message : "읽다가 문제가 생겼어요."}`);
      if (!(e instanceof ReadError)) console.warn(e);
    }
  }
  klass.busy = false;
  msg(bad.length ? `<div class="warn">${bad.join("<br>")}</div>` : "");
  renderReview();
  if (klass.files.length) $("#class-review").scrollIntoView({ behavior: SMOOTH, block: "start" });
}

async function trySnippet(s, earlier, echo = false) {
  let r;
  try { r = await engine.call({ action: "try", code: s.raw, earlier, echo }, 30000); }
  catch (e) { r = { ok: false, code: s.raw, inputs: [], explain: { title: "실행해 보지 못했어요", body: whyStopped(e, "끝나지 않는 반복이 있을 수 있어요.") } }; }
  s.ok = r.ok; s.code = r.code; s.inputs = r.inputs; s.output = r.output || ""; s.cases = r.cases || 0; s.merged = !!r.merged; s.echo = !!r.echo;
  s.error = r.error; s.explain = r.explain;
  if (r.error && r.error.type === "ModuleNotFoundError") s.explain = { title: "이 사이트에서는 못 돌리는 코드예요", body: "창을 띄우거나 따로 설치해야 하는 기능(모듈)을 써요. 이 코드는 코랩에서 실행해 보세요." };
  if (!r.ok && /_{3,}|=\s*$|[<>=]\s*:\s*$/m.test(s.raw)) s.explain = { title: "빈칸이 있는 코드예요", body: "밑줄 자리에 알맞은 코드를 채우면 쓸 수 있어요." };
  if (r.error && r.error.type === "InputShortage") s.explain = { title: "입력 값을 못 맞혔어요", body: "아래 예시 입력 칸에 값을 한 줄에 하나씩 적고 다시 확인해 주세요." };
  s.on = s.ok;
}
// 앞 슬라이드에서 만든 함수·변수를 뒤 슬라이드에서 쓰는 일이 많아, 앞 조각 몇 개를 같이 넘긴다.
async function checkSnippets(m) {
  m.snippets = m.snippets.map((s) => ({ ...s, raw: s.code }));
  const earlier = [];
  for (const s of m.snippets) {
    await trySnippet(s, earlier.slice(0, 4), m.kind === "ipynb");
    if (s.ok) earlier.unshift(s.code);
  }
  // 함수만 있는 조각은, 그 함수를 불러 쓰는 다음 조각에 통째로 들어갔으면 뺀다
  m.snippets = m.snippets.filter((s) => !(s.ok && !s.output && m.snippets.some((t) => t !== s && t.ok && t.merged && t.code.startsWith(s.code.trimEnd() + "\n"))));
  // 출력도 없고 사건도 못 만드는 한두 줄짜리는 뺀다 (예: 설명 속 x = 3)
  m.snippets = m.snippets.filter((s) => !(s.ok && !s.output && !s.cases) && !(s.raw.trim().split("\n").length === 1 && !s.ok));
}

// 자료가 아직 없는 사람도 해 볼 수 있게, 직접 지은 예시 실습 파일을 넣어 준다.
// 진짜 자료를 저장하면 예시 묶음은 저절로 사라진다.
const SAMPLE_FILE = "브라운의 예시 자료 1주차.ipynb";
const SAMPLE_CELLS = [
  "# 1주차 예시 자료: 조건문과 반복문\n## 하나씩 꺼내기\n리스트에 든 값을 for 반복문으로 하나씩 꺼내고, if 조건문으로 골라내요.",
  { code: 'snacks = ["빵", "우유", "사과"]\nfor snack in snacks:\n    print(snack, "주세요")\n' },
  "## 합계 구하기\n반복문이 돌 때마다 변수에 값을 더해서 쌓아요.",
  { code: 'prices = [1500, 1200, 2000]\ntotal = 0\nfor price in prices:\n    total = total + price\nprint("합계:", total, "원")\n' },
  "## 조건에 맞는 것만 고르기\nif와 else로 나누어 처리해요.",
  { code: 'steps = [3200, 8500, 10000, 6100]\ncount = 0\nfor step in steps:\n    if step >= 8000:\n        print(step, "목표 달성")\n        count = count + 1\n    else:\n        print(step, "조금 더")\nprint("달성한 날:", count)\n' },
];
const sampleFile = () => new File([JSON.stringify({ cells: SAMPLE_CELLS.map((c) => ({ cell_type: c.code ? "code" : "markdown", source: c.code || c })) })], SAMPLE_FILE);
const isSample = (w) => w.files.length === 1 && w.files[0] === SAMPLE_FILE;

// ------------------------------------------------------------------
// 2. 찾은 코드 확인
// ------------------------------------------------------------------
const pageName = (m, n) => (["py", "docx", "hwpx"].includes(m.kind) ? "" : m.kind === "ipynb" ? `${n}번째 칸` : m.kind === "pptx" ? `슬라이드 ${n}` : m.kind === "photo" ? "" : `${n}쪽`);

function renderReview() {
  const box = $("#class-review");
  box.classList.toggle("hidden", !klass.files.length);
  $("#class-sample").classList.toggle("hidden", klass.busy || klass.files.length > 0 || weeks().length > 0);
  $("#class-review-list").innerHTML = klass.files.map((m, fi) => {
    const found = conceptsIn(m).map((c) => c.name);
    const good = m.snippets.filter((s) => s.ok).length;
    return `<div class="mat" data-file="${fi}">
      <div class="mat-head">
        <label class="mat-week"><input type="number" min="1" max="20" value="${m.week}" data-week-of="${fi}" aria-label="몇 주차"> 주차</label>
        <span class="mat-name">${esc(m.name)}</span>
        <button class="btn small ghost" data-action="class-drop" data-i="${fi}">빼기</button>
      </div>
      ${m.guessed ? "" : '<p class="warn">몇 주차 자료인지 파일에서 못 찾았어요. 숫자가 맞는지 봐 주세요.</p>'}
      <p class="note">찾은 개념: ${found.length ? found.map((n) => `<b>${esc(n)}</b>`).join(", ") : "아직 못 찾았어요"} · 돌아가는 코드 <b>${good}개</b>${m.snippets.length > good ? ` · 손볼 코드 ${m.snippets.length - good}개` : ""}</p>
      ${m.missing ? '<p class="warn">사진 속 글자는 못 읽었어요. 인터넷이 불안정해서 글자 읽는 도구를 받지 못했어요. 빼고 다시 넣으면 한 번 더 읽어 볼게요.</p>' : ""}
      ${m.skipped ? `<p class="warn">그림이 많아서 앞의 ${PICTURE_LIMIT}개만 읽었어요. 나머지는 필요한 부분만 캡처해서 넣어 주세요.</p>` : ""}
      ${m.snippets.map((s, si) => reviewSnippet(m, s, fi, si)).join("") || '<p class="muted">코드를 못 찾았어요. 그래도 개념 공부와 같은 개념의 기본 사건은 만들어 드려요.</p>'}
    </div>`;
  }).join("");
  $$("#class-review-list textarea.snip-code").forEach((t) => { t.style.height = "auto"; t.style.height = t.scrollHeight + 4 + "px"; });
}
function reviewSnippet(m, s, fi, si) {
  const id = `${fi}-${si}`, where = pageName(m, s.page), first = s.raw.trim().split("\n")[0];
  return `<div class="snip-row"><input type="checkbox" data-snip-on="${id}" ${s.on ? "checked" : ""} ${s.ok ? "" : "disabled"} aria-label="이 코드 쓰기: ${esc(first)}">
  <details class="snip ${s.ok ? "ok" : "no"}" data-snip="${id}" ${s.open ? "open" : ""}>
    <summary><span class="snip-state">${s.ok ? "돌아가요" : "손봐야 해요"}</span> <span class="muted">${esc(where)}</span> <code>${esc(first)}</code></summary>
    ${s.photo ? `<img class="snip-photo" src="${s.photo}" alt="이 코드를 읽은 사진"><p class="note">사진에서 읽은 코드예요. <b>i와 1, s와 5, O와 0</b>은 헷갈려 읽을 때가 있으니 사진과 한 번 비교해 주세요.</p>` : ""}
    ${s.ok ? "" : `<p class="warn"><b>${esc(s.explain?.title || "실행이 안 돼요")}</b> ${glossHTML(esc(s.explain?.body || ""))} ${s.error?.line ? `(${s.error.line}번째 줄 근처)` : ""}<br>자료와 비교해서 고치면 쓸 수 있어요. 안 고치면 이 코드만 빼고 저장돼요.</p>`}
    ${s.echo ? '<p class="note">코랩은 마지막 줄의 값을 저절로 보여 주지만 파이썬은 원래 안 보여 줘요. 그래서 마지막 줄에 <b>print()</b>를 붙였어요.</p>' : ""}
    <textarea class="snip-code" data-snip-code="${id}" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" aria-label="찾은 코드">${esc(s.draft?.code ?? (s.ok ? s.code : s.raw))}</textarea>
    ${/\binput\s*\(/.test(s.raw) ? `<label class="label">예시 입력 (한 줄에 하나씩)</label><textarea class="small-area" data-snip-inputs="${id}" spellcheck="false">${esc(s.draft?.inputs ?? (s.inputs || []).join("\n"))}</textarea>` : ""}
    <button class="btn small" data-action="class-recheck" data-id="${id}">다시 확인</button>
  </details></div>`;
}
const snipAt = (id) => { const [f, s] = id.split("-").map(Number); return klass.files[f].snippets[s]; };

async function recheck(id) {
  const s = snipAt(id);
  s.raw = $(`[data-snip-code="${id}"]`).value.trimEnd() + "\n";
  const given = $(`[data-snip-inputs="${id}"]`)?.value.split("\n").map((l) => l.trim()).filter(Boolean) || [];
  s.draft = null;
  await trySnippet(s, []);
  if (given.length) { // 직접 적은 입력이 있으면 그걸로 한 번 더 본다
    const r = await engine.call({ action: "build", code: s.raw, inputs: given }, 30000).catch(() => null);
    if (r && r.ok) Object.assign(s, { ok: true, on: true, code: s.raw, inputs: given, output: r.expected, cases: r.cases.length });
  }
  s.open = true;
  renderReview();
}

// 자료에 나온 개념을 점수로 고른다. 제목에 나오면 크게 친다.
function conceptsIn(m) {
  return CONCEPTS.map((c) => {
    const where = new Set();
    let score = 0;
    for (const p of m.pages) {
      if (c.words.test(p.title || "")) { score += 4; where.add(p.n); }
      else if (p.lines.some((l) => c.words.test(l.text))) { score += 1; where.add(p.n); }
    }
    for (const s of m.snippets) if (c.code.test(s.raw)) { score += 2; where.add(s.page); }
    return { id: c.id, name: c.name, score, where: [...where].filter(Boolean).sort((a, b) => a - b) };
  }).filter((c) => c.score >= 2).sort((a, b) => b.score - a.score);
}

// '다시 확인'을 안 누르고 저장해도 고친 코드는 확인하고 나서 저장한다.
// 고친 코드가 안 돌아가면 저장을 멈추고 그 코드를 보여 준다.
async function recheckEdited() {
  let ok = true;
  for (const t of $$("[data-snip-code]")) {
    const id = t.dataset.snipCode;
    if (!snipAt(id).draft) continue;
    await recheck(id);
    if (!snipAt(id).ok) ok = false;
  }
  if (!ok) $(".snip.no[open]")?.scrollIntoView({ behavior: SMOOTH, block: "center" });
  return ok;
}

function saveMaterials() {
  let last = null;
  if (klass.files.some((m) => m.name !== SAMPLE_FILE)) store.data.weeks = weeks().filter((w) => !isSample(w));
  for (const m of klass.files) {
    let w = findWeek(m.week);
    if (!w) { w = { week: m.week, files: [], concepts: [], snippets: [], solved: [], ran: [], reviewed: 0, read: false }; weeks().push(w); }
    if (!w.files.includes(m.name)) w.files.push(m.name);
    for (const c of conceptsIn(m)) {
      const at = c.where.length ? pageName(m, c.where.slice(0, 4).join(", ")) : ""; // "슬라이드 1, 2, 3"
      const old = w.concepts.find((x) => x.id === c.id);
      if (old) old.score = Math.max(old.score, c.score); else w.concepts.push({ id: c.id, score: c.score, at });
    }
    for (const s of m.snippets.filter((s) => s.ok && s.on)) {
      if (w.snippets.some((x) => x.code === s.code)) continue;
      const title = (s.topic || m.pages.find((p) => p.n === s.page)?.title || m.name.replace(/\.[^.]+$/, "")).slice(0, 40);
      const same = w.snippets.filter((x) => x.title === title || x.title.startsWith(title + " #")).length;
      w.snippets.push({ title: same ? `${title} #${same + 1}` : title, where: pageName(m, s.page), code: s.code, inputs: s.inputs || [], cases: s.cases });
    }
    last = m.week;
  }
  weeks().sort((a, b) => a.week - b.week);
  store.save();
  klass.files.forEach((m) => { m.doc?.destroy?.(); m.snippets.forEach((s) => s.photo && URL.revokeObjectURL(s.photo)); });
  const many = new Set(klass.files.map((m) => m.week)).size > 1;
  klass.files = [];
  $("#class-msg").innerHTML = "";
  location.hash = many ? "class" : "class/" + last;
  if (many) renderClass();
}

// ------------------------------------------------------------------
// 3. 주차 목록
// ------------------------------------------------------------------
// 이번 주에 처음 나온 개념을 앞에, 이미 배운 개념은 뒤에 놓고 다섯 개까지만 펼쳐 보여 준다.
function weekConcepts(w, from = 0, to = 5) {
  const before = new Set(weeks().filter((x) => x.week < w.week).flatMap((x) => x.concepts.filter((c) => c.score >= 4).map((c) => c.id)));
  return w.concepts.slice().sort((a, b) => (before.has(a.id) - before.has(b.id)) || b.score - a.score).slice(from, to)
    .map((c) => ({ ...CONCEPTS.find((x) => x.id === c.id), at: c.at, old: before.has(c.id) }));
}
function weekPrograms(w) { // 그 주 코드로 만든 사건이 모자라면 같은 개념의 기본 사건으로 채운다
  const usable = w.snippets.filter((s) => s.cases > 0);
  const own = usable.map((s) => ({ title: s.title, code: s.code, inputs: s.inputs, concept: `${w.week}주차`,
    client: "탐정 도일남 본인", story: "수업 자료에 나온 코드에 누군가 몰래 실수를 심었어요. 어디가 틀렸을까요?" }));
  if (usable.reduce((a, s) => a + s.cases, 0) >= GOAL_CASES) return own;
  const ids = new Set(weekConcepts(w).filter((c) => !c.old).flatMap((c) => c.programs));
  return own.concat(state.programs.filter((p) => ids.has(p.id)));
}
const hasReview = (w) => weeks().some((x) => x.week < w.week && weekPrograms(x).length);
function weekSteps(w) {
  const steps = [["개념", w.read], ["코드 실행", w.ran.length > 0], ["사건", w.solved.length >= GOAL_CASES]];
  if (!w.snippets.length) steps.splice(1, 1);
  if (hasReview(w)) steps.push(["복습", w.reviewed > 0]);
  return steps;
}

function renderClass(arg) {
  const w = arg ? findWeek(Number(arg)) : null;
  $("#class-home").classList.toggle("hidden", !!w);
  $("#class-week").classList.toggle("hidden", !w);
  if (w) { renderWeek(w); return; }
  $("#class-weeks").innerHTML = weeks().length ? `<h3 aria-level="2">주차별 공부</h3>` + weeks().map((x) => {
    const steps = weekSteps(x), done = steps.filter((s) => s[1]).length;
    return `<a class="week-row" href="#class/${x.week}"><span class="week-no">${x.week}주차</span>
      <span class="week-what">${weekConcepts(x).filter((c) => !c.old).slice(0, 3).map((c) => esc(c.name)).join(", ") || esc(x.files[0] || "")}</span>
      <span class="week-prog ${done === steps.length ? "all" : ""}">${"■".repeat(done)}${"□".repeat(steps.length - done)} ${done === steps.length ? "다 했어요" : `${done}/${steps.length}`}</span></a>`;
  }).join("") : "";
  renderReview();
}

// ------------------------------------------------------------------
// 4. 한 주 공부 화면: 개념 → 코드 실행 → 사건 → 지난주 복습
// ------------------------------------------------------------------
function renderWeek(w) {
  const cs = weekConcepts(w), tick = (ok) => (ok ? '<span class="tick">✓</span>' : "");
  let no = 0;
  const head = (name, ok) => `<h3 aria-level="2"><span class="muted">${++no}.</span> ${name} ${tick(ok)}</h3>`;
  const card = (c) => `<div class="concept"><h5 aria-level="3">${esc(c.name)}${c.old ? ' <span class="muted">(앞에서 배움)</span>' : ""}${c.at ? ` <span class="muted">자료 ${esc(c.at)}</span>` : ""}</h5>
        <p>${glossHTML(esc(c.say))}</p><pre class="ex">${esc(c.example)}</pre>
        <p class="trap"><b>자주 하는 실수</b> ${esc(c.trap)}</p>
        <button class="btn small" data-action="class-try" data-concept="${c.id}">이 예시 실행해 보기</button></div>`;
  const more = weekConcepts(w, 5, 99);
  $("#class-week").innerHTML = `
    <p><a href="#class">← 주차 목록</a></p>
    <h2 aria-level="1">${w.week}주차 공부</h2>
    <p class="sub">${w.files.map(esc).join(", ")}${isSample(w) ? " · 교수님 자료를 넣으면 이 예시는 저절로 사라져요." : ""}</p>
    <section class="wk">${head("이번 주 개념", w.read)}
      ${cs.map(card).join("") || '<p class="muted">자료에서 아는 개념을 못 찾았어요.</p>'}
      ${more.length ? `<details class="more-concepts"><summary>함께 나온 개념 ${more.length}개: ${more.map((c) => esc(c.name)).join(", ")}</summary>${more.map(card).join("")}</details>` : ""}
      ${w.read ? "" : '<button class="btn" data-action="class-read">다 읽었어요</button>'}
    </section>
    <section class="wk" id="wk-run">${head("수업 코드 실행해 보기", w.ran.length > 0)}
      ${w.snippets.length ? `<p class="sub">그대로 실행해 보고, 숫자나 글자를 하나 바꿔서 결과가 어떻게 달라지는지 봐요.</p>
      <div class="snip-tabs">${w.snippets.map((s, i) => `<button class="btn small" data-action="class-load" data-i="${i}">${esc(s.title)}${s.where ? ` (${esc(s.where)})` : ""}${w.ran.includes(i) ? " ✓" : ""}</button>`).join("")}</div>` : '<p class="muted">이 자료에는 실행할 코드가 없어요. 위 개념의 예시를 실행해 보세요.</p>'}
      <div class="editor"><pre class="gutter" id="class-gutter"></pre><textarea id="class-code" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" aria-label="실행할 코드"></textarea></div>
      <div id="class-in-wrap"><label class="label" for="class-in">입력할 값 (input()이 물어볼 때마다 위에서부터 하나씩)</label><textarea id="class-in" class="small-area" spellcheck="false"></textarea></div>
      <div class="editor-actions"><button class="btn primary" data-action="class-run">▶ 실행해 보기</button>
        <button class="btn" data-action="class-guess">결과 먼저 맞혀 보기</button>
        <button class="btn" data-action="class-cctv">CCTV로 한 줄씩 보기</button></div>
      <div id="class-guess" class="hidden"><label class="label" for="class-answer">실행하기 전에, 화면에 나올 결과를 적어 보세요</label>
        <textarea id="class-answer" class="small-area pr-answer" rows="4" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" placeholder="한 줄씩 그대로 적어요"></textarea>
        <button class="btn small" data-action="class-guess-check">답 맞춰 보기</button></div>
      <div id="class-out" aria-live="polite"></div>
    </section>
    <section class="wk">${head("이번 주 사건 풀기", w.solved.length >= GOAL_CASES)}
      ${weekPrograms(w).length ? `<p class="sub">수업 코드에 실수를 하나씩 심어 뒀어요. ${GOAL_CASES}개를 풀면 이번 주 완료예요. 지금까지 <b>${w.solved.length}개</b> 풀었어요.</p>
      <button class="btn primary" data-action="class-case">이번 주 사건 받기</button>` : '<p class="muted">이 자료로는 사건을 만들 수 없었어요. 실습 파일을 더 넣어 보세요.</p>'}
    </section>
    ${hasReview(w) ? `<section class="wk">${head("지난주까지 복습", w.reviewed > 0)}
      <p class="sub">앞 주차 코드에서, 많이 틀렸던 실수를 골라서 내요.</p>
      <button class="btn" data-action="class-review-case">복습 사건 받기</button></section>` : ""}
    <p class="wk-end"><button class="btn small ghost" data-action="class-delete">이 주차 지우기</button></p>`;
  klass.week = w;
  bindEditor($("#class-code"), $("#class-gutter"));
  if (w.snippets.length) loadRunner(w.snippets[0], 0);
  else if (cs[0]) loadRunner({ code: cs[0].example, inputs: cs[0].inputs });
}
function loadRunner(s, i = null) {
  klass.run = i;
  const ta = $("#class-code");
  setEditor(ta, s.code.trimEnd());
  $("#class-in").value = (s.inputs || []).join("\n");
  $("#class-in-wrap").classList.toggle("hidden", !/\binput\s*\(/.test(s.code));
  $("#class-out").innerHTML = "";
  $("#class-guess").classList.add("hidden");
  $("[data-action=class-guess]").classList.toggle("hidden", /\binput\s*\(/.test(s.code)); // 입력한 글자까지 섞여 나와서 맞히기 어렵다
  $$("[data-action=class-load]").forEach((b) => b.classList.toggle("primary", Number(b.dataset.i) === i));
}
// guess가 있으면 실행 결과를 바로 보여 주지 않고, 적은 답과 먼저 견준다
async function runRunner(guess = null) {
  const code = $("#class-code").value, out = $("#class-out"), w = klass.week;
  if (guess === null) $("#class-guess").classList.add("hidden");
  const inputs = $("#class-in").value.split("\n"); while (inputs.length && !inputs[inputs.length - 1].trim()) inputs.pop();
  $("#class-in-wrap").classList.toggle("hidden", !/\binput\s*\(/.test(code));
  out.innerHTML = '<p class="muted">실행하는 중…</p>';
  try {
    const r = await engine.call({ action: "run", code, inputs });
    if (guess !== null && r.ok && r.output) {
      const want = tidy(r.output);
      if (guess !== want) {
        out.innerHTML = `<p class="warn">${whyWrong(want, guess, { code }, false)}</p><p class="muted">고쳐서 다시 맞춰 보거나, <b>▶ 실행해 보기</b>로 정답을 봐요.</p>`;
        return;
      }
      $("#class-guess").classList.add("hidden");
    }
    const praise = guess !== null && r.ok && r.output ? "<p><b>맞았어요!</b> 실행하지 않고도 결과를 읽어 냈어요.</p>" : "";
    out.innerHTML = praise + (r.ok && !r.output
      ? '<p class="muted">에러 없이 잘 끝났어요. 화면에 보여 주라는 말(print)이 없어서 나온 글자는 없어요.</p>'
      : sceneHTML(r, r.output, r.explain));
  } catch (e) { out.innerHTML = `<p class="warn">${whyStopped(e, "실행이 끝나지 않아서 멈췄어요. 끝나지 않는 반복이 있는지 봐요.")}</p>`; return; }
  const now = findWeek(w.week); // 실행하는 동안 다른 탭의 기록을 받아 왔을 수 있다
  if (now && klass.run !== null && !now.ran.includes(klass.run)) { now.ran.push(klass.run); store.save(); $(`[data-action=class-load][data-i="${klass.run}"]`)?.append(" ✓"); }
}

// 아직 안 풀어 본 (코드, 실수 종류) 짝을 먼저 낸다.
async function weekCase(w) {
  const left = [];
  for (const p of weekPrograms(w)) {
    const r = await buildFor(p).catch(() => null);
    for (const k of new Set((r?.cases || []).map((c) => c.kind))) if (!w.solved.includes(p.title + ":" + k)) left.push([p, k, r.cases.find((c) => c.kind === k).level]);
  }
  const from = { week: w.week, back: "class/" + w.week };
  if (!left.length) { startCase(pick(weekPrograms(w)), from); return; }
  // 처음에는 에러가 나는 쉬운 문제부터, 덜 나온 코드부터
  const easy = left.filter((x) => x[2] === 1), pool = w.solved.length < 2 && easy.length ? easy : left;
  const used = (p) => w.solved.filter((s) => s.startsWith(p.title + ":")).length;
  const min = Math.min(...pool.map((x) => used(x[0])));
  const [p, kind] = weightedPick(pool.filter((x) => used(x[0]) === min), (x) => kindWeight(x[1], false));
  startCase(p, { ...from, kind });
}
function reviewCase(w) {
  const all = weeks().filter((x) => x.week < w.week).flatMap(weekPrograms);
  startCase(pick(all), { weak: true, review: w.week, back: "class/" + w.week });
}
document.addEventListener("bdo:synced", () => { if (klass.week) klass.week = findWeek(klass.week.week) || klass.week; });
document.addEventListener("bdo:case-solved", (e) => {
  const { opts, prog, kind } = e.detail;
  if (opts.week) { const w = findWeek(opts.week), k = prog.title + ":" + kind; if (w && !w.solved.includes(k)) w.solved.push(k); }
  if (opts.review) { const w = findWeek(opts.review); if (w) w.reviewed++; }
  store.save();
});

// ------------------------------------------------------------------
// 5. 연결
// ------------------------------------------------------------------
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-action^='class-']");
  if (!t) return;
  const a = t.dataset.action, w = klass.week;
  if (a === "class-pick") $("#class-file").click();
  else if (a === "class-sample") addMaterials([sampleFile()]);
  else if (a === "class-drop") { klass.files.splice(Number(t.dataset.i), 1); renderReview(); }
  else if (a === "class-recheck") { t.textContent = "확인하는 중…"; recheck(t.dataset.id); }
  else if (a === "class-save") {
    t.disabled = true;
    recheckEdited().then((ok) => { t.disabled = false; if (ok) saveMaterials(); });
  }
  else if (a === "class-try") { const c = CONCEPTS.find((x) => x.id === t.dataset.concept); loadRunner({ code: c.example, inputs: c.inputs }); $("#wk-run").scrollIntoView({ behavior: SMOOTH }); runRunner(); }
  else if (a === "class-load") loadRunner(w.snippets[Number(t.dataset.i)], Number(t.dataset.i));
  else if (a === "class-run") runRunner();
  else if (a === "class-guess") {
    $("#class-out").innerHTML = $("#class-answer").value = "";
    $("#class-guess").classList.remove("hidden");
    $("#class-answer").focus();
  } else if (a === "class-guess-check") {
    const guess = tidy(straight($("#class-answer").value));
    if (guess) runRunner(guess);
    else $("#class-out").innerHTML = '<p class="warn">나올 것 같은 결과를 먼저 적어 주세요. 틀려도 괜찮아요.</p>';
  }
  else if (a === "class-cctv") openCctv({ code: $("#class-code").value, inputs: $("#class-in").value.split("\n"), title: `${w.week}주차 코드` });
  else if (a === "class-read") { w.read = true; store.save(); renderWeek(w); $("#wk-run").scrollIntoView({ behavior: SMOOTH }); }
  else if (a === "class-case") weekCase(w);
  else if (a === "class-review-case") reviewCase(w);
  else if (a === "class-delete" && confirm(`${w.week}주차 공부 묶음을 지울까요? 푼 기록은 수사 일지에 남아요.`)) {
    store.data.weeks = weeks().filter((x) => x !== w); store.save(); location.hash = "class";
  }
});
// 휴대폰의 파일 고르기 창은 .ipynb, .hwpx처럼 모르는 확장자를 못 고르게 막기도 한다. 못 읽는 파일은 넣은 뒤에 알려 준다.
if (COARSE) $("#class-file").removeAttribute("accept");
// 다음 자료를 읽는 동안 목록이 다시 그려져도, 고치던 글과 펼쳐 둔 코드는 그대로 둔다
$("#class-review-list").addEventListener("input", (e) => {
  const { snipCode, snipInputs } = e.target.dataset;
  if (snipCode) (snipAt(snipCode).draft ||= {}).code = e.target.value;
  else if (snipInputs) (snipAt(snipInputs).draft ||= {}).inputs = e.target.value;
});
$("#class-review-list").addEventListener("toggle", (e) => { if (e.target.dataset.snip && e.target.isConnected) snipAt(e.target.dataset.snip).open = e.target.open; }, true);
document.addEventListener("change", (e) => {
  const d = e.target.dataset;
  if (e.target.id === "class-file") { const fs = Array.from(e.target.files); e.target.value = ""; addMaterials(fs); }
  else if (d.weekOf !== undefined) { const m = klass.files[Number(d.weekOf)]; m.week = Math.max(1, Math.min(20, Math.round(Number(e.target.value)) || m.week)); m.guessed = true; e.target.value = m.week; }
  else if (d.snipOn !== undefined) snipAt(d.snipOn).on = e.target.checked;
});
for (const type of ["dragover", "dragleave", "drop"]) {
  $("#view-class").addEventListener(type, (e) => {
    e.preventDefault();
    $("#class-dropzone").classList.toggle("over", type === "dragover");
    if (type === "drop") addMaterials(e.dataTransfer.files);
  });
}
