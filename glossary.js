// 탐정 도일남의 버그 사무소 — 낱말 풀이
// 설명 글 속 코딩 낱말에 점선 밑줄을 긋고, 누르면 쉬운 뜻을 보여 준다.
"use strict";

// 2022년 3월 전의 아이폰(iOS 15.3 이하)에는 없는 기능
if (!Array.prototype.findLastIndex) Object.defineProperty(Array.prototype, "findLastIndex", {
  configurable: true, writable: true, value(test) { let i = this.length; while (i-- && !test(this[i], i, this)); return i; } });
if (!Array.prototype.findLast) Object.defineProperty(Array.prototype, "findLast", {
  configurable: true, writable: true, value(test) { return this[this.findLastIndex(test)]; } });

// 쿠키를 모두 막은 브라우저에서는 저장 공간을 만지기만 해도 에러가 난다. 그래도 사이트는 되어야 한다.
const keep = {
  get(key, where = "localStorage") { try { return window[where].getItem(key); } catch { return null; } },
  set(key, value, where = "localStorage") { try { window[where].setItem(key, value); } catch { /* 이번에만 기억하지 못한다 */ } },
};

const GLOSSARY = {
  "에러": "파이썬이 코드를 읽거나 실행하다가 '이건 못 하겠어요' 하고 멈추면서 남기는 메시지예요.",
  "실행": "적어 둔 코드를 컴퓨터가 위에서부터 한 줄씩 진짜로 해 보는 거예요.",
  "들여쓰기": "줄 앞을 스페이스 4칸 비우는 거예요. 파이썬은 이 빈칸을 보고 어디까지가 한 묶음인지 알아요.",
  "콜론": "땡땡 기호 <code>:</code> 예요. <code>if</code>, <code>for</code> 같은 줄 끝에 붙어서 '이제 묶음을 시작해요'라는 뜻이에요.",
  "따옴표": "글자를 감싸는 <code>'</code> 나 <code>\"</code> 예요. 여는 것과 닫는 것, 두 개가 한 쌍이에요.",
  "괄호": "<code>( )</code> <code>[ ]</code> <code>{ }</code> 예요. 열었으면 같은 모양으로 꼭 닫아야 해요.",
  "블록": "들여쓰기로 묶인 줄들이에요. 콜론(:) 다음 줄부터 시작해요.",
  "변수": "값에 붙인 이름표예요. <code>age = 20</code> 이면 20에 age라는 이름을 붙인 거예요.",
  "문자열": "따옴표로 감싼 글자예요. <code>\"안녕\"</code> 도, <code>\"123\"</code> 도 문자열이에요.",
  "자료형": "값의 종류예요. 정수(int), 소수(float), 글자(str), 리스트(list) 등이 있어요.",
  "형 변환": "값의 종류를 바꾸는 거예요. <code>int(\"3\")</code> 은 글자 \"3\"을 숫자 3으로 바꿔요.",
  "조건문": "'만약 ~라면'이에요. <code>if</code> 로 시작하고, 맞을 때만 아래 묶음을 실행해요.",
  "반복문": "같은 일을 여러 번 시키는 코드예요. <code>for</code> 와 <code>while</code> 이 있어요.",
  "함수": "할 일을 묶어 이름을 붙인 거예요. 이름 뒤에 괄호를 붙여 불러요. 예: <code>print(\"안녕\")</code>",
  "리스트": "값 여러 개를 순서대로 담는 상자예요. <code>[1, 2, 3]</code> 처럼 만들고, 나중에 바꿀 수 있어요.",
  "튜플": "리스트와 비슷하지만 만든 뒤에는 바꿀 수 없어요. <code>(1, 2, 3)</code> 처럼 만들어요.",
  "딕셔너리": "'이름표: 값'을 짝지어 담는 상자예요. <code>{\"사과\": 1000}</code> 처럼 만들어요.",
  "인덱스": "리스트에서 몇 번째인지 나타내는 번호예요. 1이 아니라 <b>0부터</b> 세요.",
  "클래스": "비슷한 것들을 찍어 내는 설계도예요. '학생' 설계도로 학생 여러 명을 만들어요.",
  "객체": "클래스(설계도)로 만든 실제 물건 하나예요.",
  "전역": "함수 바깥에서 만들어 어디서나 볼 수 있다는 뜻이에요.",
  "지역 변수": "함수 안에서 만들어 그 안에서만 쓰는 변수예요.",
  "예외 처리": "에러가 나도 멈추지 않게 미리 대비하는 거예요. <code>try</code> 와 <code>except</code> 를 써요.",
};
const DETECTIVE_WORDS = {
  "사건": "틀린 곳이 숨어 있는 코드 문제 하나예요.",
  "범인": "코드에서 틀린 줄이에요.",
  "지목": "틀렸다고 생각하는 줄을 눌러서 고르는 거예요.",
  "동기": "그 줄이 왜 틀렸는지, 그 이유예요.",
  "체포": "틀린 줄을 직접 고쳐서 제대로 실행되게 하는 거예요.",
  "단서": "힌트예요. 세 번까지 받을 수 있고 마지막은 정답이에요.",
};
const GLOSS_RE = new RegExp(Object.keys(GLOSSARY).sort((a, b) => b.length - a.length).join("|"), "g");
const GLOSS_SEEN_KEY = "bug-detective-office-gloss-seen";

// 태그와 <code>·<button> 안은 건드리지 않고, 낱말마다 처음 나온 곳에만 밑줄을 긋는다.
function glossHTML(html) {
  const used = new Set();
  let skip = 0;
  return html.split(/(<[^>]*>)/).map((part) => {
    if (part[0] === "<") {
      if (/^<(code|button|a)\b/i.test(part)) skip++;
      else if (/^<\/(code|button|a)>/i.test(part)) skip--;
      return part;
    }
    if (skip || part[0] === "▶") return part; // 버튼 이름에는 밑줄을 긋지 않는다
    return part.replace(GLOSS_RE, (w) => {
      if (used.has(w)) return w;
      used.add(w);
      return `<span role="button" tabindex="0" class="gl" data-gl="${w}">${w}</span>`; // button은 뒤의 조사("는")와 줄이 갈라진다
    });
  }).join("");
}

let glossAt = 0; // 누르면서 화면이 살짝 밀려도 바로 닫히지 않게
function hideGloss() { document.getElementById("gloss-pop").classList.add("hidden"); }
document.addEventListener("click", (e) => {
  const g = e.target.closest(".gl");
  const pop = document.getElementById("gloss-pop");
  if (!g) { if (!e.target.closest("#gloss-pop")) hideGloss(); return; }
  e.preventDefault();
  e.stopPropagation();
  glossAt = performance.now();
  keep.set(GLOSS_SEEN_KEY, "1");
  document.body.classList.remove("gloss-new");
  pop.innerHTML = `<b>${g.dataset.gl}</b> · ${GLOSSARY[g.dataset.gl]}`;
  pop.classList.remove("hidden");
  const r = g.getBoundingClientRect(), vw = document.documentElement.clientWidth;
  pop.style.left = Math.max(10, Math.min(r.left, vw - pop.offsetWidth - 10)) + "px";
  pop.style.top = (r.bottom + pop.offsetHeight + 12 < innerHeight ? r.bottom + 8 : r.top - pop.offsetHeight - 8) + "px";
}, true);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") hideGloss();
  else if ((e.key === "Enter" || e.key === " ") && e.target.classList?.contains("gl")) { e.preventDefault(); e.stopPropagation(); e.target.click(); }
}, true);
window.addEventListener("scroll", () => { if (performance.now() - glossAt > 400) hideGloss(); }, { passive: true });
window.addEventListener("hashchange", hideGloss);
if (!keep.get(GLOSS_SEEN_KEY)) document.body.classList.add("gloss-new");

function renderTerms() {
  const row = ([w, d]) => `<div class="term"><b>${w}</b>${d}</div>`;
  document.getElementById("term-list").innerHTML =
    Object.entries(GLOSSARY).map(row).join("") + Object.entries(DETECTIVE_WORDS).map(row).join("");
}
