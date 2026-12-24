// 탐정 도일남의 버그 사무소 — 합동 수사
// 같은 링크를 연 사람은 모두 똑같은 사건 다섯 건을 같은 순서로 받는다. 서버 없이, 링크 속 번호로 사건을 정한다.
"use strict";

const TEAM_SIZE = 5;
const PENALTY = { wrong: 20, clue: 30, answer: 60 }; // 초
const TEAM_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 헷갈리는 I, L, O, 0, 1은 뺐다
const team = { code: "", cases: null };

// 번호 = 아무 글자 넷 + 범위(개념 번호 두 자리)
const teamCode = (upto) => Array.from({ length: 4 }, () => pick([...TEAM_LETTERS])).join("") + String(upto + 1).padStart(2, "0");
const readTeamCode = (s) => { const m = String(s).toUpperCase().match(/^([A-Z2-9]{4})(\d{2})$/); return m && +m[2] >= 1 && +m[2] <= state.course.length ? { code: m[0], upto: +m[2] - 1 } : null; };
function seededRandom(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 배운 범위에서 코드 다섯 개. 앞의 세 건은 에러가 나는 사건, 뒤의 두 건은 결과만 틀리는 사건.
async function teamCases(code) {
  const { upto } = readTeamCode(code), rnd = seededRandom(code), any = (a) => a[Math.floor(rnd() * a.length)];
  const left = state.programs.filter((p) => state.course.indexOf(p.concept) <= upto);
  const out = [], kinds = new Set();
  while (out.length < TEAM_SIZE && left.length) {
    const prog = left.splice(Math.floor(rnd() * left.length), 1)[0], level = out.length < 3 ? 1 : 2;
    const { cases } = await buildFor(prog);
    const fresh = cases.filter((c) => !kinds.has(c.kind));
    const pool = fresh.filter((c) => c.level === level);
    if (!pool.length && left.length >= TEAM_SIZE - out.length) continue; // 이 코드에는 알맞은 사건이 없다
    const from = pool.length ? pool : fresh.length ? fresh : cases;
    const kind = any([...new Set(from.map((c) => c.kind))]);
    kinds.add(kind);
    out.push({ prog, c: { ...any(from.filter((c) => c.kind === kind)), present: [...new Set(cases.map((c) => c.kind))] } });
  }
  return out;
}

const teamLog = () => (store.data.team?.code === team.code ? store.data.team : null);
const teamLink = () => location.href.split("#")[0] + "#team/" + team.code;
const teamCost = (r) => r.wrong * PENALTY.wrong + Math.min(r.clue, 2) * PENALTY.clue + (r.clue >= 3 ? PENALTY.answer : 0);
const teamSum = (log, f) => log.done.reduce((a, r) => a + f(r), 0);

async function renderTeam(arg) {
  const got = arg && readTeamCode(arg);
  team.cases = null;
  team.code = got ? got.code : "";
  if (!got || !state.programs.length) return renderTeamStart(arg);
  const log = teamLog(), box = $("#team-body");
  if (log && log.done.length >= TEAM_SIZE) return renderTeamResult(log);
  box.innerHTML = `<p class="team-code">${team.code}</p>
    <p class="sub"><b>${esc(state.course[got.upto])}</b>까지에서 나온 사건 ${TEAM_SIZE}건이에요. 이 링크를 연 사람은 모두 똑같은 사건을 받아요.</p>
    <label class="label" for="team-link">같이 풀 사람에게 보내기</label>
    <div class="share-row"><input type="text" id="team-link" aria-label="합동 수사 링크" readonly value="${esc(teamLink())}"><button class="btn small" data-team="copy">링크 복사</button></div>
    <ul class="team-rules"><li>시간은 <b>수사 시작</b>을 누른 때부터 재요. 다 같이 "시작!" 하고 눌러요.</li>
      <li>헛다리를 짚으면 ${PENALTY.wrong}초, 단서를 받으면 ${PENALTY.clue}초, 정답을 보면 ${PENALTY.answer}초가 더해져요.</li></ul>
    <div class="editor-actions"><button class="btn primary" data-team="go">${log ? `이어서 수사하기 (${log.done.length + 1} / ${TEAM_SIZE})` : "수사 시작"}</button></div>`;
}

function renderTeamStart(bad) {
  const reached = Math.max(state.course.findLastIndex((c) => solvedIn(c)), 0);
  $("#team-body").innerHTML = `${bad && state.programs.length ? '<p class="warn">이 번호로는 사건을 찾을 수 없어요. 링크가 잘리지 않았는지 봐 주세요.</p>' : ""}
    <p class="sub">같은 사건 ${TEAM_SIZE}건을 여럿이 동시에 풀고 기록을 비교해요. 링크를 보내면 바로 함께할 수 있어요.</p>
    <div class="ex-start"><label for="team-upto">사건 범위</label>
      <select id="team-upto">${state.course.map((c, i) => `<option value="${i}"${i === Math.max(reached, 5) ? " selected" : ""}>${esc(c)}까지</option>`).join("")}</select>
      <button class="btn" data-team="make">합동 수사 만들기</button></div>
    <div class="ex-start"><label for="team-join">받은 번호가 있으면</label><input id="team-join" type="text" maxlength="6" size="8" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="예: K7QF06">
      <button class="btn" data-team="join">들어가기</button></div>
    ${compareBox()}`;
}

async function teamGo(code = team.code) { // 새로고침한 뒤에는 풀던 사건이 번호를 알려 준다
  if (code !== team.code) Object.assign(team, { code, cases: null });
  let log = teamLog();
  const old = store.data.team;
  if (!log && old && old.done.length < TEAM_SIZE && (old.done.length || old.at != null) && !confirm(`풀던 합동 수사(${old.code})가 있어요. 새로 시작하면 그 기록은 사라져요. 시작할까요?`)) return;
  if (!log) log = store.data.team = { code: team.code, done: [] };
  if (log.done.length >= TEAM_SIZE) { location.hash = "team/" + team.code; return; }
  try { team.cases ||= await teamCases(team.code); } catch { toast("사건을 불러오지 못했어요. 인터넷 연결을 확인해 주세요."); return; }
  const i = log.done.length, { prog, c } = team.cases[i];
  if (log.at !== i) { log.at = i; log.began = Date.now(); }
  store.save();
  openCase(prog, c, { team: team.code, back: "team/" + team.code });
}

document.addEventListener("bdo:case-solved", (e) => {
  const log = store.data.team, code = e.detail.opts.team;
  if (!code || log?.code !== code || log.done.length >= TEAM_SIZE) return;
  const cur = state.cur;
  log.done.push({ title: cur.c.name + " · " + cur.prog.title, sec: Math.max(1, Math.round((Date.now() - log.began) / 1000)), wrong: cur.wrongPicks + cur.wrongMotives, clue: cur.clue });
  log.at = null;
  store.save();
});

const teamText = (log) => {
  const real = teamSum(log, (r) => r.sec), cost = teamSum(log, teamCost);
  return `[탐정 도일남의 버그 사무소] 합동 수사 ${log.code}\n기록 ${clockText(real + cost)}${cost ? ` (푼 시간 ${clockText(real)} + 벌점 ${clockText(cost)})` : ""}\n` +
    `헛다리 ${teamSum(log, (r) => r.wrong)}번, 단서 ${teamSum(log, (r) => r.clue)}번\n${teamLink()}`;
};
function renderTeamResult(log) {
  const real = teamSum(log, (r) => r.sec), cost = teamSum(log, teamCost);
  $("#team-body").innerHTML = `<div class="ex-score"><span class="num">${clockText(real + cost)}</span>
      <div><p><b>${cost ? "사건 다섯 건을 모두 해결했어요!" : "단서도 헛다리도 없이 다섯 건 모두 해결했어요!"}</b></p><p class="muted">푼 시간 ${clockText(real)} + 벌점 ${clockText(cost)} · 번호 ${log.code}</p></div></div>
    <div class="editor-actions"><button class="btn primary" data-team="result">내 기록 복사</button><button class="btn" data-team="new">새 합동 수사</button><button class="btn ghost" data-nav="cases">사건 받기로</button></div>
    <p class="note">복사한 기록을 단체방에 붙여 넣고 누가 가장 빨랐는지 비교해 보세요. 같은 사건이니 어떻게 찾았는지 서로 설명해 주면 더 좋아요.</p>
    <ol class="team-list">${log.done.map((r) => `<li><b>${esc(r.title)}</b><span class="muted">${clockText(r.sec)}${r.wrong ? ` · 헛다리 ${r.wrong}번` : ""}${r.clue >= 3 ? " · 정답 봄" : r.clue ? ` · 단서 ${r.clue}번` : ""}</span></li>`).join("")}</ol>${compareBox()}`;
}

// 단체방에 모인 기록을 그대로 붙여 넣으면 빠른 순서로 정리한다. 붙여 넣은 글은 저장하지 않는다.
// 이름은 카카오톡 PC에서 여러 말풍선을 복사했을 때의 "[이름] [오후 3:02]", 또는 기록 바로 윗줄에서 읽는다.
function readRecords(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()), out = [];
  lines.forEach((l, i) => {
    const code = l.match(/합동 수사 ([A-Z2-9]{4}\d{2})/)?.[1];
    if (!code) return;
    const end = lines.findIndex((x, k) => k > i && /합동 수사 [A-Z2-9]{4}\d{2}/.test(x));
    const body = lines.slice(i + 1, end < 0 ? undefined : end).join("\n");
    const time = body.match(/기록 (\d+):(\d{2})/), miss = body.match(/헛다리 (\d+)번, 단서 (\d+)번/);
    if (!time) return;
    const above = lines.slice(0, i).findLast((x) => x) || "";
    const name = l.match(/^\[([^\]]+)\] \[(?:오전|오후|AM|PM)?[^\]]*\d:\d{2}[^\]]*\]/)?.[1]
      || (above.length <= 12 && !/https?:|헛다리|기록 \d|#team/.test(above) ? above : "");
    const rec = { code, name, sec: +time[1] * 60 + +time[2], wrong: +(miss?.[1] || 0), clue: +(miss?.[2] || 0) };
    if (!name || !out.some((r) => r.name === name && r.code === code && r.sec === rec.sec)) out.push(rec);
  });
  return out;
}
const compareBox = () => `<details class="team-compare"><summary>모인 기록 비교하기</summary>
    <label class="label" for="team-records">단체방의 기록을 모두 붙여 넣어요</label>
    <textarea id="team-records" class="small-area" rows="6" spellcheck="false" placeholder="지용&#10;[탐정 도일남의 버그 사무소] 합동 수사 K7QF06&#10;기록 6:35"></textarea>
    <p class="note">기록 바로 윗줄에 이름을 적으면 이름과 함께 보여요. 붙여 넣은 글은 저장하지 않아요.</p>
    <div id="team-rank" aria-live="polite"></div></details>`;
function renderRank(text) {
  const all = readRecords(text), count = (c) => all.filter((r) => r.code === c).length;
  const code = [...new Set(all.map((r) => r.code))].sort((a, b) => (b === team.code) - (a === team.code) || count(b) - count(a))[0];
  const list = all.filter((r) => r.code === code).map((r, i) => ({ ...r, name: r.name || i + 1 + "번째 기록" })).sort((a, b) => a.sec - b.sec);
  $("#team-rank").innerHTML = !text.trim() ? "" : !list.length ? '<p class="warn">기록을 찾지 못했어요. "내 기록 복사"로 복사한 글을 그대로 붙여 넣어 주세요.</p>' :
    `<ol class="team-list">${list.map((r) => `<li><b>${list.filter((x) => x.sec < r.sec).length + 1}위 ${esc(r.name)}</b><span class="muted">${clockText(r.sec)} · 헛다리 ${r.wrong}번 · 단서 ${r.clue}번</span></li>`).join("")}</ol>
    ${all.length > list.length ? `<p class="note">번호 ${esc(code)}의 기록만 비교했어요. 다른 번호는 사건이 달라서 뺐어요.</p>` : ""}`;
}

async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); return; } catch { /* 앱 안의 브라우저는 막기도 한다 */ }
  const back = document.activeElement, ta = document.createElement("textarea");
  Object.assign(ta, { value: text, readOnly: true });
  ta.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px";
  document.body.append(ta);
  ta.select();
  const copied = document.execCommand("copy");
  ta.remove();
  back?.focus?.({ preventScroll: true });
  if (copied) toast(done); else prompt("아래 글을 길게 눌러 복사하세요.", text);
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-team]")?.dataset.team;
  if (!a) return;
  if (a === "make") location.hash = "team/" + teamCode(+$("#team-upto").value);
  else if (a === "join") { const v = $("#team-join").value.trim(); if (readTeamCode(v)) location.hash = "team/" + v.toUpperCase(); else toast("번호는 K7QF06처럼 여섯 글자예요. 다시 확인해 주세요."); }
  else if (a === "go") teamGo();
  else if (a === "copy") copyText(teamLink(), "링크를 복사했어요. 같이 풀 사람에게 보내 주세요.");
  else if (a === "result") copyText(teamText(teamLog()), "기록을 복사했어요. 단체방에 붙여 넣어 보세요.");
  else if (a === "new") location.hash = "team";
});
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "team-join") $("[data-team=join]").click(); });
document.addEventListener("input", (e) => { if (e.target.id === "team-records") renderRank(e.target.value); });
