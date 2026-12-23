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
    const text = l.text.trim(), tol = l.unit * 1.2, bone = skeleton(text);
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
    if (!text.startsWith("#")) { depth = Math.max(0, bracketDepth(bone)); opens = depth === 0 && /:$/.test(bone); }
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

const cleanText = (s) => SUSPICIOUS.reduce((t, r) => (r.to === "    " ? t : t.replace(r.re, r.to)), s).replace(/[\u200b-\u200d\ufeff\u00ad]/g, "");

function findSnippets(pages) {
  const found = [];
  for (const page of pages) {
    const blocks = new Map();
    for (const l of page.lines) { if (!blocks.has(l.block)) blocks.set(l.block, []); blocks.get(l.block).push({ ...l, text: cleanText(l.text) }); }
    for (let lines of blocks.values()) {
      lines = stripLineNumbers(lines);
      const prompted = lines.some((l) => /^\s*>>>/.test(l.text));
      let cur = [], depth = 0, quote = null;
      const flush = () => {
        while (cur.length && lineKind(cur[cur.length - 1].text) !== "code" && !cur[cur.length - 1].joined) cur.pop();
        if (cur.some((l) => lineKind(l.text) === "code")) found.push({ page: page.n, code: rebuildIndent(cur) });
        cur = []; depth = 0; quote = null;
      };
      for (let l of lines) {
        if (prompted) { // 대화형 실행 화면(>>>)은 입력한 줄만 코드다
          const m = l.text.match(/^(\s*)(>>>|\.\.\.)\s?(.*)$/);
          if (!m) continue;
          l = { ...l, x: l.bodyX ?? l.x + (l.text.length - m[3].trimStart().length) * l.unit, text: m[3] };
        }
        const kind = lineKind(l.text);
        if (depth > 0 || quote) l.joined = true;
        if (kind === "blank") continue;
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
let pdfjsReady = null;
function loadPdfjs() {
  return (pdfjsReady ||= import("./vendor/pdfjs/pdf.min.mjs").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", document.baseURI).href;
    return m;
  }).catch((e) => { pdfjsReady = null; throw e; }));
}
const vendorURL = (p) => new URL("vendor/" + p, document.baseURI).href;

// 글자 조각들을 줄로 묶고, 멀리 떨어진 것은 다른 글상자로 나눈다.
function pdfLines(items) {
  const glyphs = items.filter((it) => it.str && Math.abs(it.transform[1]) < 0.01).map((it) => {
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
    const unit = it.str.length > 1 ? it.width / [...it.str].reduce((a, c) => a + (HANGUL.test(c) ? 1.7 : 1), 0) : size * 0.5;
    const lead = it.str.length - it.str.trimStart().length;
    return { x: it.transform[4] + lead * unit, y: it.transform[5], end: it.transform[4] + it.width, size, unit, text: it.str.trimStart(), space: !it.str.trim() };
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
      const label = s && /^(\d{1,3}|>>>|\.\.\.)$/.test(s.text.trim()); // 줄 번호나 >>> 뒤는 멀어도 한 줄
      if (s && gap < g.size * (label ? 12 : 2.5)) {
        if (label) s.bodyX = g.x;
        s.text += ((spaced && gap > g.size * 0.12 || gap > g.size * 0.6) && !/\s$/.test(s.text) ? " " : "") + g.text;
        s.end = Math.max(s.end, g.end);
      } else { s = { x: g.x, y: r.y, end: g.end, size: g.size, unit: g.unit, text: g.text }; segs.push(s); }
      spaced = false;
    }
  }
  const blocks = [];
  for (const s of segs) {
    // 바로 위에 있고, 글자 크기가 비슷하고, 가로로 겹치는 글상자 중 가장 가까운 것
    const b = blocks.filter((b) => b.y > s.y && b.y - s.y < s.size * 3.4 && Math.max(b.size, s.size) < Math.min(b.size, s.size) * 1.35 &&
      s.x < b.end + s.size * 5 && s.end > b.x && s.x > b.x - s.size * 12).sort((a, c) => a.y - c.y)[0];
    if (b) { b.lines.push(s); b.y = s.y; b.x = Math.min(b.x, s.x); b.end = Math.max(b.end, s.end); b.size = s.size; }
    else blocks.push({ x: s.x, y: s.y, end: s.end, size: s.size, lines: [s] });
  }
  return blocks.flatMap((b, i) => b.lines.map((s) => ({ x: s.x, bodyX: s.bodyX, unit: s.unit, size: s.size, text: s.text.trimEnd(), block: i })));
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
    pages.push({ n, title: lines.find((l) => l.size >= big * 0.95)?.text.trim() || "", lines, scan: lines.reduce((a, l) => a + l.text.length, 0) < 15 });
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

async function readPptx(file, onStep) {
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
  const pres = await xml("ppt/presentation.xml");
  if (!pres) throw new Error("not-pptx");
  const presRels = await rels("ppt/presentation.xml");
  const order = byTag(pres, "sldId").map((s) => presRels.get(s.getAttribute("r:id"))).filter(Boolean);
  const pages = [];
  for (let i = 0; i < order.length; i++) {
    onStep?.(`${i + 1} / ${order.length}장`);
    const d = await xml(order[i]);
    if (!d) continue;
    const lines = [];
    let title = "", block = 0;
    for (const body of byTag(d, "txBody")) {
      const ps = byTag(body, "p").flatMap(pptxParagraph);
      const holder = body.parentNode, ph = holder.localName === "sp" ? byTag(holder, "ph")[0] : null;
      if (!title && /title/i.test(ph?.getAttribute("type") || "")) title = ps.map((l) => l.text).join(" ").trim();
      ps.forEach((l) => lines.push({ ...l, block }));
      block++;
    }
    // 슬라이드에 붙여 넣은 그림 (코드 캡처일 수 있다)
    const rel = await rels(order[i]);
    const images = [];
    for (const b of byTag(d, "blip")) {
      const path = rel.get(b.getAttribute("r:embed"));
      if (!path || !/\.(png|jpe?g|bmp|webp)$/i.test(path)) continue;
      const blob = await zip.file(path)?.async("blob");
      if (blob && blob.size > 6000) images.push(blob);
    }
    pages.push({ n: i + 1, title: title || lines.find((l) => l.text)?.text || "", lines, images });
  }
  return { pages };
}

// ------------------------------------------------------------------
// 5. 실습 파일 (.ipynb, .py)
// ------------------------------------------------------------------
async function readNotebook(file) {
  const nb = JSON.parse(await file.text());
  const pages = [], snippets = [];
  (nb.cells || []).forEach((c, i) => {
    const src = Array.isArray(c.source) ? c.source.join("") : String(c.source || "");
    if (c.cell_type === "code") {
      const code = src.split("\n").filter((l) => !/^\s*[!%]/.test(l)).join("\n").trimEnd();
      if (code.trim()) snippets.push({ page: i + 1, code: code + "\n" });
    } else pages.push({ n: i + 1, title: (src.match(/^#+\s*(.+)$/m) || [])[1] || "", lines: src.split("\n").map((text) => ({ x: 0, unit: 1, text, block: 0 })) });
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
async function readMaterial(file, onStep) {
  const ext = (file.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || "";
  const base = { name: file.name.normalize("NFC"), kind: ext, file };
  try {
    if (ext === "pdf") {
      const { pages, doc } = await readPdf(file, onStep);
      return { ...base, doc, pages, snippets: findSnippets(pages) };
    }
    if (ext === "pptx") {
      const { pages } = await readPptx(file, onStep);
      return { ...base, pages, snippets: findSnippets(pages) };
    }
    if (ext === "ipynb") return { ...base, ...(await readNotebook(file)) };
    if (ext === "py") return { ...base, pages: [], snippets: [{ page: 1, code: (await file.text()).replace(/\r\n?/g, "\n").trimEnd() + "\n" }] };
  } catch (e) {
    if (e.name === "PasswordException") throw new ReadError("비밀번호가 걸린 PDF예요. 비밀번호를 풀어서 다시 저장한 뒤 넣어 주세요.");
    console.warn(e);
    throw new ReadError("파일을 읽지 못했어요. 파일이 깨졌거나 형식이 다를 수 있어요.");
  }
  if (ext === "ppt") throw new ReadError("옛날 PPT(.ppt)는 읽을 수 없어요. 파워포인트에서 <b>다른 이름으로 저장 → PDF</b>로 바꿔서 넣어 주세요.");
  if (ext === "hwp" || ext === "hwpx" || ext === "doc" || ext === "docx") throw new ReadError("이 문서는 <b>PDF로 저장</b>해서 넣어 주세요.");
  throw new ReadError("PDF, PPTX, 실습 파일(.ipynb, .py)만 읽을 수 있어요.");
}
