"""탐정 도일남의 버그 사무소 - 사건 엔진

수업 코드(정상 코드)를 받아서
1) 먼저 실행해 정답 출력을 저장하고
2) 코드에 들어 있는 문법을 찾아 그 문법에 맞는 실수를 하나 심고
3) 실수를 심은 코드가 에러를 내거나 결과가 달라지면 '사건'으로 만든다.

브라우저(Pyodide)와 일반 파이썬에서 똑같이 돌아간다.
"""

import ast
import builtins
import contextlib
import datetime
import difflib
import io
import json
import keyword
import os
import random
import re
import sys
import tempfile
import time
import tokenize

CASE_FILENAME = "<사건 코드>"
STEP_LIMIT = 200_000      # 무한 반복을 막는 실행 줄 수 한도
OUTPUT_LIMIT = 20_000     # 출력 글자 수 한도


# ---------------------------------------------------------------------------
# 1. 코드 실행
# ---------------------------------------------------------------------------

class _TooLong(Exception):
    pass


class _InputShortage(Exception):
    pass


CLOCK_START = 1772409600    # 사건 속 시각: 2026년 3월 2일 0시 (UTC)


@contextlib.contextmanager
def _same_every_time(src, namespace):
    """시각, 난수, id()처럼 실행할 때마다 달라지는 값을 붙잡아 둔다.

    같은 코드는 언제 돌려도 같은 결과가 나와야 사건을 채점할 수 있다.
    시계는 물어볼 때마다 아주 조금, sleep을 하면 그만큼 흐른다.
    """
    random.seed(7)
    now = [float(CLOCK_START)]

    def clock():
        now[0] += 1 / 1024
        return now[0]

    def sleep(sec):
        now[0] += sec

    def moment(sec=None):
        return real["gmtime"](clock() if sec is None else sec)

    fake = dict.fromkeys(("time", "perf_counter", "monotonic", "process_time"), clock)
    fake.update(sleep=sleep, localtime=moment, gmtime=moment,
                time_ns=lambda: int(clock() * 10 ** 9),
                ctime=lambda sec=None: time.asctime(moment(sec)),
                strftime=lambda form, when=None: real["strftime"](form, when or moment()))
    real = {name: getattr(time, name) for name in fake}
    real_dates = datetime.datetime, datetime.date
    if "datetime" in src:
        utc = datetime.timezone.utc

        class FixedDatetime(datetime.datetime):
            @classmethod
            def now(cls, tz=None):
                moment = cls.fromtimestamp(clock(), utc)
                return moment.astimezone(tz) if tz else moment.replace(tzinfo=None)

            @classmethod
            def today(cls):
                return cls.now()

            @classmethod
            def utcnow(cls):
                return cls.now()

        class FixedDate(datetime.date):
            @classmethod
            def today(cls):
                return cls(2026, 3, 2)

        FixedDatetime.__name__, FixedDate.__name__ = "datetime.datetime", "datetime.date"
        datetime.datetime, datetime.date = FixedDatetime, FixedDate
    if "id(" in src:
        seen = {}      # 진짜 id → (물건, 보여 줄 번호). 물건을 붙잡아 둬야 번호가 다시 쓰이지 않는다.
        namespace["id"] = lambda thing: seen.setdefault(id(thing), (thing, 140000000000000 + 64 * len(seen)))[1]
    for name, func in fake.items():
        setattr(time, name, func)
    try:
        yield
    finally:
        for name, func in real.items():
            setattr(time, name, func)
        datetime.datetime, datetime.date = real_dates


def _same_output(a, b):
    """눈으로 봐서 같은 결과인지. 줄 끝의 빈칸과 맨 끝의 빈 줄은 보이지 않으니 따지지 않는다.

    <__main__.Dog object at 0x7f…>의 주소도 실행할 때마다 달라서 비교하지 않는다.
    """
    def seen(text):
        text = re.sub(r" at 0x[0-9a-fA-F]+", "", text)
        return "\n".join(line.rstrip() for line in text.split("\n")).rstrip("\n")
    return seen(a) == seen(b)


def run_code(src, inputs=None, files=None, watch=None, live=False):
    """코드를 실행하고 출력과 에러 정보를 돌려준다.

    live면 시계와 난수를 진짜로 쓴다 (채점하지 않고 그냥 실행해 볼 때).

    watch(frame, output_length)를 주면 사건 코드의 줄을 실행하기 직전마다 불러 준다.
    """
    inputs = list(inputs or [])
    files = dict(files or {})
    out = io.StringIO()
    feed = iter(inputs)

    def fake_input(prompt=""):
        out.write(str(prompt))
        try:
            value = next(feed)
        except StopIteration:
            raise _InputShortage()
        out.write(str(value) + "\n")
        return str(value)

    result = {"ok": True, "output": "", "error": None}

    try:
        code = compile(src, CASE_FILENAME, "exec")
    except SyntaxError as e:  # IndentationError 포함
        result["ok"] = False
        result["error"] = _syntax_error_info(e, src)
        return result

    steps = [0]

    def tracer(frame, event, arg):
        if frame.f_code.co_filename == CASE_FILENAME:
            steps[0] += 1
            if steps[0] > STEP_LIMIT:
                raise _TooLong()
            if out.tell() > OUTPUT_LIMIT:
                raise _TooLong()
            if watch and event == "line":
                watch(frame, out.tell())
        return tracer

    old_sleep, time.sleep = time.sleep, lambda _sec: None      # 기다리지 않고 바로 넘어간다
    old_cwd, old_depth = os.getcwd(), sys.getrecursionlimit()
    workdir = tempfile.mkdtemp(prefix="case_")
    namespace = {"__name__": "__main__", "input": fake_input}
    try:
        os.chdir(workdir)
        for name, content in files.items():
            with open(name, "w", encoding="utf-8") as f:
                f.write(content)
        sys.settrace(tracer)
        try:
            fixed = contextlib.nullcontext() if live else _same_every_time(src, namespace)
            with contextlib.redirect_stdout(out), fixed:
                exec(code, namespace)
        finally:
            sys.settrace(None)
    except _TooLong:
        result["ok"] = False
        result["error"] = {
            "type": "TooLong", "message": "실행이 너무 오래 걸려서 멈췄어요.",
            "line": None, "text": "실행이 너무 오래 걸려서 멈췄습니다 (무한 반복일 수 있어요).",
        }
    except _InputShortage:
        result["ok"] = False
        result["error"] = {
            "type": "InputShortage", "message": "input()에 넣을 예시 입력이 모자라요.",
            "line": None, "text": "예시 입력이 모자랍니다.",
        }
    except SystemExit:
        pass              # sys.exit()나 quit()로 스스로 끝낸 것은 에러가 아니다
    except BaseException as e:  # 사건 코드에서 난 에러
        result["ok"] = False
        result["error"] = _runtime_error_info(e, src)
    finally:
        time.sleep = old_sleep
        sys.setrecursionlimit(old_depth)
        os.chdir(old_cwd)
    result["output"] = out.getvalue()[:OUTPUT_LIMIT]
    return result


def _syntax_repair(src, line, msg, hint=None):
    """문법 에러가 난 줄을 한 군데만 고쳐 보고, 그 줄이 읽히면 무엇을 고치면 되는지 돌려준다.

    답을 알려 주는 셈이라 사건에서는 쓰지 않는다 (explain_error의 spell).
    """
    lines = src.splitlines()
    if not line or line > len(lines) or not re.match(r"invalid syntax|expected '(:|\(|else|except)|':' expected", msg):
        return None
    text = lines[line - 1]
    quoted = [m.span() for m in re.finditer(r"'[^']*'|\"[^\"]*\"|#.*", text)]

    def works(new):
        try:
            compile("\n".join(lines[:line - 1] + [new] + lines[line:]) + "\n", CASE_FILENAME, "exec")
        except SyntaxError as e:
            return (e.lineno or 0) > line
        except ValueError:
            return False
        return True

    if msg == "expected ':'" and works(re.sub(r"\s*(#.*)?$", ":", text, count=1)):
        return None                                     # 콜론만 빠졌다. 원래 풀이가 이미 그렇게 말한다.
    words = [m for m in re.finditer(r"(?<![\w.])[^\W\d]\w*", text) if not any(a <= m.start() < b for a, b in quoted)]
    known = {*dir(builtins), *keyword.kwlist, *re.findall(r"[^\W\d]\w*", "\n".join(lines[:line - 1] + lines[line:]))}
    for a, b in zip(words, words[1:]):                  # 낱말 가운데의 빈칸: p rint, tot al
        both = a[0] + b[0]
        if not text[a.end():b.start()].strip() and both in known and a[0] not in keyword.kwlist and works(text[:a.end()] + text[b.start():]):
            return "%s 가운데에 빈칸이 있어요. 붙여 쓰세요. (%s)" % (text[a.start():b.end()], both)
    for m in words:                                     # 파이썬 낱말의 오타: retrn, Def, eles
        word = m[0]
        if word in keyword.kwlist or word in dir(builtins):
            continue
        same = [k for k in keyword.kwlist if k.lower() == word.lower()]
        for k in same or difflib.get_close_matches(word.lower(), [k for k in keyword.kwlist if k.islower()], 3, 0.75 if len(word) > 4 else 0.6):
            if works(text[:m.start()] + k + text[m.end():]):
                return "%s: 혹시 %s의 오타인가요? 철자와 대문자·소문자를 비교해 보세요." % (word, k)
    for m in words:                                     # 붙여 쓴 낱말: iftotal, inrange
        if m[0] in keyword.kwlist or m[0] in dir(builtins):
            continue
        for k in ("if", "elif", "while", "for", "in", "return", "def", "class", "import", "from", "and", "or", "not"):
            if m[0].startswith(k) and works(text[:m.start() + len(k)] + " " + text[m.start() + len(k):]):
                return "%s 다음을 한 칸 띄어 쓰세요. (%s %s)" % (k, k, m[0][len(k):])
            if k in ("in", "and", "or") and m[0].endswith(k) and works(text[:m.end() - len(k)] + " " + text[m.end() - len(k):]):
                return "%s 앞을 한 칸 띄어 쓰세요. (%s %s)" % (k, m[0][:-len(k)], k)
    for m in re.finditer(r"([,:;=.+*/-])\1", text):     # 두 번 적은 기호
        if not any(a <= m.start() < b for a, b in quoted) and works(text[:m.start()] + text[m.start() + 1:]):
            return "%s 기호가 두 번 적혀 있어요. 하나를 지우세요." % m[1]
    m = re.match(r"\s*([^\w\s'\"#@(\[{])", text)
    if m and works(text[:m.start(1)] + text[m.end(1):]):
        return "점(.) 앞에 이름이 없어요. 이름을 적거나 점을 지우세요." if m[1] == "." else "줄 맨 앞에 %s 기호가 잘못 들어갔어요. 지우세요." % m[1]
    code = re.sub(r"'[^']*'|\"[^\"]*\"|#.*", "", text)
    if code.count("(") == code.count(")") + 1:
        m = re.search(r":\s*(#.*)?$", text)
        if m and works(text[:m.start()] + ")" + text[m.start():]):
            return "여는 괄호 (는 %d개인데 닫는 괄호 )는 %d개예요. 콜론(:) 앞에 하나를 더 닫으세요." % (code.count("("), code.count(")"))
    m = re.match(r"\s*([^\W\d][\w.]*)\s+(?=[\w'\"\[{(-])", text)
    if m and m[1] not in keyword.kwlist and not difflib.get_close_matches(m[1], dir(builtins), 1, 0.75) and works(text[:m.end()] + "= " + text[m.end():]):
        return "%s 다음에 = 이 빠진 것 같아요." % m[1]
    for m in re.finditer(r"(['\"])\s+(?=['\"\d\[])", text):
        if works(text[:m.end(1)] + ": " + text[m.end():]):
            return "딕셔너리의 키와 값 사이에 콜론(:)이 빠졌어요."
    if re.match(r"\s*def\b[^(]*$", text):
        return "함수를 만들 때는 이름 뒤에 괄호 ( )가 있어야 해요. (예: def add(a, b):)"
    if hint:
        return None                                     # 여기부터는 짐작이라, 이미 알아본 모양이 있으면 그 말을 믿는다
    made = {*dir(builtins), *re.findall(r"(?:def|class)\s+(\w+)", src)}
    m = re.search(r"([^\W\d]\w*)\s*(['\"].*?)\s*$", text)
    if m and (m[1] in made or text[:m.start()].endswith(".")) and works(text[:m.end(1)] + "(" + m[2] + ")"):
        return "함수를 부를 때는 괄호 ( )로 감싸야 해요. %s( ) 모양인지 보세요." % m[1]
    for m in re.finditer(r"[^\w\s'\"#=+*/%<>,-]", text):  # 잘못 끼어든 기호 하나 (계산 기호는 값이 빠진 것일 때가 많다)
        if not any(a <= m.start() < b for a, b in quoted) and works(text[:m.start()] + text[m.end():]):
            return "%s 기호가 잘못 들어간 것 같아요. 지우고 다시 실행해 보세요." % m[0]
    for a, b in zip(words, words[1:]):
        if a[0] not in keyword.kwlist and b[0] not in keyword.kwlist and re.fullmatch(r"\s+", text[a.end():b.start()]) \
                and works(text[:a.end()] + " + " + text[b.start():]):
            return "%s, %s 사이에 기호(+, -, 쉼표 같은 것)가 빠졌어요." % (a[0], b[0])
    return None


def _syntax_error_info(e, src):
    line = e.lineno
    msg = e.msg
    info = {
        "type": type(e).__name__,
        "message": msg,
        "line": line,
        "text": "File \"%s\", line %s\n%s: %s" % (CASE_FILENAME, line, type(e).__name__, msg),
    }
    hint = _line_hint(src, line) if msg == "invalid syntax" else None
    if hint:
        info["hint"] = hint
    repair = _syntax_repair(src, line, msg, hint)
    if repair:
        info["repair"] = repair
    return info


def _similar_name(e, frame):
    """없는 이름을 썼을 때, 오타로 보이면 쓰려던 이름을 짐작한다."""
    name = getattr(e, "name", None)
    if not name or frame is None:
        return None
    if isinstance(e, AttributeError):
        known = [n for n in dir(e.obj) if not n.startswith("_")]
    elif isinstance(e, NameError):
        known = [n for n in {**frame.f_globals, **frame.f_locals, **vars(builtins)} if not n.startswith("_")] + ["True", "False", "None"]
    else:
        return None
    known = [n for n in known if n != name]
    same = [n for n in known if n.lower() == name.lower()]
    return (same or (difflib.get_close_matches(name, known, 1, 0.75) if len(name) > 2 else []) or [None])[0]


def _runtime_error_info(e, src):
    line = frame = None
    tb = e.__traceback__
    while tb is not None:
        if tb.tb_frame.f_code.co_filename == CASE_FILENAME:
            line, frame = tb.tb_lineno, tb.tb_frame
        tb = tb.tb_next
    msg = str(e).replace("[Errno 44]", "[Errno 2]")  # 브라우저 파이썬만 번호가 달라서, 학생이 컴퓨터에서 볼 번호로 맞춘다
    info = {
        "type": type(e).__name__,
        "message": msg,
        "line": line,
        "text": "File \"%s\", line %s\n%s: %s" % (CASE_FILENAME, line, type(e).__name__, msg),
    }
    m = re.match(r"name '(math|random|time|datetime|os|sys|json|csv|re)' is not defined", msg)
    if m and re.search(r"\b%s\.\w" % m[1], "".join(src.splitlines()[line - 1:line]) if line else ""):
        info["module"] = m[1]        # 변수 이름이 아니라 모듈로 쓴 것
    near = _similar_name(e, frame)
    if near:
        info["near"] = near
    return info


# ---------------------------------------------------------------------------
# 2. 소스 위치 도우미 (ast의 col_offset은 UTF-8 바이트 기준이라 글자 기준으로 바꾼다)
# ---------------------------------------------------------------------------

def _lines(src):
    return src.splitlines(keepends=True)


def _char_col(line_text, byte_col):
    return len(line_text.encode("utf-8")[:byte_col].decode("utf-8", "ignore"))


def _node_span(lines, node):
    """한 줄짜리 노드의 (줄 번호, 시작 글자, 끝 글자). 여러 줄이면 None."""
    if getattr(node, "lineno", None) is None or node.lineno != node.end_lineno:
        return None
    text = lines[node.lineno - 1]
    return node.lineno, _char_col(text, node.col_offset), _char_col(text, node.end_col_offset)


def _replace(lines, lineno, start, end, new):
    out = list(lines)
    text = out[lineno - 1]
    out[lineno - 1] = text[:start] + new + text[end:]
    return "".join(out)


def _indent_of(text):
    return text[: len(text) - len(text.lstrip(" \t"))]


# ---------------------------------------------------------------------------
# 3. 실수 심기
#    각 함수는 (종류, 범인 줄 목록, 바뀐 코드, 원래 줄) 후보를 만든다.
# ---------------------------------------------------------------------------

COMPOUND_KEYWORDS = {"if", "elif", "else", "for", "while", "def", "class",
                     "try", "except", "finally", "with"}


def _cand(kind, culprits, new_src, original, detail=""):
    return {"kind": kind, "culprits": sorted(set(culprits)), "code": new_src,
            "original": original, "detail": detail}


def mut_colon(src, tree, lines):
    cands = []
    try:
        toks = list(tokenize.generate_tokens(io.StringIO(src).readline))
    except (tokenize.TokenError, IndentationError, SyntaxError):
        return cands
    line_first = {}
    for t in toks:
        if t.type in (tokenize.NL, tokenize.NEWLINE, tokenize.COMMENT,
                      tokenize.INDENT, tokenize.DEDENT, tokenize.ENCODING):
            continue
        line_first.setdefault(t.start[0], t.string)
    for i, t in enumerate(toks):
        if t.type == tokenize.OP and t.string == ":":
            j = i + 1
            while j < len(toks) and toks[j].type == tokenize.COMMENT:
                j += 1
            if j < len(toks) and toks[j].type == tokenize.NEWLINE:
                row = t.start[0]
                if line_first.get(row) in COMPOUND_KEYWORDS and t.start[0] == t.end[0]:
                    new = _replace(lines, row, t.start[1], t.end[1], "")
                    cands.append(_cand("colon", [row], new, lines[row - 1]))
    return cands


def _simple_string_tokens(src):
    try:
        toks = list(tokenize.generate_tokens(io.StringIO(src).readline))
    except (tokenize.TokenError, IndentationError, SyntaxError):
        return []
    found = []
    for t in toks:
        if t.type != tokenize.STRING or t.start[0] != t.end[0]:
            continue
        s = t.string
        if len(s) < 2 or s[0] not in "'\"" or s.startswith(("'''", '"""')):
            continue
        found.append(t)
    return found


def mut_quote(src, tree, lines):
    cands = []
    for t in _simple_string_tokens(src):
        row, c0 = t.start
        c1 = t.end[1]
        body = t.string[1:-1]
        q = t.string[0]
        # (a) 한글 문서에서 복사한 둥근 따옴표
        curly = ("\u2018", "\u2019") if q == "'" else ("\u201c", "\u201d")
        new = _replace(lines, row, c0, c1, curly[0] + body + curly[1])
        cands.append(_cand("curly_quote", [row], new, lines[row - 1]))
        # (b) 짝이 안 맞는 따옴표
        other = '"' if q == "'" else "'"
        if other not in body and "\\" not in body:
            new = _replace(lines, row, c0, c1, q + body + other)
            cands.append(_cand("quote_pair", [row], new, lines[row - 1]))
    return cands


def _blocks(tree):
    for node in ast.walk(tree):
        for field in ("body", "orelse", "finalbody"):
            body = getattr(node, field, None)
            if isinstance(body, list) and body and isinstance(body[0], ast.stmt) \
                    and not isinstance(node, ast.Module):
                yield node, body


def mut_indent(src, tree, lines):
    cands = []
    for parent, body in _blocks(tree):
        header_line = lines[parent.lineno - 1]
        header_indent = _indent_of(header_line)
        # (a) 블록 첫 줄을 바깥으로 -> IndentationError
        first = body[0]
        if first.lineno == first.end_lineno and first.lineno != parent.lineno:
            text = lines[first.lineno - 1]
            if len(_indent_of(text)) > len(header_indent):
                new_lines = list(lines)
                new_lines[first.lineno - 1] = header_indent + text.lstrip(" \t")
                cands.append(_cand("indent_out", [first.lineno], "".join(new_lines), text))
        # (b) 블록 마지막 줄을 바깥으로 -> 반복 안에서 할 일을 반복 밖에서 함
        if len(body) >= 2 and isinstance(parent, (ast.For, ast.While, ast.If)):
            last = body[-1]
            if last.lineno == last.end_lineno and not isinstance(last, (ast.Break, ast.Continue, ast.Pass)):
                # 같은 부모의 else 블록 바로 앞이면 문법이 깨지므로 건너뜀
                if getattr(parent, "orelse", None) and body is parent.body:
                    continue
                text = lines[last.lineno - 1]
                new_lines = list(lines)
                new_lines[last.lineno - 1] = header_indent + text.lstrip(" \t")
                cands.append(_cand("indent_logic", [last.lineno], "".join(new_lines), text))
    return cands


def mut_bracket(src, tree, lines):
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.List) \
                and len(node.value.elts) >= 2:
            span = _node_span(lines, node.value)
            if not span:
                continue
            row, c0, c1 = span
            text = lines[row - 1]
            inner = text[c0 + 1:c1 - 1]
            new = _replace(lines, row, c0, c1, "(" + inner + ")")
            cands.append(_cand("bracket", [row], new, text))
    return cands


def mut_eq_assign(src, tree, lines):
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.If, ast.While)) and isinstance(node.test, ast.Compare) \
                and len(node.test.ops) == 1 and isinstance(node.test.ops[0], ast.Eq):
            span = _node_span(lines, node.test)
            if not span:
                continue
            row, c0, c1 = span
            text = lines[row - 1]
            seg = text[c0:c1]
            pos = seg.find("==")
            if pos < 0:
                continue
            new = _replace(lines, row, c0 + pos, c0 + pos + 2, "=")
            cands.append(_cand("eq_assign", [row], new, text))
    return cands


def mut_convert(src, tree, lines):
    """str(), int(), float() 변환을 빼먹는 실수."""
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) \
                and node.func.id in ("str", "int", "float") and len(node.args) == 1 \
                and not node.keywords:
            span = _node_span(lines, node)
            arg_span = _node_span(lines, node.args[0])
            if not span or not arg_span:
                continue
            row, c0, c1 = span
            text = lines[row - 1]
            arg_text = text[arg_span[1]:arg_span[2]]
            new = _replace(lines, row, c0, c1, arg_text)
            cands.append(_cand("convert", [row], new, text, node.func.id))
    return cands


def _typo(name, taken):
    options = []
    if len(name) >= 4:
        options.append(name[:-2] + name[-1])          # total -> totl
        options.append(name[:1] + name[2:])           # score -> sore
    if len(name) >= 2:
        options.append(name[:-1] + name[-1] * 2)      # cnt -> cntt
    options.append(name + "s")
    for o in options:
        if o != name and o not in taken and o.isidentifier() and not keyword.iskeyword(o):
            return o
    return None


def mut_name_typo(src, tree, lines):
    cands = []
    stored = set()
    loads = []
    all_names = set(dir(builtins))
    for node in ast.walk(tree):
        if isinstance(node, ast.Name):
            all_names.add(node.id)
            if isinstance(node.ctx, ast.Store):
                stored.add(node.id)
            else:
                loads.append(node)
        elif isinstance(node, (ast.FunctionDef, ast.ClassDef)):
            all_names.add(node.name)
        elif isinstance(node, ast.arg):
            all_names.add(node.arg)
            stored.add(node.arg)
    seen_names = set()
    for node in sorted(loads, key=lambda n: (n.lineno, n.col_offset), reverse=True):
        if node.id not in stored or node.id in seen_names or node.id == "self":
            continue
        span = _node_span(lines, node)
        if not span:
            continue
        typo = _typo(node.id, all_names)
        if not typo:
            continue
        seen_names.add(node.id)
        row, c0, c1 = span
        new = _replace(lines, row, c0, c1, typo)
        cands.append(_cand("name_typo", [row], new, lines[row - 1], node.id + "->" + typo))
    return cands


SWAP = {ast.Lt: ("<", "<="), ast.LtE: ("<=", "<"), ast.Gt: (">", ">="), ast.GtE: (">=", ">")}


def mut_boundary(src, tree, lines):
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Compare) and len(node.ops) == 1 and type(node.ops[0]) in SWAP:
            span = _node_span(lines, node)
            left = _node_span(lines, node.left)
            right = _node_span(lines, node.comparators[0])
            if not span or not left or not right:
                continue
            row = span[0]
            text = lines[row - 1]
            old, new_op = SWAP[type(node.ops[0])]
            between = text[left[2]:right[1]]
            pos = between.find(old)
            if pos < 0:
                continue
            a = left[2] + pos
            new = _replace(lines, row, a, a + len(old), new_op)
            cands.append(_cand("boundary", [row], new, text, old + "->" + new_op))
    return cands


def mut_range(src, tree, lines):
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) \
                and node.func.id == "range" and 1 <= len(node.args) <= 3:
            stop = node.args[0] if len(node.args) == 1 else node.args[1]
            span = _node_span(lines, stop)
            if not span:
                continue
            row, c0, c1 = span
            text = lines[row - 1]
            stop_text = text[c0:c1]
            if isinstance(stop, ast.Constant) and isinstance(stop.value, int):
                v = stop.value
                step_neg = len(node.args) == 3 and isinstance(node.args[2], ast.UnaryOp)
                new_stop = str(v + 1) if step_neg else str(v - 1 if v > 1 else v + 1)
            elif isinstance(stop, ast.BinOp) and isinstance(stop.right, ast.Constant) \
                    and isinstance(stop.op, ast.Add) and stop.right.value == 1:
                left = _node_span(lines, stop.left)
                if not left:
                    continue
                new_stop = text[left[1]:left[2]]   # n + 1 -> n
            else:
                new_stop = stop_text + " - 1"
            new = _replace(lines, row, c0, c1, new_stop)
            cands.append(_cand("range_end", [row], new, text))
    return cands


def mut_readline(src, tree, lines):
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) \
                and node.func.attr in ("readline", "readlines"):
            span = _node_span(lines, node.func)
            if not span:
                continue
            row, c0, c1 = span
            text = lines[row - 1]
            seg = text[c0:c1]
            other = "readlines" if node.func.attr == "readline" else "readline"
            pos = seg.rfind(node.func.attr)
            new = _replace(lines, row, c0 + pos, c0 + pos + len(node.func.attr), other)
            cands.append(_cand("readline", [row], new, text))
    return cands


def mut_global(src, tree, lines):
    cands = []
    for func in ast.walk(tree):
        if not isinstance(func, ast.FunctionDef):
            continue
        for stmt in func.body:
            if isinstance(stmt, ast.Global) and stmt.lineno == stmt.end_lineno:
                text = lines[stmt.lineno - 1]
                if text.strip().rstrip(";") != ast.get_source_segment(src, stmt):
                    continue
                names = set(stmt.names)
                users = []
                for n in ast.walk(func):
                    if isinstance(n, ast.Name) and n.id in names and isinstance(n.ctx, ast.Store):
                        users.append(n.lineno)
                if not users:
                    continue
                new_lines = list(lines)
                del new_lines[stmt.lineno - 1]
                # 줄이 하나 사라졌으므로 그 뒤 줄 번호는 1씩 당겨진다
                shift = lambda r: r - 1 if r > stmt.lineno else r
                culprits = [func.lineno] + [shift(r) for r in users]
                cands.append(_cand("global", culprits, "".join(new_lines), text))
    return cands


def mut_self(src, tree, lines):
    cands = []
    for cls in ast.walk(tree):
        if not isinstance(cls, ast.ClassDef):
            continue
        for func in cls.body:
            if not isinstance(func, ast.FunctionDef) or not func.args.args:
                continue
            me = func.args.args[0].arg
            for n in ast.walk(func):
                if isinstance(n, ast.Assign) and len(n.targets) == 1:
                    tgt = n.targets[0]
                    if isinstance(tgt, ast.Attribute) and isinstance(tgt.value, ast.Name) \
                            and tgt.value.id == me:
                        span = _node_span(lines, tgt)
                        if not span:
                            continue
                        row, c0, c1 = span
                        text = lines[row - 1]
                        new = _replace(lines, row, c0, c1, tgt.attr)
                        cands.append(_cand("self", [row], new, text))
    return cands


def _calls(tree, name):
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == name:
            yield node


def mut_paren(src, tree, lines):
    """print(...) 의 닫는 괄호를 빠뜨리는 실수."""
    cands = []
    for node in _calls(tree, "print"):
        span = _node_span(lines, node)
        if not span:
            continue
        row, _, c1 = span
        text = lines[row - 1]
        if text[c1:].strip():      # 줄 끝의 괄호만 뺀다
            continue
        cands.append(_cand("paren", [row], _replace(lines, row, c1 - 1, c1, ""), text))
    return cands


def mut_comma(src, tree, lines):
    """print 안의 값 사이 쉼표를 빠뜨리는 실수."""
    cands = []
    for node in _calls(tree, "print"):
        for a, b in zip(node.args, node.args[1:]):
            sa, sb = _node_span(lines, a), _node_span(lines, b)
            if not sa or not sb or sa[0] != sb[0]:
                continue
            if isinstance(b, (ast.List, ast.Tuple)) or not isinstance(a, ast.Constant):
                continue
            row, text = sa[0], lines[sa[0] - 1]
            if text[sa[2]:sb[1]].strip() != ",":
                continue
            cands.append(_cand("comma", [row], _replace(lines, row, sa[2], sb[1], " "), text))
            break
    return cands


def mut_capital(src, tree, lines):
    """Print, true 처럼 대소문자를 틀리는 실수."""
    cands = []
    swap = {"print": "Print", "input": "Input", "len": "Len", "range": "Range"}
    seen = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id in swap:
            old, new = node.id, swap[node.id]
        elif isinstance(node, ast.Constant) and node.value is True:
            old, new = "True", "true"
        elif isinstance(node, ast.Constant) and node.value is False:
            old, new = "False", "false"
        else:
            continue
        span = _node_span(lines, node)
        if not span or old in seen:
            continue
        seen.add(old)
        row, c0, c1 = span
        cands.append(_cand("capital", [row], _replace(lines, row, c0, c1, new), lines[row - 1]))
    return cands


def mut_indent_in(src, tree, lines):
    """들여쓸 까닭이 없는 줄을 들여쓰는 실수."""
    cands = []
    for prev, node in zip(tree.body, tree.body[1:]):
        if node.lineno != node.end_lineno or prev.lineno != prev.end_lineno or node.lineno != prev.lineno + 1:
            continue
        text = lines[node.lineno - 1]
        new = list(lines)
        new[node.lineno - 1] = "    " + text
        cands.append(_cand("indent_in", [node.lineno], "".join(new), text))
    return cands[:2]


def mut_accum(src, tree, lines):
    """total = total + n 을 total = n 으로 써서 쌓이지 않는 실수."""
    cands = []
    for loop in ast.walk(tree):
        if not isinstance(loop, (ast.For, ast.While)):
            continue
        for node in ast.walk(loop):
            if isinstance(node, ast.AugAssign) and isinstance(node.op, ast.Add) and isinstance(node.target, ast.Name):
                span, val = _node_span(lines, node), _node_span(lines, node.value)
                name = node.target.id
            elif isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) \
                    and isinstance(node.value, ast.BinOp) and isinstance(node.value.op, ast.Add) \
                    and isinstance(node.value.left, ast.Name) and node.value.left.id == node.targets[0].id:
                span, val = _node_span(lines, node), _node_span(lines, node.value.right)
                name = node.targets[0].id
            else:
                continue
            if not span or not val:
                continue
            row, c0, c1 = span
            text = lines[row - 1]
            new = _replace(lines, row, c0, c1, name + " = " + text[val[1]:val[2]])
            cands.append(_cand("accum", [row], new, text))
    return cands


def mut_reset(src, tree, lines):
    """반복 앞에서 한 번만 해야 할 준비(total = 0)를 반복 안에 넣는 실수."""
    cands = []
    for parent in ast.walk(tree):
        body = getattr(parent, "body", None)
        if not isinstance(body, list):
            continue
        for prev, loop in zip(body, body[1:]):
            if not isinstance(prev, ast.Assign) or not isinstance(loop, ast.For) or prev.lineno != prev.end_lineno \
                    or loop.lineno != prev.lineno + 1 or loop.body[0].lineno == loop.lineno:
                continue
            if not isinstance(prev.targets[0], ast.Name) or not isinstance(prev.value, (ast.Constant, ast.List)):
                continue
            name = prev.targets[0].id
            if any(isinstance(n, ast.Name) and n.id == name for n in ast.walk(loop.iter)):
                continue
            text = lines[prev.lineno - 1]
            new = list(lines)
            new[prev.lineno - 1] = lines[loop.lineno - 1]
            new[loop.lineno - 1] = _indent_of(lines[loop.body[0].lineno - 1]) + text.lstrip(" \t")
            cands.append(_cand("reset", [loop.lineno], "".join(new), text.rstrip("\n") + "   # for 줄보다 위에"))
    return cands


def mut_infinite(src, tree, lines):
    """while 안에서 조건을 바꾸는 줄이 반복 밖으로 나가 끝나지 않는 실수."""
    cands = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.While) or node.orelse or len(node.body) < 2:
            continue
        used = {n.id for n in ast.walk(node.test) if isinstance(n, ast.Name)}
        last = node.body[-1]
        target = last.target if isinstance(last, ast.AugAssign) else \
            last.targets[0] if isinstance(last, ast.Assign) and len(last.targets) == 1 else None
        if not isinstance(target, ast.Name) or target.id not in used or last.lineno != last.end_lineno:
            continue
        text = lines[last.lineno - 1]
        new = list(lines)
        new[last.lineno - 1] = _indent_of(lines[node.lineno - 1]) + text.lstrip(" \t")
        cands.append(_cand("infinite", [last.lineno], "".join(new), text))
    return cands


def mut_index(src, tree, lines):
    """range(len(목록))에 1을 더해 없는 번호까지 꺼내는 실수, 마지막 번호를 길이로 쓰는 실수."""
    cands = []
    for node in _calls(tree, "range"):
        stop = node.args[0] if len(node.args) == 1 else node.args[1] if len(node.args) > 1 else None
        if isinstance(stop, ast.Call) and isinstance(stop.func, ast.Name) and stop.func.id == "len":
            span = _node_span(lines, stop)
            if span:
                row, c0, c1 = span
                cands.append(_cand("index_over", [row], _replace(lines, row, c1, c1, " + 1"), lines[row - 1]))
    for node in ast.walk(tree):
        if isinstance(node, ast.Subscript) and isinstance(node.slice, ast.BinOp) and isinstance(node.slice.op, ast.Sub) \
                and isinstance(node.slice.left, ast.Call) and isinstance(node.slice.left.func, ast.Name) \
                and node.slice.left.func.id == "len":
            span, left = _node_span(lines, node.slice), _node_span(lines, node.slice.left)
            if span and left:
                row = span[0]
                cands.append(_cand("index_over", [row], _replace(lines, row, left[2], span[2], ""), lines[row - 1]))
    return cands


def mut_key(src, tree, lines):
    """딕셔너리에서 꺼낼 때 키를 틀리게 쓰는 실수."""
    cands = []
    keys = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Dict):
            keys |= {k.value for k in node.keys if isinstance(k, ast.Constant) and isinstance(k.value, str)}
    for node in ast.walk(tree):
        if isinstance(node, ast.Subscript) and isinstance(node.ctx, ast.Load) and isinstance(node.slice, ast.Constant) \
                and node.slice.value in keys and isinstance(node.slice.value, str):
            span = _node_span(lines, node.slice)
            if not span:
                continue
            key = node.slice.value
            bad = key.capitalize() if key.isascii() and key.capitalize() != key else key + " "
            row, c0, c1 = span
            q = lines[row - 1][c0]
            cands.append(_cand("key_typo", [row], _replace(lines, row, c0, c1, q + bad + q), lines[row - 1]))
    return cands


def mut_return(src, tree, lines):
    """return 대신 print를 써서 값이 돌아오지 않는 실수."""
    cands = []
    for func in ast.walk(tree):
        if not isinstance(func, ast.FunctionDef):
            continue
        for node in ast.walk(func):
            if isinstance(node, ast.Return) and node.value is not None:
                span, val = _node_span(lines, node), _node_span(lines, node.value)
                if not span or not val:
                    continue
                row, c0, c1 = span
                text = lines[row - 1]
                cands.append(_cand("return_print", [row], _replace(lines, row, c0, c1, "print(" + text[val[1]:val[2]] + ")"), text))
    return cands


def mut_no_call(src, tree, lines):
    """함수를 부를 때 괄호를 빠뜨려 아무 일도 안 일어나는 실수."""
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call) and not node.value.args and not node.value.keywords:
            span, fn = _node_span(lines, node.value), _node_span(lines, node.value.func)
            if span and fn:
                row = span[0]
                cands.append(_cand("no_call", [row], _replace(lines, row, fn[2], span[2], ""), lines[row - 1]))
    return cands


def mut_args(src, tree, lines):
    """함수를 부를 때 값 하나를 빠뜨리는 실수."""
    cands = []
    mine = {n.name for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.ClassDef))}
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call) or len(node.args) < 2 or node.keywords:
            continue
        name = node.func.id if isinstance(node.func, ast.Name) else node.func.attr if isinstance(node.func, ast.Attribute) else ""
        if name not in mine:
            continue
        a, b = _node_span(lines, node.args[-2]), _node_span(lines, node.args[-1])
        if a and b and a[0] == b[0]:
            cands.append(_cand("arg_missing", [a[0]], _replace(lines, a[0], a[2], b[2], ""), lines[a[0] - 1]))
    return cands


def mut_logic_word(src, tree, lines):
    """and 와 or 를 바꿔 쓰는 실수."""
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.BoolOp) and len(node.values) == 2:
            a, b = _node_span(lines, node.values[0]), _node_span(lines, node.values[1])
            if not a or not b or a[0] != b[0]:
                continue
            old, new_word = ("and", "or") if isinstance(node.op, ast.And) else ("or", "and")
            row, text = a[0], lines[a[0] - 1]
            pos = text[a[2]:b[1]].find(old)
            if pos >= 0:
                p0 = a[2] + pos
                cands.append(_cand("and_or", [row], _replace(lines, row, p0, p0 + len(old), new_word), text))
    return cands


def mut_div(src, tree, lines):
    """몫(//)과 나누기(/)를 바꿔 쓰는 실수."""
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)):
            a, b = _node_span(lines, node.left), _node_span(lines, node.right)
            if not a or not b or a[0] != b[0]:
                continue
            if isinstance(node.op, ast.Mod) and isinstance(node.left, (ast.Constant, ast.JoinedStr)):
                continue      # "%d" % n 은 나머지가 아니다
            old, new = {ast.Div: ("/", "//"), ast.FloorDiv: ("//", "/"), ast.Mod: ("%", "//")}[type(node.op)]
            row, text = a[0], lines[a[0] - 1]
            pos = text[a[2]:b[1]].find(old)
            if pos >= 0:
                p0 = a[2] + pos
                cands.append(_cand("division", [row], _replace(lines, row, p0, p0 + len(old), new), text))
    return cands


def mut_elif(src, tree, lines):
    """elif 를 if 로 써서 조건이 따로 노는 실수."""
    cands = []
    for i, text in enumerate(lines):
        if text.lstrip().startswith("elif "):
            ind = _indent_of(text)
            new = list(lines)
            new[i] = ind + text.lstrip()[2:]
            cands.append(_cand("elif_if", [i + 1], "".join(new), text))
    return cands


def mut_quoted_var(src, tree, lines):
    """변수를 따옴표로 감싸 값이 아니라 이름이 나오는 실수."""
    cands = []
    stored = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)}
    for node in _calls(tree, "print"):
        for a in node.args:
            if isinstance(a, ast.Name) and a.id in stored:
                span = _node_span(lines, a)
                if span:
                    row, c0, c1 = span
                    cands.append(_cand("quoted_var", [row], _replace(lines, row, c0, c1, '"' + a.id + '"'), lines[row - 1]))
                    break
    return cands


def mut_range_step(src, tree, lines):
    """거꾸로 세는 range에서 빼기 부호를 빠뜨리는 실수."""
    cands = []
    for node in _calls(tree, "range"):
        if len(node.args) == 3 and isinstance(node.args[2], ast.UnaryOp) and isinstance(node.args[2].op, ast.USub):
            span, num = _node_span(lines, node.args[2]), _node_span(lines, node.args[2].operand)
            if span and num:
                row = span[0]
                cands.append(_cand("range_step", [row], _replace(lines, row, span[1], num[1], ""), lines[row - 1]))
    return cands


def mut_file_mode(src, tree, lines):
    """open의 읽기("r")와 쓰기("w")를 바꿔 쓰는 실수."""
    cands = []
    for node in _calls(tree, "open"):
        if len(node.args) >= 2 and isinstance(node.args[1], ast.Constant) and node.args[1].value in ("r", "w"):
            span = _node_span(lines, node.args[1])
            if span:
                row, c0, c1 = span
                q = lines[row - 1][c0]
                other = "w" if node.args[1].value == "r" else "r"
                cands.append(_cand("file_mode", [row], _replace(lines, row, c0, c1, q + other + q), lines[row - 1]))
    return cands


def mut_except(src, tree, lines):
    """except 뒤에 엉뚱한 에러 이름을 써서 못 잡는 실수."""
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.ExceptHandler) and isinstance(node.type, ast.Name):
            other = "ValueError" if node.type.id != "ValueError" else "NameError"
            span = _node_span(lines, node.type)
            if span:
                row, c0, c1 = span
                cands.append(_cand("except_type", [row], _replace(lines, row, c0, c1, other), lines[row - 1]))
    return cands


def mut_method_def(src, tree, lines):
    """메서드에서 self를 빠뜨리거나 __init__의 밑줄을 하나씩만 쓰는 실수."""
    cands = []
    for cls in ast.walk(tree):
        if not isinstance(cls, ast.ClassDef):
            continue
        for func in cls.body:
            if not isinstance(func, ast.FunctionDef) or not func.args.args or func.args.args[0].arg != "self":
                continue
            row, text = func.lineno, lines[func.lineno - 1]
            if func.name == "__init__" and "__init__" in text:
                cands.append(_cand("init_name", [row], "".join(lines[:row - 1]) + text.replace("__init__", "_init_", 1)
                                   + "".join(lines[row:]), text))
            pos = text.find("self")
            if pos >= 0:
                rest = text[pos + 4:].lstrip()
                rest = rest[1:].lstrip() if rest.startswith(",") else rest
                cands.append(_cand("self_param", [row], "".join(lines[:row - 1]) + text[:pos] + rest + "".join(lines[row:]), text))
    return cands


def _numbers_only(node):
    """글자가 섞이지 않은 계산인지(글자 상수, str 호출, 목록이 없는지) 대충 본다."""
    for n in ast.walk(node):
        if isinstance(n, ast.Constant) and not isinstance(n.value, (int, float)):
            return False
        if isinstance(n, (ast.List, ast.Dict, ast.Tuple, ast.JoinedStr)):
            return False
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in ("str", "input", "list"):
            return False
    return True


def _swap_between(lines, left, right, old, new_op):
    """왼쪽 식과 오른쪽 식 사이에 있는 기호만 바꾼다."""
    a, b = _node_span(lines, left), _node_span(lines, right)
    if not a or not b or a[0] != b[0]:
        return None
    pos = lines[a[0] - 1][a[2]:b[1]].find(old)
    if pos < 0:
        return None
    return a[0], _replace(lines, a[0], a[2] + pos, a[2] + pos + len(old), new_op)


def mut_flip(src, tree, lines):
    """크다(>)와 작다(<)의 방향을 거꾸로 쓰는 실수."""
    flip = {ast.Gt: (">", "<"), ast.Lt: ("<", ">"), ast.GtE: (">=", "<="), ast.LtE: ("<=", ">=")}
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Compare) and len(node.ops) == 1 and type(node.ops[0]) in flip:
            got = _swap_between(lines, node.left, node.comparators[0], *flip[type(node.ops[0])])
            if got:
                cands.append(_cand("compare_flip", [got[0]], got[1], lines[got[0] - 1]))
    return cands


def mut_op(src, tree, lines):
    """빼야 할 때 더하고, 곱해야 할 때 더하는 실수."""
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Sub, ast.Mult)) and _numbers_only(node):
            got = _swap_between(lines, node.left, node.right, "-" if isinstance(node.op, ast.Sub) else "*", "+")
            if got:
                cands.append(_cand("wrong_op", [got[0]], got[1], lines[got[0] - 1]))
    return cands


def mut_start(src, tree, lines):
    """합계나 개수를 0이 아니라 1에서 시작하는 실수."""
    grown = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.AugAssign) and isinstance(node.target, ast.Name):
            grown.add(node.target.id)
        elif isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name) and isinstance(node.value, ast.BinOp) \
                and any(isinstance(n, ast.Name) and n.id == node.targets[0].id for n in ast.walk(node.value)):
            grown.add(node.targets[0].id)
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name) and node.targets[0].id in grown \
                and isinstance(node.value, ast.Constant) and type(node.value.value) is int and node.value.value in (0, 1):
            row, c0, c1 = _node_span(lines, node.value)
            cands.append(_cand("start_value", [row], _replace(lines, row, c0, c1, str(1 - node.value.value)), lines[row - 1]))
    return cands


def mut_index_one(src, tree, lines):
    """번호를 0이 아니라 1부터 세는 실수."""
    cands = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Constant) and type(node.slice.value) is int \
                and node.slice.value >= 0:
            span = _node_span(lines, node.slice)
            if span:
                row, c0, c1 = span
                cands.append(_cand("index_one", [row], _replace(lines, row, c0, c1, str(node.slice.value + 1)), lines[row - 1]))
    return cands


def mut_return_early(src, tree, lines):
    """return을 반복 안에 넣어, 첫 바퀴에 함수가 끝나 버리는 실수."""
    cands = []
    for func in ast.walk(tree):
        if not isinstance(func, ast.FunctionDef):
            continue
        for loop, ret in zip(func.body, func.body[1:]):
            if isinstance(loop, (ast.For, ast.While)) and isinstance(ret, ast.Return) and ret.lineno == ret.end_lineno \
                    and loop.body[0].lineno > loop.lineno:
                row, text = ret.lineno, lines[ret.lineno - 1]
                new = "".join(lines[:row - 1]) + _indent_of(lines[loop.body[0].lineno - 1]) + text.lstrip(" \t") + "".join(lines[row:])
                cands.append(_cand("return_early", [row], new, text))
    return cands


def mut_order(src, tree, lines):
    """만들기 전에 먼저 쓰는 실수: 이어진 두 줄의 순서가 바뀜."""
    names = lambda node, ctx: {n.id for n in ast.walk(node) if isinstance(n, ast.Name) and isinstance(n.ctx, ctx)}
    cands = []
    for parent in ast.walk(tree):
        body = getattr(parent, "body", None)
        if not isinstance(body, list):
            continue
        for a, b in zip(body, body[1:]):
            if not isinstance(a, (ast.Assign, ast.AugAssign)) or not isinstance(b, (ast.Assign, ast.AugAssign, ast.Expr)) \
                    or a.lineno != a.end_lineno or b.lineno != b.end_lineno or b.lineno != a.lineno + 1:
                continue
            if not names(a, ast.Store) & names(b, ast.Load):
                continue
            row = a.lineno
            new = list(lines)
            new[row - 1], new[row] = lines[row], lines[row - 1]
            cands.append(_cand("line_order", [row, row + 1], "".join(new), lines[row - 1] + lines[row]))
    return cands


MUTATORS = [mut_colon, mut_quote, mut_paren, mut_comma, mut_capital, mut_infinite, mut_indent, mut_indent_in, mut_bracket,
            mut_eq_assign, mut_convert, mut_name_typo, mut_quoted_var, mut_boundary, mut_logic_word, mut_elif,
            mut_div, mut_range, mut_range_step, mut_accum, mut_reset, mut_index, mut_key,
            mut_no_call, mut_args, mut_return, mut_global, mut_readline, mut_file_mode, mut_except,
            mut_self, mut_method_def,
            mut_flip, mut_op, mut_start, mut_index_one, mut_return_early, mut_order]


# ---------------------------------------------------------------------------
# 4. 실수 유형 설명 (브라운의 단서)
# ---------------------------------------------------------------------------

KINDS = {
    "colon": {
        "name": "콜론 실종 사건", "concept": "조건문·반복문·함수",
        "clue1": "에러가 가리키는 줄 근처에서, 블록을 시작하는 줄(if, for, while, def…)을 살펴봐요.",
        "clue2": "블록을 시작하는 줄은 끝에 꼭 붙어야 하는 기호가 있어요.",
        "motive": "블록을 여는 줄(if, for, def 등) 끝에 콜론(:)이 빠져서",
        "lesson": "if, elif, else, for, while, def, class, try, except 줄은 끝에 콜론(:)을 붙여야 다음 줄부터 블록이 시작돼요.",
    },
    "curly_quote": {
        "name": "가짜 따옴표 사건", "concept": "문자열",
        "clue1": "에러 메시지에 'invalid character'가 보이면 파이썬이 모르는 글자가 섞인 거예요.",
        "clue2": "따옴표를 아주 크게 확대해 보세요. 한글 문서나 카톡에서 복사한 따옴표는 모양이 둥글어요.",
        "motive": "한글 문서에서 쓰는 둥근 따옴표(‘ ’ “ ”)를 써서, 파이썬이 문자열로 알아보지 못해서",
        "lesson": "파이썬 문자열은 키보드의 곧은 따옴표(' 또는 \")로만 감싸야 해요. 한글 문서, PPT, 카톡에서 복사한 코드는 따옴표가 둥글게 바뀌어 있을 수 있어요.",
    },
    "quote_pair": {
        "name": "짝 잃은 따옴표 사건", "concept": "문자열",
        "clue1": "'unterminated string'은 문자열이 끝나지 않았다는 뜻이에요.",
        "clue2": "문자열을 연 따옴표와 닫은 따옴표가 같은 종류인지 확인해 봐요.",
        "motive": "문자열을 연 따옴표와 닫은 따옴표의 종류가 달라서 문자열이 끝나지 않아서",
        "lesson": "작은따옴표로 열었으면 작은따옴표로, 큰따옴표로 열었으면 큰따옴표로 닫아야 해요.",
    },
    "indent_out": {
        "name": "들여쓰기 탈출 사건", "concept": "들여쓰기",
        "clue1": "'expected an indented block'은 들여쓴 줄이 와야 할 자리에 없다는 뜻이에요.",
        "clue2": "콜론(:)으로 끝나는 줄 바로 다음 줄의 시작 위치를 봐요.",
        "motive": "블록 안에 있어야 할 줄이 들여쓰기 없이 바깥으로 나와서",
        "lesson": "콜론(:) 다음 줄부터는 같은 칸만큼(보통 스페이스 4칸) 들여써야 그 블록 안의 코드가 돼요.",
    },
    "indent_logic": {
        "name": "반복 밖으로 나간 줄 사건", "concept": "들여쓰기·반복문",
        "clue1": "에러는 없는데 결과가 달라요. 나와야 할 결과와 한 줄씩 비교해 봐요.",
        "clue1_error": "에러가 난 줄의 값이 언제 만들어지는지 봐요. 만들어지기 전에, 또는 한 번만 실행된 줄이 없나요?",
        "clue2": "어떤 줄이 반복(또는 조건) 안에서 실행돼야 하는데 한 번만 실행되고 있지 않나요?",
        "motive": "블록 안에서 실행돼야 할 줄의 들여쓰기가 빠져서 블록 밖에서 실행돼서",
        "lesson": "들여쓰기는 모양이 아니라 의미예요. 들여쓴 줄만 반복이나 조건 안에서 실행돼요.",
    },
    "bracket": {
        "name": "괄호 바꿔치기 사건", "concept": "리스트·튜플",
        "clue1": "에러 메시지의 'tuple'이라는 단어에 주목해요.",
        "clue1_logic": "결과에 나온 괄호 모양을 비교해 봐요. 대괄호 [ ]가 소괄호 ( )로 바뀌지 않았나요?",
        "clue2": "값을 바꾸거나 추가하려는 자료가 [ ]로 만들어졌는지 ( )로 만들어졌는지 봐요.",
        "motive": "바꿀 수 있는 리스트 [ ] 대신 바꿀 수 없는 튜플 ( )로 만들어서",
        "lesson": "리스트는 [ ]로 만들고 값을 바꾸거나 추가할 수 있어요. 튜플은 ( )로 만들고 만든 뒤에는 바꿀 수 없어요.",
    },
    "eq_assign": {
        "name": "등호 한 개 사건", "concept": "조건문",
        "clue1": "에러 메시지가 \"Maybe you meant '=='\"라고 힌트를 주고 있어요.",
        "clue2": "조건에서 '같은지 비교'하는 기호와 '값을 넣는' 기호는 달라요.",
        "motive": "같은지 비교할 때 == 대신 값을 넣는 = 를 써서",
        "lesson": "= 는 변수에 값을 넣을 때, == 는 두 값이 같은지 비교할 때 써요.",
    },
    "convert": {
        "name": "형 변환 누락 사건", "concept": "자료형",
        "clue1": "에러 메시지에 str, int 같은 자료형 이름이 나오면 자료형이 섞인 거예요.",
        "clue1_logic": "에러는 없는데 결과가 달라요. 숫자처럼 보이는 글자(문자열)가 섞이지 않았는지 봐요.",
        "clue2": "문자열과 숫자를 + 로 이어 붙이거나, input()으로 받은 값을 바로 계산하고 있지 않은지 봐요.",
        "motive": "str(), int(), float() 같은 형 변환을 빠뜨려서 문자열과 숫자가 섞여서",
        "lesson": "input()으로 받은 값은 항상 문자열이에요. 계산하려면 int()나 float()로, 문자열과 이어 붙이려면 str()로 바꿔야 해요.",
    },
    "name_typo": {
        "name": "이름 오타 사건", "concept": "변수",
        "clue1": "'is not defined'는 그런 이름을 만든 적이 없다는 뜻이에요.",
        "clue2": "에러 메시지 속 이름과 위에서 만든 변수 이름을 한 글자씩 비교해 봐요.",
        "motive": "변수 이름을 잘못 써서 만든 적 없는 이름을 불러서",
        "lesson": "파이썬은 한 글자만 달라도 다른 이름으로 봐요. 대문자와 소문자도 구분해요.",
    },
    "boundary": {
        "name": "경계선 사건", "concept": "조건문·비교 연산",
        "clue1_error": "에러가 난 값이 어떻게 만들어졌는지 거슬러 올라가요. 비교하는 줄에서 '딱 그 값'일 때를 생각해 봐요.",
        "clue1": "에러는 없는데 결과가 달라요. 경계에 걸친 값(딱 90점, 딱 0 같은 값)이 어떻게 처리되는지 봐요.",
        "clue2": "< 와 <= 처럼 '같을 때'를 포함하는지가 다른 기호를 확인해 봐요.",
        "motive": "비교 기호가 '같을 때'를 포함하는지(< 와 <=, > 와 >=)가 바뀌어서 경계 값이 잘못 처리돼서",
        "lesson": "x < 10 은 10을 포함하지 않고, x <= 10 은 10을 포함해요. '미만, 이하, 초과, 이상'을 기호로 정확히 옮겨야 해요.",
    },
    "range_end": {
        "name": "range 끝값 사건", "concept": "반복문",
        "clue1_error": "반복이 한 번 더 또는 덜 돌아서 난 에러예요. 반복이 몇 번 도는지 세어 봐요.",
        "clue1": "에러는 없는데 결과가 달라요. 반복이 몇 번 도는지 세어 봐요.",
        "clue2": "range(시작, 끝)에서 끝 값은 포함되지 않아요.",
        "motive": "range의 끝 값이 잘못돼서 반복 횟수가 하나 많거나 적어서",
        "lesson": "range(1, 10)은 1부터 9까지예요. 끝 값은 포함되지 않아요.",
    },
    "readline": {
        "name": "readline 혼동 사건", "concept": "파일",
        "clue1": "파일을 읽는 부분에서 결과가 이상해요. 한 줄만 읽는지, 전부 읽는지 생각해 봐요.",
        "clue2": "readline()은 한 줄(문자열), readlines()는 모든 줄(리스트)을 돌려줘요.",
        "motive": "한 줄씩 읽는 readline()과 전부 읽는 readlines()를 바꿔 써서",
        "lesson": "while 반복과 짝을 이루는 건 readline() (한 줄씩), for 반복과 짝을 이루는 건 readlines() (전체를 줄 리스트로)예요.",
    },
    "global": {
        "name": "global 실종 사건", "concept": "함수·변수 범위",
        "clue1": "'cannot access local variable'은 함수 안의 변수로 착각했다는 뜻이에요.",
        "clue2": "함수 안에서 함수 바깥 변수의 값을 바꾸려면 미리 알려 줘야 하는 말이 있어요.",
        "motive": "함수 안에서 바깥(전역) 변수를 바꾸면서 global 선언을 빠뜨려서",
        "lesson": "함수 안에서 바깥 변수의 값을 바꾸려면 함수 첫머리에 global 변수이름 을 써야 해요.",
    },
    "self": {
        "name": "self 실종 사건", "concept": "클래스",
        "clue1": "'has no attribute'는 그 객체에 그런 값이 저장된 적이 없다는 뜻이에요.",
        "clue1_logic": "에러는 없는데 객체의 값이 바뀌지 않았어요. 값을 어디에 저장하고 있는지 봐요.",
        "clue2": "클래스 안에서 값을 객체에 저장할 때 앞에 붙여야 하는 것이 있어요.",
        "motive": "객체에 저장해야 할 값에 self. 를 빠뜨려서 함수 안의 지역 변수가 돼 버려서",
        "lesson": "클래스 안에서 객체에 값을 저장하려면 self.이름 = 값 처럼 self.를 붙여야 해요.",
    },
    "paren": {
        "name": "닫히지 않은 괄호 사건", "concept": "출력·괄호",
        "clue1": "에러 메시지의 'was never closed'는 '닫지 않았다'는 뜻이에요.",
        "clue2": "여는 괄호 ( 와 닫는 괄호 ) 의 개수를 줄마다 세어 봐요.",
        "motive": "여는 괄호는 있는데 닫는 괄호 )가 없어서",
        "lesson": "괄호는 연 만큼 닫아야 해요. 괄호가 겹치면 안쪽부터 하나씩 세어 보세요.",
    },
    "comma": {
        "name": "사라진 쉼표 사건", "concept": "출력",
        "clue1": "에러 메시지에 'forgot a comma'가 있으면 쉼표를 빠뜨린 것 같다는 뜻이에요.",
        "clue1_logic": "출력된 글자 사이의 띄어쓰기를 잘 봐요. 붙어 버린 곳이 있어요.",
        "clue2": "print 안에 값이 여러 개일 때, 값과 값 사이에 무엇이 있어야 하는지 봐요.",
        "motive": "print 안에 넣은 값과 값 사이에 쉼표(,)가 빠져서",
        "lesson": "print에 값을 여러 개 넣을 때는 쉼표로 나눠요. 쉼표가 있는 자리는 출력할 때 한 칸 띄어져요.",
    },
    "capital": {
        "name": "대문자 변장 사건", "concept": "이름·대소문자",
        "clue1": "'is not defined'인데 어디서 많이 본 이름이죠? 크기가 다른 글자를 찾아봐요.",
        "clue2": "print, input, len, range는 모두 소문자예요. True와 False는 첫 글자만 대문자예요.",
        "motive": "대문자와 소문자를 잘못 써서 파이썬이 다른 이름으로 봐서",
        "lesson": "파이썬은 Print와 print를 다른 이름으로 봐요. 기본 함수는 소문자, True·False·None은 첫 글자만 대문자예요.",
    },
    "indent_in": {
        "name": "불법 침입 들여쓰기 사건", "concept": "들여쓰기",
        "clue1": "'unexpected indent'는 들여쓸 까닭이 없는데 들여썼다는 뜻이에요.",
        "clue2": "콜론(:)으로 끝나는 줄 다음이 아닌데 앞이 비어 있는 줄을 찾아요.",
        "motive": "블록이 시작된 적이 없는데 줄 앞에 빈칸이 들어가서",
        "lesson": "들여쓰기는 콜론(:)으로 끝난 줄 다음에만 새로 시작해요. 보기 좋으라고 띄우면 에러가 나요.",
    },
    "accum": {
        "name": "쌓이지 않는 합계 사건", "concept": "반복문·누적",
        "clue1": "에러는 없는데 값이 너무 작아요. 반복할 때마다 값이 쌓이고 있나요, 덮어써지고 있나요?",
        "clue2": "합계나 개수를 세는 줄의 = 오른쪽에 자기 자신이 들어 있는지 봐요.",
        "motive": "원래 값에 더하지 않고 새 값으로 덮어써서 합계가 쌓이지 않아서",
        "lesson": "쌓으려면 total = total + n 이나 total += n 처럼 오른쪽에 원래 값이 있어야 해요. total = n 은 매번 새로 덮어써요.",
    },
    "reset": {
        "name": "자꾸 처음으로 사건", "concept": "반복문·누적",
        "clue1": "에러는 없는데 결과가 달라요. 마지막 값만 남은 것처럼 보이지 않나요?",
        "clue1_error": "에러가 난 줄에서 쓰는 값을, 처음에 준비하는 줄이 있어요. 그 줄이 몇 번 실행되는지 봐요.",
        "clue2": "0이나 빈 리스트로 준비하는 줄이 반복 안에 있는지 밖에 있는지 봐요.",
        "motive": "처음 한 번만 해야 할 준비를 반복 안에 넣어서 돌 때마다 처음 값으로 돌아가서",
        "lesson": "total = 0 이나 결과 = [] 같은 준비는 반복이 시작되기 전에 한 번만 해요.",
    },
    "infinite": {
        "name": "끝나지 않는 반복 사건", "concept": "반복문 (while)",
        "clue1": "같은 결과가 끝없이 나와요. while의 조건이 언제 거짓이 되는지 생각해 봐요.",
        "clue2": "조건에 쓰인 변수를 바꾸는 줄이 반복 안에 들어 있는지 봐요.",
        "motive": "조건에 쓰인 변수를 바꾸는 줄이 반복 밖에 있어서 조건이 계속 참이라서",
        "lesson": "while은 조건이 거짓이 돼야 끝나요. 조건에 쓴 변수를 반복 안에서 꼭 바꿔 주세요. 멈추지 않으면 코랩에서는 정지 버튼(■)을 눌러요.",
    },
    "index_over": {
        "name": "없는 번호 사건", "concept": "리스트·인덱스",
        "clue1": "'index out of range'는 리스트에 없는 번호를 꺼냈다는 뜻이에요.",
        "clue2": "값이 5개면 번호는 0, 1, 2, 3, 4예요. 5번까지 가고 있지 않나요?",
        "motive": "리스트의 마지막 번호는 길이보다 1 작은데 그보다 큰 번호를 꺼내서",
        "lesson": "번호는 0부터라서 마지막 번호는 len(목록) - 1 이에요. range(len(목록))은 딱 거기까지만 가요.",
    },
    "key_typo": {
        "name": "없는 이름표 사건", "concept": "딕셔너리",
        "clue1": "'KeyError'는 딕셔너리에 그런 키(이름표)가 없다는 뜻이에요. 에러 끝에 찾던 키가 적혀 있어요.",
        "clue2": "딕셔너리를 만들 때 쓴 키와 꺼낼 때 쓴 키를 한 글자씩 비교해요. 빈칸과 대소문자도요.",
        "motive": "딕셔너리를 만들 때 쓴 키와 꺼낼 때 쓴 키가 달라서",
        "lesson": "키는 빈칸 하나, 대소문자 하나만 달라도 다른 키예요. 없을 수도 있으면 d.get(키)를 써요.",
    },
    "no_call": {
        "name": "불렀는데 대답 없는 함수 사건", "concept": "함수",
        "clue1": "에러는 없는데 나와야 할 결과가 통째로 빠졌어요. 그 결과를 만드는 함수가 실행됐을까요?",
        "clue2": "함수를 부르는 줄을 봐요. 이름만 적혀 있고 무언가 빠지지 않았나요?",
        "motive": "함수 이름만 쓰고 괄호 ( )를 안 붙여서 함수가 실행되지 않아서",
        "lesson": "함수는 이름 뒤에 ( )를 붙여야 실행돼요. 넣을 값이 없어도 괄호는 써야 해요.",
    },
    "arg_missing": {
        "name": "빠진 재료 사건", "concept": "함수·매개변수",
        "clue1": "'missing 1 required positional argument'는 넣어야 할 값이 하나 모자란다는 뜻이에요.",
        "clue2": "def 줄의 괄호 속 이름 개수와, 부르는 줄의 괄호 속 값 개수를 비교해요.",
        "motive": "함수를 부를 때 넣은 값의 개수가 함수가 받기로 한 개수보다 적어서",
        "lesson": "def area(width, height) 처럼 두 개를 받기로 했으면 부를 때도 area(3, 4) 처럼 두 개를 넣어요. 순서도 같아야 해요.",
    },
    "return_print": {
        "name": "돌아오지 않은 값 사건", "concept": "함수·return",
        "clue1": "결과에 None이 보이나요? 함수가 아무것도 돌려주지 않았다는 뜻이에요.",
        "clue1_error": "에러 메시지의 'NoneType'은 '아무것도 없음'이에요. 그 값은 어느 함수에서 왔을까요?",
        "clue2": "함수가 계산한 값을 화면에 보여 주기만 하는지, 부른 곳으로 돌려주는지 봐요.",
        "motive": "값을 돌려주는 return 대신 화면에 보여 주기만 하는 print를 써서",
        "lesson": "print는 화면에 보여 주기만 해요. 함수 밖에서 그 값을 쓰려면 return으로 돌려줘야 해요.",
    },
    "and_or": {
        "name": "그리고·또는 사건", "concept": "조건문·논리 연산",
        "clue1": "에러는 없는데 결과가 달라요. 조건이 두 개 붙은 줄을 봐요.",
        "clue2": "and는 둘 다 맞아야 참, or는 하나만 맞아도 참이에요.",
        "motive": "'둘 다'(and)와 '둘 중 하나'(or)를 바꿔 써서",
        "lesson": "and는 둘 다 참일 때만 참, or는 하나라도 참이면 참이에요. 말로 '그리고'인지 '또는'인지 먼저 읽어 보세요.",
    },
    "division": {
        "name": "나눗셈 삼형제 사건", "concept": "연산자",
        "clue1": "에러는 없는데 숫자가 달라요. 소수점이 생기거나 사라진 곳을 봐요.",
        "clue1_error": "계산 결과의 자료형이나 값이 달라져서 생긴 에러예요. 나눗셈을 하는 줄을 봐요.",
        "clue2": "/ 는 나누기, // 는 몫, % 는 나머지예요. 어떤 게 필요한 줄일까요?",
        "motive": "나누기(/), 몫(//), 나머지(%) 기호를 바꿔 써서",
        "lesson": "7 / 2 는 3.5, 7 // 2 는 몫 3, 7 % 2 는 나머지 1이에요.",
    },
    "elif_if": {
        "name": "따로 노는 조건 사건", "concept": "조건문",
        "clue1": "에러는 없는데 결과가 달라요. 조건 하나가 맞은 뒤에 다음 조건도 또 검사하고 있지 않나요?",
        "clue2": "if와 elif의 차이를 떠올려 봐요. elif는 앞의 조건이 틀렸을 때만 검사해요.",
        "motive": "elif를 써야 할 곳에 if를 써서 앞 조건이 맞아도 또 검사해서",
        "lesson": "if - elif - else는 한 묶음이라 처음 맞는 것 하나만 실행해요. if를 새로 쓰면 거기서부터 다른 묶음이에요.",
    },
    "quoted_var": {
        "name": "이름만 부른 변수 사건", "concept": "출력·변수",
        "clue1": "에러는 없는데 결과에 값이 아니라 영어 이름이 그대로 나왔어요.",
        "clue2": "print 안에서 따옴표로 감싸면 안 되는 것이 감싸져 있지 않나요?",
        "motive": "변수를 따옴표로 감싸서 값이 아니라 글자 그대로 나와서",
        "lesson": "따옴표로 감싸면 글자, 안 감싸면 변수예요. print(\"total\")은 total이라는 글자를, print(total)은 그 값을 보여 줘요.",
    },
    "range_step": {
        "name": "거꾸로 못 세는 range 사건", "concept": "반복문 (range)",
        "clue1": "에러는 없는데 반복이 한 번도 돌지 않았어요.",
        "clue2": "range(시작, 끝, 간격)에서 큰 수부터 작은 수로 내려가려면 간격이 어때야 할까요?",
        "motive": "거꾸로 세어야 하는데 간격에 빼기(-)가 없어서 한 번도 반복하지 않아서",
        "lesson": "range(5, 0, -1)은 5, 4, 3, 2, 1이에요. 큰 수에서 시작하는데 간격이 플러스면 한 번도 안 돌아요.",
    },
    "file_mode": {
        "name": "읽기·쓰기 뒤바뀐 사건", "concept": "파일",
        "clue1": "에러가 난 줄에서 파일을 읽으려는지 쓰려는지 보고, 그 파일을 연 줄을 찾아가요.",
        "clue2": "open의 두 번째 값: \"r\"은 읽기, \"w\"는 새로 쓰기예요.",
        "motive": "open에 읽기(\"r\")와 쓰기(\"w\")를 바꿔 적어서",
        "lesson": "\"r\"은 이미 있는 파일 읽기, \"w\"는 새로 쓰기(있던 내용은 지워짐), \"a\"는 뒤에 이어 쓰기예요.",
    },
    "except_type": {
        "name": "엉뚱한 그물 사건", "concept": "예외 처리",
        "clue1": "try와 except가 있는데도 에러가 났어요. 실제로 난 에러의 이름을 잘 봐요.",
        "clue1_logic": "에러는 잡혔는데 엉뚱한 안내가 나왔어요. except 줄들을 비교해 봐요.",
        "clue2": "except 뒤에 적힌 에러 이름과, 실제로 난 에러 이름이 같은지 비교해요.",
        "motive": "except 뒤에 적은 에러 이름이 실제로 난 에러와 달라서 잡지 못해서",
        "lesson": "except는 뒤에 적은 종류만 잡아요. 0으로 나누면 ZeroDivisionError, 숫자가 아닌 글자를 int로 바꾸면 ValueError예요.",
    },
    "init_name": {
        "name": "밑줄 도둑 사건", "concept": "클래스·생성자",
        "clue1": "'takes no arguments'는 만들 때 값을 받을 준비가 안 됐다는 뜻이에요. 누가 그 준비를 하죠?",
        "clue2": "생성자 이름의 밑줄이 앞뒤로 몇 개씩인지 세어 봐요.",
        "motive": "생성자 __init__의 밑줄 개수가 틀려서 객체를 만들 때 자동으로 실행되지 않아서",
        "lesson": "생성자는 __init__ 이에요. 밑줄이 앞에 두 개, 뒤에 두 개예요. 하나라도 틀리면 그냥 보통 함수가 돼요.",
    },
    "self_param": {
        "name": "사라진 self 자리 사건", "concept": "클래스",
        "clue1": "'positional argument' 에러에서 넣은 개수가 하나 더 많게 나와요. 파이썬이 몰래 하나를 더 넣거든요.",
        "clue1_logic": "객체의 값이 엉뚱해요. 메서드의 첫 번째 자리에 무엇이 있는지 봐요.",
        "clue2": "클래스 안의 def 줄마다 괄호 속 첫 번째가 무엇인지 비교해 봐요.",
        "motive": "클래스 안 함수(메서드)의 첫 번째 자리에 self가 없어서",
        "lesson": "클래스 안의 함수는 첫 번째 매개변수로 self를 받아요. 부를 때는 안 적어도 파이썬이 객체 자신을 넣어 줘요.",
    },
    "compare_flip": {
        "name": "거꾸로 본 부등호 사건", "concept": "조건문",
        "clue1": "에러는 없는데, 골라야 할 것과 고르지 말아야 할 것이 뒤바뀌었어요.",
        "clue1_error": "에러가 난 줄은 피해자일 수 있어요. 그 줄까지 오게 만든 조건을 봐요.",
        "clue2": "부등호가 있는 줄을 '~보다 크면', '~보다 작으면'이라고 소리 내어 읽어 봐요.",
        "motive": "부등호의 방향이 거꾸로라 조건이 반대로 판단돼서",
        "lesson": "a > b는 'a가 b보다 크다', a < b는 'a가 b보다 작다'예요. 벌어진 쪽이 큰 쪽이에요.",
    },
    "wrong_op": {
        "name": "엉뚱한 계산 기호 사건", "concept": "연산자",
        "clue1": "에러는 없는데 계산한 값이 달라요. 원래 나와야 할 값을 손으로 한번 계산해 봐요.",
        "clue1_error": "에러가 난 줄이나, 거기 쓰인 값을 만든 줄에서 계산하는 곳을 찾아봐요.",
        "clue2": "계산하는 줄의 +, -, * 가 하려던 일과 맞는지 봐요.",
        "motive": "빼거나 곱해야 하는데 더하기(+)를 써서 값이 달라져서",
        "lesson": "계산 기호 하나가 틀려도 파이썬은 에러를 내지 않아요. 작은 숫자를 넣고 손으로 계산한 값과 비교하면 바로 보여요.",
    },
    "start_value": {
        "name": "잘못된 출발선 사건", "concept": "반복문·누적",
        "clue1": "에러는 없는데 값이 조금 어긋나요. 차이가 얼마인지 세어 봐요.",
        "clue1_error": "에러가 난 줄은 피해자일 수 있어요. 거기 쓰인 번호가 몇에서 시작했는지 봐요.",
        "clue2": "세거나 더하는 변수가 맨 처음 어떤 값에서 출발하는지 봐요.",
        "motive": "세기 시작하는 처음 값이 틀려서 끝까지 어긋나서",
        "lesson": "개수와 합계는 아직 아무것도 없으니 0에서 시작해요. 1번부터 번호를 매길 때는 1에서 시작하고요.",
    },
    "index_one": {
        "name": "1부터 센 번호 사건", "concept": "리스트·문자열",
        "clue1": "에러는 없는데 옆에 있는 값이 나왔어요.",
        "clue1_error": "에러가 난 줄은 피해자일 수 있어요. 번호가 몇까지 있는지 세어 봐요. 첫 칸이 몇 번이죠?",
        "clue2": "대괄호 [ ] 속 번호를 봐요. 파이썬은 첫 번째를 몇 번이라고 부르나요?",
        "motive": "번호는 0부터인데 한 칸 뒤의 번호를 써서",
        "lesson": "파이썬의 번호는 0부터예요. 첫 번째는 [0], 두 번째는 [1]이에요.",
    },
    "return_early": {
        "name": "너무 빨리 퇴근한 함수 사건", "concept": "함수",
        "clue1": "에러는 없는데, 반복을 다 하지 않고 답을 내놓은 것 같아요.",
        "clue1_error": "에러가 난 줄은 피해자일 수 있어요. 함수가 준 값이 제대로 된 값인지 봐요.",
        "clue2": "return이 반복 안에 있는지 밖에 있는지, 들여쓰기를 봐요.",
        "motive": "return이 반복 안에 있어서 첫 바퀴에 함수가 끝나 버려서",
        "lesson": "return을 만나면 함수는 그 자리에서 끝나요. 다 모은 다음에 돌려주려면 return을 반복 밖에 둬요.",
    },
    "line_order": {
        "name": "순서 뒤바뀐 두 줄 사건", "concept": "실행 순서",
        "clue1": "에러는 없는데 한 박자 늦은 값이 나왔어요. 값을 언제 바꾸고 언제 쓰는지 봐요.",
        "clue1_error": "에러가 난 줄에 필요한 것을 만드는 줄은 분명히 있어요. 위에서 아래로 한 줄씩 따라가 봐요.",
        "clue2": "이어진 두 줄 중에, 순서를 바꿔야 말이 되는 곳이 있어요.",
        "motive": "값을 만들거나 바꾸는 줄보다 그 값을 쓰는 줄이 먼저 와서",
        "lesson": "파이썬은 위에서 아래로 한 줄씩 실행해요. 값은 쓰기 전에 먼저 만들어져 있어야 해요.",
    },
}


# ---------------------------------------------------------------------------
# 5. 에러 메시지 한국어 풀이 (목격자 진술 통역)
# ---------------------------------------------------------------------------

ERROR_GUIDE = [
    # (에러 종류, 메시지에 들어 있는 말, 제목, 풀이)
    ("SyntaxError", "expected ':'", "콜론(:)이 빠졌어요",
     "if, for, while, def 같은 줄 끝에는 콜론(:)이 있어야 해요."),
    ("SyntaxError", "invalid character", "파이썬이 모르는 글자가 있어요",
     "둥근 따옴표(‘ ’ “ ”)나 한글 자판으로 친 기호(：，（ ）)가 섞였을 수 있어요. 키보드의 영문 기호로 다시 쳐 보세요."),
    ("SyntaxError", "unterminated string", "문자열이 끝나지 않았어요",
     "따옴표를 열고 닫지 않았거나, 연 따옴표와 닫은 따옴표 종류가 달라요."),
    ("SyntaxError", "cannot assign to", "값을 넣을 수 없는 곳에 넣으려 했어요",
     "= 왼쪽에는 변수 이름이 와야 해요. 비교하려던 거라면 == 를 쓰세요."),
    ("SyntaxError", "Maybe you meant '=='", "비교할 때는 == 를 써요",
     "= 는 값을 넣는 기호, == 는 같은지 비교하는 기호예요."),
    ("SyntaxError", "was never closed", "괄호를 닫지 않았어요",
     "여는 괄호 개수와 닫는 괄호 개수가 같은지 세어 보세요."),
    ("SyntaxError", "does not match", "괄호 짝이 안 맞아요",
     "( 로 열었으면 ) 로, [ 로 열었으면 ] 로 닫아야 해요."),
    ("SyntaxError", "unmatched", "닫는 괄호가 남아요",
     "여는 괄호 없이 닫는 괄호만 있어요."),
    ("SyntaxError", "invalid decimal literal", "숫자와 글자가 붙어 있어요",
     "변수 이름은 숫자로 시작할 수 없어요. 또는 숫자와 이름 사이에 연산자가 빠졌을 수 있어요."),
    ("SyntaxError", "forgot a comma", "쉼표(,)가 빠진 것 같아요",
     "값과 값 사이에 쉼표가 있는지 보세요. 따옴표나 괄호를 빠뜨려도 이 메시지가 나올 수 있어요."),
    ("SyntaxError", "'return' outside function", "return이 함수 밖에 있어요",
     "return은 def로 만든 함수 안에서만 쓸 수 있어요. 들여쓰기를 확인하세요."),
    ("SyntaxError", "'break' outside loop", "break가 반복문 밖에 있어요",
     "break는 for나 while 안에서만 쓸 수 있어요. 들여쓰기를 확인하세요."),
    ("SyntaxError", "positional argument follows keyword", "값을 넣는 순서가 틀렸어요",
     "함수를 부를 때 이름 없는 값을 먼저, 이름=값 모양을 나중에 써요."),
    ("SyntaxError", "expected 'except' or 'finally'", "try의 짝이 없어요",
     "try 블록 다음에는 except나 finally가 꼭 와야 해요."),
    ("SyntaxError", "leading zeros", "숫자가 0으로 시작해요",
     "01, 007 같은 숫자는 쓸 수 없어요. 앞의 0을 지우거나, 글자라면 따옴표로 감싸세요."),
    ("SyntaxError", "f-string", "f-string 모양이 틀렸어요",
     "f\"...{변수}...\" 에서 중괄호를 열고 닫았는지, 안에 쓴 따옴표가 바깥 따옴표와 겹치지 않는지 보세요."),
    ("SyntaxError", "unexpected character after line continuation", "역슬래시(\\) 뒤에 글자가 있어요",
     "\\n 같은 기호는 따옴표 안에 있어야 해요. 따옴표 위치를 확인하세요."),
    ("SyntaxError", "Missing parentheses in call", "함수에 괄호를 안 썼어요",
     "print \"안녕\" 은 옛날 파이썬의 모양이에요. 지금은 print(\"안녕\") 처럼 괄호 안에 넣어요."),
    ("SyntaxError", "'continue' not properly in loop", "continue가 반복문 밖에 있어요",
     "continue는 for나 while 안에서만 쓸 수 있어요. 들여쓰기를 확인하세요."),
    ("SyntaxError", "dictionary key", "딕셔너리의 짝이 안 맞아요",
     "딕셔너리는 { 키: 값, 키: 값 } 모양이에요. 콜론(:)이나 값이 빠진 곳이 있는지 보세요."),
    ("SyntaxError", "", "문법이 틀렸어요",
     "가리키는 줄과 바로 윗줄에서 빠진 기호(콜론, 괄호, 따옴표, 쉼표)가 없는지 살펴보세요."),
    ("IndentationError", "expected an indented block", "들여쓴 줄이 와야 해요",
     "콜론(:)으로 끝나는 줄 다음 줄은 들여써야 해요."),
    ("IndentationError", "unexpected indent", "들여쓰기가 갑자기 나왔어요",
     "블록을 시작하지 않았는데 들여쓴 줄이 있어요. 줄 앞의 공백을 확인하세요."),
    ("IndentationError", "unindent does not match", "들여쓰기 칸 수가 안 맞아요",
     "같은 블록의 줄들은 들여쓰기 칸 수가 똑같아야 해요. 탭과 스페이스가 섞였을 수도 있어요."),
    ("IndentationError", "", "들여쓰기가 잘못됐어요",
     "같은 블록 안의 줄은 같은 칸만큼 들여써야 해요."),
    ("TabError", "", "탭과 스페이스가 섞였어요",
     "들여쓰기는 스페이스 4칸으로 통일하세요."),
    ("NameError", "is not defined", "그런 이름은 없어요",
     "변수나 함수 이름에 오타가 있거나, 만들기 전에 먼저 쓰고 있어요."),
    ("TypeError", "instantiate abstract class", "꼭 만들어야 할 함수가 빠졌어요", "@abstractmethod가 붙은 함수는 물려받은 클래스에서 직접 만들어야 해요. 그래야 객체를 만들 수 있어요."),
    ("TypeError", "not all arguments converted", "문자열에 % 계산을 했어요",
     "왼쪽이 문자열이면 % 는 나머지를 구하지 못해요. input()으로 받은 값이면 int()로 바꾼 다음 계산하세요."),
    ("TypeError", "can't multiply sequence", "문자열끼리 곱했어요",
     "숫자처럼 보여도 문자열이면 곱할 수 없어요. input()으로 받은 값이면 int()나 float()로 바꾸세요."),
    ("TypeError", "can only concatenate list", "리스트와 다른 자료를 + 로 이었어요",
     "리스트는 리스트끼리만 + 로 이을 수 있어요. 값 하나를 넣으려면 append(값)을 쓰세요."),
    ("TypeError", "can only concatenate str", "문자열과 숫자를 + 로 이었어요",
     "문자열과 숫자는 바로 이을 수 없어요. str(숫자)로 바꾸거나 print에서 쉼표로 나눠 쓰세요."),
    ("TypeError", "unsupported operand", "이 자료형끼리는 계산할 수 없어요",
     "숫자처럼 보여도 문자열일 수 있어요. input()으로 받은 값은 int()나 float()로 바꿔야 해요."),
    ("TypeError", "does not support item assignment", "바꿀 수 없는 자료를 바꾸려 했어요",
     "튜플과 문자열은 만든 뒤 값을 바꿀 수 없어요. 바꾸려면 리스트 [ ]를 쓰세요."),
    ("TypeError", "NoneType", "아무것도 없는 값(None)을 썼어요",
     "return이 없는 함수의 결과는 None이에요. 함수가 값을 돌려주는지 확인하세요."),
    ("TypeError", "not supported between instances", "종류가 다른 값은 크기를 비교할 수 없어요",
     "숫자와 문자열은 < 나 > 로 비교할 수 없어요. input()으로 받은 값이면 int()로 바꾸세요."),
    ("TypeError", "cannot be interpreted as an integer", "정수가 필요한 자리예요",
     "range() 같은 곳에는 정수만 넣을 수 있어요. 문자열이나 소수라면 int()로 바꾸세요."),
    ("TypeError", "indices must be integers", "번호 자리에 숫자가 아닌 것을 넣었어요",
     "리스트와 문자열은 정수 번호로 꺼내요. 반복 변수가 번호인지 값인지 확인하세요."),
    ("TypeError", "not subscriptable", "[ ]로 꺼낼 수 없는 값이에요",
     "숫자나 함수에는 [ ]를 쓸 수 없어요. 함수라면 ( )를 써야 해요."),
    ("TypeError", "not iterable", "하나씩 꺼낼 수 없는 값이에요",
     "for에는 리스트, 문자열, range() 같은 것이 와야 해요. 숫자라면 range(숫자)로 쓰세요."),
    ("TypeError", "has no len()", "길이를 잴 수 없는 값이에요",
     "len()은 문자열, 리스트, 딕셔너리에 써요. 숫자에는 쓸 수 없어요."),
    ("TypeError", "unhashable", "키로 쓸 수 없는 값이에요",
     "딕셔너리의 키에는 리스트를 쓸 수 없어요. 문자열, 숫자, 튜플을 쓰세요."),
    ("TypeError", "takes no arguments", "값을 받을 준비가 안 됐어요",
     "클래스라면 생성자 이름이 __init__ (밑줄이 앞뒤로 두 개씩)인지 확인하세요."),
    ("TypeError", "argument must be a string", "숫자로 바꿀 수 없는 자료예요",
     "int()와 float()에는 문자열이나 숫자를 하나만 넣어요. 여러 개를 한꺼번에 바꾸려면 map(int, input().split()) 처럼 써요."),
    ("TypeError", "argument must be str", "문자열만 쓸 수 있어요",
     "파일에 쓰는 write()에는 문자열만 넣을 수 있어요. 숫자라면 str()로 바꾸세요."),
    ("TypeError", "expected str instance", "join()에 문자열이 아닌 값이 있어요",
     "join()은 문자열끼리만 이어요. 숫자가 들어 있으면 map(str, 리스트)로 먼저 바꾸세요."),
    ("TypeError", "requires string as left operand", "문자열 안에서 숫자를 찾으려 했어요",
     "문자열 안에 있는지 볼 때는 in 왼쪽도 문자열이어야 해요. 숫자를 따옴표로 감싸거나 str()로 바꾸세요."),
    ("TypeError", "cannot unpack non-iterable", "값 하나를 여러 이름에 나눠 담으려 했어요",
     "a, b = 값 처럼 쓰려면 오른쪽에 값이 여러 개 있어야 해요. 딕셔너리의 키와 값을 함께 꺼내려면 items()를 쓰세요."),
    ("TypeError", "unexpected keyword argument", "그런 이름으로는 값을 받지 않아요",
     "이름=값 으로 넣을 때는 함수가 정해 둔 이름을 써야 해요. (예: print의 sep, end) 철자를 확인하세요."),
    ("TypeError", "bad operand type", "숫자가 필요한 자리예요",
     "숫자 계산에 문자열이나 리스트가 들어갔어요. input()으로 받은 값이면 int()로 바꾸세요."),
    ("TypeError", "format", "모양(%)과 값이 안 맞아요",
     "%d에는 숫자, %s에는 문자열을 넣고, % 표시의 개수와 뒤에 넣은 값의 개수를 똑같이 맞추세요."),
    ("TypeError", "missing", "함수에 넣을 값이 모자라요",
     "함수를 부를 때 괄호 안에 넣은 값의 개수가 함수를 만들 때 정한 개수와 같은지 보세요."),
    ("TypeError", "positional argument", "함수에 넣은 값의 개수가 안 맞아요",
     "함수를 만들 때 정한 매개변수 개수와 부를 때 넣은 값의 개수를 비교하세요."),
    ("TypeError", "not callable", "함수가 아닌 것을 함수처럼 불렀어요",
     "변수 이름이 함수 이름(예: list, str, sum)과 겹쳤을 수 있어요."),
    ("TypeError", "", "자료형이 맞지 않아요",
     "숫자, 문자열, 리스트 중 어떤 자료형인지 type()으로 확인해 보세요."),
    ("ValueError", "invalid literal for int()", "숫자로 바꿀 수 없는 글자예요",
     "int()에는 '123'처럼 숫자로만 된 문자열을 넣어야 해요. 소수점이 있으면 float()를 쓰세요."),
    ("ValueError", "could not convert string to float", "소수로 바꿀 수 없는 글자예요",
     "float()에는 '3.14'처럼 숫자로 된 문자열을 넣어야 해요. 빈칸이나 단위(원, cm)가 섞였는지 보세요."),
    ("ValueError", "to unpack", "나눠 담을 개수가 안 맞아요",
     "a, b = 값 처럼 쓸 때는 왼쪽 이름 개수와 오른쪽 값 개수가 같아야 해요."),
    ("ValueError", "not in list", "리스트에 없는 값이에요",
     "remove()나 index()에 넣은 값이 리스트에 있는지 먼저 in으로 확인하세요."),
    ("ValueError", "closed file", "이미 닫은 파일이에요",
     "close()로 닫은 파일은 다시 열기(open) 전에는 읽거나 쓸 수 없어요. open 줄이 먼저 실행되는지 봐요."),
    ("ValueError", "is empty", "빈 자료에서 고르려 했어요",
     "max()와 min()은 값이 하나라도 있어야 해요. 리스트가 비어 있지 않은지 먼저 확인하세요."),
    ("ValueError", "empty range", "범위의 앞뒤가 바뀌었어요",
     "randint(작은 수, 큰 수) 순서로 넣어야 해요."),
    ("ValueError", "invalid mode", "파일을 여는 방법이 틀렸어요", "open()의 두 번째 자리에는 \"r\"(읽기), \"w\"(쓰기), \"a\"(이어 쓰기) 가운데 하나만 적어요."),
    ("ValueError", "", "값이 알맞지 않아요",
     "자료형은 맞는데 값이 함수가 받을 수 없는 값이에요."),
    ("IndexError", "pop from empty", "빈 리스트에서 꺼내려 했어요",
     "꺼내기 전에 리스트에 값이 남아 있는지 확인하세요."),
    ("IndexError", "empty sequence", "빈 자료에서 하나를 뽑으려 했어요",
     "random.choice()에 넣은 리스트에 값이 들어 있는지 확인하세요."),
    ("IndexError", "out of range", "없는 번호를 꺼냈어요",
     "리스트 번호(인덱스)는 0부터 시작하고 마지막 번호는 길이-1이에요."),
    ("KeyError", "", "딕셔너리에 없는 키예요",
     "키의 철자와 대소문자를 확인하세요. 없을 수도 있다면 get()을 쓰세요."),
    ("ZeroDivisionError", "", "0으로 나눴어요",
     "나누는 수가 0이 될 수 있는지 확인하세요."),
    ("AttributeError", "'NoneType'", "아무것도 없는 값(None)에 점(.)을 찍었어요",
     "변수에 값이 제대로 들어갔는지 보세요. append()나 sort()의 결과를 변수에 넣으면 None이 돼요."),
    ("AttributeError", "module '", "모듈에 그런 이름이 없어요",
     "함수 이름의 철자를 확인하세요. 내 파일 이름이 random.py처럼 모듈 이름과 똑같아도 이 에러가 나요."),
    ("AttributeError", "has no attribute", "그 객체에는 그런 속성이 없어요",
     "이름의 오타, 또는 __init__에서 self.를 붙여 저장하지 않은 것일 수 있어요."),
    ("UnboundLocalError", "", "함수 안 변수로 착각했어요",
     "함수 안에서 바깥 변수를 바꾸려면 global 선언이 필요해요."),
    ("UnsupportedOperation", "not readable", "쓰기용으로 연 파일을 읽으려 했어요",
     "읽으려면 open(이름, \"r\") 로 여세요."),
    ("UnsupportedOperation", "not writable", "읽기용으로 연 파일에 쓰려 했어요",
     "쓰려면 open(이름, \"w\") 로 여세요."),
    ("LookupError", "unknown encoding", "글자를 저장하는 방식의 이름이 틀렸어요", "encoding에는 보통 \"utf-8\" 이라고 적어요. 철자를 확인하세요."),
    ("FileNotFoundError", "", "파일을 찾을 수 없어요",
     "파일 이름과 위치를 확인하세요. 읽기 모드('r')는 이미 있는 파일만 열 수 있어요."),
    ("ModuleNotFoundError", "", "모듈을 찾을 수 없어요",
     "모듈 이름의 오타를 확인하세요."),
    ("ImportError", "", "모듈에서 그 이름을 찾을 수 없어요",
     "from 모듈 import 이름 에서 이름의 철자와 대소문자를 확인하세요."),
    ("RuntimeError", "changed size during iteration", "반복하는 도중에 자료를 바꿨어요",
     "for로 딕셔너리를 도는 동안에는 키를 넣거나 지울 수 없어요. for k in list(딕셔너리) 처럼 따로 옮겨 놓고 돌아요."),
    ("AssertionError", "", "확인한 조건이 거짓이에요", "assert는 뒤의 조건이 참인지 확인하는 줄이에요. 거짓이면 여기서 멈춰요. 쉼표 뒤에 적은 글이 있으면 그 글이 함께 나와요."),
    ("MemoryError", "", "기억 공간이 모자라요", "만들려는 값이 너무 커요. 반복 안에서 리스트나 문자열이 끝없이 커지지 않는지 보세요."),
    ("OverflowError", "", "숫자가 너무 커요", "다룰 수 있는 크기를 넘었어요. 곱하기(*)나 거듭제곱(**)에 넣은 숫자가 맞는지 보세요."),
    ("RecursionError", "", "함수가 자기 자신을 끝없이 불렀어요",
     "재귀 함수에 멈추는 조건이 있는지 확인하세요."),
    ("TooLong", "", "실행이 끝나지 않아요",
     "while 반복의 조건이 계속 참인지, 반복 안에서 조건이 바뀌는지 확인하세요. 끝나는 반복이 맞다면 너무 많이 도는 거예요. 도는 횟수를 줄여 보세요."),
    ("InputShortage", "", "예시 입력이 모자라요",
     "input()이 부르는 횟수만큼 예시 입력을 적어 주세요."),
]


# "invalid syntax"만으로는 무엇이 틀렸는지 알 수 없다. 다른 언어의 버릇처럼 자주 나오는 모양은 그 줄을 보고 콕 집어 준다.
_WORDS = "False|None|True|and|as|assert|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|not|or|pass|raise|return|try|while|with|yield"
_NO_PAIR = "이 줄과 짝이 되는 if(또는 try)가 바로 위에 있고, 같은 칸에서 시작하는지 보세요."
_LINE_HINTS = [(re.compile(p), text) for p, text in [
    (r"\+\+|--\s*$", "파이썬에는 ++ 와 -- 가 없어요. n += 1 이나 n -= 1 처럼 써요."),
    (r"===", "파이썬에서 '같다'는 == 두 개만 써요."),
    (r"=\s+=", "== 는 빈칸 없이 붙여 써요."),
    (r"=>|=<", "'크거나 같다'는 >= , '작거나 같다'는 <= 순서로 써요."),
    (r"=!|! =", "'다르다'는 != 순서로 붙여 써요."),
    (r"&&|\|\|", "파이썬에서는 && 대신 and, || 대신 or 라고 써요."),
    (r"(^|[\s(])!\s*[\w(]", "파이썬에서는 ! 대신 not 이라고 써요."),
    (r"^\s*else\s+if\b", "else if 는 파이썬에서 elif 로 붙여 써요."),
    (r"^\s*else\s+[^:\s]", "else에는 조건을 쓸 수 없어요. 조건이 있으면 elif를 써요."),
    (r"^\s*(else|elif|except|finally)\b", _NO_PAIR),
    (r"^\s*for\b(?!.*\bin\b)", "for는 'for 이름 in 값:' 모양이에요. in이 있는지 보세요."),
    (r"^\s*for\s+in\b", "for와 in 사이에 값을 받을 이름이 있어야 해요. (예: for i in range(3):)"),
    (r"^\s*(if|while|for)\b[^:]*$", "이 줄에 콜론(:)이 있는지 보세요."),
    (r"^\s*(%s)\s*=(?!=)" % _WORDS, "이 낱말은 파이썬이 이미 쓰고 있어서 변수 이름으로 쓸 수 없어요. 다른 이름을 붙여 주세요."),
    (r"^\s*(int|float|str|string|String|bool|var|let|const)\s+\w+\s*(=(?!=)|$)", "파이썬에서는 변수 앞에 자료형을 적지 않아요. n = 3 처럼 바로 써요."),
    (r"^\s*(?!(?:%s)\b)\w+\s+\w+\s*=(?!=)" % _WORDS, "변수 이름에는 빈칸을 넣을 수 없어요. my_name 처럼 밑줄(_)로 이어요."),
    (r"[-+*/%=<>]\s*$", "줄 끝의 기호 뒤에 값이 빠졌어요."),
]]


def _line_hint(src, line):
    """문법 에러가 난 줄에서 알아볼 수 있는 모양이면 한 줄 도움말."""
    lines = src.splitlines()
    if not line or line > len(lines):
        return None
    text = re.sub(r"\"[^\"]*\"|'[^']*'", '""', lines[line - 1]).split("#")[0].rstrip()
    hint = next((hint for pattern, hint in _LINE_HINTS if pattern.search(text)), None)
    if hint == _NO_PAIR:                                # 짝은 있는데 그 줄 안이 틀린 것일 수도 있다
        head = "try" if text.split()[0].startswith(("except", "finally")) else "if 1"
        try:
            compile("%s:\n    pass\n%s\n    pass\n" % (head, text.strip()), CASE_FILENAME, "exec")
        except SyntaxError:
            return None
    return hint


# 다른 자료형의 메서드를 쓴 경우: (자료형, 쓴 이름) → 바른 방법
_METHOD_HINTS = {
    ("list", "add"): "리스트에 값을 넣을 때는 append()를 써요. add()는 집합(set)에 써요.",
    ("list", "push"): "리스트에 값을 넣을 때는 append()를 써요.",
    ("list", "split"): "split()은 문자열에 써요. 이미 리스트라면 나눌 필요가 없어요.",
    ("list", "join"): "join()은 문자열에 붙여요. \", \".join(리스트) 처럼 써요.",
    ("list", "items"): "items()는 딕셔너리에 써요. 리스트에서 번호와 값을 함께 꺼내려면 enumerate()를 써요.",
    ("set", "append"): "집합에 값을 넣을 때는 add()를 써요.",
    ("dict", "append"): "딕셔너리에는 d[키] = 값 으로 넣어요.",
    ("dict", "add"): "딕셔너리에는 d[키] = 값 으로 넣어요.",
    ("tuple", "append"): "튜플은 만든 뒤 바꿀 수 없어요. 값을 넣으려면 리스트 [ ]로 만들어요.",
    ("str", "append"): "문자열에는 append()가 없어요. + 로 이어요.",
    ("str", "sort"): "문자열에는 sort()가 없어요. sorted(문자열)을 써요.",
    ("str", "reverse"): "문자열은 [::-1] 로 뒤집어요.",
    ("int", "append"): "숫자에는 append()가 없어요. 리스트 이름과 헷갈리지 않았는지 보세요.",
}


# 파이썬에 처음부터 들어 있지 않아서 브라우저에서는 쓸 수 없는, 수업에 자주 나오는 모듈
_OUTSIDE_MODULES = {"numpy", "pandas", "matplotlib", "seaborn", "sklearn", "scipy", "requests", "bs4", "PIL", "cv2", "tensorflow",
                    "torch", "turtle", "tkinter", "pygame", "google", "openpyxl", "folium", "plotly", "wordcloud", "konlpy", "selenium"}


def explain_error(err, spell=False):
    """에러를 쉬운 한국어로 푼다. spell이면 오타도 짚어 준다 (사건에서는 답이 되므로 하지 않는다)."""
    if not err:
        return None
    if spell and err.get("repair"):
        return {"title": "문법이 틀렸어요", "body": err["repair"]}
    if err.get("hint"):
        return {"title": "문법이 틀렸어요", "body": err["hint"]}
    m = re.match(r"No module named '(\w+)", err["message"])
    if m and err["type"] == "ModuleNotFoundError" and m[1] in _OUTSIDE_MODULES:
        return {"title": "이 사이트에는 없는 모듈이에요",
                "body": "%s 모듈은 따로 설치하거나 창을 띄워야 해서 여기서는 못 써요. 코드가 틀린 것은 아니니 코랩에서 실행해 보세요." % m[1]}
    if err.get("module"):
        return {"title": "그런 이름은 없어요", "body": "%s 모듈을 쓰려면 맨 위에 import %s 줄이 있어야 해요." % (err["module"], err["module"])}
    if err["message"].startswith("Replacement index"):
        return {"title": "없는 번호를 꺼냈어요", "body": "중괄호 { }의 개수보다 format()에 넣은 값이 적어요. 개수를 똑같이 맞추세요."}
    m = re.match(r"'(\w+)' object has no attribute '(\w+)'", err["message"])
    if m and err["type"] == "AttributeError":
        hint = _METHOD_HINTS.get(m.groups())
        if not hint and m[2] in ("length", "len", "size") and m[1] in ("list", "str", "dict", "tuple", "set"):
            hint = "길이는 len(이름) 으로 구해요."
        if hint:
            return {"title": "그 객체에는 그런 속성이 없어요", "body": hint}
    if spell and err.get("near"):
        return {"title": "그런 이름은 없어요", "body": "혹시 %s의 오타인가요? 철자와 대문자·소문자를 비교해 보세요." % err["near"]}
    for etype, needle, title, body in ERROR_GUIDE:
        if err["type"] == etype and needle in err["message"]:
            return {"title": title, "body": body}
    return {"title": "에러가 났어요", "body": "에러 종류와 줄 번호를 보고 그 줄을 살펴보세요."}


# ---------------------------------------------------------------------------
# 6. 사건 만들기
# ---------------------------------------------------------------------------

def find_candidates(src):
    tree = ast.parse(src)
    lines = _lines(src)
    if lines and not lines[-1].endswith("\n"):
        lines[-1] += "\n"
    src_n = "".join(lines)
    tree = ast.parse(src_n)
    cands = []
    for m in MUTATORS:
        try:
            cands.extend(m(src_n, tree, lines))
        except Exception:
            continue
    return src_n, cands


UNSTABLE = {"title": "실행할 때마다 결과가 달라요", "body": "매번 바뀌는 값을 써서 사건으로 만들 수 없어요."}


def build_cases(src, inputs=None, files=None):
    """정상 코드에서 사건 목록을 만든다."""
    try:
        ast.parse(src)
    except SyntaxError as e:
        err = _syntax_error_info(e, src)
        return {"ok": False, "reason": "syntax", "error": err,
                "explain": explain_error(err, spell=True), "cases": []}
    base = run_code(src, inputs, files)
    if not base["ok"]:
        return {"ok": False, "reason": "runtime", "error": base["error"],
                "explain": explain_error(base["error"], spell=True), "cases": []}
    if not _same_output(base["output"], run_code(src, inputs, files)["output"]):
        return {"ok": False, "reason": "unstable", "error": None, "explain": UNSTABLE, "cases": []}
    src_n, cands = find_candidates(src)
    cases = []
    seen = set()
    for c in cands:
        if c["code"] in seen or c["code"] == src_n:
            continue
        seen.add(c["code"])
        r = run_code(c["code"], inputs, files)
        if r["ok"] and _same_output(r["output"], base["output"]):
            continue      # 결과가 같으면 사건이 아니다
        if not r["ok"] and r["error"]["type"] == "InputShortage":
            continue      # 화면에 보여 줄 에러가 없어서 단서가 되지 않는다
        if not r["ok"] and r["error"]["type"] == "TooLong":
            if c["kind"] != "infinite":
                continue  # 끝나지 않는 반복은 전용 사건으로만 낸다
            r["output"] = _shorten(r["output"])
        level = 1 if not r["ok"] else 2
        info = KINDS[c["kind"]]
        cases.append({
            "kind": c["kind"], "name": info["name"], "concept": info["concept"],
            "level": level, "code": c["code"], "culprits": c["culprits"],
            "original": c["original"].rstrip("\n"),
            "expected": base["output"], "actual": r["output"],
            "error": r["error"] and {k: v for k, v in r["error"].items() if k not in ("near", "repair")}, "explain": explain_error(r["error"]),
        })
    return {"ok": True, "expected": base["output"], "source": src_n, "cases": cases}


def _shorten(text, keep=12):
    """끝없이 나온 출력은 앞부분만 남긴다."""
    lines = text.split("\n")
    return text if len(lines) <= keep else "\n".join(lines[:keep]) + "\n… (끝없이 이어져요)\n"


# 서로 뜻이 겹쳐서 보기에 같이 나오면 답이 둘이 되는 종류들
SIMILAR = [
    {"indent_out", "indent_logic", "indent_in", "infinite", "reset"},
    {"curly_quote", "quote_pair"},
    {"accum", "reset"},
    {"name_typo", "capital", "key_typo", "init_name"},
    {"boundary", "range_end", "index_over"},
    {"range_end", "range_step"},
    {"self", "self_param", "arg_missing"},
    {"accum", "indent_logic"},
    {"init_name", "arg_missing"},
    {"paren", "no_call"},
    {"compare_flip", "boundary", "and_or"},
    {"wrong_op", "division", "accum", "convert"},
    {"start_value", "accum", "reset", "range_end", "boundary"},
    {"index_one", "index_over", "range_end", "start_value"},
    {"return_early", "return_print", "indent_logic", "indent_in", "indent_out"},
    {"line_order", "name_typo", "reset", "global", "capital"},
]


def similar_kinds(kind):
    out = {kind}
    for group in SIMILAR:
        if kind in group:
            out |= group
    return out


def motives_for(kind, present=None, rng=None):
    """'왜 이 줄이 범인인가' 보기 3개 (정답 1 + 오답 2).

    present: 이 코드에서 실제로 생길 수 있는 실수 종류. 오답도 이 안에서 골라야 그럴듯하다.
    """
    rng = rng or random.Random()
    near = similar_kinds(kind)
    others = [k for k in (present or []) if k in KINDS and k not in near]
    if len(others) < 2:
        others = [k for k in KINDS if k not in near]
    picks = rng.sample(others, 2)
    if picks[1] in similar_kinds(picks[0]) and len(others) > 2:
        better = [k for k in others if k not in similar_kinds(picks[0])]
        if better:
            picks[1] = rng.choice(better)
    options = [{"kind": kind, "text": KINDS[kind]["motive"], "correct": True}]
    options += [{"kind": k, "text": KINDS[k]["motive"], "correct": False} for k in picks]
    rng.shuffle(options)
    return options


def check_fix(fixed_src, expected, inputs=None, files=None):
    r = run_code(fixed_src, inputs, files)
    solved = r["ok"] and _same_output(r["output"], expected)
    return {"solved": solved, "run": r, "explain": explain_error(r["error"])}


# ---------------------------------------------------------------------------
# 7. 수업 자료에서 찾은 코드 조각 점검
# ---------------------------------------------------------------------------

def _input_guesses(src):
    """input()에 넣어 볼 예시 입력들. 반복을 끝내는 값은 코드 속 비교 값에서 찾는다."""
    numbers = ["3", "5", "2", "4", "1", "10", "7", "8", "6", "9"]
    guesses = [numbers[:n] for n in range(1, len(numbers) + 1)]
    guesses += [["3 5"], ["3 5", "2 4"], ["도일남"], ["도일남", "20"]]
    stops = []
    for node in ast.walk(ast.parse(src)):
        if isinstance(node, ast.Compare):
            for part in [node.left] + node.comparators:
                if isinstance(part, ast.Constant) and isinstance(part.value, (str, int, float)):
                    if str(part.value) not in stops:
                        stops.append(str(part.value))
    for s in stops[:6]:
        guesses += [["3", "5", s], [s], ["3", "5", "2", s, s]]
    return guesses


def _echo_last(code, inputs, output):
    """코랩은 칸의 마지막 줄 값을 저절로 보여 준다. 그 줄을 print(...)로 바꾼 코드와 결과를 돌려준다."""
    try:
        last = ast.parse(code).body[-1]
    except (SyntaxError, IndexError):
        return None
    lines = code.split("\n")
    if not isinstance(last, ast.Expr) or isinstance(last.value, ast.Constant) or last.lineno != last.end_lineno or last.col_offset:
        return None
    text = lines[last.lineno - 1].encode()
    if text[last.end_col_offset:].lstrip().startswith(b";"):
        return None
    lines[last.lineno - 1] = (b"print(" + text[:last.end_col_offset] + b")" + text[last.end_col_offset:]).decode()
    r = run_code("\n".join(lines), inputs)
    if not r["ok"] or not r["output"].startswith(output) or r["output"][len(output):].strip() == "None":
        return None
    if not _same_output(run_code("\n".join(lines), inputs)["output"], r["output"]):
        return None       # 실행할 때마다 바뀌는 값은 정답으로 쓸 수 없다
    return "\n".join(lines), r["output"]


def try_snippet(src, earlier=None, echo=False):
    """코드 조각이 혼자 돌아가는지 보고, 안 되면 앞 조각을 붙이거나 예시 입력을 넣어 본다."""
    first_error = None
    versions = [src] + [e.rstrip("\n") + "\n\n" + src for e in (earlier or [])]
    for i, code in enumerate(versions):
        r = run_code(code)
        inputs = []
        if r["error"] and r["error"]["type"] == "InputShortage":
            for guess in _input_guesses(code):
                r2 = run_code(code, guess)
                if r2["ok"]:
                    r, inputs = r2, guess
                    break
        if r["ok"]:
            if not _same_output(run_code(code, inputs)["output"], r["output"]):
                return {"ok": False, "reason": "unstable", "code": src, "inputs": [], "error": None,
                        "explain": UNSTABLE}
            shown = echo and _echo_last(code, inputs, r["output"])
            if shown:
                code, r["output"] = shown
            return {"ok": True, "code": code, "inputs": inputs, "output": r["output"], "echo": bool(shown),
                    "merged": i > 0, "cases": len(build_cases(code, inputs)["cases"])}
        if first_error is None:
            first_error = r["error"]
        # 앞에서 만든 이름을 쓰는 경우에만 앞 조각을 붙여 본다
        if first_error["type"] not in ("NameError", "FileNotFoundError"):
            break
    return {"ok": False, "reason": "error", "code": src, "inputs": [], "error": first_error,
            "explain": explain_error(first_error, spell=True)}


# ---------------------------------------------------------------------------
# 8. CCTV: 한 줄씩 따라가며 변수의 값을 기록한다
# ---------------------------------------------------------------------------

TRACE_LIMIT = 400


def _show(value, depth=0):
    """변수의 값을 짧은 글로. 객체는 안에 든 값까지 보여 준다."""
    if isinstance(value, (int, float, complex, bool, str, bytes, type(None), range)):
        text = repr(value)
    elif isinstance(value, (list, tuple, set)) and depth < 3:
        inner = ", ".join(_show(v, depth + 1) for v in list(value)[:12]) + (", …" if len(value) > 12 else "")
        text = {"list": "[%s]", "tuple": "(%s)", "set": "{%s}"}.get(type(value).__name__, "[%s]") % inner
        if isinstance(value, tuple) and len(value) == 1:
            text = text[:-1] + ",)"
        if isinstance(value, set) and not value:
            text = "set()"
    elif isinstance(value, dict) and depth < 3:
        text = "{" + ", ".join(_show(k, depth + 1) + ": " + _show(v, depth + 1) for k, v in list(value.items())[:12]) \
            + (", …" if len(value) > 12 else "") + "}"
    elif isinstance(value, io.IOBase):
        how = {"r": "읽기용으로 ", "w": "쓰기용으로 ", "a": "이어 쓰기용으로 "}.get(str(getattr(value, "mode", ""))[:1], "")
        text = "닫힌 파일" if value.closed else how + "연 파일"
    elif hasattr(value, "__dict__") and depth < 2:
        inside = ", ".join(k + "=" + _show(v, depth + 1) for k, v in list(vars(value).items())[:6])
        text = type(value).__name__ + " 객체" + ("(" + inside + ")" if inside else "")
    else:
        text = "<" + type(value).__name__ + ">"
    return text if len(text) <= 120 else text[:117] + "…"


def _visible(scope):
    import types
    hide = (types.FunctionType, types.BuiltinFunctionType, types.ModuleType, type)
    return {k: _show(v) for k, v in list(scope.items())
            if not k.startswith("__") and k != "input" and not isinstance(v, hide)}


_SAFE = (ast.Expression, ast.Name, ast.Constant, ast.Compare, ast.BoolOp, ast.BinOp, ast.UnaryOp, ast.Subscript,
         ast.Attribute, ast.Load, ast.operator, ast.unaryop, ast.boolop, ast.cmpop, ast.List, ast.Tuple)


def _is_safe(node):
    """미리 계산해 봐도 아무것도 바뀌지 않는 식인지 (len, int, str, float 호출은 허용)."""
    for n in ast.walk(node):
        if isinstance(n, ast.Call):
            if not (isinstance(n.func, ast.Name) and n.func.id in ("len", "int", "str", "float", "sum", "max", "min", "round")):
                return False
        elif isinstance(n, ast.Pow) or not isinstance(n, _SAFE):
            return False
    return True


def _names_at(frame):
    """이 장면에서 보이는 이름들. 함수 안에서 아직 안 만든 이름은, 바깥에 같은 이름이 있어도 안 보인다."""
    own = set(frame.f_code.co_varnames) - set(frame.f_locals)
    return {**{k: v for k, v in frame.f_globals.items() if k not in own}, **frame.f_locals}


def _peek(node, frame):
    """(값을 넣은 식, 결과). 계산할 수 없으면 None."""
    if not _is_safe(node):
        return None
    env = _names_at(frame)
    try:
        value = eval(compile(ast.Expression(node), "<cctv>", "eval"), {"__builtins__": builtins.__dict__}, env)

        class Fill(ast.NodeTransformer):
            def visit_Call(self, n):
                return self._const(n)

            def visit_Subscript(self, n):
                return self._const(n)

            def visit_Attribute(self, n):
                return self._const(n)

            def visit_Name(self, n):
                return self._const(n)

            def _const(self, n):
                v = eval(compile(ast.Expression(n), "<cctv>", "eval"), {"__builtins__": builtins.__dict__}, env)
                return ast.copy_location(ast.Name(id=_show(v), ctx=ast.Load()), n)

        import copy
        filled = ast.unparse(Fill().visit(copy.deepcopy(node)))
        return filled, value
    except Exception:
        return None


def _bare(node):
    """왼쪽에 쓴 그대로: 튜플을 (a, b)가 아니라 a, b로."""
    text = ast.unparse(node)
    return text[1:-1] if isinstance(node, ast.Tuple) and node.elts else text


def _changes(call, frame):
    """리스트·딕셔너리·세트를 바꾸는 줄(a.append(3))이 무엇을 하는지. 모르는 것이면 None."""
    if not isinstance(call.func, ast.Attribute) or call.keywords or not isinstance(call.func.value, (ast.Name, ast.Attribute)):
        return None
    owner = _peek(call.func.value, frame)
    args = [_peek(a, frame) for a in call.args]
    if not owner or None in args:
        return None
    name, how, got = "`" + ast.unparse(call.func.value) + "`", call.func.attr, ["`" + _show(a[1]) + "`" for a in args]
    kind = type(owner[1])
    if kind is str and hasattr(str, how):
        return name + "에 든 글자로 새 값을 만들지만 어디에도 담지 않아요. 그래서 " + name + " 값은 그대로예요."
    say = {
        (list, "append", 1): "{n} 맨 뒤에 {0} 값을 붙여요.",
        (list, "insert", 2): "{n}의 {0}번 자리에 {1} 값을 끼워 넣어요.",
        (list, "remove", 1): "{n}에서 처음 나오는 {0} 값을 빼요.",
        (list, "pop", 0): "{n}의 맨 뒤 값을 빼요.",
        (list, "pop", 1): "{n}의 {0}번 자리 값을 빼요.",
        (list, "sort", 0): "{n} 안의 값을 작은 것부터 차례로 놓아요.",
        (list, "reverse", 0): "{n} 안의 순서를 거꾸로 뒤집어요.",
        (list, "extend", 1): "{n} 뒤에 {0} 안의 값을 하나씩 이어 붙여요.",
        (list, "clear", 0): "{n}의 값을 모두 비워요.",
        (dict, "pop", 1): "{n}에서 {0} 키와 그 값을 빼요.",
        (dict, "update", 1): "{n}에 {0} 내용을 더해 넣어요. 같은 키는 새 값으로 바뀌어요.",
        (dict, "clear", 0): "{n}의 값을 모두 비워요.",
        (set, "add", 1): "{n}에 {0} 값을 넣어요. 이미 있으면 그대로예요.",
        (set, "remove", 1): "{n}에서 {0} 값을 빼요.",
    }.get((kind, how, len(got)))
    return say and say.format(*got, n=name)


def _narrate(node, frame):
    """이 줄이 지금 하는 일을 한 문장으로. (탐정에게 브라운이 해 주는 설명)"""
    src = ast.unparse
    if isinstance(node, (ast.If, ast.While)):
        got = _peek(node.test, frame)
        if not got:
            return "조건이 맞는지 확인해요."
        filled, value = got
        shown = src(node.test)
        if isinstance(node.test, ast.Constant):
            shown, filled = "항상", "항상"
        step = "" if filled == shown else " → " + filled
        if isinstance(node, ast.While):
            end = "참이라서 반복 안으로 들어가요." if value else "거짓이라서 반복이 끝나요."
        else:
            rest = node.orelse
            is_elif = len(rest) == 1 and isinstance(rest[0], ast.If) and rest[0].col_offset == node.col_offset
            end = "참이라서 안쪽 줄을 실행해요." if value else "거짓이라서 다음 조건(elif)으로 넘어가요." if is_elif else \
                "거짓이라서 else 쪽을 실행해요." if rest else "거짓이라서 안쪽 줄은 건너뛰어요."
        return ("항상 " if shown == "항상" else "`" + shown + step + "` ") + end
    if isinstance(node, ast.For):
        return "`" + src(node.iter) + "`에서 다음 값을 꺼내 `" + _bare(node.target) + "`에 넣어요. 더 꺼낼 값이 없으면 반복이 끝나요."
    if isinstance(node, (ast.Assign, ast.AugAssign)):
        target = _bare(node.targets[0] if isinstance(node, ast.Assign) else node.target)
        value_node = node.value if isinstance(node, ast.Assign) else ast.fix_missing_locations(ast.BinOp(
            ast.parse(target, mode="eval").body, node.op, node.value))
        got = _peek(value_node, frame)
        if got:
            filled, value = got
            shown = src(value_node)
            chain = [shown] + ([filled] if filled != shown else [])
            if _show(value) != chain[-1]:
                chain.append(_show(value))
            if isinstance(value_node, ast.Name):
                return "`" + shown + "`에 든 값(`" + _show(value) + "`)을 `" + target + "`에도 넣어요."
            return "`" + target + "`에 `" + " → ".join(chain) + "` 값을 넣어요."
        if any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "input" for n in ast.walk(node.value)):
            return "입력을 받아서 `" + target + "`에 넣어요."
        if isinstance(node.value, ast.Call) and src(node.value.func) == "open":
            return "파일을 열어서 `" + target + "`에 넣어요. 앞으로 `" + target + "` 이름으로 이 파일을 다뤄요."
        return "오른쪽을 실행한 결과를 `" + target + "`에 넣어요."
    if isinstance(node, ast.FunctionDef):
        return "`" + node.name + "` 함수를 만들어 두기만 해요. 안쪽 줄은 부를 때 실행돼요."
    if isinstance(node, ast.ClassDef):
        return "`" + node.name + "` 설계도(클래스)를 만들어요."
    if isinstance(node, ast.Return):
        got = _peek(node.value, frame) if node.value else None
        return "함수를 끝내고 " + ("`" + _show(got[1]) + "` 값을" if got else "결과를") + " 부른 곳으로 돌려줘요."
    if isinstance(node, ast.Break):
        return "반복을 바로 끝내고 밖으로 나가요."
    if isinstance(node, ast.Continue):
        return "아래 줄은 건너뛰고 다음 반복으로 넘어가요."
    if isinstance(node, (ast.Global, ast.Nonlocal)):
        return "`" + ", ".join(node.names) + "` 이름은 함수 바깥 변수를 가리킨다고 알려요."
    if isinstance(node, ast.Pass):
        return "아무 일도 하지 않고 넘어가요."
    if isinstance(node, ast.Raise):
        return "일부러 에러를 내요."
    if isinstance(node, ast.With):
        return "`" + src(node.items[0].context_expr) + "` 준비를 하고 안쪽 줄을 실행해요. 안쪽이 끝나면 저절로 정리(파일이면 닫기)해요."
    if isinstance(node, ast.Delete):
        return "`" + ", ".join(src(t) for t in node.targets) + "` 지워요."
    if isinstance(node, ast.Expr) and isinstance(node.value, ast.Yield):
        return "값을 하나 내주고 잠깐 멈춰요. 다음 값을 달라고 하면 여기서부터 이어서 해요."
    if isinstance(node, ast.Try):
        return "에러가 나는지 지켜보면서 안쪽 줄을 실행해요."
    if isinstance(node, (ast.Import, ast.ImportFrom)):
        return "필요한 기능 묶음(모듈)을 불러와요."
    if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
        call = node.value
        if isinstance(call.func, ast.Name) and call.func.id == "print":
            return "화면에 결과를 내보내요."
        if isinstance(call.func, ast.Attribute) and call.func.attr == "write":
            return "`" + src(call.func.value) + "` 파일에 글을 써요. 화면에는 안 나와요."
        if isinstance(call.func, ast.Attribute) and call.func.attr == "close":
            name = call.func.value.id if isinstance(call.func.value, ast.Name) else ""
            opened = frame.f_locals.get(name, frame.f_globals.get(name))
            reading = str(getattr(opened, "mode", "")).startswith("r")
            return "`" + src(call.func.value) + "` 파일을 닫아요." + (" 다 읽었으면 닫아 두는 게 좋아요." if reading else " 쓴 내용이 이때 확실히 저장돼요.")
        return _changes(call, frame) or "`" + src(call.func) + "()` 함수를 불러서 실행해요."
    if isinstance(node, ast.Match):
        return "`" + src(node.subject) + "` 값과 맞는 case를 위에서부터 찾아요."
    if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant):
        return "설명만 적어 둔 글이라 아무 일도 하지 않아요." if isinstance(node.value.value, str) else "값만 적혀 있어서 아무 일도 하지 않아요."
    if isinstance(node, ast.Expr):
        got = _peek(node.value, frame)
        name = "`" + src(node.value) + "`"
        if got and callable(got[1]):
            return name + " 이름만 적혀 있어서 함수가 실행되지 않아요."
        if got:
            return name + " 값을 알아보기만 하고 아무 데도 쓰지 않아요."
    return "이 줄을 실행해요."


def _why_broke(node, frame, error):
    """에러가 난 줄: 거기 쓰인 이름에 지금 무엇이 들어 있는지, 없는 이름은 무엇인지."""
    if isinstance(node, ast.Raise):
        return "이 줄이 일부러 에러를 내요. 잡아 주는 except가 없어서 프로그램이 멈춰요."
    env, seen = _names_at(frame), []
    head = [n for n in ast.iter_child_nodes(node) if not isinstance(n, (ast.stmt, ast.ExceptHandler))]
    for part in head:
        for n in ast.walk(part):
            if not isinstance(n, ast.Name) or not isinstance(n.ctx, ast.Load) and not isinstance(node, ast.AugAssign):
                continue
            if n.id not in env and "'%s'" % n.id in error["message"] and error["type"] in ("NameError", "UnboundLocalError"):
                inside = n.id in frame.f_code.co_varnames and n.id in frame.f_globals
                return "이 줄을 하려는데 `%s`%s" % (n.id, " 값이 함수 안에는 아직 없어요. 바깥에 있는 것과는 다른 변수로 봐요."
                                              if inside else " 이름이 아직 없어요.")
            shown = _visible({n.id: env[n.id]}) if n.id in env else {}
            seen += [p for p in shown.items() if p not in seen]
    tell = ", ".join("`%s`에 `%s`" % p for p in seen[:4])
    return "이 줄을 하려는데 에러가 나요." + (" 지금 " + tell + " 값이 들어 있어요." if tell else "")


def _tell_result(steps, meta, output, error=None, cut=False):
    """뒷장면을 보고 나서야 알 수 있는 것을 설명에 채운다: 이번에 꺼낸 값, 화면에 나온 글, 불려 간 함수."""
    last = max((i for i, st in enumerate(steps[:len(meta)]) if error and st["line"] == error["line"]), default=None)
    if last is not None and last < len(meta) - 1 and meta[last][0] and any(isinstance(n, ast.Lambda) for n in ast.walk(meta[last][0])):
        last = None                                    # 에러는 나중에 lambda를 부를 때 났다
    for i, (node, frame) in enumerate(meta):
        step = steps[i]
        if i == last and node:
            step["say"] = _why_broke(node, frame, error)
            continue
        after = i + 1
        while after < len(meta) and meta[after][1] is not frame:
            after += 1                                 # 같은 함수 안에서 다음에 실행한 장면
        if isinstance(node, ast.ExceptHandler) and node.body[0].lineno > node.lineno and (after < len(meta) or error):
            caught = after < len(meta) and not isinstance(meta[after][0], ast.ExceptHandler)
            step["say"] = "에러를 잡았어요! 멈추지 않고 이 except의 안쪽 줄을 실행해요." if caught else \
                "이 except는 다른 종류의 에러를 잡는 줄이라, 지금 난 에러는 못 잡아요."
            continue
        later = steps[after] if after < len(meta) else steps[-1] if steps[-1].get("end") and not step["fn"] else None
        broke = bool(later and later.get("end") and later["line"])          # 이 줄에서 에러로 멈췄다
        if broke:
            continue
        called = i + 1 < len(meta) and meta[i + 1][1].f_back is frame and meta[i + 1][1] is not frame
        fn = steps[i + 1]["fn"] if called else ""
        if not called and not hasattr(node, "body") and after < len(meta) and isinstance(meta[after][0], ast.ExceptHandler) \
                and not isinstance(node, ast.Raise):
            step["say"] = "이 줄을 하다가 에러가 났어요. 바로 멈추지 않고 아래 except를 보러 가요."
            continue
        if after == len(meta) > i + 1 and step["fn"] and not hasattr(node, "body") and isinstance(meta[i + 1][0], ast.ExceptHandler) \
                and not isinstance(node, ast.Raise) and not (isinstance(node, ast.Return) and (not node.value or _peek(node.value, frame))):
            step["say"] = "이 줄을 하다가 에러가 났어요. 이 함수를 부른 곳에 있는 except를 보러 가요."
            continue
        if isinstance(node, ast.For):
            took = later and after < len(meta) and any(meta[after][0] is n for n in ast.walk(ast.Module(node.body, [])))
            if took and not called:
                got = [later["vars"].get(n.id) for n in ast.walk(node.target) if isinstance(n, ast.Name)]
                if got and None not in got:
                    step["say"] = "`%s`에서 `%s` 값을 꺼내 `%s`에 넣어요." % (ast.unparse(node.iter), ", ".join(got), _bare(node.target))
            elif not called and not (after < len(meta) and meta[after][0] is node) and not (cut and after == len(meta)):
                step["say"] = "`%s`에서 더 꺼낼 값이 없어서 반복이 끝나요." % ast.unparse(node.iter)
        elif called and isinstance(node, (ast.If, ast.While)):
            step["say"] = "조건을 알아보려고 `%s()` 함수 안으로 들어가요." % fn
        elif called and isinstance(node, (ast.Assign, ast.AugAssign, ast.Expr, ast.Return)):
            rest = "결과를 `" + _bare(node.targets[0] if isinstance(node, ast.Assign) else node.target) + "`에 넣어요." \
                if isinstance(node, (ast.Assign, ast.AugAssign)) else \
                "그 결과로 이 줄을 마저 해요." if isinstance(node, ast.Return) or ast.unparse(node).startswith("print(") else "여기로 돌아와요."
            step["say"] = ("새 객체를 만들러 " if fn == "__init__" else "") + "`%s()` 함수 안으로 들어가요. 끝나면 %s" % (fn, rest)
        elif isinstance(node, ast.Assign) and step["say"].startswith("오른쪽을") and later:
            target = node.targets[0]
            if isinstance(target, ast.Name) and target.id in later["vars"]:
                read = node.value.func.attr if isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Attribute) else ""
                ended = later["vars"][target.id] == "''"
                maker = node.value.func.id if isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name) else ""
                made = maker if maker and later["vars"][target.id].startswith(maker + " 객체") else ""
                step["say"] = {"readline": "더 읽을 줄이 없어서 빈 글자가 나와요. " if ended else "파일에서 다음 한 줄을 읽어요. ", "readlines": "파일의 남은 줄을 모두 읽어서 리스트로 만들어요. "}.get(read, "") + \
                    ("새 `%s` 객체를 만들어서 `%s`에 넣어요." % (made, target.id) if made else
                     "`%s`에 `%s` 값을 넣어요." % (target.id, later["vars"][target.id]))
        elif isinstance(node, ast.Assign) and step["say"].startswith("입력을") and later:
            target, value = node.targets[0], node.value
            got = later["vars"].get(target.id) if isinstance(target, ast.Name) else None
            func = value.func.id if isinstance(value, ast.Call) and isinstance(value.func, ast.Name) else ""
            if got and func == "input":
                step["say"] = "입력한 글자를 그대로 `%s`에 넣어요: `%s`. input은 숫자를 쳐도 글자로 받아요." % (target.id, got)
            elif got and func in ("int", "float") and isinstance(value.args[0], ast.Call) and ast.unparse(value.args[0].func) == "input":
                step["say"] = "입력한 글자를 `%s()`가 숫자로 바꿔서 `%s`에 `%s` 값을 넣어요." % (func, target.id, got)
            elif got:
                step["say"] = "입력을 받아서 `%s`에 `%s` 값을 넣어요." % (target.id, got)
            elif isinstance(target, ast.Tuple) and all(isinstance(t, ast.Name) and t.id in later["vars"] for t in target.elts):
                step["say"] = "입력을 나눠서 " + ", ".join("`%s`에 `%s`" % (t.id, later["vars"][t.id]) for t in target.elts) + " 값을 넣어요."
        elif isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Tuple) and later \
                and all(isinstance(t, ast.Name) and t.id in later["vars"] for t in node.targets[0].elts):
            step["say"] = "오른쪽을 먼저 다 계산한 다음 " + ", ".join(
                "`%s`에 `%s`" % (t.id, later["vars"][t.id]) for t in node.targets[0].elts) + " 값을 넣어요."
        elif isinstance(node, ast.With) and any(n is node and f is frame for n, f in meta[:i]):
            step["say"] = "안쪽 줄이 끝나서 정리해요. 파일이면 여기서 저절로 닫혀요."
        elif isinstance(node, ast.Expr) and isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Attribute) \
                and node.value.func.attr != "close" and later:
            owner = ast.unparse(node.value.func.value)
            if owner in later["vars"] and later["vars"][owner] != step["vars"].get(owner):
                step["say"] = (_changes(node.value, frame) and step["say"] + " 끝나면" or "`%s` 이 줄이 끝나면" % ast.unparse(node)) + \
                    " `%s`에는 `%s` 값이 들어 있어요." % (owner, later["vars"][owner])
        elif isinstance(node, ast.Expr) and step["say"].startswith("화면에"):
            upto = steps[i + 1]["out"] if i + 1 < len(steps) else step["out"]
            text = output[step["out"]:upto]
            if text == "\n":
                step["say"] = "화면에서 줄을 바꿔요."
            elif text.strip() and "\n" not in text.rstrip("\n") and len(text) <= 60:
                step["say"] = "화면에 이렇게 나와요: `" + text.rstrip("\n") + "`" + ("" if text.endswith("\n") else " (줄은 바꾸지 않아요)")


def trace_code(src, inputs=None, files=None):
    """실행 장면 목록. 각 장면은 '이 줄을 실행하기 직전'의 모습이다."""
    try:
        tree = ast.parse(src)
    except SyntaxError as e:
        err = _syntax_error_info(e, src)
        return {"ok": False, "steps": [], "error": err, "explain": explain_error(err), "output": ""}
    by_line = {}
    for node in ast.walk(tree):
        if isinstance(node, (ast.stmt, ast.ExceptHandler)):
            by_line.setdefault(node.lineno, node)
    for node in ast.walk(tree):      # 여러 줄에 걸친 한 문장은 첫 줄로 모은다
        if isinstance(node, ast.stmt) and not hasattr(node, "body"):
            for n in range(node.lineno + 1, node.end_lineno + 1):
                by_line.setdefault(n, node)
    steps, meta, state = [], [], {"full": False, "scope": None}

    def watch(frame, printed):
        if len(steps) >= TRACE_LIMIT:
            state["full"] = True
            return
        fn = frame.f_code.co_name
        if fn.startswith("<") and fn != "<module>":
            return            # 리스트 안 반복 같은 것은 한 장면으로 본다
        inside = fn != "<module>"
        if inside and not frame.f_code.co_flags & 1:
            return            # 클래스 본문을 훑는 장면은 초보자에게 보여 주지 않는다
        node = by_line.get(frame.f_lineno)
        if isinstance(node, ast.ExceptHandler):
            say = "에러가 났어요! 이 except가 잡을 수 있는 에러인지 봐요."
        else:
            say = _narrate(node, frame) if node else "이 줄을 실행해요."
        line = node.lineno if node else frame.f_lineno
        shown = _visible(frame.f_locals)
        mine = next((k for k in range(len(meta) - 1, -1, -1) if meta[k][1] is frame), None)
        if mine is not None and node and meta[mine][0] is node and not hasattr(node, "body") \
                and (any(isinstance(n, ast.comprehension) for n in ast.walk(node))
                     or steps[mine]["vars"] == shown and steps[mine]["out"] == printed):
            return            # 같은 문장이 아직 안 끝났다 (리스트 안 반복, 여러 줄에 걸친 문장)
        meta.append((node, frame))
        steps.append({"line": line, "fn": fn if inside else "", "vars": shown,
                      "outer": _visible(frame.f_globals) if inside else {}, "out": printed, "say": say})
        state["scope"] = frame.f_globals

    r = run_code(src, inputs, files, watch)
    out = r["output"]
    if r["ok"] or not state["full"]:
        steps.append({"line": r["error"]["line"] if r["error"] else None, "fn": "", "out": len(out), "outer": {},
                      "vars": _visible(state["scope"] or {}), "end": True,
                      "say": "여기서 에러가 나서 멈췄어요." if r["error"] else
                      "장면이 너무 많아서 중간은 건너뛰었어요. 이건 다 끝난 뒤의 모습이에요." if state["full"] else
                      "모든 줄을 실행했어요. 끝!"})
    _tell_result(steps, meta, out, None if state["full"] or r["error"] and r["error"]["type"] == "TooLong" else r["error"],
                 cut=state["full"])
    return {"ok": r["ok"], "steps": steps, "output": out, "error": r["error"],
            "explain": explain_error(r["error"]), "cut": state["full"] and not r["ok"]}


# ---------------------------------------------------------------------------
# 9. "이 줄이 없으면?" 질문 만들기
# ---------------------------------------------------------------------------

def _why_needed(node):
    if isinstance(node, ast.AugAssign):
        return "이 줄이 돌 때마다 `%s` 값을 바꿔 줘요." % ast.unparse(node.target)
    if isinstance(node, ast.Assign):
        target = node.targets[0]
        if any(ast.unparse(n) == ast.unparse(target) for n in ast.walk(node.value) if isinstance(n, type(target))):
            return "이 줄이 `%s`의 원래 값으로 새 값을 만들어 바꿔 넣어요. 없으면 원래 값 그대로 남아요." % ast.unparse(target)
        if isinstance(target, ast.Subscript):
            return "이 줄이 `%s` 자리의 값을 바꿔요." % ast.unparse(target)
        if isinstance(target, ast.Attribute):
            return "이 줄이 객체에 `%s` 값을 저장해요. 나중에 꺼내 쓰려면 저장해 둬야 해요." % ast.unparse(target)
        return "이 줄이 `%s` 값을 준비해 줘요. 뒤에 나오는 줄이 그 값을 써요." % ast.unparse(target)
    if isinstance(node, ast.Return):
        return "이 줄이 계산한 값을 함수 밖으로 돌려줘요. 없으면 함수의 결과는 None이에요."
    if isinstance(node, ast.Break):
        return "이 줄이 반복을 멈춰 줘요."
    if isinstance(node, ast.Global):
        return "이 줄이 함수 바깥 변수를 바꾸겠다고 알려 줘요."
    if isinstance(node, (ast.Import, ast.ImportFrom)):
        return "이 줄이 필요한 기능을 불러와요."
    if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
        name = ast.unparse(node.value.func)
        if name == "print":
            return "이 줄이 화면에 보여 주는 일을 해요."
        if name.endswith(".write"):
            return "이 줄이 파일에 글을 써요. 빼면 그 글이 파일에 없어서, 나중에 읽을 때도 안 나와요."
        return "이 줄이 `%s()` 함수를 불러서 할 일을 해요." % name
    return "이 줄이 맡은 일이 있어요."


def line_question(src, inputs=None, files=None, rng=None):
    """정상 코드에서 한 줄을 뺀 결과를 묻는 문제. 만들 수 없으면 {"ok": False}."""
    rng = rng or random.Random()
    base = run_code(src, inputs, files)
    if not base["ok"] or len(base["output"]) > 600:
        return {"ok": False}
    lines = _lines(src)
    outcomes = []      # (줄 번호, 노드, 결과 글)
    for parent in ast.walk(ast.parse(src)):
        for field in ("body", "orelse"):
            body = getattr(parent, field, None)
            if not isinstance(body, list):
                continue
            for node in body:
                if not isinstance(node, ast.stmt) or node.lineno != node.end_lineno or isinstance(node, ast.Pass):
                    continue
                if len(body) == 1 and not isinstance(parent, ast.Module):
                    continue      # 하나뿐인 줄을 빼면 들여쓰기 에러만 난다
                new = "".join(lines[:node.lineno - 1] + lines[node.lineno:])
                r = run_code(new, inputs, files)
                if r["ok"]:
                    text = {"kind": "out", "text": r["output"] or "(아무것도 안 나와요)"}
                elif r["error"]["type"] == "TooLong":
                    text = {"kind": "loop", "text": "반복이 끝나지 않아요"}
                elif r["error"]["type"] == "InputShortage":
                    continue
                else:
                    text = {"kind": "err", "text": r["error"]["type"] + " 에러가 나요: " + explain_error(r["error"])["title"]}
                outcomes.append((node.lineno, node, text))
    base_text = {"kind": "out", "text": base["output"]}
    same = {"kind": "same", "text": "아무것도 달라지지 않아요"}
    outcomes = [(a, b, same if c == base_text else c) for a, b, c in outcomes]
    asked = [o for o in outcomes if len(o[2]["text"]) < 300]
    # 빼면 그 글자만 사라지는 print보다, 다른 줄에 영향을 주는 줄이 더 배울 게 많다
    good = [o for o in asked if not (isinstance(o[1], ast.Expr) and isinstance(o[1].value, ast.Call)
                                     and ast.unparse(o[1].value.func) == "print")] or asked
    if not good:
        return {"ok": False}
    # NameError만 계속 나오면 재미도 배울 것도 없어서 다른 결과를 더 자주 고른다
    weight = [1 if "NameError" in o[2]["text"] else 2 if o[2] == same else 4 for o in good]
    line, node, answer = rng.choices(good, weight)[0]
    wrong = [same] if answer != same else []
    pool = []
    for o in asked:
        if o[2] != answer and o[2] != same and o[2] not in pool:
            pool.append(o[2])
    if answer["kind"] != "loop" and any(isinstance(n, (ast.While,)) for n in ast.walk(ast.parse(src))):
        pool.append({"kind": "loop", "text": "반복이 끝나지 않아요"})
    for text in ("SyntaxError 에러가 나요: 문법이 틀렸어요", "NameError 에러가 나요: 그런 이름은 없어요"):
        if len(pool) + len(wrong) < 2 and text != answer["text"]:
            pool.append({"kind": "err", "text": text})
    wrong += rng.sample(pool, 2 - len(wrong))
    options = [dict(answer, correct=True)] + [dict(w, correct=False) for w in wrong]
    rng.shuffle(options)
    return {"ok": True, "line": line, "text": lines[line - 1].strip(), "options": options,
            "why": _why_needed(node) if answer != same else
            "화면에 나오는 결과는 같아요. 그래도 close()는 쓴 글을 확실히 저장하고 파일을 놓아 주는 줄이라, 꼭 써 두는 게 좋아요."
            if lines[line - 1].strip().endswith(".close()") else
            "이번에는 이 줄이 없어도 화면에 나오는 결과가 같아요. 실행되지 않았거나, 결과에 영향을 주지 않는 줄이에요."}


# ---------------------------------------------------------------------------
# 10. "값 따라가 보기" 질문 만들기: 고친 코드에서 조건이나 변수의 값이 어떻게 흐르는지
# ---------------------------------------------------------------------------

FLOW_LIMIT = 2000


def _flow_text(values):
    """0 → 1 → 2. 너무 길면 가운데를 줄인다."""
    if len(values) > 8:
        values = values[:5] + ["…"] + values[-2:]
    return " → ".join(values)


def _near_values(values, raw):
    """마지막 값 대신 고를 법한 틀린 값: 바로 앞의 값, 한 번 더 간 값, 하나 차이 나는 값."""
    out = [values[-2]] if len(values) > 1 else []
    if type(raw[-1]) in (int, float):
        step = raw[-1] - raw[-2] if len(raw) > 1 and type(raw[-2]) in (int, float) else 0
        out += [_show(round(raw[-1] + d, 6)) for d in (step, 1, -1)]
    elif type(raw[-1]) is bool:
        out.append(_show(not raw[-1]))
    return out + values[-3::-1]


def flow_question(src, inputs=None, files=None, line=None):
    """정상 코드의 한 줄을 골라 값의 흐름을 묻는다. line은 방금 고친 줄. 만들 수 없으면 {"ok": False}."""
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return {"ok": False}
    by_line, first_in_loop = {}, {}
    for node in ast.walk(tree):
        if isinstance(node, ast.stmt):
            by_line.setdefault(node.lineno, node)
        if isinstance(node, ast.For) and isinstance(node.target, ast.Name) and node.body[0].lineno > node.lineno:
            first_in_loop[node.body[0].lineno] = node
    seen = {}         # (줄 번호, 무엇) → [(어느 함수·객체의 값인지, 글, 값)]
    before = {}       # (줄 번호, 무엇) → 처음 실행하기 직전의 값
    waiting = []      # 아직 실행이 안 끝난 대입: (줄 번호, 왼쪽, frame)
    count, came_from, turn, loops = [0], [None], {}, {n.lineno for n in first_in_loop.values()}

    def note(key, owner, text, value):
        seen.setdefault(key, []).append((owner, text, value))

    def settle(frame):
        """실행이 끝난 대입의 새 값을 적는다. 오른쪽에서 부른 함수 안이면 아직 끝난 게 아니다."""
        inside, f = set(), frame and frame.f_back
        while f:
            inside.add(f)
            f = f.f_back
        for item in list(waiting):
            lineno, target, where = item
            if where in inside:
                continue
            waiting.remove(item)
            got = _peek(target, where)
            if got:
                own = isinstance(target, ast.Name) and target.id in where.f_code.co_varnames
                owner = _peek(target.value, where)[1] if isinstance(target, ast.Attribute) else where if own else "바깥"
                note((lineno, ast.unparse(target)), owner, _show(got[1]), got[1])

    def watch(frame, _printed):
        count[0] += 1
        name = frame.f_code.co_name
        if count[0] > FLOW_LIMIT or name.startswith("<") and name != "<module>" or name != "<module>" and not frame.f_code.co_flags & 1:
            return
        settle(frame)
        for at in loops:      # for가 같은 자리에서 다시 시작하면(이중 반복) 다른 반복으로 센다
            if frame.f_lineno < at:
                turn[at, frame] = turn.get((at, frame), 0) + 1
        loop = first_in_loop.get(frame.f_lineno)
        prev, came_from[0] = came_from[0], (frame, frame.f_lineno)
        if loop and prev == (frame, loop.lineno):      # 안쪽 첫 줄도 반복문이면 여러 번 지나가므로, 막 들어온 때만 센다
            got = _peek(ast.Name(id=loop.target.id, ctx=ast.Load(), lineno=1, col_offset=0), frame)
            if got:
                note((loop.lineno, loop.target.id), (frame, turn.get((loop.lineno, frame), 0)), _show(got[1]), got[1])
        node = by_line.get(frame.f_lineno)
        if isinstance(node, (ast.While, ast.If)):
            got = _peek(node.test, frame)
            if got:
                parts = {ast.unparse(n): n for n in ast.walk(node.test) if isinstance(n, (ast.Name, ast.Attribute))}
                now = {k: _peek(n, frame) for k, n in parts.items()}
                note((node.lineno, "?"), frame, got[0], (bool(got[1]), {k: v[1] for k, v in now.items() if v}))
        elif isinstance(node, (ast.Assign, ast.AugAssign)) and node.lineno == node.end_lineno:
            target = node.targets[0] if isinstance(node, ast.Assign) else node.target
            if not isinstance(target, (ast.Name, ast.Attribute)) or isinstance(node.value, ast.Constant) and isinstance(node, ast.Assign) \
                    or any(isinstance(n, ast.comprehension) or isinstance(n, ast.Name) and n.id in ("input", "open") for n in ast.walk(node.value)):
                return
            target = ast.parse(ast.unparse(target), mode="eval").body
            key = (node.lineno, ast.unparse(target))
            if key not in before:
                got = _peek(target, frame)
                before[key] = (_show(got[1]), got[1]) if got else None
            waiting.append((node.lineno, target, frame))

    r = run_code(src, inputs, files, watch)
    if not r["ok"] or count[0] > FLOW_LIMIT:
        return {"ok": False}
    settle(None)
    lines = _lines(src)
    fixed = lines[line - 1] if line and 0 < line <= len(lines) else ""
    found = []        # (점수, 질문)

    def offer(lineno, weight, ask, answer, wrong, flow, names):
        wrong = [w for w in dict.fromkeys(wrong) if w != answer][:2]
        if not wrong or any("객체" in t or "파일" in t or t.startswith("<") or len(t) > 60 for t in [answer] + wrong):
            return
        near = 100 if lineno == line else 30 if any(re.search(r"(?<!\w)%s(?!\w)" % re.escape(n), fixed) for n in names) else 0
        found.append((near + weight - abs(lineno - (line or 1)) / 10,
                      {"line": lineno, "text": lines[lineno - 1].strip(), "ask": ask, "answer": answer, "wrong": wrong, "flow": flow}))

    for (lineno, what), rows in seen.items():
        node = by_line[lineno]
        first = [x for x in rows if (x[0] == rows[0][0] if isinstance(node, ast.For) else x[0] is rows[0][0])]
        many = len(first) < len(rows)      # 객체, 함수 호출, 반복이 여럿이면 처음 것만 묻는다
        if isinstance(node, ast.While):
            end = next((i for i, x in enumerate(first) if not x[2][0]), None)
            if not end:
                continue
            turns = first[:end + 1]
            for name in turns[0][2][1]:
                raw = [t[2][1].get(name) for t in turns]
                texts = [_show(v) for v in raw]
                if len(set(texts)) > 1:
                    offer(lineno, 45, "`%s` 조건이 %s거짓이 되어 반복이 끝날 때, `%s` 값은 무엇일까요?" % (ast.unparse(node.test), "처음 " if many else "", name),
                          texts[-1], _near_values(texts, raw),
                          "`%s`: %s. `%s` 조건은 거짓이라서 여기서 반복이 끝나요." % (name, _flow_text(texts), turns[-1][1]), [name])
        elif isinstance(node, ast.If):
            filled, (value, names) = rows[0][1], rows[0][2]
            if names:
                offer(lineno, 15, "이 조건을 처음 확인할 때 참일까요, 거짓일까요?", "참" if value else "거짓", ["거짓" if value else "참"],
                      "값을 넣어 보면 `%s`이고, %s이에요." % (filled, "참" if value else "거짓"), list(names))
        elif isinstance(node, ast.For):
            texts = [x[1] for x in first]
            raw = [x[2] for x in first] if ast.unparse(node.iter).startswith("range(") else texts
            if len(texts) > 1:
                offer(lineno, 30, "이 반복%s `%s`에 마지막으로 들어가는 값은 무엇일까요?" % ("이 처음 돌 때" if many else "에서", what), texts[-1], _near_values(texts, raw),
                      "`%s`: %s. 모두 %d번 돌아요." % (what, _flow_text(texts), len(texts)), [what])
        else:
            rows = rows[:1] if many else rows
            start = before.get((lineno, what))
            texts = ([start[0]] if start else []) + [x[1] for x in rows]
            raw = ([start[1]] if start else []) + [x[2] for x in rows]
            if type(raw[-1]) is float and len(texts[-1]) > 8:
                continue          # 22.49134948096886 같은 값은 눈으로 계산할 수 없다
            others = [_show(v) for k, v in getattr(rows[0][0], "__dict__", {}).items() if not what.endswith("." + k)]
            when = "처음 " if many else "마지막으로 " if len(rows) > 1 else ""
            offer(lineno, 40 if "." in what else 35 if len(rows) > 1 else 10,
                  "이 줄을 %s실행한 뒤 `%s`에 든 값은 무엇일까요?" % (when, what), texts[-1], _near_values(texts, raw) + others,
                  "`%s`: %s" % (what, _flow_text(texts if start else ["(아직 없음)"] + texts)), [what])
    if not found:
        return {"ok": False}
    q = max(found, key=lambda x: x[0])[1]
    options = [{"text": t, "correct": t == q["answer"]} for t in [q["answer"]] + q.pop("wrong")]
    random.Random(src + str(line)).shuffle(options)
    return {"ok": True, "options": options, **q}


# ---------------------------------------------------------------------------
# 11. 브라우저(JavaScript)와 주고받는 입구
# ---------------------------------------------------------------------------

def api(request_json):
    req = json.loads(request_json)
    action = req.get("action")
    if action == "build":
        res = build_cases(req["code"], req.get("inputs"), req.get("files"))
    elif action == "run":
        r = run_code(req["code"], req.get("inputs"), req.get("files"), live=True)
        r["explain"] = explain_error(r["error"], spell=True)
        res = r
    elif action == "check":
        res = check_fix(req["code"], req["expected"], req.get("inputs"), req.get("files"))
    elif action == "try":
        res = try_snippet(req["code"], req.get("earlier"), bool(req.get("echo")))
    elif action == "motives":
        res = motives_for(req["kind"], req.get("present"))
    elif action == "trace":
        res = trace_code(req["code"], req.get("inputs"), req.get("files"))
    elif action == "without":
        res = line_question(req["code"], req.get("inputs"), req.get("files"))
    elif action == "flow":
        res = flow_question(req["code"], req.get("inputs"), req.get("files"), req.get("line"))
    elif action == "kinds":
        res = KINDS
    elif action == "errors":
        res = [{"type": t, "needle": n, "title": ti, "body": b} for t, n, ti, b in ERROR_GUIDE]
    else:
        res = {"error": "unknown action"}
    return json.dumps(res, ensure_ascii=False)
