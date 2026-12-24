// 탐정 도일남의 버그 사무소 — CCTV
// 코드를 한 줄씩 돌려 보면서 변수의 값과 화면 출력이 어떻게 바뀌는지 보여 준다.
"use strict";

const cctv = { data: null, code: "", i: 0, timer: 0, opener: null };
const camOpen = () => !$("#cctv").classList.contains("hidden");

async function openCctv({ code, inputs = [], files = {}, title = "", expected = null }) {
  cctv.opener = document.activeElement;
  cctv.code = code.replace(/\n+$/, "");
  cctv.data = null;
  $("#cctv").classList.remove("hidden");
  document.body.classList.add("cctv-on");
  $("#cam-title").textContent = title;
  $("#cam-code").innerHTML = highlightPy(cctv.code).map((h, i) =>
    `<div class="code-line" data-cam-line="${i + 1}"><span class="ln">${i + 1}</span><span class="tx">${h || " "}</span></div>`).join("");
  $("#cam-vars").innerHTML = $("#cam-out").textContent = $("#cam-count").textContent = "";
  camSay("녹화한 장면을 가져오는 중이에요…");
  $("#cctv").classList.remove("playable");
  $("#cam-close").focus();
  let r;
  try { r = await engine.call({ action: "trace", code: cctv.code + "\n", inputs, files }, 15000); }
  catch (e) { camSay(whyStopped(e, "실행이 너무 오래 걸려서 녹화하지 못했어요.")); return; }
  if (!camOpen()) return;
  if (!r.steps.length) {
    camSay(r.error
      ? `파이썬은 실행하기 전에 코드를 <b>끝까지 먼저 읽어요</b>. 읽다가 ${r.error.line ? `<b>${r.error.line}번째 줄</b>에서 ` : ""}막히면 한 줄도 실행하지 않아요. 그래서 CCTV에 찍힌 게 없어요.`
      : "실행된 줄이 없어요.");
    if (r.error?.line) $(`[data-cam-line="${r.error.line}"]`)?.classList.add("err");
    return;
  }
  cctv.data = r;
  $("#cctv").classList.add("playable");
  $("#cam-range").max = r.steps.length - 1;
  cctv.key = keyScene(r, expected);
  $("#cam-key").textContent = r.error ? "에러 난 장면으로" : "결과가 달라지는 장면으로";
  $("#cam-key").classList.toggle("hidden", cctv.key < 1);
  camShow(0);
}

// 바로 가 볼 만한 장면: 에러가 난 줄, 또는 화면에 나온 글이 원래 결과와 처음 달라지는 줄. 없으면 -1.
function keyScene({ steps, error, output, cut }, expected) {
  if (error) return cut || !error.line ? -1 : steps.findLastIndex((s) => !s.end && s.line === error.line);
  if (expected === null || cut || firstDiff(expected, output) < 0) return -1;
  let d = 0;
  while (d < output.length && output[d] === expected[d]) d++;
  const seen = steps.findIndex((s) => s.out > d);
  return seen < 0 ? steps.length - 1 : seen - 1;     // 끝까지 다르지 않으면 뒤가 모자란 것
}

// 브라운의 말: `코드` 부분만 코드 글꼴로
const camCode = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
function camSay(html) { $("#cam-say").innerHTML = html; }

function varRows(now, before) {
  return Object.entries(now).map(([k, v]) => {
    const changed = before && before[k] !== v;
    return `<div class="cam-var${changed ? " changed" : ""}"><span class="k">${esc(k)}</span><span class="v">${changed && before[k] !== undefined ? `<s>${esc(before[k])}</s> ` : ""}${highlightLine(v)}</span></div>`;
  }).join("");
}

function camShow(i) {
  const steps = cctv.data.steps;
  cctv.i = Math.max(0, Math.min(steps.length - 1, i));
  const s = steps[cctv.i], last = steps[cctv.i - 1];
  const same = last && last.fn === s.fn;
  $$("#cam-code .code-line").forEach((el) => {
    const n = Number(el.dataset.camLine);
    el.classList.toggle("cam-now", n === s.line && !(s.end && cctv.data.error));
    el.classList.toggle("err", !!(s.end && cctv.data.error && n === s.line));
  });
  const now = $("#cam-code .cam-now, #cam-code .err"), box = $("#cam-code");
  if (now) {
    const top = now.offsetTop - box.offsetTop;
    if (top < box.scrollTop + 20 || top > box.scrollTop + box.clientHeight - 60) box.scrollTop = top - box.clientHeight / 3;
  }
  let say = camCode(s.say);
  if (s.end && cctv.data.error) say += `<br>${esc(cctv.data.error.type)}: <b>${esc(cctv.data.explain?.title || cctv.data.error.message)}</b>`;
  else if (cctv.data.cut && cctv.i === steps.length - 1) say += "<br>장면이 너무 많아서 여기까지만 녹화했어요.";
  camSay(say);
  const vars = varRows(s.vars, same ? last.vars : last ? {} : null);
  $("#cam-vars").innerHTML = (s.fn ? `<div class="label">${esc(s.fn)} 함수 안의 변수</div>` : '<div class="label">변수</div>') +
    (vars || '<p class="muted">아직 만들어진 변수가 없어요.</p>') +
    (s.fn && Object.keys(s.outer).length ? `<div class="label">함수 바깥의 변수</div>${varRows(s.outer, last ? (last.fn ? last.outer : last.vars) : null)}` : "");
  const out = cctv.data.output, prev = last ? last.out : 0;
  $("#cam-out").innerHTML = s.out ? esc(out.slice(0, prev)) + (s.out > prev ? `<mark>${esc(out.slice(prev, s.out))}</mark>` : "") : '<span class="muted">아직 나온 게 없어요.</span>';
  $("#cam-out").scrollTop = 1e6;
  $("#cam-count").textContent = `장면 ${cctv.i + 1} / ${steps.length}`;
  $("#cam-range").value = cctv.i;
  $("#cam-range").setAttribute("aria-valuetext", `${cctv.i + 1}번째 장면, ${s.line || "끝"}번째 줄`);
  $("#cam-prev").disabled = cctv.i === 0;
  $("#cam-next").disabled = cctv.i === steps.length - 1;
  if (cctv.i === steps.length - 1) camStop();
}

function camStop() { clearInterval(cctv.timer); cctv.timer = 0; $("#cam-play").textContent = "▶ 자동 재생"; }
function camPlay() {
  if (cctv.timer) { camStop(); return; }
  if (cctv.i === cctv.data.steps.length - 1) camShow(0);
  $("#cam-play").textContent = "■ 멈추기";
  cctv.timer = setInterval(() => camShow(cctv.i + 1), 900);
}
function closeCctv() {
  if (!camOpen()) return;
  camStop();
  $("#cctv").classList.add("hidden");
  document.body.classList.remove("cctv-on");
  cctv.opener?.focus?.({ preventScroll: true });
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-cam]")?.dataset.cam;
  if (!a) return;
  if (a === "close") closeCctv();
  else if (!cctv.data) return;
  else if (a === "play") camPlay();
  else { camStop(); camShow(a === "next" ? cctv.i + 1 : a === "prev" ? cctv.i - 1 : a === "key" ? cctv.key : 0); }
});
$("#cam-range").addEventListener("input", (e) => { camStop(); camShow(Number(e.target.value)); });
document.addEventListener("keydown", (e) => {
  if (!camOpen()) return;
  if (e.key === "Escape") { closeCctv(); return; }
  if (e.key === "Tab") { // 창 안에서만 돌게
    const all = $$("#cctv button:not(:disabled), #cctv input").filter((x) => x.offsetParent), first = all[0], end = all[all.length - 1];
    if (e.shiftKey ? document.activeElement === first : document.activeElement === end) { e.preventDefault(); (e.shiftKey ? end : first).focus(); }
    return;
  }
  if (!cctv.data || e.target.id === "cam-range") return;
  if (e.key === "ArrowRight") { camStop(); camShow(cctv.i + 1); } else if (e.key === "ArrowLeft") { camStop(); camShow(cctv.i - 1); }
});
window.addEventListener("hashchange", closeCctv);
