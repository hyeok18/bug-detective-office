// 탐정 도일남의 버그 사무소 — 모의시험과 기록 카드
// 모의시험: 결과 맞히기 문제를 힌트 없이 한 번에 풀고, 끝나면 틀린 것만 모아 다시 본다.
"use strict";

const EXAM_KEY = "bug-detective-office-exam";
const EXAM_SIZE = 10;
const exam = { cur: null, clock: 0 };

const clockText = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
const saveExam = () => { try { exam.cur ? sessionStorage.setItem(EXAM_KEY, JSON.stringify(exam.cur)) : sessionStorage.removeItem(EXAM_KEY); } catch { /* 저장 공간 없음 */ } };
const quizOf = (key) => predict.all.find((q) => quizKey(q) === key);

// 배운 데까지의 개념에서 골고루: 최근에 배운 개념 다섯 개는 꼭 넣고, 나머지는 돌아가며 한 문제씩 뽑는다.
function pickExam(upto) {
  const names = state.course.slice(0, upto + 1).reverse();
  names.splice(5, names.length, ...shuffle(names.slice(5))); // 앞서 배운 개념은 볼 때마다 다르게
  const piles = names.map((c) => shuffle(predict.all.filter((q) => q.concept === c))).filter((l) => l.length);
  const out = [];
  while (out.length < EXAM_SIZE && piles.some((l) => l.length)) for (const l of piles) if (l.length && out.length < EXAM_SIZE) out.push(l.pop());
  const order = (q) => state.course.indexOf(q.concept);
  return out.sort((a, b) => order(a) - order(b));
}

function renderExamStart() {
  const names = state.course.filter((c) => predict.all.some((q) => q.concept === c));
  const reached = names.findLastIndex((c) => solvedIn(c) || predict.all.some((q) => q.concept === c && quizLog()[quizKey(q)]?.ok));
  const last = (store.data.exams || []).at(-1);
  $("#ex-start").innerHTML = `<label for="ex-upto">시험 범위</label>
    <select id="ex-upto">${names.map((c, i) => `<option value="${state.course.indexOf(c)}"${i === (reached < 1 ? names.length - 1 : reached) ? " selected" : ""}>${esc(c)}까지</option>`).join("")}</select>
    <button class="btn" data-ex="start">모의시험 ${EXAM_SIZE}문제</button>
    ${last ? `<span class="muted">지난 시험 ${last.ok}/${last.n}</span>` : ""}`;
}

function startExam(list) {
  if (!list.length) return;
  exam.cur = { keys: list.map(quizKey), answers: [], at: 0, sec: 0, done: false };
  saveExam();
  showExam();
}

function showExam() {
  const on = !!exam.cur;
  $("#pr-practice").classList.toggle("hidden", on);
  $("#exam").classList.toggle("hidden", !on);
  clearInterval(exam.clock);
  if (!on) { renderExamStart(); return; }
  if (exam.cur.done) return renderExamResult();
  renderExamQuestion();
  exam.clock = setInterval(() => {
    if (document.hidden || !$("#view-predict").classList.contains("active")) return;
    exam.cur.sec++;
    $("#ex-clock").textContent = clockText(exam.cur.sec);
    if (exam.cur.sec % 5 === 0) saveExam();
  }, 1000);
}

const codeHTML = (code) => highlightPy(code.replace(/\n$/, "")).map((h, i) => `<div class="code-line"><span class="ln">${i + 1}</span><span class="tx">${h || " "}</span></div>`).join("");

function renderExamQuestion() {
  const e = exam.cur, q = quizOf(e.keys[e.at]), n = e.keys.length, draft = e.answers[e.at] || { text: "", error: false };
  $("#exam").innerHTML = `<div class="ex-head"><b>모의시험</b><span>${e.at + 1} / ${n}</span><span id="ex-clock">${clockText(e.sec)}</span><button class="btn small ghost" data-ex="quit">그만두기</button></div>
    <div class="ex-bar" aria-hidden="true">${e.keys.map((_, i) => `<i class="${i < e.at ? "on" : i === e.at ? "now" : ""}"></i>`).join("")}</div>
    <div class="pr-grid"><div><div class="case-tags"><span class="tag">${esc(q.concept)}</span></div><div class="code-view">${codeHTML(q.code)}</div></div>
    <div><label class="label" for="ex-answer">화면에 나올 결과</label>
      <textarea id="ex-answer" class="small-area pr-answer" rows="5" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" placeholder="모르면 비워 두고 넘어가요">${esc(draft.text)}</textarea>
      <label class="pr-err"><input type="checkbox" id="ex-error"${draft.error ? " checked" : ""}> <span>여기까지 나온 뒤에 <b>에러</b>가 나서 멈춰요</span></label>
      <div class="editor-actions"><button class="btn primary" data-ex="next">${e.at + 1 === n ? "답안 내기" : "다음 문제"}</button>
        ${e.at ? '<button class="btn ghost" data-ex="prev">이전 문제</button>' : ""}</div></div></div>`;
  if (!COARSE) $("#ex-answer").focus({ preventScroll: true });
}

function keepAnswer() {
  const e = exam.cur;
  if (!e || e.done || !$("#ex-answer")) return;
  e.answers[e.at] = { text: $("#ex-answer").value, error: $("#ex-error").checked };
  saveExam();
}

function finishExam() {
  const e = exam.cur, log = quizLog();
  e.done = true;
  e.right = e.keys.map((k, i) => {
    const q = quizOf(k), a = e.answers[i] || { text: "", error: false };
    const ok = isRight(q, a.text, a.error);
    const rec = (log[k] ||= { ok: 0, no: 0 });
    ok ? rec.ok++ : rec.no++;
    return ok;
  });
  store.data.exams = [...(store.data.exams || []), { t: Date.now(), ok: e.right.filter(Boolean).length, n: e.keys.length, sec: e.sec }].slice(-20);
  store.save();
  saveExam();
  showExam();
  $("#exam").scrollIntoView({ block: "start" });
}

function renderExamResult() {
  const e = exam.cur, ok = e.right.filter(Boolean).length, n = e.keys.length;
  const rate = ok / n, wrong = e.keys.filter((_, i) => !e.right[i]);
  const weak = [...new Set(wrong.map((k) => quizOf(k).concept))];
  const line = rate === 1 ? "만점이에요! 이 범위는 걱정 없겠어요." : rate >= .7 ? "잘했어요. 틀린 것만 다시 보면 돼요." : "지금 틀려 두면 시험에서는 안 틀려요. 아래에서 하나씩 같이 봐요.";
  $("#exam").innerHTML = `<div class="ex-score"><span class="num">${ok}<small> / ${n}</small></span>
      <div><p><b>${line}</b></p><p class="muted">걸린 시간 ${clockText(e.sec)}${weak.length ? ` · 다시 볼 개념: ${weak.map(esc).join(", ")}` : ""}</p></div></div>
    <div class="editor-actions">${wrong.length ? '<button class="btn primary" data-ex="again">틀린 문제만 다시</button>' : ""}
      <button class="btn${wrong.length ? "" : " primary"}" data-ex="fresh">새 시험 보기</button><button class="btn ghost" data-ex="close">결과 맞히기로 돌아가기</button></div>
    ${e.keys.map((k, i) => {
      const q = quizOf(k), a = e.answers[i] || { text: "", error: false }, good = e.right[i];
      const why = !good && (a.text.trim() || a.error) ? whyWrong(tidy(q.output), tidy(straight(a.text)), q, a.error, true) : "";
      return `<details class="ex-item${good ? "" : " no"}"${good ? "" : " open"}><summary><span class="mark">${good ? "O" : "X"}</span> ${i + 1}번 <span class="muted">${esc(q.concept)}</span></summary>
        <div class="pr-grid"><div class="code-view">${codeHTML(q.code)}</div><div>
          ${good ? "" : `<div class="label">내가 쓴 답</div><pre class="out mine">${esc(a.text.trimEnd() || (a.error ? "" : "(비워 둠)"))}${a.error ? `${a.text.trim() ? "\n" : ""}(에러가 나서 멈춤)` : ""}</pre>`}
          ${why ? `<p class="warn">${why}</p>` : ""}
          <div class="label">실제 결과</div>${q.output ? `<pre class="out">${esc(q.output)}</pre>` : ""}
          ${q.error ? `<div class="errbox"><div class="en">${esc(q.error.text.replace("<사건 코드>", "코드"))}</div><div class="ko"><b>${esc(q.explain.title)}</b></div></div>` : ""}
          <p>${glossHTML(esc(q.why))}</p>
          <button class="btn small" data-ex="cctv" data-i="${i}">CCTV로 한 줄씩 보기</button></div></div></details>`;
    }).join("")}`;
}

document.addEventListener("click", (ev) => {
  const t = ev.target.closest("[data-ex]");
  if (!t) return;
  const a = t.dataset.ex, e = exam.cur;
  if (a === "start") startExam(pickExam(+$("#ex-upto").value));
  else if (a === "next") { keepAnswer(); if (e.at + 1 < e.keys.length) { e.at++; saveExam(); renderExamQuestion(); $("#exam").scrollIntoView({ block: "start" }); } else finishExam(); }
  else if (a === "prev") { keepAnswer(); e.at--; saveExam(); renderExamQuestion(); }
  else if (a === "again") startExam(e.keys.filter((_, i) => !e.right[i]).map(quizOf));
  else if (a === "cctv") openCctv({ code: quizOf(e.keys[+t.dataset.i]).code, title: "모의시험 " + (+t.dataset.i + 1) + "번" });
  else if (a === "fresh" || a === "close" || a === "quit") {
    if (a === "quit" && !confirm("시험을 그만둘까요? 지금까지 쓴 답은 사라져요.")) return;
    exam.cur = null; saveExam(); showExam(); renderTopics();
    (a === "fresh" ? $("#ex-start") : $("#view-predict")).scrollIntoView({ block: "center" });
  }
});
document.addEventListener("input", (e) => { if (e.target.id === "ex-answer" || e.target.id === "ex-error") keepAnswer(); });
document.addEventListener("bdo:predict-ready", () => {
  if (!exam.cur) {
    try { exam.cur = JSON.parse(sessionStorage.getItem(EXAM_KEY)); } catch { exam.cur = null; }
    if (exam.cur && !exam.cur.keys?.every(quizOf)) exam.cur = null; // 문제가 바뀐 뒤의 옛 기록
  }
  showExam();
});

/* ── 기록 카드: 수사 일지를 그림 한 장으로 ── */
async function recordCard() {
  await Promise.all(["700 40px 'JetBrains Mono'", "700 40px Pretendard", "400 40px Pretendard"].map((f) => document.fonts.load(f, "가A")));
  const W = 1080, H = 1350, cv = document.createElement("canvas"), g = cv.getContext("2d");
  cv.width = W; cv.height = H;
  const mono = "'JetBrains Mono','Nanum Gothic Coding',monospace", sans = "Pretendard,'Apple SD Gothic Neo','Malgun Gothic',sans-serif";
  const text = (s, x, y, size, color, { font = sans, weight = 400, align = "left", glow = 0 } = {}) => {
    g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.shadowColor = color; g.shadowBlur = glow; g.fillText(s, x, y); g.shadowBlur = 0;
    return g.measureText(s).width;
  };
  g.fillStyle = "#050806"; g.fillRect(0, 0, W, H);
  const halo = g.createRadialGradient(W / 2, -60, 0, W / 2, -60, 900);
  halo.addColorStop(0, "rgba(57,255,122,.13)"); halo.addColorStop(1, "rgba(57,255,122,0)");
  g.fillStyle = halo; g.fillRect(0, 0, W, H);
  const duck = new Image(); duck.src = "assets/brown.webp";
  try { await duck.decode(); const s = 250 / Math.max(duck.width, duck.height); g.drawImage(duck, W - 72 - duck.width * s, 78, duck.width * s, duck.height * s); } catch { /* 그림 없이 */ }

  const { stats } = store.data, rank = rankInfo();
  const caught = Object.keys(state.kinds).filter((k) => stats[k]?.attempts);
  const solo = Object.values(stats).reduce((a, s) => a + s.solo, 0);
  const quiz = Object.values(store.data.quiz || {}).filter((q) => q.ok).length;
  const d = new Date();
  text("탐정 도일남의 버그 사무소", 72, 118, 34, "#39ff7a", { weight: 700, glow: 14 });
  text("수사 일지 · " + `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`, 72, 168, 28, "#86b896");
  text(rank.name, 72, 282, 84, "#ffffff", { weight: 700 });
  const nums = [[totalSolved(), "해결한 사건"], [solo, "혼자 해결"], [`${caught.length}/${Object.keys(state.kinds).length}`, "잡은 버그"], [quiz, "맞힌 결과"]];
  nums.forEach(([n, cap], i) => { const x = [72, 310, 548, 846][i]; text(String(n), x, 440, 68, "#39ff7a", { font: mono, weight: 700, glow: 16 }); text(cap, x, 486, 27, "#c9f5d4"); });
  g.fillStyle = "#1c3324"; g.fillRect(72, 540, W - 144, 2);
  text("현상수배 명단", 72, 604, 34, "#ffffff", { weight: 700 });
  const all = Object.keys(state.kinds), gap = Math.min(104, 480 / Math.max(1, Math.ceil(all.length / 7) - 1)); // 종류가 늘어도 아래 글과 겹치지 않게
  all.forEach((k, i) => {
    const x = 72 + (i % 7) * 136, y = 682 + Math.floor(i / 7) * gap, got = caught.includes(k);
    const label = GLYPHS[k] || "?";
    let size = 40; g.font = `700 ${size}px ${mono}`;
    while (g.measureText(label).width > 112) g.font = `700 ${--size}px ${mono}`;
    text(label, x, y, size, got ? "#39ff7a" : "#2b4a37", { font: mono, weight: 700, glow: got ? 12 : 0 });
    if (got) text("체포", x, y + 32, 20, "#ff4f5e", { weight: 700 });
  });
  const exams = store.data.exams || [], best = exams.at(-1);
  const foot = best ? `최근 모의시험 ${best.n}문제 중 ${best.ok}문제` : rank.next ? `${rank.next}까지 ${rank.left}건` : "버그는 언제든 다시 나타난다";
  text(foot, 72, 1262, 30, "#c9f5d4");
  let x = 72; const mk = (s, c, w) => { x += text(s, x, 1310, 24, c, { font: mono, weight: w }); };
  mk("Made by ", "#57866a", 400); mk("codE bridgE", "#39ff7a", 700); mk(" for ", "#57866a", 400); mk("YOU", "#ffd23f", 700);
  return new Promise((r) => cv.toBlob(r, "image/png"));
}

async function shareCard() {
  const blob = await recordCard(), name = "bug-office-journal.png";
  const file = new File([blob], name, { type: "image/png" });
  // 휴대폰에서는 카카오톡 같은 앱으로 바로 보내고, 컴퓨터에서는 파일로 저장한다.
  if (COARSE && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast("수사 일지를 그림으로 저장했어요.");
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-action=share-card]")) shareCard(); });
