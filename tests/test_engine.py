"""사건 엔진과 자료 점검.   python3 -m unittest discover tests

사이트가 내는 모든 사건에 대해, 범인 줄을 원래 줄로 되돌리면 정말 해결되는지까지 확인한다.
"""
import json
import pathlib
import random
import sys
import unittest
import warnings

warnings.simplefilter("ignore", ResourceWarning)      # 사건 코드가 일부러 파일을 안 닫을 때가 있다
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "engine"), str(ROOT / "data"), str(ROOT / "tests")]
import detective as d  # noqa: E402
from programs import COURSE, PROGRAMS  # noqa: E402
from quizzes import QUIZZES  # noqa: E402
from samples import SAMPLES  # noqa: E402


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


class Cases(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.built = {p["id"]: d.build_cases(p["code"], p["inputs"]) for p in PROGRAMS}

    def test_every_program_makes_cases(self):
        self.assertEqual(len({p["id"] for p in PROGRAMS}), len(PROGRAMS))
        for p in PROGRAMS:
            self.assertIn(p["concept"], COURSE)
            self.assertTrue(self.built[p["id"]]["ok"], p["id"])
            self.assertGreaterEqual(len(self.built[p["id"]]["cases"]), 10, p["id"])

    def test_every_kind_appears(self):
        seen = {c["kind"] for r in self.built.values() for c in r["cases"]}
        self.assertEqual(set(d.KINDS) - seen, set())

    def test_culprit_is_the_line_to_fix(self):
        """범인 줄 하나만 원래대로 돌리면 해결되고, 고치기 전에는 해결되지 않는다."""
        for p in PROGRAMS:
            for c in self.built[p["id"]]["cases"]:
                with self.subTest(p["id"], kind=c["kind"], line=c["culprits"]):
                    lines = c["code"].rstrip("\n").split("\n")
                    self.assertTrue(all(1 <= n <= len(lines) for n in c["culprits"]))
                    self.assertFalse(d.check_fix(c["code"], c["expected"], p["inputs"])["solved"])
                    if c["kind"] in ("global", "reset"):
                        continue      # 줄을 옮기거나 새로 넣어야 하는 사건
                    n = c["culprits"][0] - 1
                    lines[n:n + len(c["culprits"])] = c["original"].split("\n")
                    self.assertTrue(d.check_fix("\n".join(lines) + "\n", c["expected"], p["inputs"])["solved"])

    def test_student_code(self):
        """학생이 넣을 법한 지저분한 코드로도 풀 수 있는 사건이 나온다."""
        for name, (code, inputs) in SAMPLES.items():
            built = d.build_cases(code, inputs)
            self.assertTrue(built["ok"], name)
            for c in built["cases"]:
                with self.subTest(name, kind=c["kind"], line=c["culprits"]):
                    self.assertFalse(d.check_fix(c["code"], c["expected"], inputs)["solved"])
                    if c["kind"] in ("global", "reset"):
                        continue
                    lines = c["code"].rstrip("\n").split("\n")
                    n = c["culprits"][0] - 1
                    lines[n:n + len(c["culprits"])] = c["original"].split("\n")
                    self.assertTrue(d.check_fix("\n".join(lines) + "\n", c["expected"], inputs)["solved"])

    def test_first_clue_matches_what_the_student_sees(self):
        """단서 1이 말하는 에러 문구가 실제 에러에 들어 있어야 한다."""
        import re
        for r in self.built.values():
            for c in r["cases"]:
                info = d.KINDS[c["kind"]]
                clue = info.get("clue1_logic" if c["level"] == 2 else "clue1_error") or info["clue1"]
                if c["level"] == 2:
                    self.assertNotIn("에러 메시지", clue, c["kind"])
                elif "에러는 없는데" in clue:
                    self.fail(c["kind"] + ": 에러가 났는데 없다고 말함")
                elif c["error"]["type"] != "TooLong":
                    for quoted in re.findall(r"'([a-zA-Z_ ]{6,})'", clue):
                        where = c["error"]["type"] + ": " + c["error"]["message"]
                        self.assertIn(quoted, where, c["kind"] + " / " + clue)


class Explain(unittest.TestCase):
    def check(self, code, title_part):
        self.assertIn(title_part, d.explain_error(d.run_code(code)["error"])["title"])

    def test_common_errors(self):
        self.check('print("a" 1)', "쉼표")
        self.check("if 1\n  pass", "콜론")
        self.check('print("a" + 1)', "문자열과 숫자")
        self.check('print(1 < "2")', "크기를 비교")
        self.check("for i in 5:\n    pass", "하나씩 꺼낼 수 없는")
        self.check('range("3")', "정수가 필요한")
        self.check("[1][5]", "없는 번호")
        self.check("[].pop()", "빈 리스트")
        self.check('float("3cm")', "소수로")
        self.check("a, b = 1, 2, 3", "나눠 담을")
        self.check("x = None\nx.append(1)", "None")
        self.check("while True:\n    pass", "끝나지 않아요")
        self.check("return 1", "return이 함수 밖")
        self.check('n = 007', "0으로 시작")
        self.check('"7" % 2', "% 계산")
        self.check('int("3 5".split())', "숫자로 바꿀 수 없는 자료")
        self.check('print "hi"', "괄호를 안 썼")

    def test_vague_syntax_errors_point_at_the_shape(self):
        for code, word in [("a = 1\na++", "n += 1"), ("a = 1\nif a => 1:\n    pass", ">="), ("if 1 && 1:\n    pass", "and"),
                           ("a = 1\nelse if a:\n    pass", "elif"), ("my name = 3", "빈칸"), ("int n = 3", "자료형"),
                           ("class = 3", "이미 쓰고"), ("for i on range(3):\n    pass", "in"), ("a = 1\nif a = = 1:\n    pass", "붙여")]:
            self.assertIn(word, d.explain_error(d.run_code(code)["error"])["body"], code)
        # 따옴표 안의 글자를 보고 엉뚱한 말을 하지 않는다
        self.assertNotIn(">=", d.explain_error(d.run_code('x = "a => b" 5 5')["error"])["body"])
        self.assertIn("import math", d.explain_error(d.run_code("print(math.pi)")["error"])["body"])
        self.assertNotIn("import", d.explain_error(d.run_code("print(time)")["error"])["body"])
        self.assertIn("format()", d.explain_error(d.run_code('print("{} {}".format(1))')["error"])["body"])


class Trace(unittest.TestCase):
    def test_values_follow_the_run(self):
        r = d.trace_code("total = 0\nfor n in [1, 2]:\n    total = total + n\nprint(total)\n")
        self.assertEqual([s["line"] for s in r["steps"]], [1, 2, 3, 2, 3, 2, 4, None])
        self.assertEqual(r["steps"][4]["vars"], {"total": "1", "n": "2"})
        self.assertIn("total + n → 1 + 2 → 3", r["steps"][4]["say"])
        self.assertEqual(r["output"], "3\n")

    def test_peeking_never_changes_the_program(self):
        """CCTV로 봐도 실행 결과는 그대로여야 한다 (모든 기본 코드와 문제)."""
        samples = [{"code": code, "inputs": inputs} for code, inputs in SAMPLES.values()]
        for item in PROGRAMS + QUIZZES + samples:
            plain = d.run_code(item["code"], item.get("inputs"))
            seen = d.trace_code(item["code"], item.get("inputs"))
            self.assertEqual(plain["output"], seen["output"], item["code"])
            self.assertEqual(plain["error"], seen["error"], item["code"])

    def test_says_what_happens(self):
        says = lambda code: [s["say"] for s in d.trace_code(code)["steps"]]
        r = says("t = 0\nfor n in [5]:\n    t += n\nprint(t)\n")
        self.assertIn("`5` 값을 꺼내", r[1])
        self.assertIn("t + n → 0 + 5 → 5", r[2])
        self.assertIn("더 꺼낼 값이 없어서", r[3])
        self.assertIn("이렇게 나와요: `5`", r[4])
        self.assertIn("`f()` 함수 안으로", says("def f():\n    return 1\nx = f()\n")[1])
        self.assertIn("[1, 2]", says("a = [1]\na.append(2)\n")[1])
        self.assertEqual(len(says("a = [n for n in range(9)]\n")), 2)      # 리스트 안 반복은 한 장면

    def test_long_run_is_cut(self):
        r = d.trace_code("n = 0\nwhile n < 5000:\n    n += 1\n")
        self.assertEqual(len(r["steps"]), d.TRACE_LIMIT + 1)      # 마지막 장면은 끝난 뒤의 모습
        self.assertEqual(r["steps"][-1]["vars"], {"n": "5000"})
        self.assertTrue(d.trace_code("while True:\n    pass\n")["cut"])


class ClassCode(unittest.TestCase):
    """수업에서 붙여 넣을 법한 코드: 실행할 때마다 달라지는 값이 있어도 풀 수 있어야 한다."""

    SAMPLES = [
        "import random\nn = random.randint(1, 100)\nprint('숫자:', n)\nif n > 50:\n    print('크다')\nelse:\n    print('작다')\n",
        "import time\nstart = time.time()\nfor i in range(3):\n    print(i)\n    time.sleep(1)\nprint('걸린 시간:', time.time() - start)\n",
        "from datetime import datetime, date\nnow = datetime.now()\nprint(now, now.year, date.today())\n",
        "import time\nprint(time.ctime(), time.strftime('%H:%M'), time.localtime().tm_year)\n",
        "a = [1, 2]\nb = a\nprint(id(a), id(b), id(a) == id(b))\n",
        "class Dog:\n    pass\nd = Dog()\nprint(d)\n",
        "import sys\nx = 5\nif x > 3:\n    print('끝')\n    sys.exit()\nprint('안 나옴')\n",
    ]

    def test_original_code_solves_every_case(self):
        for src in self.SAMPLES:
            built = d.build_cases(src)
            self.assertTrue(built["ok"] and built["cases"], src)
            keep = [object() for _ in range(500)]    # 메모리 주소가 달라져도 맞아야 한다
            self.assertTrue(d.check_fix(src, built["expected"])["solved"], src)
            del keep

    def test_invisible_spaces_do_not_fail_a_fix(self):
        self.assertTrue(d.check_fix("print('가 ')\nprint('나', end='')\n", "가\n나\n")["solved"])
        self.assertFalse(d.check_fix("print(' 가')\nprint('나')\n", "가\n나\n")["solved"])
        self.assertFalse(d.check_fix("print('가')\nprint()\nprint('나')\n", "가\n나\n")["solved"])

    def test_clock_is_given_back(self):
        import datetime
        import time
        before = time.time, time.sleep, datetime.datetime, datetime.date
        for src in self.SAMPLES + ["import time\ntime.sleep('a')\n"]:
            d.run_code(src)
        self.assertEqual((time.time, time.sleep, datetime.datetime, datetime.date), before)

    def test_missing_module_is_not_the_students_fault(self):
        err = {"type": "ModuleNotFoundError", "message": "No module named 'matplotlib'", "line": 1}
        self.assertIn("코랩", d.explain_error(err)["body"])


class LineQuestion(unittest.TestCase):
    def test_answers_are_real(self):
        for p in PROGRAMS:
            for seed in range(4):
                q = d.line_question(p["code"], p["inputs"], rng=random.Random(seed))
                self.assertTrue(q["ok"], p["id"])
                self.assertEqual([o["correct"] for o in q["options"]].count(True), 1)
                self.assertEqual(len({o["text"] for o in q["options"]}), 3)
                lines = p["code"].splitlines(keepends=True)
                del lines[q["line"] - 1]
                r = d.run_code("".join(lines), p["inputs"])
                right = next(o for o in q["options"] if o["correct"])
                if right["kind"] == "err":
                    self.assertIn(r["error"]["type"], right["text"])
                elif right["kind"] == "out":
                    self.assertEqual(right["text"], r["output"] or "(아무것도 안 나와요)")


class Files(unittest.TestCase):
    """data/*.json이 최신인지. 실패하면 node tools/build_data.mjs 를 다시 돌린다."""

    def test_json_matches_source(self):
        site = load("data/programs.json")
        self.assertEqual([(p["id"], p["code"]) for p in site], [(p["id"], p["code"]) for p in PROGRAMS])
        self.assertEqual(load("data/engine.json")["kinds"], d.KINDS)
        self.assertEqual([q["code"] for q in load("data/quizzes.json")], [q["code"] for q in QUIZZES])
        for p in site:
            cases = load("data/cases/%s.json" % p["id"])["cases"]
            self.assertEqual({c["kind"] for c in cases}, set(p["kinds"]))

    def test_quiz_errors_are_explained(self):
        for q in load("data/quizzes.json"):
            if q["error"]:
                self.assertIn(q["error"]["type"], q["why"], q["code"])

    def test_trace_words(self):
        """CCTV 설명: 입력한 값, 다음 조건, 읽기 파일, except로 가는 줄을 실제 일어난 대로 말한다."""
        def says(code, inputs=None):
            return [s["say"] for s in d.trace_code(code, inputs)["steps"]]
        self.assertIn("`n`에 `7` 값", says("n = int(input())\nprint(n)\n", ["7"])[0])
        self.assertIn("숫자를 쳐도 글자", says("n = input()\nprint(n)\n", ["7"])[0])
        got = says("x = 1\nif x > 5:\n    print(1)\nelif x > 3:\n    print(2)\nelse:\n    if x > 2:\n        print(3)\n")
        self.assertTrue(got[1].endswith("다음 조건(elif)으로 넘어가요."))
        self.assertTrue(got[2].endswith("else 쪽을 실행해요."))
        self.assertTrue(got[3].endswith("안쪽 줄은 건너뛰어요."))
        got = says("f = open('a.txt', 'w')\nf.write('hi')\nf.close()\nf = open('a.txt')\na = f.readline()\nb = f.readline()\nf.close()\n")
        self.assertIn("저장돼요", got[2])
        self.assertIn("한 줄을 읽어요", got[4])
        self.assertIn("더 읽을 줄이 없어서", got[5])
        self.assertNotIn("저장돼요", got[6])
        got = says("try:\n    a = 1 / 0\nexcept ZeroDivisionError:\n    print('no')\n")
        self.assertIn("except를 보러 가요", got[1])
        self.assertIn("에러를 잡았어요", got[2])
        got = says("try:\n    a = 1 / 0\nexcept ValueError:\n    print('no')\n")
        self.assertIn("못 잡아요", got[2])
        # 에러가 난 줄: 그때 들어 있던 값과 없는 이름을 짚어 준다
        self.assertIn("`a`에 `'2'`", says("a = input()\nprint(a + 1)\n", ["2"])[1])
        self.assertIn("`totl` 이름이 아직 없어요", says("total = 1\nprint(totl)\n")[1])
        got = says("n = 0\ndef up():\n    n = n + 1\nup()\n")
        self.assertIn("함수 안에는 아직 없어요", got[-2])
        self.assertIn("`k` 이름이 아직 없어요", says("a = [i * k for i in range(3)]\n")[0])
        self.assertNotIn("에러가 나요", says("f = lambda x: x + k\nprint(f(1))\n")[0])
        self.assertIn("`a`에 `2`, `b`에 `1`", says("a = 1\nb = 2\na, b = b, a\nprint(a, b)\n")[2])
        self.assertIn("`a`에 `3`, `b`에 `4`", says("a, b = map(int, input().split())\nprint(a)\n", ["3 4"])[0])
        got = says("def g(x):\n    return x / 0\ntry:\n    y = g(3)\nexcept ZeroDivisionError:\n    y = 0\n")
        self.assertIn("부른 곳에 있는 except", got[3])
        self.assertIn("쓰기용으로 연 파일", says("f = open('b.txt', 'w')\nf.read()\n")[1])

    def test_spelling_help(self):
        def body(src):
            return json.loads(d.api(json.dumps({"action": "run", "code": src})))["explain"]["body"]
        for src, want in [("prnt(3)", "print"), ("Print(3)", "print"), ("total = 1\nprint(totla)", "total"), ("x = true", "True"),
                          ("a = []\na.appendd(1)", "append"), ("def f():\n    count = 1\n    return cuont\nf()", "count")]:
            self.assertIn("혹시 %s의" % want, body(src), src)
        for src in ("print(q)", "[1].add(2)", "print(math.pi)", "zebra()"):
            self.assertNotIn("혹시", body(src), src)
        self.assertNotIn("혹시", d.check_fix("prnt(3)", "3")["explain"]["body"], "사건에서는 답이 되므로 알려 주지 않는다")

    def test_syntax_repair(self):
        def body(src):
            return json.loads(d.api(json.dumps({"action": "run", "code": src})))["explain"]["body"]
        for src, want in [
                ("def f():\n    retrn 1", "혹시 return의"), ("if 1:\n    pass\neles:\n    pass", "혹시 else의"), ("Def f():\n    pass", "혹시 def의"),
                ("improt math", "혹시 import의"), ("try:\n    x = 1\nexept ValueError:\n    pass", "혹시 except의"), ("if 1 adn 2:\n    pass", "혹시 and의"),
                ("total = 1\niftotal > 0:\n    pass", "if 다음을 한 칸"), ("for iin range(3):\n    pass", "in 앞을 한 칸"), ("for i inrange(3):\n    pass", "in 다음을 한 칸"),
                ("p rint(3)", "(print)"), ("answer  3", "answer 다음에 ="), ("guess  int('3')", "guess 다음에 ="), ("x = [1,, 2]", "두 번 적혀"),
                (";x = 3", "줄 맨 앞에 ;"), ("a = [1]\nfor i in range(len(a):\n    pass", "2개인데"), ("if 1:\n    pass\nelif 2 >== 1:\n    pass", "두 번 적혀"),
                ("def add a, b:\n    pass", "이름 뒤에 괄호"), ("def hi(x):\n    pass\nhi\"가\"", "hi( )"),
                ("for i in range(3)!:\n    pass", "! 기호가 잘못"), ("a = 1\nb = 2\nc = a  b", "a, b 사이에")]:
            self.assertIn(want, body(src), src)
        self.assertIn("뒤에 값이", body("n = 1\nn = n +"))
        for src in ("for i in range(3)\n    pass", "print('가' 3)", "x = 3 $ 4", "a b c d"):
            self.assertNotIn("혹시", body(src), src)
        self.assertNotIn("짝이 되는", body("if 1:\n    pass\nelif 2 3 4:\n    pass"))
        self.assertIn("짝이 되는", body("x = 1\nelse:\n    pass"))
        self.assertNotIn("혹시", d.check_fix("def f():\n    retrn 1", "")["explain"]["body"], "사건에서는 답이 되므로 알려 주지 않는다")

    def test_flow_question(self):
        def ask(src, line):
            q = d.flow_question(src, [], None, line)
            self.assertEqual([o["text"] for o in q["options"] if o["correct"]], [q["answer"]])
            self.assertEqual(len({o["text"] for o in q["options"]}), len(q["options"]))
            return q["line"], q["answer"], q["flow"]
        self.assertEqual(ask("n = 0\nwhile n < 3:\n    n = n + 1\n", 2),
                         (2, "3", "`n`: 0 → 1 → 2 → 3. `3 < 3` 조건은 거짓이라서 여기서 반복이 끝나요."))
        # 안쪽 첫 줄도 반복문이면 바깥 반복의 횟수를 부풀려 세지 않는다
        self.assertEqual(ask("for i in range(3):\n    for j in range(i + 1):\n        print(i, j)\n", 1), (1, "2", "`i`: 0 → 1 → 2. 모두 3번 돌아요."))
        self.assertEqual(ask("count = 0\ndef add():\n    global count\n    count = count + 1\nadd()\nadd()\n", 3), (4, "2", "`count`: 0 → 1 → 2"))
        cls = "class Box:\n    def __init__(self):\n        self.n = 0\n    def put(self, k):\n        self.n = self.n + k\na = Box()\na.put(2)\na.put(3)\n"
        self.assertEqual(ask(cls, 5), (5, "5", "`self.n`: 0 → 2 → 5"))
        # 오른쪽에서 부른 함수가 끝나기 전의 값을 적지 않는다
        self.assertEqual(ask("def f(n):\n    return n + 1\nx = 5\nx = f(x)\n", 4), (4, "6", "`x`: 5 → 6"))
        for src in ("print(1)\n", "n = 0\nwhile n < 9999:\n    n = n + 1\n", "print('", "x = int(input())\n"):
            self.assertEqual(d.flow_question(src, ["3"]), {"ok": False})

    def test_notebook_last_value(self):
        def code(src):
            r = d.try_snippet(src, [], echo=True)
            return r["code"], r["output"], r["echo"]
        self.assertEqual(code("x = [1, 2]\nx\n"), ("x = [1, 2]\nprint(x)\n", "[1, 2]\n", True))
        self.assertEqual(code("def f(a):\n    return a + 1\nf(2)  # 부르기\n")[0], "def f(a):\n    return a + 1\nprint(f(2))  # 부르기\n")
        for same in ("x = [1]\nx.append(2)\n", "print(3)\n", "x = 1\nx;\n", "x = 1\n'설명'\n", "for i in range(2):\n    i\n"):
            self.assertEqual(code(same)[0::2], (same, False))
        self.assertEqual(d.try_snippet("x = 1\nx\n")["code"], "x = 1\nx\n")


if __name__ == "__main__":
    unittest.main()
