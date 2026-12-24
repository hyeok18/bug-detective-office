// 실제 브라우저로 사이트를 눌러 보는 시험.
//   node tests/e2e.cjs            (Playwright가 있어야 한다: npm i -g playwright)
//   node tests/e2e.cjs 휴대폰      (이름에 이 말이 들어간 시험만)
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const { chromium, devices } = require("playwright");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (p.endsWith(path.sep)) p += "index.html";
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); res.end(data); });
});
const PHONE = { ...devices["iPhone 13"] }; delete PHONE.defaultBrowserType;
const tests = [];
const test = (name, fn, opts = {}) => tests.push({ name, fn, opts });

// ── 도우미 ──
const solveCurrent = async (page) => { // 지금 사건을 사람이 누르는 순서대로 끝까지 푼다
  if (await page.isVisible("#btn-run")) await page.click("#btn-run");
  const c = await page.evaluate(() => ({ line: state.cur.c.culprits[0], many: state.cur.c.culprits.length, code: state.cur.c.code, original: state.cur.c.original, kind: state.cur.c.kind, good: state.cur.prog.code }));
  await page.click(`#code-view [data-line="${c.line}"]`);
  await page.waitForSelector("#motive-panel:not(.hidden)");
  await page.click(`[data-motive="${await page.evaluate(() => state.cur.motives.findIndex((m) => m.correct))}"]`);
  const lines = c.code.split("\n"); lines.splice(c.line - 1, c.many, ...c.original.split("\n"));
  await page.fill("#editor", ["global", "reset"].includes(c.kind) ? c.good : lines.join("\n"));
  await page.click('[data-action="check-fix"]');
  await page.waitForSelector("#solved-panel:not(.hidden)", { timeout: 60000 });
};
const start = (page, id, kind) => page.evaluate(([i, k]) => startCase(state.programs.find((p) => p.id === i), { kind: k }), [id, kind])
  .then(() => page.waitForFunction((i) => state.cur?.prog.id === i && document.querySelector("#code-view .code-line"), id));

// ── 시험 ──
test("첫 화면: 틀린 줄을 고르면 고쳐지고, 차림표 번호와 에러 메시지가 통한다", async (page) => {
  assert.ok(await page.locator("#tour").isHidden(), "처음부터 창으로 가로막지 않는다");
  await page.click('[data-front="1"]');
  await page.waitForFunction(() => /멀쩡해요/.test(document.querySelector("#front-line").textContent));
  assert.ok(await page.isEnabled('[data-front="2"]'));
  await page.click('[data-front="2"]');
  await page.waitForFunction(() => /문 열었어요/.test(document.querySelector("#boot").textContent));
  // 첫 화면의 에러 글과 결과는 진짜 파이썬이 하는 말과 같아야 한다
  const [bad, good] = await page.evaluate(async () => {
    const run = (lines) => engine.call({ action: "run", code: lines.join("\n"), inputs: [] }, 60000);
    return [await run(FRONT.code), await run(FRONT.code.map((l, i) => (i + 1 === FRONT.culprit ? FRONT.fixed : l)))];
  });
  assert.match(bad.error.type + ": " + bad.error.message, new RegExp(await page.evaluate(() => FRONT.error.split("\n")[1].replace(/[()]/g, "\\$&"))));
  assert.equal(good.output.trim(), await page.evaluate(() => FRONT.output));
  await page.fill("#cmd-in", "없는 메뉴"); await page.press("#cmd-in", "Enter");
  assert.match(await page.textContent("#cmd-msg"), /못 찾았어요/);
  await page.fill("#cmd-in", "TypeError: can only concatenate str (not \"int\") to str"); await page.press("#cmd-in", "Enter");
  await page.waitForSelector("#view-dictionary.active .dict-item[open]");
  await page.evaluate(() => { location.hash = "home"; }); await page.waitForSelector("#view-home.active");
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("2"); await page.keyboard.press("Enter");
  await page.waitForSelector("#view-predict.active");
}, { fresh: true });

test("처음 온 사람: 연습 사건을 끝까지", async (page) => {
  await page.click('.menu [data-action="tour"]');
  await page.click("#tour-first");
  await page.click("#coach-next");
  await page.click("#btn-run");
  await page.click("#coach-next");
  await page.click('#code-view [data-line="2"]');
  await page.click('#code-view [data-line="1"]');
  await page.click('[data-motive="1"]');
  await page.fill("#editor", 'print("안녕하세요")\nprint("반가워요")\n');
  await page.click('[data-action="check-fix"]');
  await page.waitForSelector("#solved-panel:not(.hidden)", { timeout: 60000 });
  await page.click("#coach-next");
  await page.waitForFunction(() => state.cur?.prog.id === "receipt");
}, { fresh: true });

test("사건 풀기, 체포 기록, 다음 사건", async (page) => {
  await page.click('#home-new [data-action="first-case"]');
  await page.waitForFunction(() => state.cur);
  assert.ok(!(await page.textContent("#case-title")).includes("사건"), "제목이 답을 알려 주면 안 된다");
  await solveCurrent(page);
  assert.match(await page.textContent("#solved-panel"), /사건 해결/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem(STORE_KEY)).solved.receipt), 1);
  await page.click('[data-action="line-quiz"]');
  await page.waitForSelector("[data-lineq]");
  await page.click(`[data-lineq="${await page.evaluate(() => state.cur.lineQuiz.options.findIndex((o) => o.correct))}"]`);
  await page.waitForSelector("#line-quiz-why:not(.hidden)");
  await page.click('[data-action="next-case"]');
  await page.waitForFunction(() => state.cur.prog.id !== "receipt");
  await page.click('.brand span'); await page.click('.menu [data-nav="journal"]');
  await page.waitForFunction(() => document.querySelectorAll(".wanted.got").length === 1);
});

test("칠한 곳 중에서 고르기: 모든 사건에서 틀린 곳이 칠해지고, 고르면 다음 단계로", async (page) => {
  const bad = await page.evaluate(async () => {
    const out = []; let few = 0, all = 0;
    for (const p of state.programs) for (const c of (await caseFile(p.id)).cases) {
      const spots = makeSpots(c), lines = c.code.split("\n"); all++;
      if (!spots) { few++; continue; }
      const hit = spots.filter((s) => c.culprits.includes(s.line)), b = lines[c.culprits[0] - 1], g = c.original;
      let at = 0; while (at < b.length && b[at] === g[at]) at++;
      const inside = ["global", "reset", "order"].includes(c.kind) || (hit[0].s <= at && at <= hit[0].e + 1);
      if (hit.length !== 1 || !inside || spots.length > 5 || spots.some((s) => !lines[s.line - 1].slice(s.s, s.e).trim())) out.push([p.id, c.kind, b, g, hit]);
    }
    return { out: out.slice(0, 5), n: out.length, few, all };
  });
  assert.equal(bad.n, 0, JSON.stringify(bad));
  assert.ok(bad.few < bad.all * 0.05, `고를 곳이 모자란 사건 ${bad.few}/${bad.all}`);
  await start(page, "battery", "colon");
  assert.ok(await page.isHidden("#spots"), "실행하기 전에는 없다");
  await page.click("#btn-run");
  await page.click("#btn-spots");
  assert.equal(await page.locator("#code-view mark.spot[data-n]").count(), 5);
  const text = await page.evaluate(() => $$("#code-view .tx").map((x) => x.textContent).join("\n").trim());
  assert.equal(text, await page.evaluate(() => state.cur.c.code.trim()), "칠해도 코드 글자는 그대로");
  const [right, wrong] = await page.evaluate(() => { const i = state.cur.spots.findIndex((s) => s.line === state.cur.c.culprits[0]); return [i, i ? 0 : 1]; });
  await page.click(`[data-spot="${wrong}"]`);
  assert.ok(await page.isDisabled(`[data-spot="${wrong}"]`));
  assert.equal(await page.locator("#code-view mark.spot[data-n]").count(), 4);
  await page.click(`[data-spot="${right}"]`);
  await page.waitForSelector("#motive-panel:not(.hidden)");
  assert.ok(await page.isHidden("#spots"));
});

test("한 줄 확인: 고친 뒤 조건과 self 값의 흐름을 묻는다", async (page) => {
  for (const [id, kind, flow] of [["battery", "colon", /→/], ["account", "self", /self\./]]) {
    await start(page, id, kind);
    await solveCurrent(page);
    await page.waitForSelector("[data-flow]");
    const right = await page.evaluate(() => state.cur.flow.options.findIndex((o) => o.correct));
    await page.click(`[data-flow="${right ? 0 : 1}"]`);
    assert.ok(await page.isHidden("#flow-why"), "틀리면 답을 보여 주지 않는다");
    await page.click(`[data-flow="${right}"]`);
    assert.match(await page.textContent("#flow-why"), flow);
  }
});

test("틀렸던 사건과 틀린 문제만 다시 푼다", async (page) => {
  await start(page, "battery", "colon");
  await page.click("#btn-run");
  await page.click('#code-view [data-line="1"]'); // 헛다리 한 번
  await solveCurrent(page);
  await page.click('.menu [data-nav="cases"]');
  await page.click(".stage.again summary");
  assert.match(await page.textContent('[data-again="0"]'), /배터리 알림.*헛다리 1번/s);
  await page.click('[data-again="0"]');
  await page.waitForFunction(() => state.cur?.c.kind === "colon" && !state.cur.solved);
  await solveCurrent(page); // 이번에는 한 번에
  await page.click('.menu [data-nav="cases"]');
  assert.deepEqual(await page.evaluate(() => store.data.again), []);

  await page.click('.menu [data-nav="predict"]');
  await page.waitForSelector("#pr-code .code-line");
  const code = await page.evaluate(() => predict.cur.code);
  await page.fill("#pr-answer", "틀린 답"); await page.click('[data-pr="check"]');
  await page.click('[data-pr="give"]');
  await page.click('[data-pr="next"]');
  await page.click('[data-topic="missed"]');
  assert.equal(await page.evaluate(() => predict.cur.code), code);
  // 기록을 지우면 다시 풀기 목록도 비워진다
  page.on("dialog", (d) => d.accept());
  await page.evaluate(() => { store.data.again = [{ key: "battery", kind: "colon", why: "헛다리 1번" }]; location.hash = "journal"; });
  await page.click('[data-action="reset-journal"]');
  assert.equal(await page.evaluate(() => store.data.again.length), 0);
});

test("단서 세 번이면 정답, 도움받은 기록", async (page) => {
  await start(page, "grade", "boundary");
  await page.click("#btn-clue");
  assert.equal(await page.locator(".clue").count(), 0, "실행하기 전에는 단서가 없다");
  await page.click("#btn-run");
  await page.click("#btn-clue"); await page.click("#btn-clue");
  assert.ok(await page.evaluate(() => state.cur.hintLines.length === 3 && state.cur.hintLines.includes(state.cur.c.culprits[0])), "표시한 세 줄 안에 틀린 줄이 있다");
  await page.click("#btn-clue");
  assert.equal(await page.locator(".clue").count(), 3);
  await page.click("#btn-clue");
  await page.fill("#editor", await page.evaluate(() => state.cur.prog.code));
  await page.keyboard.press("Control+Enter");
  await page.waitForSelector("#solved-panel:not(.hidden)", { timeout: 60000 });
  assert.match(await page.textContent("#solved-panel .by"), /브라운과 함께/);
});

test("덜 고친 코드에는 어디까지 맞았는지 말해 준다", async (page) => {
  await start(page, "receipt", "paren");
  const got = await page.evaluate(() => {
    const c = { ...state.cur.c, kind: "paren", code: "a = 1\nprint(a\nprint(2)\n", culprits: [2], expected: "1\n2\n", actual: "", error: { type: "SyntaxError", message: "'(' was never closed", line: 2 } };
    const ok = (output) => ({ ok: true, output }), bad = (type, message, line) => ({ ok: false, output: "", error: { type, message, line } });
    return [
      fixAdvice(c, c.code, bad("SyntaxError", c.error.message, 2)),
      fixAdvice(c, "a = 2\nprint(a\nprint(2)", bad("SyntaxError", c.error.message, 2)),
      fixAdvice(c, "a = 1\nprint(b)\nprint(2)", bad("NameError", "b", 2)),
      fixAdvice(c, "a = 1\nprint(a, )\nprint( 2)", ok("1 \n2\n")),
      fixAdvice(c, "a = 1\nprint(a + 1)\nprint(2)", ok("2\n2\n")),
      fixAdvice(c, "a = 1\n\nprint(a\nprint(2)", bad("SyntaxError", c.error.message, 3)),
      fixAdvice(c, "a = 1\n# print(a\nprint(2)", ok("2\n")),
      fixAdvice(c, "a = 1\n  print(a)\nprint(2)", bad("IndentationError", "unexpected indent", 2)),
      fixAdvice(c, "a = 1\n# 메모\nprint(a\nprint(2)", bad("SyntaxError", c.error.message, 3)),
    ];
  });
  [/바뀐 곳이 없어요/, /1번째 줄<\/b>을 바꾸셨는데/, /다른 것으로 바뀌었어요/, /띄어쓰기나 줄 바꿈/, /1번째 줄<\/b>부터 달라요/, /빈 줄만/, /통째로 없애면/, /들여쓰기/, /똑같은 에러/].forEach((re, i) => assert.match(got[i], re));
});

test("새로고침해도 고치던 코드가 남는다", async (page) => {
  await start(page, "coins", "division");
  await page.click("#btn-run");
  await page.evaluate(() => pickLine(state.cur.c.culprits[0]));
  await page.click(`[data-motive="${await page.evaluate(() => state.cur.motives.findIndex((m) => m.correct))}"]`);
  await page.fill("#editor", "# 고치는 중");
  await page.reload();
  await page.waitForSelector("#editor-wrap:not(.hidden)");
  assert.equal(await page.inputValue("#editor"), "# 고치는 중");
});

test("풀다가 다른 화면에 갔다 와도 그 사건을 계속한다", async (page) => {
  await start(page, "battery", "colon");
  await page.click("#btn-run");
  await page.click('.menu [data-nav="cases"]');
  assert.match(await page.textContent("#cases-next"), /배터리 알림/);
  await page.click("#cases-next");
  await page.waitForSelector("#view-case.active");
  assert.equal(await page.evaluate(() => state.cur.step), 3);
  await page.evaluate(() => { location.hash = "home"; });
  await page.reload();
  await page.click('#home-new [data-action="first-case"]');
  await page.waitForFunction(() => state.cur?.prog.id === "battery" && state.cur.step === 3);
});

test("키보드만으로 첫 화면에서 해결까지 간다", async (page) => {
  const focused = () => page.evaluate(() => document.activeElement.id || document.activeElement.className || document.activeElement.textContent);
  await page.focus('[data-front="2"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.dataset.action === "first-case");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.id === "case-title");
  await page.focus("#btn-run");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.matches("#code-view .code-line"));
  for (let i = 1, n = await page.evaluate(() => state.cur.c.culprits[0]); i < n; i++) await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.dataset.motive === "0");
  for (let i = 0, n = await page.evaluate(() => state.cur.motives.findIndex((m) => m.correct)); i < n; i++) await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.id === "editor");
  await page.evaluate(() => { document.querySelector("#editor").value = state.cur.prog.code; });
  await page.keyboard.press("Control+Enter");
  await page.waitForSelector("#solved-panel:not(.hidden)", { timeout: 60000 });
  await page.waitForFunction(() => document.activeElement.matches("#solved-panel h3"));
  assert.match(await focused(), /사건 해결/);
});

test("CCTV: 값이 바뀌는 장면과 읽지 못한 코드", async (page) => {
  await start(page, "average", "boundary");
  await page.click("#btn-run");
  await page.click('[data-action="cctv-case"]');
  await page.waitForSelector(".cctv.playable", { timeout: 60000 });
  await page.keyboard.press("ArrowRight");
  assert.match(await page.textContent("#cam-count"), /장면 2 /);
  assert.match(await page.textContent("#cam-vars .changed"), /scores/);
  await page.click("#cam-key"); // 결과가 처음 달라지는 장면으로
  assert.match(await page.textContent("#cam-say"), /화면에 이렇게 나와요/);
  assert.match(await page.textContent("#cam-code .cam-now"), /print/);
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#cctv").isHidden());
  await page.evaluate(() => openCctv({ code: 'n = "2"\nprint("a")\nprint(n + 1)\n' }));
  await page.waitForSelector("#cam-key:not(.hidden)");
  await page.click("#cam-key");
  assert.match(await page.textContent("#cam-say"), /에러가 나요.*n에 '2'/);
  await page.keyboard.press("Escape");
  await page.evaluate(() => openCctv({ code: 'print("a' }));
  await page.waitForFunction(() => /끝까지 먼저 읽어요/.test(document.querySelector("#cam-say").textContent));
});

test("결과 맞히기: 모든 문제의 정답이 정답으로, 가까운 오답은 이유와 함께", async (page) => {
  await page.click('.menu [data-nav="predict"]');
  await page.waitForSelector("#pr-code .code-line");
  await page.click('[data-pr="check"]');
  assert.match(await page.textContent("#pr-result"), /먼저 적어/);
  const bad = await page.evaluate(() => predict.all.filter((q) => {
    showQuiz(q); $("#pr-answer").value = q.output; $("#pr-error").checked = !!q.error; checkQuiz(); return !predict.done;
  }).map((q) => q.code));
  assert.deepEqual(bad, []);
  const hint = await page.evaluate(() => {
    showQuiz(predict.all.find((q) => q.code.includes('print(d["apple"])')));
    $("#pr-answer").value = "'사과'\n{'apple': '사과', 'pear': '배'}"; checkQuiz(); return $("#pr-result").textContent;
  });
  assert.match(hint, /따옴표/);
  const why = await page.evaluate(() => [
    ["1 + 2\n3", "3\n3", 'print("1 + 2")\nprint(1 + 2)'], ["1\n2", "1 2", "print(1)\nprint(2)"], ["브라운", "name", 'name = "브라운"\nprint(name)'],
    ["[1, 2]", "1 2", "print([1, 2])"], ["True", "참", "print(1 < 2)"], ["3", "4", "for i in range(4):\n    pass\nprint(i)"], ["7", "20", "print(7)"],
  ].map(([w, g, code]) => whyWrong(w, g, { code }, false)));
  [/계산하지 않고/, /줄이 바뀌는 곳/, /변수 이름/, /괄호나 쉼표/, /True/, /1만큼/, /print를 찾아서/].forEach((re, i) => assert.match(why[i], re));
  await page.click("#pr-give");
  await page.click("#pr-next");
});

test("모의시험: 새로고침해도 이어지고, 점수와 틀린 문제가 맞다", async (page) => {
  await page.click('.menu [data-nav="predict"]');
  await page.selectOption("#ex-upto", { label: "반복문 (while)까지" });
  await page.click('[data-ex="start"]');
  const concepts = await page.evaluate(() => exam.cur.keys.map((k) => state.course.indexOf(quizOf(k).concept)));
  assert.equal(concepts.length, 10);
  assert.ok(Math.max(...concepts) <= await page.evaluate(() => state.course.indexOf("반복문 (while)")));
  for (let i = 0; i < 10; i++) {
    const q = await page.evaluate(() => { const x = quizOf(exam.cur.keys[exam.cur.at]); return { out: x.output, err: !!x.error }; });
    if (i !== 3) { await page.fill("#ex-answer", q.out); if (q.err !== (i === 6)) await page.check("#ex-error"); }
    if (i === 5) { await page.reload(); await page.waitForSelector("#ex-answer"); assert.equal(await page.inputValue("#ex-answer"), q.out.replace(/\r/g, "")); }
    await page.click('[data-ex="next"]');
  }
  assert.match(await page.textContent(".ex-score"), /^8 \/ 10/);
  assert.equal(await page.locator(".ex-item.no").count(), 2);
  assert.equal(await page.locator(".ex-item .warn").count(), 1); // 비워 둔 문제에는 까닭을 붙이지 않는다
  await page.click('[data-ex="again"]');
  assert.equal(await page.evaluate(() => exam.cur.keys.length), 2);
});

test("수사 일지를 그림으로 저장", async (page) => {
  await page.click('.menu [data-nav="journal"]');
  const [file] = await Promise.all([page.waitForEvent("download"), page.click('[data-action="share-card"]')]);
  assert.match(file.suggestedFilename(), /\.png$/);
  assert.ok(fs.statSync(await file.path()).size > 50000);
});

test("내 코드로 사건 만들기, 링크로 보내기", async (page, ctx) => {
  await page.click('.menu [data-nav="maker"]');
  await page.fill("#maker-code", "x = 3\nprint(“안녕”)\n");
  await page.click('[data-action="fix-paste"]');
  assert.equal(await page.inputValue("#maker-code"), 'x = 3\nprint("안녕")');
  await page.click('[data-action="maker-sample"]');
  await page.click('[data-action="make-cases"]');
  await page.waitForSelector(".share input", { timeout: 60000 });
  const link = await page.inputValue(".share input");
  await page.click('[data-action="play-made"]');
  await page.waitForFunction(() => state.cur);
  await solveCurrent(page);
  await page.goto(link); // 사이트를 열어 둔 탭에서 눌렀을 때
  await page.waitForSelector('[data-action="play-made"]', { timeout: 60000 });
  const fresh = await ctx.newPage(); // 링크로 처음 들어왔을 때
  await fresh.goto(link);
  await fresh.waitForSelector('[data-action="play-made"]', { timeout: 60000 });
});

test("수업 자료: 실습 파일을 넣고 주차 공부", async (page) => {
  await page.click('.menu [data-nav="class"]');
  await page.setInputFiles("#class-file", { name: "3주차_반복문.py", mimeType: "text/x-python", buffer: Buffer.from("total = 0\nfor i in range(1, 6):\n    total = total + i\nprint('합계', total)\n") });
  await page.waitForSelector('[data-action="class-save"]', { timeout: 60000 });
  await page.click('[data-action="class-save"]');
  await page.waitForSelector("#wk-run");
  assert.match(await page.textContent("#class-week h2"), /3주차/);
  await page.click('[data-action="class-guess"]');
  await page.fill("#class-answer", "합계 10");
  await page.click('[data-action="class-guess-check"]');
  await page.waitForFunction(() => /첫 번째 줄/.test(document.querySelector("#class-out").textContent));
  assert.ok(!/합계 15/.test(await page.textContent("#class-out")), "틀렸을 때 정답을 바로 보여 주지 않는다");
  await page.fill("#class-answer", "합계 15");
  await page.click('[data-action="class-guess-check"]');
  await page.waitForFunction(() => /맞았어요/.test(document.querySelector("#class-out").textContent));
  assert.ok(!(await page.isVisible("#class-guess")));
  await page.click('[data-action="class-run"]');
  await page.waitForFunction(() => /합계 15/.test(document.querySelector("#class-out").textContent));
  await page.click('[data-action="class-cctv"]');
  await page.waitForSelector(".cctv.playable");
  await page.click("#cam-close");
  await page.click('[data-action="class-case"]');
  await page.waitForFunction(() => state.cur);
  await solveCurrent(page);
  await page.click('[data-action="next-case"]');
  await page.waitForFunction(() => !state.cur.solved && state.cur.opts.week === 3);
});

test("수업 자료: 예시 자료로 해 보고, 진짜 자료를 넣으면 예시는 사라진다", async (page) => {
  await page.click('.menu [data-nav="class"]');
  await page.click('[data-action="class-sample"]');
  await page.waitForSelector('[data-action="class-save"]', { timeout: 60000 });
  assert.equal(await page.locator(".snip.ok").count(), 3);
  assert.ok(!(await page.isVisible("#class-sample")));
  await page.click('[data-action="class-save"]');
  await page.waitForSelector("#wk-run");
  assert.match(await page.textContent("#class-week"), /예시는 저절로 사라져요/);
  assert.deepEqual(await page.evaluate(() => store.data.weeks[0].snippets.map((s) => s.title)), ["하나씩 꺼내기", "합계 구하기", "조건에 맞는 것만 고르기"]);
  await page.click('[data-action="class-case"]');
  await page.waitForFunction(() => state.cur?.opts.week === 1);
  await solveCurrent(page);
  await page.evaluate(() => (location.hash = "class"));
  await page.setInputFiles("#class-file", { name: "출력.py", mimeType: "text/x-python", buffer: Buffer.from("for i in range(3):\n    print('안녕', i)\n") });
  await page.waitForSelector('[data-action="class-save"]', { timeout: 60000 });
  await page.click('[data-action="class-save"]');
  await page.waitForSelector("#wk-run");
  assert.deepEqual(await page.evaluate(() => store.data.weeks.map((w) => [w.week, w.files, w.snippets.length])), [[1, ["출력.py"], 1]]);
});
test("수업 자료: 코랩 파일에서 코랩에서만 되는 줄은 빼고 읽는다", async (page) => {
  await page.click('.menu [data-nav="class"]');
  const code = (source) => ({ cell_type: "code", source });
  const cells = [code('from google.colab import drive\ndrive.mount("/content/drive")\n%cd /content\nfor i in range(3):\n    print(i)'),
    code("nums = [1, 2, 3]\nnums"), code("%%writefile a.txt\nhello\nworld"),
    code('with open("/content/drive/MyDrive/수업/a.txt", "w") as f:\n    f.write("hi")\nprint(open("/content/drive/MyDrive/수업/a.txt").read())'),
    code('print("%d점"\n      % 90)')];
  await page.setInputFiles("#class-file", { name: "2주차.ipynb", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ cells })) });
  await page.waitForSelector('[data-action="class-save"]', { timeout: 60000 });
  assert.deepEqual(await page.evaluate(() => klass.files[0].snippets.map((s) => [s.ok, s.code])), [
    [true, "for i in range(3):\n    print(i)\n"], [true, "nums = [1, 2, 3]\nprint(nums)\n"],
    [true, 'with open("a.txt", "w") as f:\n    f.write("hi")\nprint(open("a.txt").read())\n'], [true, 'print("%d점"\n      % 90)\n']]);
  assert.match(await page.textContent("#class-review-list"), /마지막 줄에 print\(\)를 붙였어요/);
});
test("수업 자료: 고치던 코드는 다른 자료를 더 넣어도 남고, 저장할 때 확인한다", async (page) => {
  await page.click('.menu [data-nav="class"]');
  const add = (name, code) => page.setInputFiles("#class-file", { name, mimeType: "text/x-python", buffer: Buffer.from(code) });
  await add("3주차.py", 'name = input("이름: ")\nif name == "지용":\n    print("반가워", name)\nelse:\n    print("누구세요", name)\n');
  await page.click(".snip summary code");
  await page.fill("[data-snip-inputs]", "지용");
  await page.fill("[data-snip-code]", 'name = input("이름: ")\nif name == "지용":\n    print("안녕", name)\n');
  await add("4주차.py", "for i in range(3):\n    print(i)\n");
  await page.waitForSelector('[data-file="1"]');
  assert.equal(await page.locator('[data-snip="0-0"]').getAttribute("open"), "");
  assert.match(await page.inputValue('[data-snip-code="0-0"]'), /안녕/);
  await page.click('[data-action="class-save"]');
  await page.waitForFunction(() => weeks().length === 2);
  assert.deepEqual(await page.evaluate(() => { const s = findWeek(3).snippets[0]; return [s.inputs, /안녕/.test(s.code)]; }), [["지용"], true]);
});

test("PDF 자료: 옆에 설명이 있거나 본문 글꼴로 쓴 코드도 그대로 찾는다", async (page, ctx) => {
  const programs = JSON.parse(fs.readFileSync(path.join(ROOT, "data/programs.json"), "utf8"));
  const h = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const looks = [
    (p) => `<h1>${h(p.concept)}</h1><div style="display:flex;gap:60px"><pre>${h(p.code)}</pre><div><p>• 조건이 참일 때 실행</p><p>• 반복 횟수를 확인</p></div></div>`,
    (p) => `<h1>${h(p.concept)}</h1><p>코드 설명</p><div style="font:18px sans-serif;white-space:pre-wrap">${h(p.code)}</div>`,
  ];
  const paper = await ctx.newPage();
  for (const look of looks) {
    await paper.setContent('<style>@page{size:1000px 750px;margin:30px}section{break-after:page}pre{font:18px monospace}</style>' + programs.map((p) => `<section>${look(p)}</section>`).join(""));
    const data = (await paper.pdf({ preferCSSPageSize: true })).toString("base64");
    const found = await page.evaluate(async (b) => findSnippets((await readPdf(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "x.pdf"))).pages).map((s) => s.code), data);
    const tidyCode = (c) => c.split("\n").map((l) => l.trimEnd()).filter(Boolean).join("\n");
    const all = new Set(found.map(tidyCode));
    assert.deepEqual(programs.filter((p) => !all.has(tidyCode(p.code))).map((p) => p.id), []);
  }
});

test("자료 글: 코랩 칸 번호, >>> 화면, 두 줄로 꺾인 코드", async (page) => {
  const got = await page.evaluate(() => {
    const read = (text) => findSnippets([{ n: 1, lines: text.split("\n").map((t) => ({ text: t.trimStart(), x: (t.length - t.trimStart().length) * 10, unit: 10, block: 0 })) }]).map((s) => s.code.trimEnd());
    return [read("[1] total = 0\n    for i in range(3):\n        total += i\n    print(total)"), read("In [2]: a = 1\nIn [3]: print(a)\n1"),
      read(">>> x = 5\n>>> print(x)\n5"), read('msg = "안녕 " + name + "님,\n반가워요"\nprint(msg)'), read('print("안녕)\nprint("끝")'),
      read('def add(a, b):\n    """두 수를 더한다\n    a, b: 숫자\n    """\n    return a + b\n두 수를 더하는 함수'), read('menu = """1. 라면\n2. 김밥"""\nprint(menu)'), read("for i in range(5)\n    print(i)\n콜론을 빠뜨린 예"),
      read("with open('memo.txt') as\nf:\n    print(f.read())"), read("total = 3\n+ 4\nif total > 3\nand total < 9:\n    print(total)"), read("for i in range(3)\nif i > 1:\n    print(i)"),
      read("def a():\n    print(1)\n\n\na()\n\n실행해 봅시다")];
  });
  assert.deepEqual(got, [["total = 0\nfor i in range(3):\n    total += i\nprint(total)"], ["a = 1", "print(a)"], ["x = 5\nprint(x)"],
    ['msg = "안녕 " + name + "님, 반가워요"\nprint(msg)'], ['print("안녕)\nprint("끝")'],
    ['def add(a, b):\n    """두 수를 더한다\n    a, b: 숫자\n    """\n    return a + b'], ['menu = """1. 라면\n2. 김밥"""\nprint(menu)'], ["for i in range(5)\n    print(i)"],
    ["with open('memo.txt') as f:\n    print(f.read())"], ["total = 3 + 4\nif total > 3 and total < 9:\n    print(total)"], ["for i in range(3)\nif i > 1:\n    print(i)"], ["def a():\n    print(1)\n\na()"]]);
});

test("자료 글: 오피스가 저절로 바꾼 대문자는 되돌리고, 원래 코드의 대문자는 둔다", async (page) => {
  await page.waitForFunction(() => state.programs?.length);
  const [fixed, touched] = await page.evaluate(() => {
    const line = (t) => ({ text: t.trimStart(), x: t.length - t.trimStart().length, unit: 1, block: 0 });
    const read = (text) => findSnippets([{ n: 1, lines: text.split("\n").map(line) }]).map((s) => s.code.trimEnd()).join("|");
    const texts = (c) => c.split("\n").map(line);
    return [read('Total = 0\nFor i in range(3):\n    Total = total + i\nPrint("합계", total)\nFor example, this is a sentence.'),
      state.programs.map((p) => p.code).concat("class Dog:\n    pass\nDog.age = 3\nMax = 5\nprint(Max)").filter((c) => undoCaps(texts(c)).some((l, i) => l.text !== texts(c)[i].text))];
  });
  assert.equal(fixed, 'total = 0\nfor i in range(3):\n    total = total + i\nprint("합계", total)');
  assert.deepEqual(touched, []);
});

test("수업 자료: 워드 문서(.docx)를 제목마다 나눠 읽는다", async (page) => {
  await page.click('.menu [data-nav="class"]');
  await page.evaluate(async () => {
    await loadScript("vendor/jszip/jszip.min.js");
    const run = (t) => `<w:r>${t.split(/(\t|\n)/).map((x) => (x === "\t" ? "<w:tab/>" : x === "\n" ? "<w:br/>" : `<w:t xml:space="preserve">${esc(x)}</w:t>`)).join("")}</w:r>`;
    const p = (t, pr = "") => `<w:p><w:pPr>${pr}</w:pPr>${run(t)}</w:p>`, head = (t) => p(t, '<w:pStyle w:val="1"/>');
    const zip = new JSZip(), ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    zip.file("word/styles.xml", `<w:styles ${ns}><w:style w:styleId="1"><w:name w:val="heading 1"/></w:style></w:styles>`);
    zip.file("word/document.xml", `<w:document ${ns}><w:body>${head("4주차 합계")}${p("리스트의 값을 더해 봅시다.")}${p("total = 0\nfor n in [3, 5]:\n\ttotal += n\nprint(“합계”, total)")}
      ${head("개수 세기")}${p("n = 0")}${p("while n < 2:")}${p("n = n + 1", '<w:ind w:left="800"/>')}${p("print(n)")}<w:tbl><w:tr><w:tc>${p("print(3 * 4)\nprint('끝')")}</w:tc><w:tc>${p("곱하기를 해요")}</w:tc></w:tr></w:tbl></w:body></w:document>`);
    await addMaterials([new File([await zip.generateAsync({ type: "blob" })], "실습지.docx")]);
  });
  await page.waitForSelector('[data-action="class-save"]', { timeout: 60000 });
  assert.deepEqual(await page.evaluate(() => [klass.files[0].week, klass.files[0].snippets.map((s) => [s.ok, s.code])]), [4, [
    [true, 'total = 0\nfor n in [3, 5]:\n    total += n\nprint("합계", total)\n'], [true, "n = 0\nwhile n < 2:\n    n = n + 1\nprint(n)\n"], [true, "print(3 * 4)\nprint('끝')\n"]]]);
  await page.click('[data-action="class-save"]');
  await page.waitForSelector("#wk-run");
  assert.deepEqual(await page.evaluate(() => store.data.weeks[0].snippets.map((s) => s.title)), ["4주차 합계", "개수 세기", "개수 세기 #2"]);
});

test("수업 자료: 한글 문서(.hwpx)를 읽는다", async (page) => {
  await page.waitForFunction(() => state.programs?.length);
  const got = await page.evaluate(async () => {
    await loadScript("vendor/jszip/jszip.min.js");
    const ns = 'xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core"';
    const p = (t, style = 0, para = 0, more = "") => `<hp:p styleIDRef="${style}" paraPrIDRef="${para}"><hp:run><hp:t>${esc(t).replace(/\t/g, "<hp:tab/>").replace(/\n/g, "<hp:lineBreak/>")}</hp:t>${more}</hp:run></hp:p>`;
    const zip = new JSZip();
    zip.file("Contents/header.xml", `<hh:head ${ns}><hh:paraPr id="0"/><hh:paraPr id="7"><hh:margin><hc:intent value="0"/><hc:left value="4000"/></hh:margin></hh:paraPr><hh:style id="0" name="바탕글"/><hh:style id="2" name="개요 1"/></hh:head>`);
    zip.file("Contents/section0.xml", `<hp:sec ${ns}>${p("6주차 실습")}${p("합계 구하기", 2)}${p("total = 0")}${p("for n in [3, 5]:")}${p("total += n", 0, 7)}${p("\tprint(n)")}${p("print(“합계”, total)")}</hp:sec>`);
    zip.file("Contents/section1.xml", `<hp:sec ${ns}>${p("표", 2)}${p("", 0, 0, `<hp:tbl><hp:tr><hp:tc><hp:subList>${p("x = 2\nprint(x)")}</hp:subList></hp:tc><hp:tc><hp:subList>${p("변수예요")}</hp:subList></hp:tc></hp:tr></hp:tbl>`)}</hp:sec>`);
    const m = await readMaterial(new File([await zip.generateAsync({ type: "blob" })], "실습.hwpx"));
    return [guessWeek(m.name, m.pages, true), m.pages.map((x) => x.title), m.snippets.map((s) => s.code)];
  });
  assert.deepEqual(got, [6, ["6주차 실습", "합계 구하기", "표"], ['total = 0\nfor n in [3, 5]:\n    total += n\n    print(n)\nprint("합계", total)\n', "x = 2\nprint(x)\n"]]);
});

test("사진 자료: 코드를 그대로 읽고, 멀쩡한 코드는 건드리지 않는다", async (page, ctx) => {
  await page.waitForFunction(() => state.programs?.length);
  const touched = await page.evaluate(async () => {
    const codes = [...state.programs, ...(await (await fetch("data/quizzes.json")).json())].map((x) => x.code);
    return codes.flatMap((c) => {
      const lines = c.split("\n"), fixed = fixOcrNames(lines.map((t) => ({ text: fixOcrCode(mergeOcrText(fixOcrLine(t), t), t) })));
      return lines.filter((t, i) => t.trimEnd() !== fixed[i].text.trimEnd());
    });
  });
  assert.deepEqual(touched, []);
  const code = 'names = ["지용", "유현"]\ncan_enter = 3 >= 2 and True\nfor n in names:\n    if can_enter:\n        print("이름:", n)';
  const paper = await ctx.newPage();
  for (const tilt of [0, 3]) { // 반듯한 캡처와 비스듬히 찍은 사진
    await paper.setContent(`<div style="display:inline-block;padding:40px;background:#ddd"><pre style="font:18px monospace;padding:12px;transform:rotate(${tilt}deg)">${code.replace(/>/g, "&gt;")}</pre></div>`);
    const shot = (await paper.locator("div").screenshot()).toString("base64");
    const read = await page.evaluate(async (b) => (await readMaterial(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "a.png", { type: "image/png" }))).snippets.map((s) => s.code), shot);
    assert.equal(read.join("\n---\n").trimEnd(), code);
  }
  // 슬라이드 한 장을 통째로: 큰 제목, 설명 문자열이 있는 함수, 오른쪽 칸의 설명
  const fn = 'def average(numbers):\n    """평균을 돌려준다"""\n    total = 0\n    for n in numbers:\n        total += n\n    return total / len(numbers)\nprint(average([3, 5, 10]))';
  await paper.setContent(`<div style="width:1200px;height:560px;background:#fff;font:20px sans-serif;position:relative"><h1 style="font-size:56px;margin:0;padding:20px 260px">함수 만들기와 부르기</h1><pre style="font:20px monospace;position:absolute;left:60px;top:140px">${fn}</pre><p style="position:absolute;left:820px;top:200px">값을 돌려줄 때는 return</p></div>`);
  const slide = (await paper.locator("div").screenshot()).toString("base64");
  const got = await page.evaluate(async (b) => (await readMaterial(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "b.png", { type: "image/png" }))).snippets.map((s) => s.code), slide);
  assert.equal(got.join("\n---\n").trimEnd(), fn);
});

test("느린 인터넷: 뒤쪽 파일이 늦게 와도 링크로 바로 연 화면이 뜬다", async (page, ctx) => {
  const slow = await ctx.newPage(), errors = [];
  slow.on("pageerror", (e) => errors.push(e.message));
  await slow.route(/\/(team|class|exam)\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  for (const [hash, sel] of [["#team/K7QF06", '[data-team="go"]'], ["#class", "#class-msg"]]) {
    await slow.goto("about:blank");
    await slow.goto(page.url().split("#")[0] + hash);
    await slow.waitForSelector(sel, { state: "attached" });
    await slow.waitForTimeout(300);
  }
  assert.deepEqual(errors, []);
});

test("에러 사전: 메시지를 통째로 붙여 넣으면 꼭 맞는 풀이 하나", async (page) => {
  await page.evaluate(() => (location.hash = "dictionary"));
  await page.waitForSelector(".dict-item");
  assert.equal(await page.locator(".dict-item[open]").count(), 0);
  await page.fill("#dict-search", "TypeError: not all arguments converted during string formatting");
  assert.deepEqual(await page.locator(".dict-item .title").allTextContents(), ["문자열에 % 계산을 했어요"]);
  assert.equal(await page.locator(".dict-item[open] .dict-ex").count(), 1);
  for (const [m, title] of [["TypeError: 'seb' is an invalid keyword argument for print()", "그런 이름으로는"], ["KeyboardInterrupt: ", "끝나지 않아요"]]) { // 코랩(파이썬 3.12)의 말
    await page.fill("#dict-search", m);
    assert.equal(await page.locator("#dict-list .dict-item").count(), 1);
    assert.match(await page.textContent("#dict-list .title"), new RegExp(title));
  }
  assert.ok(await page.evaluate(() => [...document.querySelectorAll(".gl")].every((e) => ["none", "normal"].includes(getComputedStyle(e, "::before").content))), "낱말 앞에 다른 글자가 붙지 않는다");
  await page.fill("#dict-search", "TypeError");
  await page.locator("#dict-list .dict-item[open] .gl").first().press("Enter"); // 자판만으로도 낱말 뜻이 열린다
  assert.ok(await page.isVisible("#gloss-pop"));
});

test("카카오톡 안에서 열면 바깥 브라우저로 여는 길을 알려 준다", async (page, ctx) => {
  assert.ok(await page.locator("#in-app").isHidden());
  const inside = await ctx.newPage();
  await inside.addInitScript(() => Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36;KAKAOTALK 2410990" }));
  await inside.goto(page.url().split("#")[0] + "#team/K7QF06");
  await inside.waitForSelector("#in-app:not(.hidden)");
  await inside.click('[data-action="stay-inside"]');
  await inside.reload(); await inside.waitForSelector('[data-team="go"]');
  assert.ok(await inside.locator("#in-app").isHidden());
});

test("합동 수사: 같은 번호면 누구나 같은 사건, 끝나면 기록", async (page, ctx) => {
  await page.click('.menu [data-nav="cases"]');
  await page.click('[data-nav="team"]');
  await page.selectOption("#team-upto", { label: "조건문까지" });
  await page.click('[data-team="make"]');
  await page.waitForSelector('[data-team="go"]');
  const link = await page.inputValue("#team-link");
  const same = (p) => p.evaluate(async () => (await teamCases(team.code)).map((x) => [x.prog.id, x.c.kind, x.c.culprits[0], x.c.level]));
  const mine = await same(page);
  const friend = await ctx.newPage(); // 다른 사람이 링크를 연 것처럼
  await friend.goto(link);
  await friend.waitForSelector('[data-team="go"]');
  assert.deepEqual(await same(friend), mine);
  assert.deepEqual(mine.map((x) => x[3]), [1, 1, 1, 2, 2]);
  assert.equal(new Set(mine.map((x) => x[0])).size, 5);
  await friend.close();
  await page.click('[data-team="go"]');
  for (let i = 0; i < 5; i++) {
    await page.waitForFunction((n) => state.cur?.opts.team && !state.cur.solved && store.data.team.done.length === n && document.querySelector("#code-view .code-line"), i);
    if (i === 1) { await page.click("#btn-run"); await page.waitForFunction(() => state.cur.ran); await page.click("#btn-clue"); await page.reload(); await page.waitForFunction(() => state.cur?.opts.team && state.cur.clue === 1 && state.cur.step === 3); }
    await solveCurrent(page);
    await page.click('[data-action="next-case"]');
  }
  await page.waitForSelector(".team-list");
  assert.equal(await page.locator(".team-list li").count(), 5);
  assert.match(await page.evaluate(() => teamText(teamLog())), /단서 1번/);
  // 단체방에서 복사한 기록을 붙여 넣으면 빠른 순서로
  const rec = await page.evaluate(() => teamText(teamLog())), code = rec.match(/합동 수사 (\S+)/)[1];
  const as = (t) => rec.replace(/기록 \d+:\d+/, "기록 " + t);
  const pasted = `[이몽룡] [오후 3:02] ${as("9:10")}\n성춘향\n${as("6:05")}\n\n${as("12:00")}\n방자\n${as("1:00").replace(code, "ZZZZ02")}`;
  await page.click(".team-compare summary");
  await page.fill("#team-records", pasted);
  assert.deepEqual(await page.locator("#team-rank li b").allTextContents(), ["1위 성춘향", "2위 이몽룡", "3위 3번째 기록"]);
  await page.fill("#team-records", "안녕하세요");
  assert.match(await page.textContent("#team-rank"), /찾지 못했어요/);
});

test("탭 두 개에서 풀어도 서로의 기록을 덮어쓰지 않는다", async (page, ctx) => {
  const other = await ctx.newPage();
  await other.goto(page.url().split("#")[0]);
  await other.waitForSelector("#engine-status.ok", { state: "attached", timeout: 60000 });
  await start(other, "cafe", "convert"); await solveCurrent(other);
  await start(page, "grade", "boundary"); await solveCurrent(page);
  assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem(STORE_KEY)).solved).sort()), ["cafe", "grade"]);
  assert.equal(await other.evaluate(() => store.data.solved.grade), 1);
  // 다른 탭에서 사건 파일이 늘면 목록도 바뀌어, 엉뚱한 것을 지우지 않는다
  await page.evaluate(() => { store.data.myPrograms = [{ title: "가", code: "print(1)", created: 1 }]; store.save(); location.hash = "cases"; });
  await page.waitForSelector("[data-myprog]");
  await other.evaluate(() => { store.sync(); store.data.myPrograms.unshift({ title: "나", code: "print(2)", created: 2 }); store.save(); });
  await page.waitForFunction(() => document.querySelectorAll("[data-myprog]").length === 2);
  // 열어 둔 주차 화면도 새 기록을 가리켜야 지우기가 된다
  await page.evaluate(() => { store.data.weeks = [{ week: 3, files: [], concepts: [], snippets: [{ code: "print(1)", ok: true }], solved: [], ran: [], reviewed: 0, read: false }]; store.save(); location.hash = "class/3"; });
  await page.waitForSelector("#wk-run");
  await page.evaluate(() => { store.sync(); window.confirm = () => true; });
  await page.locator('[data-action="class-delete"]').click();
  assert.equal(await page.evaluate(() => store.data.weeks.length), 0);
});

test("백업을 저장하고 새 브라우저에서 불러오기", async (page) => {
  await start(page, "cafe", "convert"); await solveCurrent(page);
  await page.evaluate(() => (location.hash = "journal"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-action="backup-save"]')]);
  const file = await dl.path();
  page.once("dialog", (d) => d.accept());
  await page.click('[data-action="reset-journal"]');
  assert.equal(await page.locator(".wanted.got").count(), 0);
  await page.setInputFiles("#backup-file", { name: "b.json", mimeType: "application/json", buffer: fs.readFileSync(file) });
  await page.waitForFunction(() => document.querySelectorAll(".wanted.got").length === 1);
  assert.equal(await page.evaluate(() => store.data.solved.cafe), 1);
});

test("약점 사건, 오늘의 사건, 수배 명단에서 시작", async (page) => {
  await page.evaluate(() => { store.data.stats.global = { attempts: 1, solo: 0, helped: 1, wrongPicks: 3, wrongMotives: 1 }; store.save(); location.hash = "journal"; });
  await page.click('#view-journal [data-action="weak-case"]');
  await page.waitForFunction(() => state.cur?.c.kind === "global");
  await page.evaluate(() => dailyCase());
  await page.waitForFunction(() => state.cur?.opts.daily);
  const first = await page.evaluate(() => state.cur.c.code);
  await page.evaluate(() => dailyCase()); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => state.cur.c.code), first);
  await page.evaluate(() => (location.hash = "journal"));
  await page.click('[data-kind="infinite"]');
  await page.waitForFunction(() => state.cur?.c.kind === "infinite");
  await solveCurrent(page);
});

test("순서가 바뀐 두 줄: 둘 중 어느 줄을 골라도 되고, 고친 두 줄을 보여 준다", async (page) => {
  await start(page, "triangle", "line_order");
  await page.click("#btn-run");
  await page.click('#code-view [data-line="5"]');
  await page.click(`[data-motive="${await page.evaluate(() => state.cur.motives.findIndex((m) => m.correct))}"]`);
  assert.match(await page.textContent("#code-title"), /4번째, 5번째 줄의 순서/);
  await page.fill("#editor", await page.evaluate(() => state.cur.prog.code));
  await page.click('[data-action="check-fix"]');
  await page.waitForSelector("#solved-panel:not(.hidden)", { timeout: 60000 });
  assert.equal(await page.locator("#solved-panel .fixline.after").count(), 2);
});

test("자판만으로 사건 풀기", async (page) => {
  await start(page, "receipt", "quoted_var");
  await page.focus("#btn-run"); await page.keyboard.press("Enter");
  await page.focus(`#code-view [data-line="${await page.evaluate(() => state.cur.c.culprits[0])}"]`);
  await page.keyboard.press("Enter");
  await page.waitForSelector("#motive-panel:not(.hidden)");
});

test("끝나지 않는 코드를 넣어도 화면이 살아 있다", async (page) => {
  await start(page, "battery", "infinite");
  await page.evaluate(() => { runCase(); goArrest("시험"); setEditor($("#editor"), "while True:\n    pass\n"); });
  await page.click('[data-action="check-fix"]');
  await page.waitForFunction(() => /끝나지 않아요/.test(document.querySelector("#scene").textContent), null, { timeout: 60000 });
});

test("휴대폰: 옆으로 밀리지 않고, 메뉴와 기호 줄이 된다", async (page) => {
  await page.tap("#menu-btn"); await page.tap('.menu [data-nav="cases"]');
  assert.ok(await page.locator(".menu").isHidden());
  assert.equal(await page.getAttribute("#class-file", "accept"), null, "파일 고르기 창이 .ipynb를 막지 않게");
  await start(page, "account", "self"); await page.tap("#btn-run");
  await page.evaluate(() => goArrest("시험"));
  await page.waitForTimeout(200); // 편집기로 화면이 옮겨 가길 기다린다
  await page.evaluate(() => { const e = $("#editor"); e.value = "if x"; e.dispatchEvent(new Event("input")); e.setSelectionRange(4, 4); });
  await page.locator(".code-panel .symbols button", { hasText: /^:$/ }).tap();
  await page.locator(".code-panel .symbols button", { hasText: "들여쓰기" }).tap();
  assert.equal(await page.inputValue("#editor"), "    if x:");
  for (const v of ["home", "cases", "case", "predict", "class", "maker", "journal", "dictionary"]) {
    await page.evaluate((h) => (location.hash = h), v); await page.waitForTimeout(150);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 0, `${v} 화면이 ${over}px 넘침`);
  }
}, { phone: true });

test("읽는 도구를 못 받으면 파일 탓을 하지 않고, 다시 넣으면 읽는다", async (page, ctx) => {
  await page.waitForSelector("#engine-status.ok", { state: "attached", timeout: 60000 });
  await page.evaluate(() => { location.hash = "class"; });
  const paper = await ctx.newPage();
  await paper.setContent('<pre style="font:22px monospace;padding:30px;display:inline-block;background:#fff">for i in range(3):\n    print(i)</pre>');
  const photo = { name: "a.png", mimeType: "image/png", buffer: await paper.locator("pre").screenshot() };
  const pdf = { name: "3주차.pdf", mimeType: "application/pdf", buffer: await paper.pdf() };
  const put = async (file) => { await page.setInputFiles("#class-file", file); await page.waitForTimeout(100); await page.waitForFunction(() => !klass.busy, null, { timeout: 60000 }); };
  for (const [part, file, n] of [["**/tesseract/lang/**", photo, 1], ["**/pdf.worker.min.mjs*", pdf, 2], ["**/pdf.min.mjs*", { ...pdf, name: "4주차.pdf" }, 3]]) {
    await page.evaluate(() => { pdfjsReady = null; pdfjsAgain = "?new"; });
    await ctx.route(part, (r) => r.abort());
    await put(file);
    assert.match(await page.textContent("#class-msg"), /파일은 괜찮아요/);
    await ctx.unroute(part);
    await put(file);
    assert.equal(await page.textContent("#class-msg"), "");
    assert.equal(await page.evaluate(() => klass.files.length), n);
  }
});

test("받은 링크의 코드는 사이트 파일이나 인터넷에 손대지 못한다", async (page) => {
  const run = (code) => page.evaluate(async (c) => (await engine.call({ action: "run", code: c, inputs: [] })).output, code);
  await page.waitForSelector("#engine-status.ok", { state: "attached", timeout: 60000 });
  const probe = 'from pyodide.code import run_js\nprint(run_js("[\'caches\',\'fetch\',\'indexedDB\',\'Worker\',\'XMLHttpRequest\'].map((k) => typeof self[k] + typeof Object.getOwnPropertyDescriptor(WorkerGlobalScope.prototype, k)?.get).join()"))';
  assert.equal((await run(probe)).trim(), Array(5).fill("undefinedundefined").join());
  // 화면에 끼어든 스크립트도 실행되지 않는다
  await page.evaluate(() => { document.querySelector("#boot").innerHTML = '<img src="x" onerror="window.hacked = 1">'; });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  assert.equal(await page.evaluate(() => document.querySelector("#fonts").media), "all");
});

test("편집기: 자동 들여쓰기를 써도 되돌리기가 된다", async (page) => {
  await page.evaluate(() => { location.hash = "maker"; });
  const ta = page.locator("#maker-code"), text = () => ta.inputValue();
  await ta.click();
  await page.keyboard.type("if x:");
  await page.keyboard.press("Enter");
  assert.equal(await text(), "if x:\n    ");
  await page.keyboard.type("print(x)");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await text(), "if x:\nprint(x)");
  await page.keyboard.press("Control+z");
  assert.equal(await text(), "if x:\n    print(x)");
  await page.keyboard.press("Control+a"); await page.keyboard.press("Tab");
  assert.equal(await text(), "    if x:\n        print(x)");
  assert.equal(await page.evaluate(() => String(getSelection()).length), 26);
  for (let i = 0; i < 20; i++) await page.keyboard.press("Control+z");
  assert.equal(await text(), "");
  await page.keyboard.type('print("a₩nb", "₩3000", “끝”)'); // 한글 자판의 ₩와 휴대폰의 둥근 따옴표
  assert.equal(await text(), 'print("a\\nb", "₩3000", "끝")');
  await ta.fill('print("a₩tb")');
  assert.match(await page.textContent("#maker-warn"), /₩n/);
  await page.click('[data-action="fix-paste"]');
  assert.equal(await text(), 'print("a\\tb")');
});

test("사건 파일을 못 받으면 알려 주고, 인터넷이 돌아오면 저절로 다시 부른다", async (page, ctx) => {
  await ctx.route("**/data/**", (r) => r.abort());
  await page.goto(page.url().split("#")[0] + "#team/K7QF06");
  await page.reload();
  await page.waitForSelector("#load-fail:not(.hidden)");
  assert.doesNotMatch(await page.textContent("#team-body"), /번호로는/); // 번호 탓이 아니다
  await page.evaluate(() => { location.hash = "home"; });
  for (const a of ["first-case", "random-case", "daily-case"]) if (await page.locator(`[data-action="${a}"]:visible`).count()) await page.locator(`[data-action="${a}"]:visible`).first().click();
  await ctx.unroute("**/data/**");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForFunction(() => typeof state !== "undefined" && state.programs.length);
  assert.ok(await page.locator("#load-fail").isHidden());
  // 잠깐 한 번 끊긴 것은 티 나지 않게 다시 받는다
  let first = true;
  await ctx.route("**/data/programs.json", (r) => { if (first) { first = false; return r.abort(); } return r.continue(); });
  await page.reload();
  await page.waitForFunction(() => state.programs.length);
  assert.equal(first, false);
  assert.ok(await page.locator("#load-fail").isHidden());
});

test("파이썬을 못 받아도 코드 탓으로 말하지 않고, 인터넷이 돌아오면 그대로 이어진다", async (page, ctx) => {
  await ctx.route("**/detective.py", (r) => r.abort());
  await page.reload();
  await page.waitForSelector("#engine-status.err", { state: "attached", timeout: 60000 });
  await start(page, "grade", "boundary");
  await page.click("#btn-run");
  await page.evaluate(() => { state.cur.step = 5; goArrest(""); setEditor($("#editor"), state.cur.prog.code); });
  await page.click('[data-action="check-fix"]');
  await page.waitForFunction(() => /인터넷 연결/.test($("#brown-say").textContent), null, { timeout: 60000 });
  await ctx.unroute("**/detective.py");
  // 파일은 받았는데 브라우저가 못 읽으면 인터넷 탓을 하지 않는다
  await ctx.route("**/worker.js", (r) => r.fulfill({ contentType: "text/javascript", body: 'postMessage({ type: "fatal", message: "CompileError: unknown opcode" })' }));
  assert.match(await page.evaluate(() => engine.call({ action: "kinds" }).catch((e) => whyStopped(e, "코드 탓"))), /오래돼서/);
  assert.match(await page.textContent("#engine-status"), /업데이트.*CompileError/);
  await ctx.unroute("**/worker.js");
  await page.click('[data-action="check-fix"]');
  await page.waitForSelector("#solved-panel:not(.hidden)", { timeout: 60000 });
  // 파이썬 자체가 쓰러지는 코드 뒤에도 깨끗하게 다시 켜진다
  const run = (code) => page.evaluate((c) => engine.call({ action: "run", code: c, inputs: [] }).then((r) => r.output, () => "멈춤"), code);
  assert.equal(await run("class A:\n    def __getattr__(self, k):\n        return self.x\nA().y\n"), "멈춤");
  assert.equal(await run("print(1)"), "1\n");
});

test("저장 공간이 막힌 브라우저에서도 풀린다", async (page) => {
  await page.addInitScript(() => { for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { get() { throw new DOMException("막힘", "SecurityError"); } }); });
  await page.reload(); await page.waitForFunction(() => state.programs.length);
  await page.click('.menu [data-action="tour"]'); await page.waitForSelector("#tour:not(.hidden)"); await page.keyboard.press("Escape");
  await start(page, "grade", "boundary"); await solveCurrent(page);
  await page.click("#mute-btn");
  for (const v of ["predict", "team", "class", "journal", "dictionary"]) { await page.evaluate((h) => (location.hash = h), v); await page.waitForSelector(`#view-${v}.active`); }
}, { fresh: true });

test("좁은 휴대폰: 긴 코드나 풀이가 있어도 화면이 옆으로 밀리지 않는다", async (page) => {
  await page.setViewportSize({ width: 340, height: 700 });
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await page.click(".menu-btn"); await page.click('.menu [data-nav="predict"]');
  await page.waitForFunction(() => predict.cur);
  assert.deepEqual(await page.evaluate(() => predict.all.filter((q) => {
    showQuiz(q); const before = document.documentElement.scrollWidth; finishQuiz(true);
    return Math.max(before, document.documentElement.scrollWidth) > innerWidth;
  }).map((q) => q.code)), []);
  await page.evaluate(() => (location.hash = "dictionary"));
  await page.waitForSelector("#view-dictionary.active details", { state: "attached" });
  await page.evaluate(() => document.querySelectorAll("#view-dictionary details").forEach((d) => (d.open = true)));
  assert.equal(await wide(), 0);
}, { phone: true });

test("오프라인: 한 번 열면 인터넷 없이도 풀린다", async (page, ctx) => {
  await page.evaluate(() => navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready));
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload(); await page.waitForSelector("#engine-status.ok", { state: "attached", timeout: 60000 });
  await start(page, "grade", "boundary");
  // 저장소 이름이 index.html의 ?v=와 같아야 판이 바뀔 때 옛 파일이 섞이지 않는다
  const v = await page.evaluate(() => new URL(document.querySelector('script[src*="app.js"]').src).searchParams.get("v"));
  assert.ok((await page.evaluate(() => caches.keys())).includes("bdo-site-" + v));
  await ctx.setOffline(true);
  await page.goto(page.url().split("#")[0]); await page.waitForSelector("#engine-status.ok", { state: "attached", timeout: 60000 });
  await start(page, "grade", "boundary"); await solveCurrent(page);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const todo = tests.filter((t) => !process.argv[2] || t.name.includes(process.argv[2]));
  let failed = 0;
  const worker = async () => {
    for (let t; (t = todo.shift());) {
      const ctx = await browser.newContext({ reducedMotion: "reduce", acceptDownloads: true, ...(t.opts.phone ? PHONE : { viewport: { width: 1360, height: 850 } }) });
      const page = await ctx.newPage(), errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.setDefaultTimeout(15000);
      if (!t.opts.fresh) await page.addInitScript(() => localStorage.setItem("bug-detective-office-tour-v1", "1"));
      try {
        await page.goto(base);
        await page.waitForFunction(() => state.programs.length);
        await t.fn(page, ctx);
        assert.deepEqual(errors, []);
        console.log("통과  " + t.name);
      } catch (e) { failed++; console.log("실패  " + t.name + "\n      " + String(e.message).split("\n").slice(0, 16).join("\n      ") + (errors.length ? "\n      화면 오류: " + errors.join(" | ") : "")); }
      await ctx.close();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  await browser.close(); server.close();
  console.log(failed ? `${failed}개 실패` : "모두 통과");
  process.exit(failed ? 1 : 0);
})();
