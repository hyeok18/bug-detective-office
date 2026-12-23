# 탐정 도일남의 버그 사무소

고장 난 파이썬 코드를 **사건**으로 받아, 범인 줄을 찾아내고 직접 고치는 초보자용 디버깅 추리 웹사이트입니다.
코드 브릿지 튜터링(2026년 2학기, 프로그래밍 언어) 최종 프로젝트로 만들었습니다.

- 탐정은 사용자, **탐정 도일남**입니다. 조수는 고무오리 **브라운**입니다.
- 설치, 가입, 서버, 유료 API가 없습니다. 파이썬은 브라우저 안에서 [Pyodide](https://pyodide.org)로 실행됩니다.
- 기록(수사 일지, 에러 사전, 내가 만든 사건 파일)은 그 브라우저에만 저장됩니다.

## 사건 하나의 흐름

1. **접수**: 의뢰서와 고장 난 코드, 의뢰인이 원한 결과를 받습니다.
2. **현장 조사**: 실행하면 에러 원문(목격자 진술)과 브라운의 한국어 통역이 나옵니다. 결과만 틀린 사건은 원한 결과와 실제 결과를 나란히 보여 주고 처음 달라진 줄을 표시합니다.
3. **지목**: 범인이라고 생각하는 줄을 누릅니다.
4. **동기**: 왜 그 줄이 범인인지 보기 3개 중에서 고릅니다.
5. **체포**: 편집기에서 직접 고쳐 실행합니다. 원한 결과와 같으면 해결입니다.

막히면 단서 1 → 단서 2 → 정답 순서로 브라운이 도와줍니다. 정답을 봐도 벌점은 없고, 같은 종류의 사건이 나중에 다시 나옵니다.

## 내 코드로 사건 만들기 (튜터 없이 혼자 공부할 때)

교수님 PPT나 수업 실습에서 받은 **제대로 돌아가는 코드**를 붙여 넣으면,

1. 원래 코드를 먼저 실행해 정답 출력을 저장하고
2. 코드에 들어 있는 문법(if, for, range, 리스트, 클래스 등)을 찾아
3. 그 문법에 맞는 실수만 골라 심고
4. 실수를 심어도 결과가 같으면 버립니다.

코드에 있는 문법만 쓰므로 아직 안 배운 내용은 나오지 않습니다. 교수님이 바뀌어도, 진도표가 없어도 그대로 쓸 수 있습니다.
PPT에서 복사할 때 생기는 둥근 따옴표, 특수 공백, 한글 자판 기호는 붙여 넣는 순간 알려 주고 자동으로 고칠 수 있습니다.
만든 사건 파일은 링크 하나로 친구에게 보낼 수 있습니다(코드가 링크 안에 담겨 있어 서버가 필요 없습니다).

## 심는 실수 12종

| 사건 | 예 | 나오는 에러 |
| --- | --- | --- |
| 콜론 실종 | `if x > 0` | SyntaxError |
| 가짜 따옴표 / 짝 잃은 따옴표 | `print(‘hi’)` | SyntaxError |
| 들여쓰기 탈출 / 반복 밖으로 나간 줄 | 블록 줄을 바깥으로 | IndentationError / 결과만 틀림 |
| 괄호 바꿔치기 | 리스트를 튜플로 | TypeError |
| 등호 한 개 | `if a = 3:` | SyntaxError |
| 형 변환 누락 | `"합계: " + total` | TypeError |
| 이름 오타 | `totl` | NameError |
| 경계선 | `>=` 를 `>` 로 | 결과만 틀림 |
| range 끝값 | `range(1, 9)` | 결과만 틀림 |
| readline 혼동 | `readline` ↔ `readlines` | 에러 또는 결과 틀림 |
| global 실종 | `global count` 삭제 | UnboundLocalError |
| self 실종 | `self.name = name` → `name = name` | AttributeError |

## 파일 구조

```
index.html, style.css, app.js   화면
worker.js                       파이썬 엔진을 돌리는 Web Worker (무한 반복이 화면을 멈추지 않게)
engine/detective.py             사건 엔진: 실행, 실수 심기, 채점, 에러 한국어 풀이
data/programs.py                기본 사건집의 정상 코드 (개념별 14개)
data/programs.json              위 파일에서 만든 JSON (사이트가 읽는 파일)
assets/brown.png, brown-small.png  브라운 3D 그림 (tools/brown-render.html 로 다시 렌더링)
vendor/pyodide/                 Pyodide 314.0.8 (MPL-2.0)
```

기본 사건집을 바꾸려면 `data/programs.py`를 고친 뒤 아래 명령으로 JSON을 다시 만듭니다.

```
python3 -c "import sys,json;sys.path.insert(0,'data');from programs import PROGRAMS;json.dump(PROGRAMS,open('data/programs.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)"
```

## 내 컴퓨터에서 실행

브라우저 보안 때문에 파일을 더블클릭해서는 열리지 않고, 간단한 서버가 필요합니다.

```
python3 -m http.server 8000
```

그다음 브라우저에서 `http://localhost:8000` 을 엽니다. 최신 크롬, 엣지, 사파리, 파이어폭스에서 동작합니다.

## 인터넷에 올리기 (GitHub Pages, 무료)

저장소의 Settings → Pages → Branch를 `main`, 폴더를 `/ (root)`로 두고 저장하면 `https://<아이디>.github.io/<저장소 이름>/` 주소가 생깁니다.

## 라이선스

- `vendor/pyodide/`는 Pyodide 프로젝트의 파일이며 MPL-2.0 라이선스를 따릅니다.
- 탐정 도일남과 브라운은 오마주한 이름이며, 그림과 대사, 사건 이야기는 이 프로젝트에서 새로 만들었습니다.

- 오리 녹음(assets/sounds/quack-R4~R6.mp3): BigSoundBank "Ducks" (https://bigsoundbank.com/ducks-s0276.html), CC0 1.0. 잘라서 음량만 맞춤.
