// 탐정 도일남의 버그 사무소 — 결과 맞히기
// 코드를 눈으로 읽고 화면에 나올 결과를 직접 써 본다. (시험에서 가장 많이 나오는 모양)
"use strict";

const predict = { all: [], cur: null, done: false, topic: "" };
const quizKey = (q) => q.concept + "|" + q.code;
const quizLog = () => (store.data.quiz ||= {}); // quizKey → { ok: 맞힌 횟수, no: 틀린 횟수 }

async function renderPredict() {
  if (!predict.all.length) {
    try { predict.all = await loadJSON("data/quizzes.json"); }
    catch { $("#pr-code").textContent = "문제를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요."; return; }
  }
  renderTopics();
  if (!predict.cur) nextQuiz();
  document.dispatchEvent(new CustomEvent("bdo:predict-ready"));
}

// 틀린 뒤로 아직 한 번에 맞히지 못한 문제
const missedQuiz = (q) => { const r = quizLog()[quizKey(q)]; return r?.no && !r.ok; };
const inTopic = (q) => !predict.topic || (predict.topic === "missed" ? missedQuiz(q) : q.concept === predict.topic);
function renderTopics() {
  const log = quizLog(), missed = predict.all.filter(missedQuiz);
  if (predict.topic === "missed" && !missed.length) predict.topic = "";
  const names = state.course.filter((c) => predict.all.some((q) => q.concept === c));
  const row = (name, label, list) => {
    const ok = list.filter((q) => log[quizKey(q)]?.ok).length;
    return `<button class="topic${predict.topic === name ? " on" : ""}" data-topic="${esc(name)}" aria-pressed="${predict.topic === name}">${esc(label)}${ok ? ` <span class="${ok === list.length ? "tick" : "muted"}">${ok}/${list.length}</span>` : ""}</button>`;
  };
  $("#pr-topics").innerHTML = row("", "전체", predict.all) + (missed.length ? row("missed", `틀린 문제만 (${missed.length})`, missed) : "") + names.map((n) => row(n, n, predict.all.filter((q) => q.concept === n))).join("");
}

// 틀렸던 문제와 안 풀어 본 문제를 먼저, 쉬운 문제부터 낸다.
function nextQuiz() {
  const log = quizLog();
  const pool = predict.all.filter((q) => inTopic(q) && q !== predict.cur);
  const list = pool.length ? pool : predict.all;
  const solved = (q) => log[quizKey(q)]?.ok || 0;
  let fresh = list.filter((q) => !solved(q));
  if (!predict.topic) { // 전체에서는 배우는 순서대로, 아직 남은 개념 앞쪽 세 개 안에서
    const near = state.course.filter((c) => fresh.some((q) => q.concept === c)).slice(0, 3);
    fresh = fresh.filter((q) => near.includes(q.concept));
  }
  const easy = Math.min(...(fresh.length ? fresh : list).map((q) => q.level));
  const q = weightedPick(fresh.length ? fresh : list, (x) => (x.level === easy ? 5 : 1) * (log[quizKey(x)]?.no ? 2 : 1) / (1 + solved(x)));
  showQuiz(q);
}

function showQuiz(q) {
  predict.cur = q; predict.done = false; predict.tries = 0;
  $("#pr-concept").textContent = q.concept;
  $("#pr-level").textContent = ["", "기본", "응용", "함정 주의"][q.level];
  const lines = highlightPy(q.code.replace(/\n$/, ""));
  $("#pr-code").innerHTML = lines.map((h, i) => `<div class="code-line"><span class="ln">${i + 1}</span><span class="tx">${h || " "}</span></div>`).join("");
  $("#pr-answer").value = ""; $("#pr-answer").disabled = false;
  $("#pr-error").checked = false; $("#pr-error").disabled = false;
  $("#pr-result").innerHTML = "";
  $("#pr-check").classList.remove("hidden");
  $("#pr-after").classList.add("hidden");
}

const tidy = (s) => s.replace(/\r/g, "").split("\n").map((l) => l.trimEnd()).join("\n").replace(/\n+$/, "");
const straight = (s) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');

const isRight = (q, text, saidError) => tidy(straight(text)) === tidy(q.output) && saidError === !!q.error;

// 어디가 다른지 한 가지만 짚어 준다. known이면 정답을 이미 보여 준 뒤라, 까닭을 모를 때는 빈 글을 돌려준다.
function whyWrong(want, got, q, saidError, known = false) {
  if (!!q.error !== saidError) return q.error ? "이 코드는 끝까지 못 가고 중간에 에러가 나요." + (known ? "" : " 어느 줄일까요?") : "이 코드에서는 에러가 나지 않아요. 끝까지 실행돼요.";
  const w = want.split("\n"), g = got.split("\n");
  const d = w.findIndex((l, i) => l !== g[i]);
  const bare = (s) => s.replace(/\s/g, ""), noQ = (s) => s.replace(/['"]/g, "");
  if (w.length !== g.length && bare(want) === bare(got)) return "내용은 맞는데 <b>줄이 바뀌는 곳</b>이 달라요. " + (/\bend\s*=/.test(q.code) ? "print에 end=가 있으면 줄이 안 바뀌고, 그 글자가 대신 붙어요." : "print 한 번이 끝날 때마다 줄이 바뀌어요.");
  if (d < 0) return `맞는 줄 뒤에 ${g.length - w.length}줄이 더 있어요. 정말 거기까지 나올까요?`;
  const a = w[d], b = g[d];
  const nth = `결과의 <b>${["첫", "두", "세", "네", "다섯"][d] || d + 1} 번째 줄</b>`.replace(/(\d) 번째/, "$1번째");
  if (b === undefined) return `${nth}부터 빠졌어요. 전부 <b>${w.length}줄</b>이 나와요.`;
  if (bare(a) === bare(b)) return `${nth}은 띄어쓰기만 달라요. ${/^[[({]/.test(a) ? "리스트처럼 여러 값이 든 것은 쉼표 뒤에 한 칸을 띄어서 나와요." : "print의 쉼표 자리는 한 칸 띄어져요."}`;
  if (noQ(bare(a)) === noQ(bare(b))) return `${nth}은 <b>따옴표</b>만 달라요. 따옴표가 화면에도 나오는지 생각해 봐요.`;
  if (a.toLowerCase() === b.toLowerCase()) return `${nth}은 대문자·소문자가 달라요.`;
  if (a !== "" && b !== "" && !isNaN(a) && !isNaN(b) && Number(a) === Number(b)) return `${nth}은 값은 맞는데 <b>소수점 모양</b>이 달라요. 정수로 나올까요, 소수로 나올까요?`;
  const noB = (s) => bare(noQ(s)).replace(/[[\](){},]/g, "");
  if (noB(a) && noB(a) === noB(b)) return `${nth}은 값은 맞는데 <b>괄호나 쉼표</b>가 달라요. 리스트, 튜플, 딕셔너리는 괄호와 쉼표까지 그대로 나와요.`;
  if (/^\d+(\s*[-+*/%]+\s*\d+)+$/.test(a) && b && !isNaN(b)) return `${nth}을 계산하셨네요. <b>따옴표 안에 든 글자</b>는 계산하지 않고 그대로 나와요.`;
  const inCode = (t) => new RegExp(`(^|[^\\w가-힣'"])${t}\\s*=[^=]`, "m").test(q.code);
  if (/^[A-Za-z_]\w*$/.test(b) && b !== a && inCode(b)) return `${nth}에 변수 이름을 그대로 적으셨어요. 따옴표 없이 쓴 이름은 <b>그 안에 든 값</b>으로 바뀌어 나와요.`;
  if (/^[A-Za-z_]\w*$/.test(a) && inCode(a) && new RegExp(`['"]${a}['"]`).test(q.code)) return `${nth}은 <b>따옴표로 감싼 글자</b>예요. 변수와 이름이 같아도 글자 그대로 나와요.`;
  if (/^(True|False)$/.test(a) && !/^(True|False)$/.test(b)) return `${nth}은 맞다·아니다를 나타내는 값이에요. 파이썬은 <b>True</b>나 <b>False</b>로 보여 줘요.`;
  if (a === "None") return `${nth}이 달라요. 돌려주는 값이 없으면 파이썬이 무엇을 보여 줄지 생각해 봐요.`;
  if (a !== "" && b !== "" && !isNaN(a) && !isNaN(b) && Math.abs(a - b) === 1 && /\b(for|while)\b/.test(q.code)) return `${nth}이 <b>1만큼</b> 달라요. 반복이 몇 번 도는지, 처음과 끝 숫자가 들어가는지 다시 세어 봐요.`;
  if (known) return "";
  return `${nth}이 달라요. 이 글자를 보여 주는 print를 찾아서, 그때 변수에 어떤 값이 들어 있는지 따라가 봐요.`;
}

function checkQuiz() {
  const q = predict.cur;
  if (!q || predict.done) return;
  const got = tidy(straight($("#pr-answer").value)), want = tidy(q.output), saidError = $("#pr-error").checked;
  if (!got && !saidError) { $("#pr-result").innerHTML = '<p class="warn">화면에 나올 것 같은 결과를 먼저 적어 주세요. 틀려도 괜찮아요.</p>'; $("#pr-answer").focus(); return; }
  const right = isRight(q, got, saidError);
  const rec = (quizLog()[quizKey(q)] ||= { ok: 0, no: 0 });
  if (!right) {
    if (!predict.tries++) { rec.no++; store.save(); }
    $("#pr-result").innerHTML = `<p class="warn">${whyWrong(want, got, q, saidError)}</p>`;
    $("#pr-give").classList.remove("hidden");
    return;
  }
  if (!predict.tries) rec.ok++;
  store.save();
  finishQuiz(true);
}

function finishQuiz(right) {
  const q = predict.cur;
  predict.done = true;
  $("#pr-answer").disabled = $("#pr-error").disabled = true;
  $("#pr-check").classList.add("hidden");
  $("#pr-after").classList.remove("hidden");
  $("#pr-result").innerHTML = `<h3 aria-level="2" class="${right ? "" : "muted"}">${right ? (predict.tries ? "맞았어요! 끝까지 잘 찾아냈어요." : "한 번에 맞혔어요!") : "이렇게 나와요."}</h3>
    ${q.output ? `<div class="label">실제 결과</div><pre class="out">${esc(q.output)}</pre>` : ""}
    ${q.error ? `<div class="errbox"><div class="en">${esc(q.error.text.replace("<사건 코드>", "코드"))}</div><div class="ko"><b>${esc(q.explain.title)}</b></div></div>` : ""}
    <p>${glossHTML(esc(q.why))}</p>`;
  renderTopics();
  $("#pr-next").focus({ preventScroll: true });
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-topic],[data-pr]");
  if (!t) return;
  if (t.dataset.topic !== undefined) { predict.topic = t.dataset.topic; renderTopics(); nextQuiz(); return; }
  const a = t.dataset.pr;
  if (a === "check") checkQuiz();
  else if (a === "give") finishQuiz(false);
  else if (a === "next") { $("#pr-give").classList.add("hidden"); nextQuiz(); $("#pr-top").scrollIntoView({ block: "start" }); }
  else if (a === "cctv") openCctv({ code: predict.cur.code, title: "결과 맞히기" });
});
document.addEventListener("bdo:view", (e) => { if (e.detail.view === "predict") renderPredict(); });
