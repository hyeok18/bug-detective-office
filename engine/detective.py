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
import io
import json
import keyword
import os
import random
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


def run_code(src, inputs=None, files=None):
    """코드를 실행하고 출력과 에러 정보를 돌려준다."""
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
        return tracer

    # 같은 코드는 언제 돌려도 같은 결과가 나와야 사건을 채점할 수 있다.
    random.seed(7)
    old_sleep, time.sleep = time.sleep, lambda _sec: None
    old_cwd = os.getcwd()
    workdir = tempfile.mkdtemp(prefix="case_")
    namespace = {"__name__": "__main__", "input": fake_input}
    try:
        os.chdir(workdir)
        for name, content in files.items():
            with open(name, "w", encoding="utf-8") as f:
                f.write(content)
        sys.settrace(tracer)
        try:
            with contextlib.redirect_stdout(out):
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
    except BaseException as e:  # 사건 코드에서 난 에러
        result["ok"] = False
        result["error"] = _runtime_error_info(e)
    finally:
        time.sleep = old_sleep
        os.chdir(old_cwd)
    result["output"] = out.getvalue()[:OUTPUT_LIMIT]
    return result


def _syntax_error_info(e, src):
    line = e.lineno
    msg = e.msg
    return {
        "type": type(e).__name__,
        "message": msg,
        "line": line,
        "text": "File \"%s\", line %s\n%s: %s" % (CASE_FILENAME, line, type(e).__name__, msg),
    }


def _runtime_error_info(e):
    line = None
    tb = e.__traceback__
    while tb is not None:
        if tb.tb_frame.f_code.co_filename == CASE_FILENAME:
            line = tb.tb_lineno
        tb = tb.tb_next
    msg = str(e)
    return {
        "type": type(e).__name__,
        "message": msg,
        "line": line,
        "text": "File \"%s\", line %s\n%s: %s" % (CASE_FILENAME, line, type(e).__name__, msg),
    }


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


MUTATORS = [mut_colon, mut_quote, mut_indent, mut_bracket, mut_eq_assign, mut_convert,
            mut_name_typo, mut_boundary, mut_range, mut_readline, mut_global, mut_self]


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
        "clue2": "어떤 줄이 반복(또는 조건) 안에서 실행돼야 하는데 한 번만 실행되고 있지 않나요?",
        "motive": "블록 안에서 실행돼야 할 줄의 들여쓰기가 빠져서 블록 밖에서 실행돼서",
        "lesson": "들여쓰기는 모양이 아니라 의미예요. 들여쓴 줄만 반복이나 조건 안에서 실행돼요.",
    },
    "bracket": {
        "name": "괄호 바꿔치기 사건", "concept": "리스트·튜플",
        "clue1": "에러 메시지의 'tuple'이라는 단어에 주목해요.",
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
        "clue1": "에러는 없는데 결과가 달라요. 경계에 걸친 값(딱 90점, 딱 0 같은 값)이 어떻게 처리되는지 봐요.",
        "clue2": "< 와 <= 처럼 '같을 때'를 포함하는지가 다른 기호를 확인해 봐요.",
        "motive": "비교 기호가 '같을 때'를 포함하는지(< 와 <=, > 와 >=)가 바뀌어서 경계 값이 잘못 처리돼서",
        "lesson": "x < 10 은 10을 포함하지 않고, x <= 10 은 10을 포함해요. '미만, 이하, 초과, 이상'을 기호로 정확히 옮겨야 해요.",
    },
    "range_end": {
        "name": "range 끝값 사건", "concept": "반복문",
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
        "clue2": "__init__ 안에서 값을 객체에 저장할 때 앞에 붙여야 하는 것이 있어요.",
        "motive": "객체에 저장해야 할 값에 self. 를 빠뜨려서 함수 안의 지역 변수가 돼 버려서",
        "lesson": "클래스 안에서 객체에 값을 저장하려면 self.이름 = 값 처럼 self.를 붙여야 해요.",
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
    ("TypeError", "can only concatenate str", "문자열과 숫자를 + 로 이었어요",
     "문자열과 숫자는 바로 이을 수 없어요. str(숫자)로 바꾸거나 print에서 쉼표로 나눠 쓰세요."),
    ("TypeError", "unsupported operand", "이 자료형끼리는 계산할 수 없어요",
     "숫자처럼 보여도 문자열일 수 있어요. input()으로 받은 값은 int()나 float()로 바꿔야 해요."),
    ("TypeError", "does not support item assignment", "바꿀 수 없는 자료를 바꾸려 했어요",
     "튜플과 문자열은 만든 뒤 값을 바꿀 수 없어요. 바꾸려면 리스트 [ ]를 쓰세요."),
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
    ("ValueError", "", "값이 알맞지 않아요",
     "자료형은 맞는데 값이 함수가 받을 수 없는 값이에요."),
    ("IndexError", "out of range", "없는 번호를 꺼냈어요",
     "리스트 번호(인덱스)는 0부터 시작하고 마지막 번호는 길이-1이에요."),
    ("KeyError", "", "딕셔너리에 없는 키예요",
     "키의 철자와 대소문자를 확인하세요. 없을 수도 있다면 get()을 쓰세요."),
    ("ZeroDivisionError", "", "0으로 나눴어요",
     "나누는 수가 0이 될 수 있는지 확인하세요."),
    ("AttributeError", "has no attribute", "그 객체에는 그런 속성이 없어요",
     "이름의 오타, 또는 __init__에서 self.를 붙여 저장하지 않은 것일 수 있어요."),
    ("UnboundLocalError", "", "함수 안 변수로 착각했어요",
     "함수 안에서 바깥 변수를 바꾸려면 global 선언이 필요해요."),
    ("FileNotFoundError", "", "파일을 찾을 수 없어요",
     "파일 이름과 위치를 확인하세요. 읽기 모드('r')는 이미 있는 파일만 열 수 있어요."),
    ("ModuleNotFoundError", "", "모듈을 찾을 수 없어요",
     "모듈 이름의 오타를 확인하세요."),
    ("RecursionError", "", "함수가 자기 자신을 끝없이 불렀어요",
     "재귀 함수에 멈추는 조건이 있는지 확인하세요."),
    ("TooLong", "", "실행이 끝나지 않아요",
     "while 반복의 조건이 계속 참인지, 반복 안에서 조건이 바뀌는지 확인하세요."),
    ("InputShortage", "", "예시 입력이 모자라요",
     "input()이 부르는 횟수만큼 예시 입력을 적어 주세요."),
]


def explain_error(err):
    if not err:
        return None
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


def build_cases(src, inputs=None, files=None):
    """정상 코드에서 사건 목록을 만든다."""
    try:
        ast.parse(src)
    except SyntaxError as e:
        err = _syntax_error_info(e, src)
        return {"ok": False, "reason": "syntax", "error": err,
                "explain": explain_error(err), "cases": []}
    base = run_code(src, inputs, files)
    if not base["ok"]:
        return {"ok": False, "reason": "runtime", "error": base["error"],
                "explain": explain_error(base["error"]), "cases": []}
    src_n, cands = find_candidates(src)
    cases = []
    seen = set()
    for c in cands:
        if c["code"] in seen or c["code"] == src_n:
            continue
        seen.add(c["code"])
        r = run_code(c["code"], inputs, files)
        if r["ok"] and r["output"] == base["output"]:
            continue      # 결과가 같으면 사건이 아니다
        if not r["ok"] and r["error"]["type"] in ("TooLong", "InputShortage"):
            # 무한 반복이나 입력 부족도 사건이 될 수 있지만 초보자에게 너무 어렵다
            continue
        level = 1 if not r["ok"] else 2
        info = KINDS[c["kind"]]
        cases.append({
            "kind": c["kind"], "name": info["name"], "concept": info["concept"],
            "level": level, "code": c["code"], "culprits": c["culprits"],
            "original": c["original"].rstrip("\n"),
            "expected": base["output"], "actual": r["output"],
            "error": r["error"], "explain": explain_error(r["error"]),
        })
    return {"ok": True, "expected": base["output"], "source": src_n, "cases": cases}


def motives_for(kind, rng=None):
    """'왜 이 줄이 범인인가' 보기 3개 (정답 1 + 오답 2)."""
    rng = rng or random.Random()
    others = [k for k in KINDS if k != kind and KINDS[k]["motive"] != KINDS[kind]["motive"]]
    picks = rng.sample(others, 2)
    options = [{"kind": kind, "text": KINDS[kind]["motive"], "correct": True}]
    options += [{"kind": k, "text": KINDS[k]["motive"], "correct": False} for k in picks]
    rng.shuffle(options)
    return options


def check_fix(fixed_src, expected, inputs=None, files=None):
    r = run_code(fixed_src, inputs, files)
    solved = r["ok"] and r["output"] == expected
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


def try_snippet(src, earlier=None):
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
            if run_code(code, inputs)["output"] != r["output"]:
                return {"ok": False, "reason": "unstable", "code": src, "inputs": [], "error": None,
                        "explain": {"title": "실행할 때마다 결과가 달라요",
                                    "body": "시간처럼 매번 바뀌는 값을 써서 사건으로 만들 수 없어요."}}
            return {"ok": True, "code": code, "inputs": inputs, "output": r["output"],
                    "merged": i > 0, "cases": len(build_cases(code, inputs)["cases"])}
        if first_error is None:
            first_error = r["error"]
        # 앞에서 만든 이름을 쓰는 경우에만 앞 조각을 붙여 본다
        if first_error["type"] not in ("NameError", "FileNotFoundError"):
            break
    return {"ok": False, "reason": "error", "code": src, "inputs": [], "error": first_error,
            "explain": explain_error(first_error)}


# ---------------------------------------------------------------------------
# 8. 브라우저(JavaScript)와 주고받는 입구
# ---------------------------------------------------------------------------

def api(request_json):
    req = json.loads(request_json)
    action = req.get("action")
    if action == "build":
        res = build_cases(req["code"], req.get("inputs"), req.get("files"))
    elif action == "run":
        r = run_code(req["code"], req.get("inputs"), req.get("files"))
        r["explain"] = explain_error(r["error"])
        res = r
    elif action == "check":
        res = check_fix(req["code"], req["expected"], req.get("inputs"), req.get("files"))
    elif action == "try":
        res = try_snippet(req["code"], req.get("earlier"))
    elif action == "motives":
        res = motives_for(req["kind"])
    elif action == "kinds":
        res = KINDS
    elif action == "errors":
        res = [{"type": t, "needle": n, "title": ti, "body": b} for t, n, ti, b in ERROR_GUIDE]
    else:
        res = {"error": "unknown action"}
    return json.dumps(res, ensure_ascii=False)
