// 탐정 도일남의 버그 사무소 — 수업 자료에서 글자와 파이썬 코드 뽑기
// 모든 일은 이 기기의 브라우저 안에서만 한다. 파일을 어디로도 보내지 않는다.
//
// 어떤 파일이든 같은 모양으로 바꾼다.
//   { name, kind, pages: [{ n, title, lines: [{ x, unit, text, block }], images: [Blob], scan }], snippets: [{ page, code }] }
//   x: 줄이 시작하는 위치, unit: 글자 한 칸의 폭 (들여쓰기를 되살리는 데 쓴다), block: 같은 글상자 번호
"use strict";

// ------------------------------------------------------------------
// 1. 이 줄이 파이썬 코드인가?
// ------------------------------------------------------------------
const CODE_PATTERNS = [
  /^(if|elif|while)\b.+:/, /^(else|try|finally)\s*:/, /^for\s+[\w\s,()]+\s+in\s+.+:/,
  /^def\s+\w+\s*\(.*\)\s*(->.+)?:/, /^class\s+\w+\s*(\(.*\))?\s*:/, /^except\b.*:/, /^with\s+.+:/,
  /^import\s+[\w.]+(\s+as\s+\w+)?(\s*,\s*[\w.]+)*$/, /^from\s+[\w.]+\s+import\s+\S+/,
  /^return\b/, /^global\s+\w+/, /^(break|continue|pass)$/, /^del\s+\w+/,
  /^print\s*\(/, /^[A-Za-z_][\w.]*(\[.*?\])*\s*([+\-*/%]|\/\/|\*\*)?=(?!=)\s*\S/,
  /^[A-Za-z_]\w*(\s*,\s*[A-Za-z_]\w*)+\s*=(?!=)\s*\S/,
  /^[A-Za-z_][\w.]*(\[.*?\])*\.\w+\s*\(.*\)$/, /^[A-Za-z_]\w*\s*\(.*\)$/,
  /^[A-Za-z_]\w*\s*=$/, // 빈칸 채우기 문제에서 밑줄이 안 읽힌 줄
  // 자료에 '잘못된 예'로 나오는, 콜론을 빠뜨린 줄
  /^for\s+\w+\s+in\s+range\s*\(.*\)$/, /^def\s+\w+\s*\([\w\s,=]*\)$/, /^(if|elif|while)\s+[\w.]+\s*(==|!=|<=|>=|<|>)\s*[\w."]+$/,
];
const HANGUL = /[ㄱ-ㅎㅏ-ㅣ가-힣]/;

// 문자열과 주석을 지운 뼈대. 한글이 뼈대에 남으면 설명 글일 가능성이 크다.
function skeleton(t) {
  return t.replace(/("""|''').*?\1/g, '""').replace(/"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/g, '""').replace(/#.*$/, "").trim();
}
function lineKind(text) {
  const t = text.trim();
  if (!t) return "blank";
  if (t.startsWith("#")) return "comment";
  const bone = skeleton(t);
  if (!CODE_PATTERNS.some((re) => re.test(bone))) return "text";
  if (HANGUL.test(bone) && !/^print\s*\(.*\)$/.test(bone)) return "text";
  // "Python = high level language" 같은 영어 설명
  const rhs = bone.match(/=\s*([A-Za-z]+(\s+[A-Za-z]+)+)\s*$/);
  if (rhs && !/\b(and|or|not|in|is|if|else|for|lambda)\b/.test(rhs[1])) return "text";
  return "code";
}
function bracketDepth(bone) {
  let d = 0;
  for (const c of bone) { if ("([{".includes(c)) d++; else if (")]}".includes(c)) d--; }
  return d;
}

// ------------------------------------------------------------------
// 2. 위치로 들여쓰기 되살리기
//    PPT·PDF·사진에서는 빈칸이 사라지거나 폭이 제각각이라, 줄이 시작하는 위치를 보고 단계를 정한다.
// ------------------------------------------------------------------
function rebuildIndent(lines) {
  const out = [];
  const stack = [lines[0].x];
  let opens = false, depth = 0;
  for (const l of lines) {
    if (l.quoted) { out.push(" ".repeat(Math.max(0, Math.round((l.x - stack[0]) / l.unit))) + l.text.trim()); continue; } // 여러 줄 문자열의 속은 보이는 대로
    const text = l.text.trim(), tol = l.unit * 1.2, bone = skeleton(text);
    if (!text) { out.push(""); continue; }
    if (depth > 0) { // 괄호가 아직 안 닫힌 줄은 이어지는 줄
      out.push("    ".repeat(stack.length - (/^[)\]}]/.test(text) ? 1 : 0)) + text);
      depth = Math.max(0, depth + bracketDepth(bone));
      if (!depth) opens = /:$/.test(bone);
      continue;
    }
    const top = stack[stack.length - 1];
    if (l.x > top + tol) { if (opens) stack.push(l.x); }
    else if (l.x < top - tol) {
      while (stack.length > 1 && l.x < stack[stack.length - 1] - tol) stack.pop();
      if (stack.length === 1 && l.x < stack[0] - tol) stack[0] = l.x;
    }
    out.push("    ".repeat(stack.length - 1) + text);
    if (!text.startsWith("#")) { depth = Math.max(0, bracketDepth(bone)); opens = depth === 0 && (/:$/.test(bone) || /^(for|while|if|elif|def)\b[^:]*$/.test(bone)); }
  }
  return out.join("\n") + "\n";
}

// "1 a = 3 / 2 b = 4" 처럼 줄 번호가 같이 뽑힌 경우 번호를 떼어 낸다.
function stripLineNumbers(lines) {
  const nums = lines.map((l) => l.text.match(/^\s*(\d{1,3})[\s.:|]*/));
  let good = 0, prev = null;
  nums.forEach((m) => { if (m) { const v = Number(m[1]); if (prev === null || (v > prev && v <= prev + 3)) good++; prev = v; } });
  if (lines.length < 3 || good < lines.length * 0.7) return lines;
  return lines.map((l, i) => nums[i] && l.text.length > nums[i][0].length
    ? { ...l, text: l.text.slice(nums[i][0].length), x: l.bodyX ?? l.x + nums[i][0].length * l.unit }
    : nums[i] ? { ...l, text: "" } : l);
}

// 세 겹 따옴표가 이 줄에서 열리고 안 닫혔으면 그 따옴표를 돌려준다. 여는 줄은 코드이거나 설명 문자열의 첫 줄이어야 한다.
function openQuote(text) {
  const t = text.trim().replace(/("""|''').*?\1/g, '""'), m = t.match(/"""|'''/);
  if (!m) return null;
  const before = t.slice(0, m.index);
  return !before || /^(print\s*\(|return\b|[A-Za-z_]\w*\s*=)\s*f?$/.test(before.trim()) ? m[0] : null;
}

const cleanText = (s) => SUSPICIOUS.reduce((t, r) => (r.to === "    " ? t : t.replace(r.re, r.to)), s).replace(/[\u200b-\u200d\ufeff\u00ad]/g, "");

// 코랩·주피터 칸 앞의 [1], In [1]: (사진에서는 [를 (로 읽기도 한다)
const CELL = /^\s*(?:In\s*)?[[(]\s*\d{1,3}\s*\]\s*:?\s*(?=[A-Za-z_#])/;

// 칸이 좁아 두 줄로 꺾인 코드를 한 줄로 잇는다: 따옴표가 안 닫혔거나 계산 기호로 끝난 줄
function joinWrapped(lines) {
  const out = [];
  for (const l of lines) {
    const prev = out[out.length - 1], bone = prev ? skeleton(prev.text) : "";
    if (prev && !/"""|'''/.test(prev.text) && l.text.trim()) {
      const open = /["']/.test(bone.replace(/""/g, "")), level = bracketDepth(bone) === 0;
      // 콜론이 나오기 전에 꺾인 줄 (with open(...) as / f:), 계산 기호로 시작하는 줄. 다음 줄이 혼자서도 코드면 꺾인 게 아니다.
      const next = l.text.trim(), alone = lineKind(next) === "code";
      const hanging = level && (/[+\-*/%]$|\b(and|or|not)$/.test(bone) || !alone && /=$|\b(in|as)$/.test(bone));
      const cut = level && !alone && (/^(if|elif|while|for|with|def|class)\b[^:]*$/.test(bone) && /:$/.test(skeleton(next)) || lineKind(prev.text) === "code" && /^([+*/%]|(and|or|in|else)\b)\s*[\w("']/.test(next));
      if (open || hanging || cut) {
        const text = prev.text.trimEnd() + " " + l.text.trim(), both = skeleton(text);
        if (!/["']/.test(both.replace(/""/g, "")) && lineKind(text) === "code") { out[out.length - 1] = { ...prev, text }; continue; }
      }
    }
    out.push(l);
  }
  return out;
}

// 파워포인트와 워드는 줄의 첫 글자를 저절로 대문자로 바꾼다 (Print, For, Total = 0). 코드라면 되돌린다.
const AUTO_CAPS = /^(Print|Input|For|While|If|Elif|Else|Def|Class|Return|Import|From|Try|Except|Finally|With|Break|Continue|Pass|Global)\b/;
function undoCaps(lines) {
  const small = (t) => t[0].toLowerCase() + t.slice(1), all = lines.map((l) => skeleton(l.text));
  return lines.map((l) => {
    const t = l.text, word = (t.match(/^[A-Z][a-z]\w*/) || [])[0];
    if (!word) return l;
    if (AUTO_CAPS.test(t)) return lineKind(small(t)) === "code" ? { ...l, text: small(t) } : l;
    if (!/^\w+\s*([-+*/%]?=(?!=)|[.[(])/.test(t)) return l;
    const used = (w) => all.some((x) => new RegExp(`\\S.*\\b${w}\\b`).test(x)); // 줄 가운데에서 쓴 이름은 사람이 친 그대로다
    return used(small(word)) && !used(word) ? { ...l, text: small(t) } : l;
  });
}

function findSnippets(pages) {
  const found = [];
  for (const page of pages) {
    const blocks = new Map();
    for (const l of page.lines) { if (!blocks.has(l.block)) blocks.set(l.block, []); blocks.get(l.block).push({ ...l, text: cleanText(l.text) }); }
    for (let lines of blocks.values()) {
      lines = joinWrapped(undoCaps(stripLineNumbers(lines)));
      const prompted = lines.some((l) => /^\s*>>>/.test(l.text));
      let cur = [], depth = 0, quote = null;
      const flush = () => {
        while (cur.length && lineKind(cur[cur.length - 1].text) !== "code" && !cur[cur.length - 1].joined) cur.pop();
        if (cur.some((l) => lineKind(l.text) === "code")) found.push({ page: page.n, code: rebuildIndent(cur) });
        cur = []; depth = 0; quote = null;
      };
      for (let [at, l] of lines.entries()) {
        if (quote) { // 여러 줄 문자열이 닫힐 때까지는 한글이어도 코드다
          cur.push({ ...l, quoted: true, joined: true });
          if (l.text.includes(quote)) { depth = Math.max(0, depth + bracketDepth(skeleton(l.text.slice(l.text.lastIndexOf(quote) + 3)))); quote = null; }
          continue;
        }
        if (prompted) { // 대화형 실행 화면(>>>)은 입력한 줄만 코드다
          const m = l.text.match(/^(\s*)(>>>|\.\.\.)\s?(.*)$/);
          if (!m) continue;
          l = { ...l, x: l.bodyX ?? l.x + (l.text.length - m[3].trimStart().length) * l.unit, text: m[3] };
        }
        const cell = !depth && l.text.match(CELL);
        if (cell && lineKind(l.text.slice(cell[0].length)) !== "text") { // 새 칸이 시작된다
          flush();
          l = { ...l, x: l.bodyX ?? l.x + cell[0].length * l.unit, text: l.text.slice(cell[0].length) };
        }
        const kind = lineKind(l.text);
        const opening = openQuote(l.text), docstring = cur.length && /^("""|''')/.test(l.text.trim());
        if (depth > 0 || docstring && (!opening || /:$/.test(cur[cur.length - 1].text.trim()))) l.joined = true;
        if (opening && (l.joined || !docstring && !/^("""|''')/.test(l.text.trim())) && lines.slice(at + 1, at + 40).some((x) => x.text.includes(opening))) {
          quote = opening; cur.push({ ...l, joined: true }); depth = Math.max(0, depth + bracketDepth(skeleton(l.text.slice(0, l.text.indexOf(opening)))));
          continue;
        }
        if (kind === "blank") { if (cur.length && !depth && cur[cur.length - 1].text) cur.push({ ...l, text: "" }); continue; } // 함수 사이의 빈 줄은 살려 둔다
        if (kind === "code" || kind === "comment" || l.joined) {
          cur.push(l);
          const bone = skeleton(l.text);
          depth = Math.max(0, depth + bracketDepth(bone));
          if (cur.length > 80) flush();
        } else flush();
      }
      flush();
    }
  }
  // 똑같은 코드가 여러 쪽에 있으면 하나만
  const seen = new Set();
  return found.filter((s) => { const k = s.code.replace(/\s+/g, ""); if (seen.has(k)) return false; seen.add(k); return true; });
}

// ------------------------------------------------------------------
// 3. PDF
// ------------------------------------------------------------------
let pdfjsReady = null, pdfjsAgain = ""; // 받다가 실패한 모듈은 브라우저가 기억하므로, 다시 받을 때는 주소를 바꾼다
function loadPdfjs() {
  return (pdfjsReady ||= import("./vendor/pdfjs/pdf.min.mjs" + pdfjsAgain).then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs" + pdfjsAgain, document.baseURI).href;
    return m;
  }));
}
const vendorURL = (p) => new URL("vendor/" + p, document.baseURI).href;

function isAside(before, parts) {
  const bone = skeleton(before).replace(/""/g, "");
  if (/["']/.test(bone) || bracketDepth(bone) > 0 || before.includes("#")) return false;
  const rest = parts.map((g) => (g.space ? " " : g.text)).join("");
  return !rest.startsWith("#") && HANGUL.test(skeleton(rest)) && lineKind(rest) === "text";
}
// 글자 조각들을 줄로 묶고, 멀리 떨어진 것은 다른 글상자로 나눈다.
function pdfLines(items) {
  const glyphs = items.filter((it) => it.str && Math.abs(it.transform[1]) < 0.01).map((it) => {
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
    const unit = it.str.length > 1 ? it.width / [...it.str].reduce((a, c) => a + (HANGUL.test(c) ? 1.7 : 1), 0) : size * 0.5;
    const lead = it.str.length - it.str.trimStart().length;
    const space = !it.str.trim(); // 빈칸은 시작한 자리 그대로 둬야 다음 글자보다 앞에 온다
    return { x: it.transform[4] + (space ? 0 : lead * unit), y: it.transform[5], end: it.transform[4] + it.width, size, unit, text: it.str.trimStart(), space };
  }).sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const g of glyphs.filter((g) => !g.space)) {
    const row = rows.find((r) => Math.abs(r.y - g.y) < Math.min(r.size, g.size) * 0.45);
    if (row) row.parts.push(g); else rows.push({ y: g.y, size: g.size, parts: [g] });
  }
  for (const g of glyphs.filter((g) => g.space)) rows.find((r) => Math.abs(r.y - g.y) < r.size * 0.45)?.parts.push(g);
  const segs = [];
  for (const r of rows) {
    r.parts.sort((a, b) => a.x - b.x);
    let s = null, spaced = false; // spaced: PDF에 빈칸 글자가 실제로 있었는지
    for (const g of r.parts) {
      if (g.space) { spaced = true; continue; }
      const gap = s ? g.x - s.end : 0;
      const mixed = s && HANGUL.test(s.text.at(-1)) !== HANGUL.test(g.text[0]); // 한글과 영어 사이를 자동으로 벌리는 프로그램이 있다 (글자 크기의 1/4)
      const label = s && /^(\d{1,3}|>>>|\.\.\.|(In ?)?\[ ?\d{1,3} ?\]:?)$/.test(s.text.trim()); // 줄 번호나 >>> 뒤는 멀어도 한 줄
      // 코드 바로 옆 칸의 설명글: 글머리표·화살표로 시작하거나, 코드가 끝난 뒤 멀찍이 나오는 한글 문장
      const aside = s && !label && gap > g.size * 1.1 && (/^[•▪■□▶▷○●◦‣◆➢✓✔←→⇐⇒]/.test(g.text) || isAside(s.text, r.parts.slice(r.parts.indexOf(g))));
      if (s && !aside && gap < g.size * (label ? 12 : 2.5)) {
        if (label) s.bodyX = g.x;
        s.text += ((spaced && gap > g.size * (mixed ? 0.26 : 0.12) || gap > g.size * 0.6) && !/\s$/.test(s.text) ? " " : "") + g.text;
        s.end = Math.max(s.end, g.end);
      } else { s = { x: g.x, y: r.y, end: g.end, size: g.size, unit: g.unit, text: g.text }; segs.push(s); }
      spaced = false;
    }
  }
  // 코드는 한 줄에 한 단계만 더 들어간다. 훨씬 오른쪽에서 시작하면 옆에 놓인 다른 글상자다.
  const nextTo = (b, s) => { const last = b.lines[b.lines.length - 1]; return s.x <= last.x + s.unit * 10 || bracketDepth(last.text) > 0; };
  const blocks = [];
  for (const s of segs) {
    // 바로 위에 있고, 글자 크기가 비슷하고, 가로로 겹치는 글상자 중 가장 가까운 것
    const b = blocks.filter((b) => b.y > s.y && b.y - s.y < s.size * (s.x > b.x + s.unit * 2 ? 5 : 3.4) && Math.max(b.size, s.size) < Math.min(b.size, s.size) * 1.35 &&
      s.x < b.end + s.size * 5 && nextTo(b, s) && s.end > b.x && s.x > b.x - s.size * 12).sort((a, c) => a.y - c.y)[0];
    if (b) { b.lines.push(s); b.y = s.y; b.x = Math.min(b.x, s.x); b.end = Math.max(b.end, s.end); b.size = s.size; }
    else blocks.push({ x: s.x, y: s.y, end: s.end, size: s.size, lines: [s] });
  }
  return blocks.flatMap((b, i) => b.lines.map((s) => ({ x: s.x, bodyX: s.bodyX, unit: s.unit, size: s.size, text: s.text.trimEnd(), block: i })));
}

// 쪽 넓이의 12%가 넘는 그림이 있으면 코드 캡처일 수 있다.
async function hasBigImage(pdfjs, page) {
  const { fnArray, argsArray } = await page.getOperatorList(), O = pdfjs.OPS;
  const [, , pw, ph] = page.view;
  let m = [1, 0, 0, 1], stack = [];
  for (let i = 0; i < fnArray.length; i++) {
    const f = fnArray[i], a = argsArray[i];
    if (f === O.save) stack.push(m);
    else if (f === O.restore) m = stack.pop() || [1, 0, 0, 1];
    else if (f === O.transform) m = [m[0] * a[0] + m[2] * a[1], m[1] * a[0] + m[3] * a[1], m[0] * a[2] + m[2] * a[3], m[1] * a[2] + m[3] * a[3]];
    else if ((f === O.paintImageXObject || f === O.paintInlineImageXObject) && Math.abs(m[0] * m[3] - m[1] * m[2]) > pw * ph * 0.12) return true;
  }
  return false;
}

async function readPdf(file, onStep) {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()), cMapUrl: vendorURL("pdfjs/cmaps/"), cMapPacked: true,
    standardFontDataUrl: vendorURL("pdfjs/standard_fonts/"), wasmUrl: vendorURL("pdfjs/wasm/"),
  }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onStep?.(`${n} / ${doc.numPages}쪽`);
    const p = await doc.getPage(n);
    const lines = pdfLines((await p.getTextContent()).items);
    const big = Math.max(0, ...lines.map((l) => l.size));
    pages.push({ n, title: lines.find((l) => l.size >= big * 0.95)?.text.trim() || "", lines,
      scan: lines.reduce((a, l) => a + l.text.length, 0) < 15, figure: await hasBigImage(pdfjs, p) });
    p.cleanup();
  }
  return { pages, doc };
}

// 글자가 없는(스캔한) 쪽을 그림으로 바꾼다. 사진 글자 인식에 쓴다.
async function pdfPageImage(doc, n) {
  const p = await doc.getPage(n);
  const base = p.getViewport({ scale: 1 });
  const viewport = p.getViewport({ scale: Math.min(3, 2000 / base.width) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
  await p.render({ canvas, viewport }).promise;
  return canvas;
}

// ------------------------------------------------------------------
// 4. PPTX (zip 안의 슬라이드 XML)
// ------------------------------------------------------------------
function loadScript(src) {
  return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("load " + src)); document.head.appendChild(s); });
}
const byTag = (node, name) => Array.from(node.getElementsByTagNameNS("*", name));

function pptxParagraph(p) {
  let texts = [""];
  for (const n of p.childNodes) {
    if (n.localName === "r" || n.localName === "fld") texts[texts.length - 1] += byTag(n, "t").map((t) => t.textContent).join("");
    else if (n.localName === "br") texts.push("");
  }
  const pr = Array.from(p.childNodes).find((n) => n.localName === "pPr");
  const lvl = Number(pr?.getAttribute("lvl") || 0), marL = Number(pr?.getAttribute("marL") || 0);
  return texts.flatMap((t) => t.split(/[\v\n]|_x000B_/)).map((t) => {
    const open = t.replace(/\t/g, "    ");
    const lead = open.length - open.trimStart().length;
    return { x: lead + (marL ? marL / 90000 : lvl * 4), unit: 1, text: open.trim() };
  });
}

// 오피스 문서(zip)를 열어, 안의 XML과 그림을 꺼내는 함수들을 돌려준다.
async function openOffice(file) {
  if (!window.JSZip) await loadScript("vendor/jszip/jszip.min.js");
  const zip = await JSZip.loadAsync(file);
  const xml = async (path) => { const f = zip.file(path); return f ? new DOMParser().parseFromString(await f.async("string"), "application/xml") : null; };
  const rels = async (path) => {
    const d = await xml(path.replace(/([^/]+)$/, "_rels/$1.rels"));
    const dir = path.split("/").slice(0, -1);
    return new Map((d ? byTag(d, "Relationship") : []).filter((r) => r.getAttribute("TargetMode") !== "External").map((r) => {
      const t = r.getAttribute("Target");
      if (t.startsWith("/")) return [r.getAttribute("Id"), t.slice(1)];
      const parts = dir.slice();
      for (const s of t.split("/")) { if (s === "..") parts.pop(); else if (s !== ".") parts.push(s); }
      return [r.getAttribute("Id"), parts.join("/")];
    }));
  };
  // 문서에 붙여 넣은 그림 (코드 캡처일 수 있다)
  const picture = async (path) => {
    if (!path || !/\.(png|jpe?g|bmp|webp)$/i.test(path)) return null;
    const blob = await zip.file(path)?.async("blob");
    return blob && blob.size > 6000 ? blob : null;
  };
  return { xml, rels, picture };
}

async function readPptx(file, onStep) {
  const { xml, rels, picture } = await openOffice(file);
  const pres = await xml("ppt/presentation.xml");
  if (!pres) throw new Error("not-pptx");
  const presRels = await rels("ppt/presentation.xml");
  const order = byTag(pres, "sldId").map((s) => presRels.get(s.getAttribute("r:id"))).filter(Boolean);
  const pages = [];
  for (let i = 0; i < order.length; i++) {
    onStep?.(`${i + 1} / ${order.length}장`);
    const d = await xml(order[i]);
    if (!d) continue;
    const once = (n) => !n.closest("Fallback"); // 수식이 든 글상자는 옛 형식으로 한 번 더 적혀 있다
    const lines = [];
    let title = "", block = 0;
    for (const body of byTag(d, "txBody").filter(once)) {
      const ps = byTag(body, "p").flatMap(pptxParagraph);
      const holder = body.parentNode, ph = holder.localName === "sp" ? byTag(holder, "ph")[0] : null;
      if (!title && /title/i.test(ph?.getAttribute("type") || "")) title = ps.map((l) => l.text).join(" ").trim();
      ps.forEach((l) => lines.push({ ...l, block }));
      block++;
    }
    const rel = await rels(order[i]);
    const images = (await Promise.all(byTag(d, "blip").filter(once).map((b) => picture(rel.get(b.getAttribute("r:embed")))))).filter(Boolean);
    pages.push({ n: i + 1, title: title || lines.find((l) => l.text)?.text || "", lines, images });
  }
  return { pages };
}

// 워드(.docx)와 한글(.hwpx) 문서. 쪽 번호는 파일에 없으므로 제목마다 나눈다.
// 두 형식 모두 문단(p) > 조각(r, run) > 글자(t) 모양이다. indent: 들여쓰기 한 칸(글자)의 크기
const readDocx = async ({ xml, rels, picture }) => {
  const styles = await xml("word/styles.xml"), rel = await rels("word/document.xml");
  // 제목 모양의 이름은 언어마다 달라도 styles.xml에는 heading 1처럼 영어로 적혀 있다
  const heads = new Set((styles ? byTag(styles, "style") : []).filter((s) => /^(heading|title)/i.test(byTag(s, "name")[0]?.getAttribute("w:val") || "")).map((s) => s.getAttribute("w:styleId")));
  return readParagraphs([await xml("word/document.xml")], {
    isHead: (p) => heads.has(byTag(p, "pStyle")[0]?.getAttribute("w:val")),
    indent: (p) => {
      const ind = byTag(Array.from(p.childNodes).find((n) => n.localName === "pPr") || p, "ind")[0];
      const val = (name) => Number(ind?.getAttribute("w:" + name)) || 0;
      return ((val("left") || val("start")) + val("firstLine") - val("hanging")) / 200; // 탭 한 번이 800
    },
    pictures: (p) => byTag(p, "blip").map((b) => [b, picture(rel.get(b.getAttribute("r:embed")))]),
  });
};
const readHwpx = async ({ xml, picture }) => {
  const header = await xml("Contents/header.xml"), list = await xml("Contents/content.hpf"), sections = [];
  for (let i = 0, d; (d = await xml(`Contents/section${i}.xml`)); i++) sections.push(d);
  const all = (d, name) => (d ? byTag(d, name) : []);
  const heads = new Set(all(header, "style").filter((s) => /^(개요|제목|outline|heading|title)/i.test(s.getAttribute("name") || "")).map((s) => s.getAttribute("id")));
  const paras = new Map(all(header, "paraPr").map((p) => [p.getAttribute("id"), p]));
  const files = new Map(all(list, "item").map((x) => [x.getAttribute("id"), x.getAttribute("href")]));
  return readParagraphs(sections, {
    isHead: (p) => heads.has(p.getAttribute("styleIDRef")),
    indent: (p) => {
      const para = paras.get(p.getAttribute("paraPrIDRef")), val = (name) => Number(para && byTag(para, name)[0]?.getAttribute("value")) || 0;
      return (val("left") + val("intent")) / 1000; // 탭 한 번이 4000
    },
    pictures: (p) => byTag(p, "img").map((b) => [b, picture(files.get(b.getAttribute("binaryItemIDRef")))]),
  });
};
async function readParagraphs(docs, { isHead, indent, pictures }) {
  if (!docs[0]) throw new Error("not-document");
  const textOf = (n) => (n.nodeType === 3 ? n.data : /^(tab|lineBreak|br|cr|nbSpace|fwSpace)$/.test(n.localName)
    ? { tab: "    ", nbSpace: " ", fwSpace: " " }[n.localName] || "\n" : Array.from(n.childNodes, textOf).join(""));
  const pages = [{ n: 1, title: "", lines: [], images: [] }];
  const ns = byTag(docs[0], "p")[0]?.namespaceURI;
  let block = 0, cell = null;
  for (const d of docs) for (const p of byTag(d, "p")) {
    if (p.closest("Fallback") || p.namespaceURI !== ns) continue; // 글상자는 같은 글이 두 번 적혀 있다
    const own = (n) => n.parentNode.closest("p") === p, box = p.closest("tc, txbxContent, drawText");
    if (box !== cell) { cell = box; block++; }
    const text = byTag(p, "*").filter((r) => /^(r|run)$/.test(r.localName) && own(r))
      .flatMap((r) => Array.from(r.childNodes)).filter((n) => /^(t|tab|br|cr)$/.test(n.localName)).map(textOf).join("").replace(/\u00a0/g, " ");
    if (text.trim() && isHead(p)) pages.push({ n: pages.length + 1, title: text.trim(), lines: [], images: [] });
    const page = pages[pages.length - 1], left = Math.max(0, indent(p));
    for (const t of text.split("\n")) page.lines.push({ x: t.length - t.trimStart().length + left, unit: 1, text: t.trim(), block });
    for (const [at, image] of pictures(p)) if (own(at) && await image) page.images.push(await image);
  }
  pages[0].title = pages[0].lines.find((l) => l.text)?.text || "";
  return { pages: pages.filter((p) => p.lines.some((l) => l.text) || p.images.length) };
}

// ------------------------------------------------------------------
// 5. 실습 파일 (.ipynb, .py)
// ------------------------------------------------------------------
// 코랩에서만 되는 줄(설치, 드라이브 연결)은 빼고, 코랩 폴더 경로는 파일 이름만 남긴다.
const COLAB_LINE = /^\s*(?:!|%{1,2}[a-z]+(?:[ \t]|$)|get_ipython\(|from google\.colab\b|import google\.colab\b|drive\.(?:mount|flush_and_unmount)\(|(?:\w+\s*=\s*)?files\.(?:upload|download)\()/;
const colabCode = (src) => src.replace(/\r\n?/g, "\n").split("\n").filter((l) => !COLAB_LINE.test(l)).join("\n")
  .replace(/(["'])\/content\/(?:[^"'\n/]*\/)*/g, "$1").trimEnd();

async function readNotebook(file) {
  const nb = JSON.parse(await file.text());
  const pages = [], snippets = [];
  let topic = ""; // 코드 칸 바로 위의 제목. 그 코드의 이름으로 쓴다.
  (nb.cells || []).forEach((c, i) => {
    const src = Array.isArray(c.source) ? c.source.join("") : String(c.source || "");
    if (c.cell_type === "code") {
      const code = colabCode(src);
      if (code.trim() && !/^\s*%%(?!time)/.test(src)) snippets.push({ page: i + 1, code: code + "\n", topic });
    } else {
      const heads = src.match(/^#+\s*.+$/gm);
      if (heads) topic = heads[heads.length - 1].replace(/<[^>]+>|[#*`]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim();
      pages.push({ n: i + 1, title: (src.match(/^#+\s*(.+)$/m) || [])[1] || "", lines: src.split("\n").map((text) => ({ x: 0, unit: 1, text, block: 0 })) });
    }
  });
  return { pages, snippets };
}

// ------------------------------------------------------------------
// 6. 몇 주차 자료인가?
// ------------------------------------------------------------------
function guessWeek(name, pages, loose) {
  const base = name.normalize("NFC").replace(/\.[^.]+$/, "");
  const strict = [/(\d{1,2})\s*(?:주차|주|강|차시|장)/, /(?:week|wk|w|lec(?:ture)?|ch(?:ap(?:ter)?)?)[\s._-]*(\d{1,2})(?!\d)/i];
  const first = pages.slice(0, 2).map((p) => [p.title, ...p.lines.map((l) => l.text)].join(" ")).join(" ").slice(0, 600);
  const tries = [...strict.map((re) => base.match(re)), first.match(/(\d{1,2})\s*주차/), first.match(/week\s*(\d{1,2})/i)];
  if (loose) tries.push(base.match(/^(\d{1,2})(?!\d)/), base.match(/[\s._-](\d{1,2})$/));
  const m = tries.find((m) => m && Number(m[1]) >= 1 && Number(m[1]) <= 20);
  return m ? Number(m[1]) : null;
}

// ------------------------------------------------------------------
// 7. 입구
// ------------------------------------------------------------------
class ReadError extends Error {}
// 파일이 아니라 읽는 도구(pdf.js 같은 것)를 못 받아서 생긴 에러인지
const TOOL_MISSING = "인터넷이 불안정해서 자료 읽는 도구를 받지 못했어요. 파일은 괜찮아요. 연결을 확인하고 다시 넣어 주세요.";
const toolMissing = (e) => e.tool || /^load |dynamically imported|importing a module|fake worker|failed to fetch|load failed|networkerror/i.test(String(e?.message ?? e));
const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "bmp", "gif", "heic", "heif"];
const PICTURE_LIMIT = 30; // 그림 하나에 1~5초가 걸려서, 한 파일에서 이만큼만 읽는다

// 그림들을 차례로 읽어 글자는 그 쪽에 더하고, 찾은 코드는 비교할 수 있게 원본 그림과 함께 돌려준다.
async function readPictures(jobs, snippets, onStep) {
  const seen = new Set(snippets.map((s) => s.code.replace(/\s+/g, "")));
  let n = 0, missing = false;
  for (const { page, image } of jobs.slice(0, PICTURE_LIMIT)) {
    n++;
    onStep?.(`사진 속 글자 읽는 중 ${n} / ${Math.min(jobs.length, PICTURE_LIMIT)}${ocrReady ? "" : " (처음 한 번은 읽는 도구를 받느라 조금 걸려요)"}`);
    try {
      const src = await image(), lines = await ocrLines(src);
      const start = 1000 * (n + 1);
      page.lines.push(...lines.map((l) => ({ ...l, block: start + l.block })));
      const found = findSnippets([{ n: page.n, lines }]).filter((s) => !seen.has(s.code.replace(/\s+/g, "")));
      if (!found.length) continue;
      const blob = src instanceof Blob ? src : await new Promise((ok) => src.toBlob(ok, "image/jpeg", 0.8));
      const url = URL.createObjectURL(blob);
      for (const s of found) { seen.add(s.code.replace(/\s+/g, "")); snippets.push({ ...s, photo: url, open: true }); }
    } catch (e) {
      console.warn("그림 읽기 실패", e);
      if (e.tool) { missing = true; break; }
    }
  }
  snippets.sort((a, b) => a.page - b.page);
  return { snippets, missing, skipped: Math.max(0, jobs.length - PICTURE_LIMIT) };
}
async function readMaterial(file, onStep) {
  const ext = (file.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || "";
  const base = { name: file.name.normalize("NFC"), kind: ext, file };
  try {
    if (ext === "pdf") {
      const { pages, doc } = await readPdf(file, onStep);
      const snippets = findSnippets(pages);
      const todo = pages.filter((p) => p.scan || (p.figure && !snippets.some((s) => s.page === p.n)));
      const jobs = todo.map((page) => ({ page, image: () => pdfPageImage(doc, page.n) }));
      return { ...base, doc, pages, ...(await readPictures(jobs, snippets, onStep)) };
    }
    if (["pptx", "docx", "hwpx"].includes(ext)) {
      const { pages } = await (ext === "pptx" ? readPptx(file, onStep) : (ext === "docx" ? readDocx : readHwpx)(await openOffice(file)));
      const jobs = pages.flatMap((page) => page.images.map((blob) => ({ page, image: async () => blob })));
      return { ...base, pages, ...(await readPictures(jobs, findSnippets(pages), onStep)) };
    }
    if (IMAGE_EXT.includes(ext) || file.type.startsWith("image/")) {
      try { (await createImageBitmap(file)).close(); }
      catch { throw new ReadError("이 사진 형식은 여기서 열 수 없어요. 화면을 <b>캡처</b>하거나 JPG로 바꿔서 넣어 주세요."); }
      const page = { n: 1, title: "", lines: [] };
      const r = await readPictures([{ page, image: async () => file }], [], onStep);
      if (r.missing) throw new ReadError(TOOL_MISSING);
      page.title = page.lines.find((l) => lineKind(l.text) === "text")?.text || "";
      return { ...base, kind: "photo", pages: [page], ...r };
    }
    if (ext === "ipynb") return { ...base, ...(await readNotebook(file)) };
    if (ext === "py") return { ...base, pages: [], snippets: [{ page: 1, code: colabCode(await file.text()) + "\n" }] };
  } catch (e) {
    if (e instanceof ReadError) throw e;
    if (toolMissing(e)) { pdfjsReady = null; pdfjsAgain = "?again=" + Date.now(); throw new ReadError(TOOL_MISSING); }
    if (e.name === "PasswordException") throw new ReadError("비밀번호가 걸린 PDF예요. 비밀번호를 풀어서 다시 저장한 뒤 넣어 주세요.");
    console.warn(e);
    throw new ReadError("파일을 읽지 못했어요. 파일이 깨졌거나 형식이 다를 수 있어요.");
  }
  if (ext === "ppt") throw new ReadError("옛날 PPT(.ppt)는 읽을 수 없어요. 파워포인트에서 <b>다른 이름으로 저장 → PDF</b>로 바꿔서 넣어 주세요.");
  if (ext === "hwp" || ext === "doc") throw new ReadError("이 문서는 <b>PDF로 저장</b>해서 넣어 주세요. (.hwpx, .docx로 저장한 것은 바로 읽을 수 있어요)");
  throw new ReadError("PDF, PPTX, 워드(.docx), 한글(.hwpx), 사진, 실습 파일(.ipynb, .py)만 읽을 수 있어요.");
}

// ------------------------------------------------------------------
// 8. 사진·캡처·스캔본의 글자 읽기 (Tesseract, 역시 브라우저 안에서만)
// ------------------------------------------------------------------
// 영어 모델은 코드를, 한국어 모델은 따옴표 속 한글과 설명 글을 잘 읽는다. 둘로 읽어서 합친다.
let ocrReady = null;
function loadOcr() {
  return (ocrReady ||= (async () => {
    if (!window.Tesseract) await loadScript("vendor/tesseract/tesseract.min.js");
    const made = [];
    const make = async (lang) => {
      // 모델을 못 받으면 createWorker는 끝나지도 실패하지도 않는다. errorHandler로만 알 수 있다.
      let fail;
      const failed = new Promise((_, no) => { fail = no; });
      failed.catch(() => {});
      const w = await Promise.race([failed, Tesseract.createWorker(lang, 1, {
        workerPath: vendorURL("tesseract/worker.min.js"), workerBlobURL: false, corePath: vendorURL("tesseract/core"), langPath: vendorURL("tesseract/lang"),
        errorHandler: (e) => { console.warn("글자 읽는 도구", e); fail(e); },
      })]);
      made.push(w);
      await w.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" });
      return w;
    };
    const [eng, kor] = await Promise.all([make("eng"), make("kor")]).catch((e) => { made.forEach((w) => w.terminate()); throw e; });
    return { eng, kor };
  })().catch((e) => { ocrReady = null; throw Object.assign(new Error("ocr"), { tool: true, cause: e }); }));
}

// 글자가 잘 읽히게 다듬는다: 알맞은 크기, 흰 바탕에 검은 글자, 그림자 지우기.
async function prepareImage(source, zoom = 1) {
  const bmp = source instanceof HTMLCanvasElement ? source : await createImageBitmap(source);
  const scale = Math.min((1500 / Math.max(bmp.width, bmp.height * 0.8)) * zoom, 4000 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const img = ctx.getImageData(0, 0, cv.width, cv.height), d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 400) sum += d[i] + d[i + 1] + d[i + 2];
  const dark = sum / (d.length / 400) / 3 < 115; // 어두운 편집기 화면
  // 색깔 있는 글자도 진하게 보이도록, 밝은 바탕은 가장 어두운 색을, 어두운 바탕은 가장 밝은 색을 쓴다.
  for (let i = 0; i < d.length; i += 4) {
    const v = dark ? 255 - Math.max(d[i], d[i + 1], d[i + 2]) : Math.min(d[i], d[i + 1], d[i + 2]);
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  // 바탕 밝기(크게 뭉갠 그림)로 나눠 그림자를 지운다
  const sm = document.createElement("canvas");
  sm.width = Math.max(1, cv.width >> 5); sm.height = Math.max(1, cv.height >> 5);
  const sx = sm.getContext("2d"); sx.imageSmoothingQuality = "high"; sx.drawImage(cv, 0, 0, sm.width, sm.height);
  const bg = document.createElement("canvas"); bg.width = cv.width; bg.height = cv.height;
  const bx = bg.getContext("2d", { willReadFrequently: true }); bx.imageSmoothingQuality = "high"; bx.drawImage(sm, 0, 0, cv.width, cv.height);
  const b = bx.getImageData(0, 0, cv.width, cv.height).data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.min(255, (d[i] / Math.max(40, b[i])) * 245);
  ctx.putImageData(img, 0, 0);
  return straighten(cv);
}

// 비스듬히 찍은 사진이 몇 도 기울었는지 찾는다. 글줄이 수평일 때 가로줄마다의 검은 점 수가 가장 들쭉날쭉하다.
function skewAngle(cv) {
  const w = Math.min(700, cv.width), h = Math.round(cv.height * w / cv.width);
  const small = document.createElement("canvas"); small.width = w; small.height = h;
  const ctx = small.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high"; ctx.drawImage(cv, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, xs = [], ys = [];
  const at = (x, y) => d[(y * w + x) * 4];
  // 글자 획만 센다: 위나 아래보다 뚜렷이 어두운 점 (작게 줄이면 획이 흐려지므로 둘레와 견준다)
  // 한 줄로 길게 이어진 점은 글자가 아니라 표나 사진의 테두리라서 뺀다
  for (let y = 4; y < h - 4; y++) for (let x = 4, from = 4; x < w - 3; x++) {
    if (x < w - 4 && at(x, y) < Math.max(at(x, y - 4), at(x, y + 4)) - 45 && at(x, y) < 205) continue;
    if (x - from < w / 25) for (let k = from; k < x; k++) { xs.push(k - w / 2); ys.push(y); }
    from = x + 1;
  }
  if (xs.length < 200) return 0;
  const step = Math.ceil(xs.length / 12000), rows = new Float64Array(h + w);
  const score = (deg) => {
    rows.fill(0);
    const t = Math.tan(deg * Math.PI / 180);
    for (let i = 0; i < xs.length; i += step) rows[Math.round(ys[i] - xs[i] * t + w / 4)]++;
    let sum = 0;
    for (let i = 1; i < rows.length; i++) sum += (rows[i] - rows[i - 1]) ** 2;
    return sum;
  };
  let best = 0, top = score(0) * 1.05; // 거의 같으면 건드리지 않는다
  for (let a = -10; a <= 10; a += 0.5) { const v = score(a); if (v > top) { top = v; best = a; } }
  if (best) for (let a = best - 0.4; a <= best + 0.41; a += 0.1) { const v = score(a); if (v > top) { top = v; best = a; } }
  return Math.abs(best) < 0.25 ? 0 : best;
}
function straighten(cv) {
  const deg = skewAngle(cv);
  if (!deg) return cv;
  const out = document.createElement("canvas"); out.width = cv.width; out.height = cv.height;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = "high";
  ctx.translate(out.width / 2, out.height / 2); ctx.rotate(-deg * Math.PI / 180);
  ctx.drawImage(cv, -cv.width / 2, -cv.height / 2);
  return out;
}

// 코드에서 자주 잘못 읽히는 글자를 되돌린다.
function fixOcrLine(t) {
  let s = cleanText(t).replace(/[|¦]\s*$/, "").replace(/[©®]/g, "0").replace(/=\s*[OoQ@¢]$/, "= 0").replace(/[´`]/g, "'").replace(/''/g, '"').replace(/—|–/g, "-");
  s = s.replace(/\b(print|input|range|len|int|str|float|open|append)\s+\(/g, "$1(");
  s = s.replace(/^(\s*(?:if|elif|else|for|while|def|class|try|except|finally|with)\b.*[^:;,\s])\s*[;.]\s*$/, "$1:");
  s = s.replace(/\b(?:prlnt|pr1nt|Print|brint)(?=\()/g, "print").replace(/\)\s+:$/, "):").replace(/\bln\s+range\b/g, "in range").replace(/\be1se\b/g, "else").replace(/\be1if\b|\belit\b/g, "elif");
  return s;
}

function ocrRows(data) {
  const rows = [];
  (data.blocks || []).forEach((b, bi) => b.paragraphs.forEach((p) => p.lines.forEach((l) => {
    const words = l.words.filter((w) => w.text.trim()), text = l.text.replace(/\n/g, "").trim();
    if (!words.length || !text) return;
    const len = words.reduce((a, x) => a + [...x.text].reduce((n, c) => n + (HANGUL.test(c) ? 1.7 : 1), 0), 0);
    const spans = words.map((w) => ({ t: w.text, x0: w.bbox.x0, x1: w.bbox.x1 }));
    const syms = words.flatMap((w, wi) => (w.symbols || []).map((c) => ({ t: c.text, x0: c.bbox.x0, x1: c.bbox.x1, word: wi })));
    rows.push({ syms, spans, x: words[0].bbox.x0, bodyX: words[1]?.bbox.x0, y0: l.bbox.y0, y1: l.bbox.y1, text, block: bi,
      unit: words.reduce((a, x) => a + x.bbox.x1 - x.bbox.x0, 0) / len });
  })));
  return rows;
}
// 코드 옆에 멀찍이 떨어져 있는 설명이나 실행 결과가 한 줄로 읽히면, 넓은 틈(wide)에서 잘라 따로 둔다.
function splitRow(row, wide) {
  if (row.spans.length > 1 && /^[.,·|'`]$/.test(row.spans[0].t)) { // 줄 앞의 얼룩
    const spans = row.spans.slice(1);
    row = { ...row, spans, text: spans.map((w) => w.t).join(" "), syms: row.syms.filter((c) => c.x0 >= spans[0].x0), x: spans[0].x0, bodyX: spans[1]?.x0 };
  }
  const at = row.spans.findIndex((w, i) => i && w.x0 - row.spans[i - 1].x1 > wide);
  if (at < 0) return [row];
  const text = (ws) => ws.map((w) => w.t).join(" "), left = row.spans.slice(0, at), right = row.spans.slice(at);
  const bone = skeleton(text(left));
  if (lineKind(text(left)) !== "code" || bracketDepth(bone) || /["']/.test(bone.replace(/""/g, "")) || right[0].t.startsWith("#")) return [row];
  const edge = (left[at - 1].x1 + right[0].x0) / 2, part = (ws, on) => ({ ...row, spans: ws, text: text(ws), syms: row.syms.filter((c) => on(c.x0)), x: ws[0].x0, bodyX: ws[1]?.x0 });
  return [part(left, (x) => x < edge), { ...part(right, (x) => x >= edge), block: row.block + 500 }];
}
const QUOTED = /"[^"]*"|'[^']*'/g;
const isKorean = (t) => /[가-힣]/.test(t) && !/[ㄱ-ㅎㅏ-ㅣ『「]/.test(t);
const PY_WORDS = /^(?:False|None|True|and|as|assert|async|await|break|case|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|match|nonlocal|not|or|pass|raise|return|try|while|with|yield)$/;

// 따옴표 한 쌍: 한글은 한국어로 읽은 쪽에서, 그 뒤의 기호와 빈칸(": ", "(km)", "\n")은 영어로 읽은 쪽에서 가져온다.
function mergeQuoted(e, k) {
  const q = e[0], unit = e.match(/^.(cm|km|kg|ml|mm|BMI|GB|MB) /);
  const inner = unit ? k.slice(1, -1).replace(/^\S+ /, unit[1] + " ") : k.slice(1, -1), end = inner.search(/[^가-힣]*$/), body = inner.slice(0, end), tail = inner.slice(end), mine = e.slice(1, -1);
  if (!body || !isKorean(body) || /^(?:\\[nt]|%|[-*=]{3,}|[A-FOXafnorwxy])$/.test(mine)) return e;
  const num = inner.match(/^\d+/)?.[0];
  if (!(num && mine.startsWith(num)) && inner.match(/[가-힣]/g).length < (inner.match(/[가-힣A-Za-z0-9]/g).length) * 0.3) return e; // 영어 글을 한글로 잘못 읽은 것
  const first = tail.trim()[0];
  let at = first ? mine.length : -1;
  for (let left = tail.split(first).length - 1; left > 0 && at > 0; left--) at = mine.lastIndexOf(first, at - 1); // 같은 기호가 여럿이면 순서를 맞춘다
  if (at >= 0) return q + body + (/\s/.test(tail[0]) && /\s/.test(mine[at - 1] || "") ? " " : "") + mine.slice(at).replace(/([!.]) $/, "$1").replace(/\\\|$/, "\\n") + q;
  const own = mine.match(/(?:\\n|[:!?,.]\s?)$/);
  if (own) return q + body + own[0] + q;
  return isKorean(inner) ? q + (/\s$/.test(mine) ? inner : inner.trimEnd()) + q : e;
}

// 영어로 읽은 줄에, 한국어로 읽은 줄의 한글 부분을 끼워 넣는다.
function mergeOcrText(eng, kor, es, ks) {
  if (!kor) return eng;
  const k = cleanText(kor);
  const ek = eng.indexOf("#"), kk = k.indexOf("#");
  if (ek >= 0 && kk >= 0 && isKorean(k.slice(kk))) return mergeOcrText(eng.slice(0, ek), k.slice(0, kk), es, ks) + k.slice(kk);
  const parts = k.match(QUOTED) || [], mine = eng.match(QUOTED) || [];
  if (mine.length && mine.length === parts.length && !((eng.match(/"/g) || []).length % 2)) {
    let i = 0;
    return eng.replace(QUOTED, (q, at) => {
      const o = parts[i++];
      return /open\([^)]*$/.test(eng.slice(0, at)) && /^.[rwab+]{1,3}.$/.test(q) ? q : mergeQuoted(q, o); // 파일 여는 방식 "w"를 "바"로 읽는다
    });
  }
  // 영어 쪽이 따옴표를 놓쳤고, 한국어 쪽은 따옴표와 기호만으로 끝나면 그 뒤를 통째로 한국어 쪽으로 쓴다
  if (parts.length && parts.every(isKorean)) {
    const from = k.indexOf(parts[0]), rest = k.slice(from), opener = k.slice(0, from).trim().slice(-1);
    const quote = eng.search(/["']/);
    const cut = /[[({]/.test(opener) && eng[quote - 1] !== opener ? eng.indexOf(opener) + 1
      : quote < 0 && opener === "=" && / = /.test(eng) ? eng.indexOf(" = ") + 3 : quote;
    if (cut > 0 && /^[\s,:)\]}]*$/.test(rest.replace(QUOTED, ""))) return eng.slice(0, cut) + rest.replace(/"\s+,/g, '",').replace(/"\s+(?=[)\]}])/g, '"');
  }
  // 따옴표 개수가 다르면, 사진에서 같은 자리에 있는 글자끼리 맞춘다
  if (mine.length && !((eng.match(/"/g) || []).length % 2)) {
    const marks = (es || []).filter((c) => c.t === '"');
    if (marks.length === mine.length * 2 && marks.length === (eng.match(/"/g) || []).length) {
      let i = 0;
      return eng.replace(QUOTED, (q) => {
        const from = marks[i].x1, to = marks[i + 1].x0; i += 2;
        const inside = (ks || []).filter((c) => (c.x0 + c.x1) / 2 > from && (c.x0 + c.x1) / 2 < to);
        const t = inside.map((c, n) => (n && c.word !== inside[n - 1].word && c.x0 - inside[n - 1].x1 > (c.x1 - c.x0) * 0.4 ? " " : "") + c.t).join("").replace(/^["'\s]+|["'\s]+$/g, "");
        return isKorean(t) && (t.match(/[가-힣]/g).length >= t.length / 3) ? mergeQuoted(q, `"${t}"`) : q;
      });
    }
  }
  // 설명 글: 한글이 절반 넘으면 한국어로 읽은 쪽을 쓴다
  if (lineKind(eng) !== "code" && (k.match(/[가-힣]/g) || []).length >= k.replace(/\s/g, "").length / 2) return k;
  return eng;
}

// 따옴표와 설명(#) 바깥, 곧 진짜 코드 부분만 고친다.
function fixOcrCode(line, kor = "") {
  const cell = line.match(CELL);
  if (cell) return cell[0] + fixOcrCode(line.slice(cell[0].length), kor);
  let first = true;
  line = line.replace(/("[^"]*"|'[^']*'|#.*$)|(\S) {2,}(?=\S)/g, (m, kept, c) => kept || c + " "); // 코드 속 넓은 빈칸은 하나로
  if (/^\s*def \w+\s?\([^()]*\)$/.test(line)) line += ":"; // 작은 콜론을 놓치고 읽는다
  line = line.replace(/([)\]:"])\s{3,}[^\s#]$/, "$1"); // 사진 가장자리 그림자
  line = line.replace(/\s+([!?.])\s?"/g, '$1"').replace(/(\w)\. (txt|csv|py|json)\b/g, "$1.$2").replace(/("[^"%]*")(\)?) % (?=[a-z\d(])/g, "$1$2 * ").replace(/^(\s*for )1(?= in )/, "$1i");
  if (/^\s*\w+ = \[/.test(line)) line = line.replace(/([가-힣]) "(?=[,\]])/g, '$1"');
  line = line.replace(/("[^"']*[가-힣!?.])'"/g, '$1"');
  if (/\{.*\}/.test(line)) line = line.replace(/("[^"{}]*")[;.] (?=[\d"[])/g, "$1: ");
  line = line.replace(/^(\s*[A-Za-z_]\w*)\)$/, "$1()").replace(/\(""(?=[^",)\s])/, '("');
  const count = (c) => line.split(c).length - 1;
  if (count("(") > count(")")) line = line.replace(/(\w)\(\[(?=\w+\]?$)/, "$1[");
  if (count("[") > count("]")) line = line.replace(/11\)/, "1])").replace(/(\d)1(?=, \[)/, "$1]");
  if (count("[") === count("]") + 1 && /^\s*\w+ = \[.*["\d]$/.test(line)) line += "]";
  return line.replace(/("[^"]*"|'[^']*'|#.*$)|[^"'#]+/g, (part, kept) => {
    if (kept) { first = false; return part; }
    let s = part;
    if (first) {
      s = s.replace(/^(\s*)(if|while|elif)([a-z])(?=\s*[%<>=!])/, "$1$2 $3").replace(/^(\s*[A-Za-z_]\w*) - (?=[[{(]|$)/, "$1 = ");
      // 조건에 = 하나만 보이면, 한국어로 읽은 쪽의 기호로 확인한다
      const op = /^\s*(?:if|elif|while)\b[^=<>!]*\s=\s/.test(s) && kor.match(/[<>=!]=/);
      if (op) s = s.replace(/\s=\s/, ` ${op[0]} `);
    }
    s = s.replace(/([A-Za-z]) _(?=[a-z])/g, "$1_").replace(/\b([a-z])s (?=\d)/g, (m, a) => (PY_WORDS.test(a + "s") ? m : a + " % ")).replace(/%\s*s(?=\d)/g, "% ").replace(/(\w)\s?%\s?(?=\w)/g, "$1 % ");
    // coinl00 → coin100, coinlO → coin10
    s = s.replace(/\b([A-Za-z_]{2,}?)[lI](?=[\dOo]{1,3}\b)([\dOo]+)/g, (m, a, n) => (/\d|O/.test(n) ? a + "1" + n.replace(/[Oo]/g, "0") : m));
    // 숫자 바로 뒤의 l: 한국어 쪽이 읽은 숫자로 확인한다
    s = s.replace(/\b(\d+)[lI](?=(\s*[,):\]]))/g, (m, n, next) => (kor.includes(n + "1" + next.trim()) ? n + "1" : n));
    s = s.replace(/\[[lI]\]/g, "[1]").replace(/^(\s*)(?:xX|Xx)(?= =)/, "$1x").replace(/\[[oO]\]/g, "[0]").replace(/-\+/g, "+")
      .replace(/\b(\w+) x (?=(\w+))/g, (m, a, b) => (PY_WORDS.test(a) || PY_WORDS.test(b) ? m : a + " * "));
    s = s.replace(/(\w)\s?(==|!=|>=|<=|\+=|-=|\+)\s?(?=[\w"'([-])/g, "$1 $2 ").replace(/^(\s*[A-Za-z_][\w.]*) ?= ?(?=\w)/, "$1 = ");
    s = s.replace(/\bdef[\s_]+init[\s_]*\(/, "def __init__(").replace(/\b([A-Za-z_]\w*) ([([])/g, (m, n, open) => (PY_WORDS.test(n) ? m : n + open));
    // 밑줄은 자주 사라진다. 이름 두 개가 나란히 오는 파이썬 코드는 없으므로 밑줄로 잇는다
    if (/[=(:),]/.test(s) || /^\s*global /.test(s)) s = s.replace(/((?:^|\b(?:global|if|elif|while|and|or|not|return)|[=(,])\s*)is ([a-z]\w*)/g, "$1is_$2").replace(/\bdef is (?=[a-z])/, "def is_");
    s = s.replace(/\b([a-z]\w*) (pass|class|break|continue|global|import|del)(?=\()/g, "$1_$2"); // 괄호가 바로 붙는 예약어는 없다
    if (/[=(),:]/.test(s)) s = s.replace(/\b([a-z]\w*) (?=([a-z]\w*))/g, (m, a, b) => (PY_WORDS.test(a) || PY_WORDS.test(b) ? m : `${a}_`));
    return s;
  });
}

// 여러 줄을 함께 보고 고친다: 앞에서 만든 이름과 어긋나게 읽힌 이름
function fixOcrNames(rows) {
  // def나 class 바로 아래의 한글 줄은 설명 문자열이다 (사진에서는 세 겹 따옴표를 잘 못 읽는다)
  rows = rows.map((l, i) => {
    const up = rows[i - 1]?.text, t = l.text.trim();
    if (!up || !/^(def|class)\b.*:$/.test(up.trim()) || l.x < rows[i - 1].x + l.unit * 2 || !HANGUL.test(t) || /[(=#]/.test(t)) return l;
    const words = (t.match(/^["'\s]*([^"']*[가-힣][^"']*)/) || [])[1];
    return words ? { ...l, text: `"""${words.trim()}"""` } : l;
  });
  const code = rows.map((l) => l.text).join("\n"), names = new Set(code.match(/\b[a-z]\w*_\w+\b/g) || []);
  const numbered = [...new Set([...code.matchAll(/^\s*([a-z])l = /gm)].map((m) => m[1]))]; // s1을 sl로 읽는다
  return rows.map((l) => {
    const text = l.text.replace(/("[^"]*"|'[^']*'|#.*$)|[^"'#]+/g, (part, kept) => {
      if (kept) return part;
      for (const n of names) part = part.replaceAll(new RegExp(`\\b${n.replace(/_/g, " ")}\\b`, "g"), n);
      for (const c of numbered) part = part.replace(new RegExp(`\\b${c}l\\b`, "g"), c + "1");
      return part;
    });
    return { ...l, text };
  });
}

// 코드 옆에 설명이 나란히 놓인 두 칸 화면이면, 두 칸 사이의 빈 세로띠가 어디인지 찾는다. (unit: 글자 하나의 폭)
function columnCut(cv, unit) {
  const k = Math.min(1, 10 / unit), w = Math.round(cv.width * k), h = Math.round(cv.height * k), u = unit * k;
  const small = document.createElement("canvas"); small.width = w; small.height = h;
  const ctx = small.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high"; ctx.drawImage(cv, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, from = 0; x <= w; x++) { // 길게 이어진 점은 테두리라서 뺀다
    if (x < w && d[(y * w + x) * 4] < 195) continue;
    if (x - from < u * 6) ink.fill(1, y * w + from, y * w + x);
    from = x + 1;
  }
  // 맨 위의 큰 제목은 두 칸 사이를 가로지르니 없는 셈 친다
  const inked = (y) => ink.subarray(y * w, y * w + w).some(Boolean);
  let y0 = 0; while (y0 < h && !inked(y0)) y0++;
  let y1 = y0; while (y1 < h && inked(y1)) y1++;
  if (y1 - y0 > u * 2.4 && y1 - y0 < u * 7) ink.fill(0, 0, y1 * w);
  const col = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) col[x] += ink[y * w + x];
  // x0~x1 사이에 글줄이 몇 개 있는지
  const linesIn = (x0, x1) => {
    let n = 0, run = 0;
    for (let y = 0; y <= h; y++) {
      let c = 0;
      if (y < h) for (let x = x0; x < x1; x++) c += ink[y * w + x];
      if (c > 1) run++; else { if (run >= u * 0.8) n++; run = 0; }
    }
    return n;
  };
  let best = null;
  for (let x = 0, from = 0; x <= w; x++) {
    if (x < w && col[x] <= u * 1.5) continue; // 제목 한 줄쯤은 띠를 가로질러도 된다
    if (from > w * 0.12 && x < w * 0.92 && x - from >= u * 2.2 && (!best || x - from > best.x - best.from) && linesIn(0, from) >= 3 && linesIn(x, w) >= 3) best = { from, x };
    from = x + 1;
  }
  if (!best) return 0;
  // 띠 안에서도 가장 길게 비어 있는 곳의 가운데를 자른다 (글머리표나 홀로 긴 줄을 자르지 않게)
  const low = Math.min(...col.subarray(best.from, best.x));
  let mid = best.x, long = 0;
  for (let x = best.from, from = x; x <= best.x; x++) {
    if (x < best.x && col[x] <= low) continue;
    if (x - from > long) { long = x - from; mid = (x + from) / 2; }
    from = x + 1;
  }
  // 띠를 가로질러 이어지는 줄이 있으면 한 덩어리 코드다. 맨 위 제목만 봐준다.
  const cutX = Math.round(mid), rowsWithInk = [];
  for (let y = 0; y < h; y++) if (ink.subarray(y * w, y * w + w).some(Boolean)) rowsWithInk.push(y);
  // 첫 글줄(제목)이 끝나는 높이. 제목은 큰 글씨일 수 있다.
  let top = rowsWithInk[0];
  while (rowsWithInk.includes(top + 1) && top - rowsWithInk[0] < u * 6) top++;
  for (let y = 0, run = 0; y <= h; y++) {
    let l = cutX, r = cutX;
    // 한 글줄 높이만큼 겹쳐 본다: 글자 획은 줄마다 끊겨 있다
    const has = (x) => { for (let k = 0; k < u * 1.4 && y + k < h; k++) if (ink[(y + k) * w + x]) return true; return false; };
    if (y < h) { while (l > 0 && cutX - l < u * 3 && !has(l)) l--; while (r < w - 1 && r - cutX < u * 3 && !has(r)) r++; }
    run = y < h && r - l < u * 1.6 ? run + 1 : 0;
    if (run > u * 0.8 && y > top) return 0;
  }
  return Math.round(mid / k);
}
function cropColumn(cv, x0, x1) {
  const out = document.createElement("canvas"), pad = 20; out.width = x1 - x0 + pad * 2; out.height = cv.height;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(cv, x0, 0, x1 - x0, cv.height, pad, 0, x1 - x0, cv.height);
  return out;
}

async function ocrLines(source) {
  const { eng, kor } = await loadOcr();
  const read = async (cv) => ocrRows((await eng.recognize(cv, {}, { blocks: true })).data);
  let cv = await prepareImage(source), rows = await read(cv);
  // 글자 폭이 19픽셀쯤일 때 가장 잘 읽는다. 많이 다르면 크기를 맞춰 한 번 더 읽는다.
  const units = rows.map((r) => r.unit).sort((a, b) => a - b), mid = units[units.length >> 1];
  if (mid && (mid < 13 || mid > 30)) { cv = await prepareImage(source, 19 / mid); rows = await read(cv); }
  const lines = async (cv, rows) => {
    const krows = ocrRows((await kor.recognize(cv, {}, { blocks: true })).data);
    const parts = rows.flatMap((l) => splitRow(l, mid * 4)), margin = Math.min(...parts.filter((l) => lineKind(l.text) === "code").map((l) => l.x));
    for (const l of parts) if (l.x > margin + mid * 24 && lineKind(l.text) !== "code") l.block += 500; // 코드보다 훨씬 오른쪽에서 시작하는 설명
    return parts.map((l) => {
      const m = (l.y0 + l.y1) / 2, end = l.spans.at(-1).x1;
      let k = krows.find((r) => r.y0 < m && r.y1 > m);
      if (k && l.spans.length && (k.spans[0].x0 < l.x - mid * 4 || k.spans.at(-1).x1 > end + mid * 4)) { // 한국어로 읽은 줄도 같은 자리만
        const inside = k.spans.filter((w) => w.x1 > l.x - mid && w.x0 < end + mid);
        k = inside.length ? { ...k, spans: inside, text: inside.map((w) => w.t).join(" "), syms: k.syms.filter((c) => c.x1 > l.x - mid && c.x0 < end + mid) } : null;
      }
      // 한국어로 읽었을 때 따옴표 밖에 한글이 많으면 코드가 섞인 설명 문장이다
      const plain = k ? skeleton(k.text).replace(/\s/g, "") : "", korean = (plain.match(/[가-힣]/g) || []).length;
      if (korean >= 5 && korean > plain.length * 0.25) return { ...l, text: k.text };
      return { ...l, text: fixOcrCode(mergeOcrText(fixOcrLine(l.text), k?.text, l.syms, k?.syms), k?.text).trim() };
    });
  };
  const cut = mid ? columnCut(cv, mid) : 0;
  // 자를 자리를 가로질러 읽힌 줄이 있으면 한 덩어리다 (큰 글씨 제목과 맨 윗줄은 봐준다)
  const crosses = (r) => r.unit < mid * 1.5 && r.spans.some((w, i) => (w.x0 < cut - mid && w.x1 > cut + mid) || (i && w.x0 > cut && r.spans[i - 1].x1 < cut && w.x0 - r.spans[i - 1].x1 < mid * 2));
  if (!cut || rows.slice(1).some(crosses)) return fixOcrNames(await lines(cv, rows));
  const left = cropColumn(cv, 0, cut), right = cropColumn(cv, cut, cv.width);
  const a = await lines(left, await read(left)), b = await lines(right, await read(right));
  return fixOcrNames([...a, ...b.map((l) => ({ ...l, block: l.block + 1000 }))]);
}
