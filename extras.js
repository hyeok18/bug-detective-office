// 탐정 도일남의 버그 사무소 — 사용법 튜토리얼 + 해커 놀이터
// app.js 다음에 불러온다. ($, $$, store, typeInto, engine, show 를 함께 쓴다.)

// ------------------------------------------------------------------
// 1. 처음 방문 튜토리얼
// ------------------------------------------------------------------
const TOUR_KEY = "bug-detective-office-tour-v1";
const TOUR = [
  {
    title: "어서 오세요, 탐정 도일남!",
    body: "저는 조수 <b>브라운</b>이에요. 이 사무소에는 <b>고장 난 파이썬 코드</b>가 사건으로 들어와요.<br>코드 어딘가에 <b>범인 줄</b>이 딱 하나 숨어 있어요. 그 줄을 찾아서 고치면 사건 해결이에요.",
    demo: "",
  },
  {
    title: "1. 접수 → 2. 조사",
    body: "사건을 받으면 먼저 <code>▶ 실행해서 조사하기</code>를 눌러요.<br>파이썬이 남긴 <b>영어 에러 원문</b>과, 제가 옮긴 <b>한국어 통역</b>이 같이 나와요. 영어 에러가 무서워도 괜찮아요.",
    demo: '<span class="d"> 3 </span>  for score in scores\n<span class="d">   </span>  <span class="r">SyntaxError: expected \':\'</span>\n<span class="d">   </span>  🦆 콜론(:)이 빠졌어요',
  },
  {
    title: "3. 지목",
    body: "범인이라고 생각하는 <b>줄을 눌러서</b> 지목해요.<br>조심! 에러가 가리키는 줄이 늘 범인은 아니에요. 2단계 사건은 에러 없이 <b>결과만 틀려요</b>. 그때는 <b>의뢰인이 원한 결과</b>와 비교해 보세요.",
    demo: '<span class="d"> 1 </span>  total = 0\n<span class="x"><span class="d"> 2 </span>  for i in range(1, 10):</span>   ← 여기다!\n<span class="d"> 3 </span>      total += i',
  },
  {
    title: "4. 동기 → 5. 체포",
    body: "범인을 맞히면 <b>왜 그 줄이 범인인지</b> 보기에서 골라요. 이게 '이 줄이 왜 필요한지' 연습이에요.<br>마지막으로 코드를 <b>직접 고쳐서 실행</b>하면 체포 완료! 고친 줄이 정답과 달라도, 결과만 맞으면 인정해요.",
    demo: '<span class="r">- elif score >= 80</span>\n<span>+ elif score >= 80:</span>\n<span class="d">  [ CASE CLOSED ]</span>',
  },
  {
    title: "막히면 브라운에게",
    body: "<code>브라운, 단서 줘!</code>를 누르면 단서가 <b>세 번</b>까지 나와요. 마지막은 정답이에요.<br>정답을 봐도 벌점은 없어요. 대신 그 종류의 실수는 <b>나중에 다시 사건으로 찾아와요</b>. 많이 틀린 실수일수록 더 자주 나와요.",
    demo: "",
  },
  {
    title: "수업 코드로 내 사건 만들기",
    body: "<b>내 코드로 사건 만들기</b>에 교수님 PPT나 실습 코드를 붙여 넣으면, 제가 그 코드에 실수를 몰래 심어서 새 사건을 만들어요.<br><b>수사 일지</b>에서 내 약점을, <b>에러 사전</b>에서 에러 뜻을 찾을 수 있어요. 아, 그리고 메뉴 끝의 <code>~$ terminal</code>은… 비밀이에요.",
    demo: "",
  },
];
let tourIdx = 0;
function openTour(i = 0) {
  tourIdx = i;
  $("#tour").classList.remove("hidden");
  renderTour();
  $("#tour-next").focus();
}
function closeTour() {
  $("#tour").classList.add("hidden");
  localStorage.setItem(TOUR_KEY, "1");
}
function renderTour() {
  const t = TOUR[tourIdx], last = tourIdx === TOUR.length - 1;
  $("#tour-count").innerHTML = `brown@office:~$ ./guide --step <b>${tourIdx + 1}</b>/${TOUR.length}`;
  $("#tour-title").textContent = t.title;
  typeInto($("#tour-body"), t.body, 120);
  $("#tour-demo").innerHTML = t.demo;
  $("#tour-demo").classList.toggle("hidden", !t.demo);
  $("#tour-prev").classList.toggle("hidden", tourIdx === 0);
  $("#tour-next").textContent = last ? "첫 사건 맡기" : "다음";
  $("#tour-dots").innerHTML = TOUR.map((_, k) => `<span class="${k === tourIdx ? "on" : ""}">■</span>`).join("");
}
function tourNext() {
  const body = $("#tour-body");
  if (body.classList.contains("typing")) { body.click(); return; } // 찍히는 중이면 먼저 다 보여 주기
  if (tourIdx < TOUR.length - 1) { tourIdx++; renderTour(); return; }
  closeTour();
  document.querySelector('[data-action="first-case"]')?.click();
}
function tourPrev() { if (tourIdx > 0) { tourIdx--; renderTour(); } }

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-action]");
  if (!t) return;
  const a = t.dataset.action;
  if (a === "tour") { e.preventDefault(); openTour(0); }
  else if (a === "tour-next") tourNext();
  else if (a === "tour-prev") tourPrev();
  else if (a === "tour-skip") closeTour();
});
document.addEventListener("keydown", (e) => {
  if ($("#tour").classList.contains("hidden")) return;
  if (e.key === "Escape") closeTour();
  else if (e.key === "Enter" || e.key === "ArrowRight") { e.preventDefault(); tourNext(); }
  else if (e.key === "ArrowLeft") tourPrev();
});
window.addEventListener("load", () => {
  const h = location.hash.slice(1);
  if (!localStorage.getItem(TOUR_KEY) && !h.startsWith("share=") && h !== "hack") setTimeout(() => openTour(0), 600);
});

// ------------------------------------------------------------------
// 2. 해커 놀이터: 아무 키나 치면 코드가 쏟아지고, 특정 명령어엔 반응한다.
//    실제로 해킹하는 건 하나도 없다. 분위기용이다. (단, 파이썬 코드는 진짜로 실행한다.)
// ------------------------------------------------------------------
const hack = {
  on: false, src: "", pos: 0, stream: null, timers: [], raf: 0, idle: 0, lastKey: 0, matrixBoost: 1,
};
const HACK_MAX_LINES = 400;

function hEsc(s) { return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]); }
function hOut(html, cls = "") {
  const out = $("#hack-out");
  const div = document.createElement("div");
  if (cls) div.className = cls;
  div.innerHTML = html;
  out.appendChild(div);
  while (out.childElementCount > HACK_MAX_LINES) out.firstElementChild.remove();
  hack.stream = null;
  return div;
}
function hLines(lines, gap = 60) {
  // 여러 줄을 시간차로 찍는다. [html, cls] 또는 html
  return new Promise((res) => {
    let i = 0;
    const step = () => {
      if (!hack.on) return res();
      if (i >= lines.length) return res();
      const l = lines[i++];
      Array.isArray(l) ? hOut(l[0], l[1]) : hOut(l);
      hack.timers.push(setTimeout(step, gap));
    };
    step();
  });
}
function hBar(label, ms = 1400, cls = "") {
  return new Promise((res) => {
    const div = hOut("", cls);
    const t0 = performance.now();
    const tick = () => {
      if (!hack.on) return res();
      const p = Math.min(1, (performance.now() - t0) / ms);
      const n = Math.round(p * 30);
      div.innerHTML = `${hEsc(label)} [${"█".repeat(n)}${"░".repeat(30 - n)}] ${String(Math.round(p * 100)).padStart(3)}%`;
      if (p < 1) hack.timers.push(setTimeout(tick, 40)); else res();
    };
    tick();
  });
}
function hAlert(text, sub, ok = true) {
  const a = $("#hack-alert");
  a.className = "hack-alert " + (ok ? "ok" : "no");
  a.innerHTML = hEsc(text) + (sub ? `<small>${hEsc(sub)}</small>` : "");
  void a.offsetWidth; a.classList.add("show");
  if (!ok) { $("#view-hack").classList.remove("shake"); void a.offsetWidth; $("#view-hack").classList.add("shake"); }
}
function duckPeek(ms = 1500) {
  const d = $("#hack-duck"); d.classList.add("peek");
  hack.timers.push(setTimeout(() => d.classList.remove("peek"), ms));
}
function brownSays(text) { duckPeek(); return hOut("🦆 brown> " + hEsc(text), "y"); }

// 아무 키나 칠 때: 이 사이트의 진짜 소스 코드를 몇 글자씩 흘려보낸다.
function spew(n = 4) {
  if (!hack.src) return;
  let chunk = hack.src.slice(hack.pos, hack.pos + n);
  hack.pos += n;
  if (hack.pos >= hack.src.length) hack.pos = 0;
  const parts = chunk.split("\n");
  parts.forEach((p, i) => {
    if (i > 0 || !hack.stream) hack.stream = hOutRaw();
    hack.stream.textContent += p;
  });
}
function hOutRaw() {
  const out = $("#hack-out");
  const div = document.createElement("div");
  div.className = "c";
  out.appendChild(div);
  while (out.childElementCount > HACK_MAX_LINES) out.firstElementChild.remove();
  return div;
}

const rnd = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const hex = (n) => Array.from({ length: n }, () => rnd(0, 255).toString(16).padStart(2, "0")).join(" ");
const ip = () => `${rnd(11, 223)}.${rnd(0, 255)}.${rnd(0, 255)}.${rnd(1, 254)}`;

// 가만히 있어도 가끔 로그가 올라온다.
const IDLE_LOGS = [
  () => `[${new Date().toLocaleTimeString("ko-KR", { hour12: false })}] scanning port ${rnd(1, 65535)} ... <span class="d">filtered</span>`,
  () => `[sys] packet ${ip()} → ${ip()} <span class="d">${hex(6)}</span>`,
  () => `[bug-radar] 의심 기호 감지: <span class="w">${["':'", "'\"'", "'('", "'='", "'    '", "'self'"][rnd(0, 5)]}</span> <span class="d">at line ${rnd(1, 99)}</span>`,
  () => `[mem] 0x${rnd(0x1000, 0xffff).toString(16)}: ${hex(8)}`,
  () => `<span class="d">[brown] 꽥.</span>`,
];
function idleTick() {
  if (!hack.on) return;
  if (performance.now() - hack.lastKey > 2500) {
    const f = IDLE_LOGS[rnd(0, IDLE_LOGS.length - 1)];
    hOut(f());
  }
  hack.idle = setTimeout(idleTick, rnd(700, 1800));
}

// 매트릭스 비
function startMatrix() {
  const cv = $("#matrix"), ctx = cv.getContext("2d");
  const chars = "01アイウエオカキクケコサシスセソ도일남브라운버그탐정{}[]():=<>#$%&*+".split("");
  let cols = [], fs = 16, w = 0, h = 0, last = 0;
  const resize = () => {
    w = cv.width = cv.clientWidth; h = cv.height = cv.clientHeight;
    cols = Array.from({ length: Math.ceil(w / fs) }, () => rnd(-50, 0));
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
  };
  resize();
  window.addEventListener("resize", resize);
  const draw = (t) => {
    if (!hack.on) return;
    hack.raf = requestAnimationFrame(draw);
    if (t - last < 55) return; last = t;
    ctx.fillStyle = "rgba(0,0,0,0.08)"; ctx.fillRect(0, 0, w, h);
    ctx.font = fs + "px monospace";
    for (let i = 0; i < cols.length; i++) {
      if (Math.random() > 0.5 * hack.matrixBoost && cols[i] < 0) { cols[i]++; continue; }
      const y = cols[i] * fs;
      ctx.fillStyle = Math.random() < 0.06 ? "#eafff0" : "#39ff7a";
      ctx.fillText(chars[rnd(0, chars.length - 1)], i * fs, y);
      cols[i] = y > h && Math.random() > 0.975 ? 0 : cols[i] + 1;
    }
  };
  hack.raf = requestAnimationFrame(draw);
}

// 명령어들
const HACK_CMDS = {
  help: async () => {
    await hLines([
      ["사용 가능한 명령어 (일부):", "w"],
      "  help          이 목록",
      "  whoami        나는 누구인가",
      "  hack <대상>   대상을 해킹(하는 척)한다",
      "  scan          주변 버그 스캔",
      "  ls / cat      파일 보기",
      "  matrix        비를 더 세게",
      "  brown         조수 호출",
      "  print(...)    진짜 파이썬 실행",
      "  clear / exit  지우기 / 나가기",
      ["  ...숨겨진 명령어가 더 있다는 소문이 있어요.", "d"],
    ], 35);
  },
  whoami: async () => {
    await hLines([["root (본명: 탐정 도일남)", "w"], "권한: 모든 버그를 체포할 수 있음", "조수: 브라운 (고무오리, 꽥)"], 80);
  },
  ls: async () => {
    await hLines(["drwxr-xr-x  cases/", "drwxr-xr-x  evidence/", "-rw-r--r--  suspects.txt", "-rw-------  brown_diary.txt", "-rwxr-xr-x  arrest.py"], 50);
  },
  cat: async (arg) => {
    if (/brown_diary/.test(arg)) {
      await hLines(["== 브라운의 일기 ==", "오늘 탐정 도일남이 콜론을 또 빼먹었다.", "나는 말없이 고개를 끄덕였다. 고무오리니까.", ["(일기 훔쳐보지 마세요 꽥)", "y"]], 120);
      duckPeek();
    } else if (/suspects/.test(arg)) {
      await hLines(["용의자 목록:", "  1. 빠진 콜론 (:)", "  2. 짝 안 맞는 따옴표 (\" ')", "  3. 들쭉날쭉 들여쓰기", "  4. = 와 == 를 헷갈린 자", "  5. range 끝 하나 모자란 자", "  6. self 를 잊은 자"], 60);
    } else if (/arrest/.test(arg)) {
      await hLines(['def arrest(bug):', '    print("범인은 바로", bug.line, "번째 줄!")', '    return "CASE CLOSED"'], 60);
    } else await hLines([["cat: 그런 파일 없음. ls 로 확인해 보세요.", "r"]]);
  },
  scan: async () => {
    await hBar("scanning ~/cases", 1500);
    const n = rnd(3, 9);
    for (let i = 0; i < n; i++) hOut(`  [!] bug#${rnd(100, 999)}  ${["SyntaxError", "IndentationError", "NameError", "TypeError", "ValueError", "IndexError"][rnd(0, 5)]}  <span class="d">line ${rnd(1, 80)}</span>`, "r");
    hOut(`${n}개의 버그 발견. 사건 받기에서 체포하세요.`, "w");
  },
  hack: async (arg) => {
    const target = arg || "mainframe";
    hOut(`target: ${hEsc(target)} (${ip()})`, "w");
    await hBar("bypassing firewall    ", 900);
    await hBar("cracking password     ", 1300);
    await hLines(Array.from({ length: 6 }, () => `  ${hex(16)}`), 40);
    await hBar("injecting rubber duck ", 900, "y");
    if (Math.random() < 0.25) { hAlert("ACCESS DENIED", "방화벽이 꽥 하고 막았어요. 다시 해 보세요.", false); hOut("ACCESS DENIED", "r"); }
    else { hAlert("ACCESS GRANTED", `${target} 접속 성공 (했다고 치자)`); hOut("ACCESS GRANTED", "w"); }
  },
  sudo: async (arg) => {
    if (/rm\s+-rf/.test(arg)) return HACK_CMDS.rm("-rf /");
    hAlert("ACCESS DENIED", "브라운이 비밀번호를 물고 안 놔줘요", false);
    hOut("[sudo] password for doilnam: ********", "d");
    await hLines([["sudo: 고무오리의 허락이 필요합니다.", "r"]]);
    brownSays("꽥! (안 돼요)");
  },
  rm: async (arg) => {
    if (!/-rf/.test(arg)) { hOut("rm: 무엇을 지울까요?", "r"); return; }
    hOut("rm -rf / 실행 중...", "r");
    await hLines(["deleting /bin ...", "deleting /usr ...", "deleting /home/doilnam/과제 ...", "deleting /브라운의_간식 ..."].map((l) => [l, "r"]), 250);
    hAlert("SYSTEM FAILURE", "…은 농담이에요. 아무것도 안 지워졌어요.", false);
    brownSays("간식 폴더는 지우면 안 돼요.");
  },
  matrix: async () => {
    hack.matrixBoost = hack.matrixBoost > 1 ? 1 : 2.2;
    $("#matrix").style.opacity = hack.matrixBoost > 1 ? ".5" : ".22";
    hOut(hack.matrixBoost > 1 ? "비를 세게 내립니다." : "비를 원래대로.", "w");
  },
  brown: async () => {
    const lines = [
      "범인은 항상 가장 작은 기호 뒤에 숨어 있어요.",
      "에러 메시지는 범인이 아니라 목격자예요. 진술을 잘 들어 보세요.",
      "모르겠으면 저한테 한 줄씩 설명해 보세요. 고무오리 디버깅이에요.",
      "콜론 빠뜨리지 마세요. 진짜로요.",
      "꽥.",
    ];
    brownSays(lines[rnd(0, lines.length - 1)]);
  },
  duck: async () => HACK_CMDS.brown(),
  "꽥": async () => { duckPeek(2200); hOut("꽥꽥꽥꽥꽥꽥꽥꽥!!!", "y"); },
  quack: async () => HACK_CMDS["꽥"](),
  doilnam: async () => {
    await hLines([["== 탐정 도일남 ==", "w"], "직업: 버그 전문 탐정", "특기: 에러 메시지를 한국어로 듣기", "약점: 새벽 1시의 콜론", "조수: 브라운"], 90);
  },
  "도일남": async () => HACK_CMDS.doilnam(),
  "브라운": async () => HACK_CMDS.brown(),
  "코드브릿지": async () => {
    await hLines([["코드 브릿지 튜터링 최종 프로젝트", "w"], "파이썬을 혼자 공부하는 모든 후배에게", ["다들 수고했어요. 꽥.", "y"]], 120);
  },
  "42": async () => hOut("삶, 우주, 그리고 모든 것에 대한 답. 하지만 버그는 아직 남아 있어요.", "w"),
  hello: async () => hOut("hello, world! (파이썬이라면 print(\"hello, world!\") 라고 쳐 보세요)", "w"),
  ping: async (arg) => { await hLines(Array.from({ length: 4 }, (_, i) => `64 bytes from ${hEsc(arg || "brown")}: icmp_seq=${i + 1} time=${(Math.random() * 30 + 1).toFixed(1)} ms`), 300); },
  date: async () => hOut(new Date().toString()),
  clear: async () => { $("#hack-out").innerHTML = ""; hack.stream = null; },
  exit: async () => { location.hash = "home"; },
};

async function runHackCommand(raw) {
  const line = raw.trim();
  hOut(`<span class="d">root@bug-office:~#</span> ${hEsc(line)}`);
  if (!line) return;
  // 파이썬처럼 보이면 진짜로 실행한다.
  if (/^(print|for |while |if |import |def |[a-zA-Z_]\w*\s*=[^=]|\d+\s*[-+*/%])/.test(line) || /\bprint\(/.test(line)) {
    try {
      await engine.ready;
      const r = await engine.call({ action: "run", code: line.replace(/;\s*/g, "\n"), inputs: [] }, 8000);
      if (r.output) hOut(hEsc(r.output.replace(/\n$/, "")), "w");
      if (r.error) {
        hOut(hEsc(r.error.text || r.error.type + ": " + r.error.message), "r");
        if (r.explain) brownSays(r.explain.title);
      }
      if (!r.output && !r.error) hOut("(출력 없음. print()로 보여 달라고 해 보세요)", "d");
    } catch { hOut("파이썬 엔진이 아직 준비 중이에요.", "r"); }
    return;
  }
  const [cmd, ...rest] = line.split(/\s+/);
  const f = HACK_CMDS[cmd.toLowerCase()] || HACK_CMDS[cmd];
  if (f) return f(rest.join(" "));
  // 모르는 명령어: 그래도 뭔가 있어 보이게
  const fancy = [
    async () => { await hBar(`compiling ${cmd}`, 900); hOut(`${hEsc(cmd)}: 컴파일 완료. 아무 일도 일어나지 않았지만 멋졌어요.`, "w"); },
    async () => { await hLines(Array.from({ length: 5 }, () => `  decrypt> ${hex(12)}`), 50); hOut(`'${hEsc(cmd)}' 해독 결과: 꽥`, "y"); },
    async () => { await hBar(`uploading ${cmd} to satellite`, 1200); hOut("위성 응답: 404 오리를 찾을 수 없음", "r"); },
    async () => { hOut(`${hEsc(cmd)}: command not found`, "r"); brownSays("help 를 쳐 보세요. 숨은 명령어도 있어요."); },
  ];
  await fancy[rnd(0, fancy.length - 1)]();
}

async function hackEnter() {
  if (hack.on) { $("#hack-in").focus(); return; }
  hack.on = true;
  document.body.classList.add("hack-mode");
  if (!hack.src) {
    try {
      const [a, b] = await Promise.all([fetch("engine/detective.py").then((r) => r.text()), fetch("app.js").then((r) => r.text())]);
      hack.src = a + "\n\n" + b;
    } catch { hack.src = "while True:\n    find_bug()\n"; }
  }
  startMatrix();
  const clock = () => { if (hack.on) { $("#hack-clock").textContent = new Date().toLocaleTimeString("ko-KR", { hour12: false }); hack.timers.push(setTimeout(clock, 1000)); } };
  clock();
  if (!$("#hack-out").childElementCount) {
    await hLines([
      ["BROWN-OS v3.14 (tty1)", "w"],
      ["", ""],
      "[ OK ] 고무오리 커널 로드",
      "[ OK ] 네온 조명 켜는 중",
      "[ OK ] 버그 레이더 온라인",
      ["경고: 이 터미널은 진짜 해킹을 하지 않습니다. 기분만 냅니다.", "d"],
      ["", ""],
      ["아무 키나 마구 쳐 보세요. 명령어가 궁금하면 help.", "y"],
    ], 120);
  }
  hack.lastKey = performance.now();
  idleTick();
  $("#hack-in").focus();
}
function hackLeave() {
  if (!hack.on) return;
  hack.on = false;
  document.body.classList.remove("hack-mode");
  cancelAnimationFrame(hack.raf);
  clearTimeout(hack.idle);
  hack.timers.forEach(clearTimeout); hack.timers = [];
}

(function bindHack() {
  const inp = $("#hack-in");
  inp.addEventListener("keydown", (e) => {
    hack.lastKey = performance.now();
    if (e.key === "Enter") { e.preventDefault(); const v = inp.value; inp.value = ""; runHackCommand(v); return; }
    if (e.key === "Escape") { location.hash = "home"; return; }
    if (e.key.length === 1 || e.key === "Backspace") spew(rnd(3, 7));
  });
  $("#view-hack").addEventListener("click", (e) => { if (!e.target.closest("a")) inp.focus(); });
})();

// ------------------------------------------------------------------
// 3. 오리를 누르면 꽥 (소리 파일 없이 브라우저에서 직접 합성)
// ------------------------------------------------------------------
let audioCtx = null;
const MUTE_KEY = "bug-detective-office-muted";
let muted = localStorage.getItem(MUTE_KEY) === "1";
function renderMute() {
  const b = $("#mute-btn");
  b.textContent = muted ? "🔇 소리 꺼짐" : "🔊 소리 켜짐";
  b.classList.toggle("off", muted);
  b.setAttribute("aria-pressed", String(muted));
}
$("#mute-btn").addEventListener("click", () => { muted = !muted; localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); renderMute(); });
renderMute();
function quackSound() {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const ctx = audioCtx, t0 = ctx.currentTime;
    const out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
    // 콧소리 느낌의 두 포먼트
    const f1 = ctx.createBiquadFilter(); f1.type = "bandpass"; f1.frequency.value = 1050; f1.Q.value = 3.5;
    const f2 = ctx.createBiquadFilter(); f2.type = "bandpass"; f2.frequency.value = 2400; f2.Q.value = 5;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200;
    const env = ctx.createGain(); env.gain.value = 0;
    env.connect(f1); env.connect(f2); f1.connect(lp); f2.connect(lp); lp.connect(out);
    const pitch = 0.9 + Math.random() * 0.25;
    for (const [type, mul, vol] of [["sawtooth", 1, 0.9], ["square", 1.005, 0.35]]) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(310 * pitch * mul, t0);
      o.frequency.linearRampToValueAtTime(420 * pitch * mul, t0 + 0.04);
      o.frequency.exponentialRampToValueAtTime(240 * pitch * mul, t0 + 0.26);
      const g = ctx.createGain(); g.gain.value = vol; o.connect(g); g.connect(env);
      o.start(t0); o.stop(t0 + 0.32);
    }
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(1, t0 + 0.015);
    env.gain.setValueAtTime(1, t0 + 0.12);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
  } catch { /* 소리가 안 되는 환경이면 조용히 넘어간다 */ }
}
document.addEventListener("click", (e) => {
  const d = e.target.closest(".duck");
  if (!d) return;
  if (d.closest(".brand")) e.preventDefault();
  quackSound();
  d.classList.remove("quack"); void d.offsetWidth; d.classList.add("quack");
  const pop = document.createElement("div");
  pop.className = "quack-pop"; pop.textContent = "꽥!";
  pop.style.left = e.clientX + "px"; pop.style.top = (e.clientY - 20) + "px";
  document.body.appendChild(pop);
  setTimeout(() => pop.remove(), 850);
  if (hack.on && d.id === "hack-duck") hOut("🦆 brown> 꽥!", "y");
});

// ------------------------------------------------------------------
// 4. 기록 백업 (파일로 저장 / 불러오기)
// ------------------------------------------------------------------
function backupSave() {
  const payload = { app: "bug-detective-office", version: 1, savedAt: new Date().toISOString(), data: store.data };
  const blob = new Blob([JSON.stringify(payload, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  const d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = `bug-office-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  $("#backup-msg").textContent = `백업 파일을 저장했어요. (만든 사건 ${store.data.myPrograms.length}개)`;
}
async function backupLoad(file) {
  const msg = $("#backup-msg");
  try {
    const payload = JSON.parse(await file.text());
    const d = payload && payload.app === "bug-detective-office" ? payload.data : null;
    if (!d || typeof d !== "object") throw new Error("형식");
    const mine = store.data;
    // 합치기: 만든 사건은 이름+코드가 같으면 하나만, 통계는 더 많이 푼 쪽을 남긴다.
    const seen = new Set(mine.myPrograms.map((p) => p.title + "\u0000" + p.code));
    let added = 0;
    for (const p of d.myPrograms || []) {
      const k = p.title + "\u0000" + p.code;
      if (p && typeof p.code === "string" && !seen.has(k)) { mine.myPrograms.push(p); seen.add(k); added++; }
    }
    for (const [k, v] of Object.entries(d.stats || {})) {
      if (!mine.stats[k] || (v.attempts || 0) > (mine.stats[k].attempts || 0)) mine.stats[k] = v;
    }
    for (const [k, v] of Object.entries(d.errorsMet || {})) if (!mine.errorsMet[k]) mine.errorsMet[k] = v;
    if (Array.isArray(d.history) && d.history.length > mine.history.length) mine.history = d.history;
    if (d.firstDone) mine.firstDone = true;
    store.save();
    renderJournal();
    msg.textContent = `불러왔어요. 새로 추가된 사건 파일 ${added}개, 수사 일지도 합쳤어요.`;
  } catch {
    msg.textContent = "이 파일은 버그 사무소 백업 파일이 아닌 것 같아요.";
  }
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-action]");
  if (!t) return;
  if (t.dataset.action === "backup-save") backupSave();
  else if (t.dataset.action === "backup-load") $("#backup-file").click();
});
$("#backup-file").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) backupLoad(f); e.target.value = ""; });
// 브라우저가 저장 공간이 부족할 때 기록을 먼저 지우지 않도록 부탁해 둔다 (지원하는 브라우저만).
try { navigator.storage?.persist?.(); } catch { /* 무시 */ }
