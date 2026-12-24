// 탐정 도일남의 버그 사무소 — 파이썬 코드 색 구분
// 고장 난 코드도 칠해야 해서 문법을 따지지 않고 낱말만 본다. 줄마다 HTML 하나를 돌려준다.
"use strict";

const PY_KEYWORDS = new Set(("and as assert break class continue def del elif else except finally for from global if import in is " +
  "lambda nonlocal not or pass raise return try while with yield True False None").split(" "));
const PY_BUILTINS = new Set(("print input len range int float str bool list tuple dict set type sum max min abs round sorted open enumerate " +
  "zip map filter reversed bin hex ord chr any all isinstance").split(" "));
const PY_TOKEN = /(#.*)|([fFrRbB]?(?:"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(\d+(?:\.\d+)?)|([A-Za-z_가-힣][\w가-힣]*)|([\s\S])/g;

function highlightLine(line) {
  let html = "", prev = "";
  for (const m of line.matchAll(PY_TOKEN)) {
    const [t, comment, string, number, word] = m;
    const cls = comment ? "c" : string ? "s" : number ? "n"
      : word ? (PY_KEYWORDS.has(word) ? "k" : prev === "def" || prev === "class" ? "d" : PY_BUILTINS.has(word) ? "b" : word === "self" ? "v" : "") : "";
    const safe = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    html += cls ? `<i class="py-${cls}">${safe}</i>` : safe;
    if (t.trim()) prev = t;
  }
  return html;
}
const highlightPy = (code) => code.split("\n").map(highlightLine);
