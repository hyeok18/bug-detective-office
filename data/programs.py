"""기본 사건집의 정상 코드 (개념별).

교수님 자료를 옮기지 않고 새로 쓴 예제다. 개념 이름은 주차가 아니라 일반적인
파이썬 입문 순서를 따른다. 이 파일을 고치면 build_data.py로 programs.json을 다시 만든다.
"""

PROGRAMS = [
    {
        "id": "cafe",
        "concept": "변수·자료형",
        "title": "카페 주문 계산기",
        "client": "카페 사장님",
        "story": "주문 금액을 계산하는 프로그램이 오늘 아침부터 이상하대요. 손님 줄이 길어지고 있어요!",
        "inputs": ["2", "3"],
        "code": '''price_americano = 4500
price_latte = 5000
americano = int(input("아메리카노 몇 잔? "))
latte = int(input("라떼 몇 잔? "))
total = price_americano * americano + price_latte * latte
print("합계: " + str(total) + "원")
if total >= 20000:
    print("쿠폰 도장 2개")
else:
    print("쿠폰 도장 1개")
''',
    },
    {
        "id": "grade",
        "concept": "조건문",
        "title": "성적 등급 판정기",
        "client": "학과 조교님",
        "story": "등급을 매기는 프로그램이 몇몇 학생에게 엉뚱한 등급을 줬대요. 항의 메일이 쏟아지고 있어요.",
        "inputs": [],
        "code": '''scores = [95, 90, 85, 80, 72, 60]
for score in scores:
    if score >= 90:
        grade = "A"
    elif score >= 80:
        grade = "B"
    elif score >= 70:
        grade = "C"
    else:
        grade = "F"
    print(score, grade)
''',
    },
    {
        "id": "ticket",
        "concept": "조건문",
        "title": "놀이공원 요금표",
        "client": "놀이공원 매표소",
        "story": "나이에 따라 요금을 알려 주는 프로그램이 고장 났어요. 매표소 앞이 시끌벅적해요.",
        "inputs": ["13"],
        "code": '''age = int(input("나이: "))
if age < 8:
    fee = 0
elif age <= 13:
    fee = 15000
elif age == 65:
    fee = 0
else:
    fee = 30000
print("요금:", fee)
''',
    },
    {
        "id": "gugudan",
        "concept": "반복문 (for, range)",
        "title": "구구단 출력기",
        "client": "초등학교 선생님",
        "story": "아이들에게 나눠 줄 구구단 표가 이상하게 나왔대요. 인쇄 직전이에요!",
        "inputs": [],
        "code": '''dan = 7
for i in range(1, 10):
    result = dan * i
    print(dan, "x", i, "=", result)
print("끝!")
''',
    },
    {
        "id": "sum_even",
        "concept": "반복문 (for, range)",
        "title": "짝수 합계기",
        "client": "수학 동아리",
        "story": "1부터 20까지 짝수의 합을 구하는 프로그램이 틀린 답을 낸대요. 동아리 대회가 내일이에요.",
        "inputs": [],
        "code": '''total = 0
count = 0
for n in range(2, 21, 2):
    total = total + n
    count = count + 1
print("짝수 개수:", count)
print("짝수 합:", total)
''',
    },
    {
        "id": "updown",
        "concept": "반복문 (while)",
        "title": "숫자 맞히기 게임",
        "client": "게임 동아리",
        "story": "업다운 게임이 정답을 맞혀도 안 끝나거나 힌트가 엉뚱하대요.",
        "inputs": ["50", "25", "37"],
        "code": '''answer = 37
tries = 0
while True:
    guess = int(input("숫자: "))
    tries = tries + 1
    if guess == answer:
        print("정답!", tries, "번 만에 맞혔어요")
        break
    elif guess > answer:
        print("다운")
    else:
        print("업")
''',
    },
    {
        "id": "average",
        "concept": "리스트",
        "title": "성적 평균 계산기",
        "client": "학과 조교님",
        "story": "0점 미만(잘못 입력된 점수)은 빼고 평균을 내야 하는데 평균이 이상하대요.",
        "inputs": [],
        "code": '''scores = [80, -5, 0, 95, 70, -1]
valid = []
for s in scores:
    if s >= 0:
        valid.append(s)
avg = sum(valid) / len(valid)
print("유효한 점수:", valid)
print("평균:", avg)
''',
    },
    {
        "id": "weekdays",
        "concept": "리스트·튜플",
        "title": "당번표 만들기",
        "client": "동아리 회장",
        "story": "이번 주 청소 당번표를 고치는 프로그램이 멈춰 버렸어요.",
        "inputs": [],
        "code": '''days = ("월", "화", "수", "목", "금")
members = ["지용", "유현", "현정", "현우", "혁"]
members[2] = "도일남"
for i in range(len(days)):
    print(days[i], "요일 당번:", members[i])
''',
    },
    {
        "id": "dictionary",
        "concept": "딕셔너리",
        "title": "동물 단어장",
        "client": "영어 학원 선생님",
        "story": "단어장 프로그램이 단어 뜻을 엉망으로 보여 준대요.",
        "inputs": [],
        "code": '''words = {"dog": "강아지", "cat": "고양이", "bird": "새"}
words["cat"] = "야옹이"
words["fish"] = "물고기"
for key, value in words.items():
    print(key, ":", value)
print("단어 수:", len(words))
''',
    },
    {
        "id": "area",
        "concept": "함수",
        "title": "방 넓이 계산기",
        "client": "인테리어 사무소",
        "story": "방 넓이를 계산하는 함수가 이상한 값을 돌려준대요. 견적서가 다 틀렸어요.",
        "inputs": [],
        "code": '''def area(width, height):
    result = width * height
    return result

rooms = [[3, 4], [5, 2], [4, 4]]
total = 0
for room in rooms:
    a = area(room[0], room[1])
    print("방 넓이:", a)
    total = total + a
print("전체 넓이:", total)
''',
    },
    {
        "id": "visitor",
        "concept": "함수·변수 범위 (global)",
        "title": "방문자 카운터",
        "client": "도서관 사서님",
        "story": "방문자 수를 세는 프로그램이 첫 손님부터 에러를 낸대요.",
        "inputs": [],
        "code": '''count = 0

def visit(name):
    global count
    count = count + 1
    print(name, "님 환영해요. 오늘", count, "번째 손님이에요.")

visit("지용")
visit("유현")
visit("현정")
print("오늘 방문자:", count)
''',
    },
    {
        "id": "diary",
        "concept": "파일 입출력",
        "title": "일기장 읽기",
        "client": "작가 지망생",
        "story": "일기장 파일을 한 줄씩 읽어 번호를 붙이는 프로그램이 이상하게 읽는대요.",
        "inputs": [],
        "code": '''f = open("diary.txt", "w", encoding="utf-8")
f.write("월요일: 파이썬 시작\\n")
f.write("화요일: 콜론을 빼먹음\\n")
f.write("수요일: 버그를 잡음\\n")
f.close()

f = open("diary.txt", "r", encoding="utf-8")
num = 1
while True:
    line = f.readline()
    if line == "":
        break
    print(num, line.strip())
    num = num + 1
f.close()
''',
    },
    {
        "id": "divide",
        "concept": "예외 처리",
        "title": "나눗셈 계산기",
        "client": "수학 학원",
        "story": "0으로 나누면 안내 문구가 나와야 하는데 프로그램이 이상하게 동작한대요.",
        "inputs": ["10", "0"],
        "code": '''try:
    a = int(input("나눠질 수: "))
    b = int(input("나누는 수: "))
    print("결과:", a / b)
except ZeroDivisionError:
    print("0으로 나눌 수 없어요.")
except ValueError:
    print("숫자만 입력하세요.")
print("계산기를 종료합니다.")
''',
    },
    {
        "id": "student",
        "concept": "클래스",
        "title": "학생 명부",
        "client": "학과 사무실",
        "story": "학생을 등록하는 프로그램이 자기소개를 시키면 멈춰 버린대요.",
        "inputs": [],
        "code": '''class Student:
    def __init__(self, name, major):
        self.name = name
        self.major = major

    def introduce(self):
        print("안녕하세요,", self.major, "전공", self.name, "입니다.")

s1 = Student("도일남", "컴퓨터공학")
s2 = Student("브라운", "오리학")
s1.introduce()
s2.introduce()
''',
    },
]
