// 탐정 도일남의 버그 사무소 — 첫 화면
// 설명을 읽히는 대신, 첫 화면 자체를 고장 난 코드로 내놓고 한 줄을 찾게 한다. app.js 다음에 불러온다.

// 진짜 파이썬이 이 코드에 하는 말 그대로다.
const FRONT = {
  code: ['office = "버그 사무소"', 'print("어서 오세요, 탐정 도일남!)', 'print(office, "문 열었어요")'],
  culprit: 2,
  fixed: 'print("어서 오세요, 탐정 도일남!")',
  error: 'File "office.py", line 2\nSyntaxError: unterminated string literal (detected at line 2)',
  output: "어서 오세요, 탐정 도일남!\n버그 사무소 문 열었어요",
};
const front = { shown: false, timers: [] };
const frontLater = (fn, ms) => front.timers.push(setTimeout(fn, REDUCED ? 0 : ms));

function bootHome() {
  const back = totalSolved() > 0;
  if (front.shown === (back ? "back" : "new")) return;
  front.timers.splice(0).forEach(clearTimeout);
  front.shown = back ? "back" : "new";
  $("#front").classList.toggle("back", back);
  $("#crash").classList.toggle("hidden", back);
  $("#front-lead").classList.toggle("hidden", back);
  const boot = $("#boot");
  boot.className = "boot" + (back ? " hello" : "");
  if (back) {
    typeInto(boot, "다시 오셨군요,<br>탐정 도일남!", 40);
    $("#front-line").textContent = "";
    return;
  }
  const lines = highlightPy(FRONT.code.join("\n"));
  typeInto($("#crash"), lines.map((html, i) =>
    `<button type="button" data-front="${i + 1}" aria-label="${i + 1}번째 줄: ${esc(FRONT.code[i])}"><span class="no">${i + 1}</span><span>${html}</span></button>`).join(""), 60);
  boot.textContent = "";
  $("#front-line").textContent = "";
  frontLater(() => typeInto(boot, esc(FRONT.error), 150), 1500);
  frontLater(() => typeInto($("#front-line"), "첫 화면부터 고장 났네요. 어느 줄이 틀렸을까요? 눌러 보세요.", 60), 2200);
}

function pickFront(n) {
  front.timers.splice(0).forEach(clearTimeout);
  const line = $(`[data-front="${n}"]`), says = $("#front-line");
  if (n !== FRONT.culprit) {
    line.classList.add("miss");
    typeInto(says, `${n}번째 줄은 멀쩡해요. 글자를 감싸는 따옴표(")가 두 개씩 있는지 세어 보세요.`, 90);
    return;
  }
  $$("[data-front]").forEach((b) => { b.disabled = true; b.classList.remove("miss"); });
  line.classList.add("fixed");
  line.lastElementChild.innerHTML = esc(FRONT.fixed).replace(/&quot;\)$/, "<mark>&quot;</mark>)");
  const boot = $("#boot");
  boot.className = "boot good";
  typeInto(boot, esc(FRONT.output), 60);
  typeInto(says, "맞아요, 닫는 따옴표가 없었어요! 첫 버그를 잡았네요. 이제 진짜 사건을 맡아 볼까요?", 90);
  focusNext('#home-new [data-action="first-case"]');
}
$("#crash").addEventListener("click", (e) => { const b = e.target.closest("[data-front]"); if (b) pickFront(Number(b.dataset.front)); });

// 다시 온 탐정에게는 이어서 할 일을 보여 준다.
function renderHome() {
  const n = totalSolved();
  $("#home-new").classList.toggle("hidden", n > 0);
  $("#home-back").classList.toggle("hidden", !n);
  $("#home-status").classList.toggle("hidden", !n);
  $('#home-new [data-action="first-case"]').textContent = continueLabel();
  if (!n || !state.programs.length) return;
  const next = state.course.find((c) => solvedIn(c) < CONCEPT_GOAL), rank = rankInfo(n);
  $("#home-continue").textContent = continueLabel(next);
  $("#home-daily").textContent = store.data.daily === todayKey() ? "오늘의 사건 해결함" : "오늘의 사건";
  const pct = rank.to ? Math.round((n - rank.from) / (rank.to - rank.from) * 100) : 100;
  const caught = Object.values(store.data.stats).filter((s) => s.attempts).length;
  $("#home-status").innerHTML = `
    <div><span class="label">등급</span><b class="big">${rank.name}</b>
      <div class="bar wide"><i style="width:${pct}%"></i></div>
      <span class="muted">${rank.next ? `${rank.next}까지 ${rank.left}건` : "더 오를 곳이 없어요"}</span></div>
    <div><span class="label">잡은 버그</span><b class="big">${caught} / ${Object.keys(state.kinds).length}종</b>
      <a href="#journal">현상수배 명단 보기</a></div>
    <div><span class="label">배운 개념</span><b class="big">${state.course.filter((c) => solvedIn(c) >= CONCEPT_GOAL).length} / ${state.course.length}개</b>
      <a href="#cases">사건 목록 보기</a></div>`;
}

// ── 차림표 아래 명령 줄: 번호, 메뉴 이름, 에러 메시지를 받는다 ──
function runCommand(raw) {
  const q = raw.trim(), items = $$(".index a"), msg = $("#cmd-msg");
  msg.textContent = "";
  if (!q) return;
  const plain = (s) => s.replace(/\s/g, "").toLowerCase();
  const hit = items.find((a) => a.children[0].textContent === q) || (q.length > 1 && items.find((a) => plain(a.children[1].textContent).includes(plain(q))));
  $("#cmd-in").value = "";
  if (hit) { location.hash = hit.getAttribute("href"); return; }
  if (/^꽥+!*$/.test(q)) { $(".hero-duck").click(); msg.textContent = "꽥!"; return; }
  $("#dict-search").value = q;
  if (findErrors(q).length) { location.hash = "dictionary"; return; }
  $("#dict-search").value = "";
  $("#cmd-in").value = q;
  msg.textContent = `"${q}"에 맞는 메뉴나 에러를 못 찾았어요. 1부터 ${items.length}까지 번호를 치거나, 에러 메시지를 그대로 붙여 넣어 보세요.`;
}
$("#cmd").addEventListener("submit", (e) => { e.preventDefault(); runCommand($("#cmd-in").value); });
// 홈에서는 그냥 번호를 쳐도 명령 줄로 들어간다 (Enter를 눌러야 움직인다)
document.addEventListener("keydown", (e) => {
  if (!/^[1-9]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.target !== document.body && e.target.id !== "main") return;
  if ($("#view-home").classList.contains("active") && $("#tour").classList.contains("hidden")) $("#cmd-in").focus();
});
