// data/programs.py + engine/detective.py → 사이트가 읽는 JSON을 만든다.
//   node tools/build_data.mjs
// 에러 메시지는 파이썬 버전마다 조금씩 달라서, 사이트에서 쓰는 것과 같은 Pyodide로 만든다.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadPyodide } from "../vendor/pyodide/pyodide.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(root + p, "utf8");
const write = (p, data) => writeFileSync(root + p, JSON.stringify(data));

const py = await loadPyodide({ indexURL: root + "vendor/pyodide/", env: { HOME: "/home/pyodide", PYTHONHASHSEED: "0" } });
for (const [name, path] of [["detective", "engine/detective.py"], ["programs", "data/programs.py"], ["quizzes", "data/quizzes.py"], ["error_examples", "data/error_examples.py"]]) {
  py.FS.writeFile(`/home/pyodide/${name}.py`, read(path));
}
const out = JSON.parse(py.runPython(`
import sys, json
sys.path.insert(0, "/home/pyodide")
import detective, programs, quizzes, error_examples
PER_KIND = 4      # 한 코드에서 같은 종류의 실수는 이만큼만 (파일 크기)
def slim(cases):
    left, out = {}, []
    for c in cases:
        n = left.get(c["kind"], 0)
        if n < PER_KIND:
            left[c["kind"]] = n + 1
            out.append(c)
    return out
progs, cases = [], {}
for p in programs.PROGRAMS:
    r = detective.build_cases(p["code"], p["inputs"])
    assert r["ok"], (p["id"], r)
    r["cases"] = slim(r["cases"])
    cases[p["id"]] = r
    progs.append({**p, "kinds": sorted({c["kind"] for c in r["cases"]})})
quiz = []
for q in quizzes.QUIZZES:
    r = detective.run_code(q["code"])
    quiz.append({**q, "output": r["output"], "error": r["error"], "explain": detective.explain_error(r["error"])})
examples = []
for t, n, title, body in detective.ERROR_GUIDE:
    e = {"type": t, "needle": n, "title": title, "body": body}
    if title not in error_examples.NO_EXAMPLE:
        bad, good = error_examples.EXAMPLES[title]
        r = detective.run_code(bad)
        got = detective.explain_error(r["error"])
        assert got and got["title"] == title, (title, r["error"])
        assert detective.run_code(good)["ok"], (title, "고친 코드가 안 돌아감")
        e.update(bad=bad, good=good, line=r["error"]["line"])
    examples.append(e)
json.dumps({
    "programs": progs, "cases": cases, "quizzes": quiz,
    "engine": {
        "course": programs.COURSE, "kinds": detective.KINDS,
        "similar": {k: sorted(detective.similar_kinds(k)) for k in detective.KINDS},
        "errors": examples,
    },
}, ensure_ascii=False)
`));

write("data/programs.json", out.programs);
write("data/quizzes.json", out.quizzes);
write("data/engine.json", out.engine);
rmSync(root + "data/cases", { recursive: true, force: true });
mkdirSync(root + "data/cases");
let total = 0;
for (const [id, c] of Object.entries(out.cases)) { write(`data/cases/${id}.json`, c); total += c.cases.length; }
console.log(`코드 ${out.programs.length}개, 사건 ${total}개, 실수 ${Object.keys(out.engine.kinds).length}종, 결과 맞히기 ${out.quizzes.length}개`);
