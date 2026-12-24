"""기본 사건집의 정상 코드 (개념별).

교수님 자료를 옮기지 않고 새로 쓴 예제다. 개념 이름은 주차가 아니라 일반적인
파이썬 입문 순서를 따른다. 이 파일을 고치면 `node tools/build_data.mjs`로 data/*.json을 다시 만든다.
"""

PROGRAMS = [
    {
        "id": "cafe",
        "concept": "자료형·형 변환",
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
        "story": "업다운 게임이 고장 났어요. 대회 참가자들이 기다리고 있어요.",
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
        "concept": "튜플·딕셔너리",
        "title": "당번표 만들기",
        "client": "동아리 회장",
        "story": "이번 주 청소 당번표를 고치는 프로그램이 말썽이에요. 아무도 청소를 안 하고 있어요!",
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
        "concept": "튜플·딕셔너리",
        "title": "동물 단어장",
        "client": "영어 학원 선생님",
        "story": "단어장 프로그램이 단어 뜻을 엉망으로 보여 준대요.",
        "inputs": [],
        "code": '''words = {"duck": "오리", "rabbit": "토끼", "bear": "곰"}
words["duck"] = "꽥꽥이"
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
        "concept": "변수 범위 (global)",
        "title": "방문자 카운터",
        "client": "도서관 사서님",
        "story": "방문자 수를 세는 프로그램이 첫 손님부터 이상하대요.",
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
        "story": "학생을 등록하는 프로그램이 자기소개를 제대로 못 시킨대요.",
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
    {
        "id": "receipt",
        "concept": "출력·변수",
        "title": "영수증 출력기",
        "client": "동네 문구점",
        "story": "영수증이 이상하게 찍혀서 손님이 고개를 갸웃거려요.",
        "inputs": [],
        "code": '''item = "공책"
price = 1500
count = 3
print("품목:", item)
print("개수:", count, "권")
print("합계:", price * count, "원")
print("감사합니다!")
''',
    },
    {
        "id": "profile",
        "concept": "출력·변수",
        "title": "자기소개 카드",
        "client": "신입생 대표",
        "story": "오리엔테이션에서 쓸 자기소개 카드가 이상하게 나와요.",
        "inputs": [],
        "code": '''name = "도일남"
age = 20
job = "탐정"
print("이름:", name)
print("나이:", age)
print("직업:", job)
print("내년 나이:", age + 1)
''',
    },
    {
        "id": "swap",
        "concept": "출력·변수",
        "title": "자리 바꾸기",
        "client": "영화관 직원",
        "story": "두 손님의 자리를 바꿔 주는 프로그램이 말썽이에요.",
        "inputs": [],
        "code": '''seat_a = "A열 3번"
seat_b = "F열 7번"
temp = seat_a
seat_a = seat_b
seat_b = temp
print("첫 번째 손님:", seat_a)
print("두 번째 손님:", seat_b)
''',
    },
    {
        "id": "bmi",
        "concept": "자료형·형 변환",
        "title": "건강 수첩",
        "client": "보건소 간호사님",
        "story": "키와 몸무게로 수치를 계산해 주는 프로그램이 이상하대요.",
        "inputs": ["170", "65"],
        "code": '''height = float(input("키(cm): "))
weight = float(input("몸무게(kg): "))
meter = height / 100
bmi = weight / (meter * meter)
print("BMI:", round(bmi, 1))
print("키는 " + str(height) + "cm 이에요")
''',
    },
    {
        "id": "birth",
        "concept": "자료형·형 변환",
        "title": "나이 계산기",
        "client": "주민센터",
        "story": "태어난 해를 넣으면 나이를 알려 주는 프로그램이 고장 났어요.",
        "inputs": ["2007"],
        "code": '''this_year = 2026
birth = int(input("태어난 해: "))
age = this_year - birth
print("올해 " + str(age) + "살이 되는 해예요")
print("10년 뒤에는 " + str(age + 10) + "살이에요")
''',
    },
    {
        "id": "coins",
        "concept": "연산자",
        "title": "거스름돈 기계",
        "client": "편의점 점장님",
        "story": "거스름돈을 동전으로 나눠 주는 기계가 엉뚱하게 나눠 줘요.",
        "inputs": [],
        "code": '''change = 2870
coin500 = change // 500
change = change % 500
coin100 = change // 100
change = change % 100
coin10 = change // 10
print("500원:", coin500, "개")
print("100원:", coin100, "개")
print("10원:", coin10, "개")
''',
    },
    {
        "id": "clock",
        "concept": "연산자",
        "title": "상영 시간 변환기",
        "client": "영화관 직원",
        "story": "영화 상영 시간을 몇 시간 몇 분으로 바꿔 주는 안내판이 이상해요.",
        "inputs": [],
        "code": '''minutes = 135
hour = minutes // 60
minute = minutes % 60
print("상영 시간:", minutes, "분")
print(hour, "시간", minute, "분")
half = minutes / 2
print("절반:", half, "분")
''',
    },
    {
        "id": "access",
        "concept": "연산자",
        "title": "비밀 연구실 출입문",
        "client": "연구실 조교님",
        "story": "출입문이 들어오면 안 되는 사람까지 들여보낸대요. 아니면 아무도 못 들어가거나요.",
        "inputs": [],
        "code": '''age = 20
has_card = True
is_guest = False
can_enter = age >= 20 and has_card
need_guide = is_guest or age < 14
print("출입 가능:", can_enter)
print("안내 필요:", need_guide)
if can_enter and not need_guide:
    print("문이 열립니다")
''',
    },
    {
        "id": "nameplate",
        "concept": "문자열",
        "title": "이름표 만들기",
        "client": "행사 준비팀",
        "story": "행사 이름표 글자가 이상하게 찍혀요. 인쇄소가 문을 닫기 전에 고쳐야 해요.",
        "inputs": [],
        "code": '''word = "python detective"
first = word[0:6]
last = word[7:]
print(first.upper())
print(last.upper())
print("글자 수:", len(word))
print("e의 개수:", word.count("e"))
''',
    },
    {
        "id": "format",
        "concept": "문자열",
        "title": "걸음 수 알림",
        "client": "걷기 동아리",
        "story": "걸음 수 알림 문구의 모양이 이상해요. 회원들이 헷갈려 해요.",
        "inputs": [],
        "code": '''name = "도일남"
steps = 8250
goal = 10000
print("{}의 걸음은 {:,}보예요".format(name, steps))
print("달성률: {:.1f}%".format(steps / goal * 100))
if steps >= goal:
    print("목표 달성!")
else:
    print("남은 걸음:", goal - steps)
''',
    },
    {
        "id": "secret",
        "concept": "문자열",
        "title": "암호 뒤집기",
        "client": "비밀 편지 동아리",
        "story": "편지를 거꾸로 적는 암호기가 고장 나서 비밀이 새고 있어요.",
        "inputs": [],
        "code": '''message = "오늘밤 옥상"
result = ""
for ch in message:
    result = ch + result
print("원래 편지:", message)
print("암호 편지:", result)
if " " in message:
    print("띄어쓰기가 있어요")
''',
    },
    {
        "id": "season",
        "concept": "조건문",
        "title": "계절 알리미",
        "client": "기상 동아리",
        "story": "달을 넣으면 계절을 알려 주는 프로그램이 이상한 계절을 말해요.",
        "inputs": [],
        "code": '''month = 12
if month >= 3 and month <= 5:
    season = "봄"
elif month >= 6 and month <= 8:
    season = "여름"
elif month >= 9 and month <= 11:
    season = "가을"
else:
    season = "겨울"
print(month, "월은", season)
''',
    },
    {
        "id": "leap",
        "concept": "조건문",
        "title": "윤년 판별기",
        "client": "달력 회사",
        "story": "2월이 며칠인지 정하는 프로그램이 이상해서 달력을 못 찍고 있어요.",
        "inputs": [],
        "code": '''for year in [2023, 2024, 1900, 2000]:
    if year % 4 == 0 and year % 100 != 0:
        days = 29
    elif year % 400 == 0:
        days = 29
    else:
        days = 28
    print(year, "년 2월은", days, "일")
''',
    },
    {
        "id": "delivery",
        "concept": "조건문",
        "title": "배달비 계산기",
        "client": "치킨집 사장님",
        "story": "배달비가 이상하게 나와서 전화가 빗발치고 있어요.",
        "inputs": ["20000", "3"],
        "code": '''price = int(input("주문 금액: "))
distance = int(input("거리(km): "))
if price >= 20000:
    fee = 0
elif distance <= 2:
    fee = 2000
else:
    fee = 3500
if distance > 5:
    fee = fee + 1000
print("배달비:", fee, "원")
print("총액:", price + fee, "원")
''',
    },
    {
        "id": "stars",
        "concept": "반복문 (for, range)",
        "title": "별 계단",
        "client": "크리스마스 장식팀",
        "story": "별로 만든 계단 장식이 삐뚤어졌어요. 점등식이 곧이에요!",
        "inputs": [],
        "code": '''star = "*"
for i in range(1, 6):
    print(star * i)
print("꼭대기!")
for i in range(4, 0, -1):
    print(star * i)
print("완성!")
''',
    },
    {
        "id": "rocket",
        "concept": "반복문 (for, range)",
        "title": "로켓 카운트다운",
        "client": "우주 센터",
        "story": "카운트다운이 이상해서 로켓을 못 쏘고 있어요.",
        "inputs": [],
        "code": '''print("발사 준비")
for sec in range(5, 0, -1):
    print(sec)
print("발사!")
for height in range(100, 401, 100):
    print("높이", height, "m")
''',
    },
    {
        "id": "savings",
        "concept": "반복문 (for, range)",
        "title": "저금통",
        "client": "용돈 관리왕",
        "story": "다섯 달 동안 모은 돈을 세는 프로그램이 틀린 금액을 말해요.",
        "inputs": [],
        "code": '''money = 0
for month in range(1, 6):
    money = money + 10000 * month
    print(month, "월까지 모은 돈:", money)
if money >= 150000:
    print("목표 달성!")
''',
    },
    {
        "id": "battery",
        "concept": "반복문 (while)",
        "title": "배터리 알림",
        "client": "휴대폰 수리점",
        "story": "배터리가 닳는 걸 알려 주는 프로그램이 이상하게 돌아요.",
        "inputs": [],
        "code": '''battery = 50
hour = 0
while battery > 0:
    print(hour, "시간 뒤:", battery, "%")
    hour = hour + 1
    battery = battery - 15
print(hour, "시간 뒤 꺼져요")
''',
    },
    {
        "id": "triangle",
        "concept": "반복문 (while)",
        "title": "1부터 더하기",
        "client": "수학 학원",
        "story": "1부터 차례로 더해서 100을 처음 넘는 수를 찾는데 결과가 이상해요.",
        "inputs": [],
        "code": '''total = 0
n = 0
while total <= 100:
    n = n + 1
    total = total + n
print("처음 100을 넘는 수:", n)
print("그때 합계:", total)
''',
    },
    {
        "id": "vending",
        "concept": "반복문 (while)",
        "title": "음료 자판기",
        "client": "체육관 관장님",
        "story": "자판기 프로그램이 돈 계산을 이상하게 해요.",
        "inputs": ["1", "2", "0"],
        "code": '''money = 3000
while money > 0:
    choice = int(input("1 물 2 주스 0 끝: "))
    if choice == 0:
        break
    elif choice == 1:
        money = money - 800
    else:
        money = money - 1500
    print("남은 돈:", money)
print("거스름돈:", money)
''',
    },
    {
        "id": "shopping",
        "concept": "리스트",
        "title": "장보기 목록",
        "client": "자취생",
        "story": "장보기 목록을 정리하는 프로그램이 이상해서 저녁을 못 먹고 있어요.",
        "inputs": [],
        "code": '''cart = ["계란", "우유", "라면"]
cart.append("김치")
cart.remove("우유")
cart[0] = "두부"
print("목록:", cart)
print("개수:", len(cart))
for i in range(len(cart)):
    print(i + 1, cart[i])
''',
    },
    {
        "id": "maxscore",
        "concept": "리스트",
        "title": "최고 기록 찾기",
        "client": "육상부 코치님",
        "story": "가장 높은 기록을 찾는 프로그램이 엉뚱한 선수를 뽑아요.",
        "inputs": [],
        "code": '''records = [172, 185, 168, 191, 180]
best = records[0]
for r in records:
    if r > best:
        best = r
print("최고 기록:", best)
print("마지막 기록:", records[len(records) - 1])
records.sort()
print("순서대로:", records)
''',
    },
    {
        "id": "stock",
        "concept": "튜플·딕셔너리",
        "title": "창고 재고 관리",
        "client": "물류 창고",
        "story": "창고 재고 숫자가 실제와 달라요. 트럭이 기다리고 있어요.",
        "inputs": [],
        "code": '''stock = {"사과": 10, "배": 5, "귤": 30}
stock["사과"] = stock["사과"] - 3
stock["포도"] = 12
print("사과 재고:", stock["사과"])
for name in stock:
    if stock[name] < 10:
        print(name, "주문 필요")
print("종류:", len(stock))
''',
    },
    {
        "id": "vote",
        "concept": "튜플·딕셔너리",
        "title": "반장 선거 개표",
        "client": "선거 관리 위원",
        "story": "표를 세는 프로그램이 이상해서 당선자를 발표하지 못하고 있어요.",
        "inputs": [],
        "code": '''votes = ["여우", "곰", "여우", "토끼", "곰", "여우"]
result = {}
for v in votes:
    if v in result:
        result[v] = result[v] + 1
    else:
        result[v] = 1
print(result)
print("여우의 표:", result["여우"])
''',
    },
    {
        "id": "point",
        "concept": "튜플·딕셔너리",
        "title": "보물 지도",
        "client": "보물 사냥꾼",
        "story": "보물까지의 거리를 재는 지도가 이상한 곳을 가리켜요.",
        "inputs": [],
        "code": '''start = (0, 0)
treasure = (3, 4)
x = treasure[0] - start[0]
y = treasure[1] - start[1]
print("오른쪽으로", x, "칸")
print("위로", y, "칸")
if x + y > 5:
    print("먼 길이에요")
print("좌표:", treasure)
''',
    },
    {
        "id": "discount",
        "concept": "함수",
        "title": "할인 계산기",
        "client": "옷 가게 사장님",
        "story": "할인된 값을 계산하는 함수가 이상해서 옷을 못 팔고 있어요.",
        "inputs": [],
        "code": '''def discount(price, rate):
    cut = price * rate // 100
    return price - cut

shirt = discount(30000, 10)
coat = discount(80000, 25)
print("셔츠:", shirt)
print("코트:", coat)
print("합계:", shirt + coat)
''',
    },
    {
        "id": "evenodd",
        "concept": "함수",
        "title": "짝수 판별 함수",
        "client": "퀴즈 대회 진행자",
        "story": "짝수인지 알려 주는 함수가 이상한 답을 해요. 생방송 중이에요!",
        "inputs": [],
        "code": '''def is_even(n):
    if n % 2 == 0:
        return True
    else:
        return False

numbers = [3, 8, 11, 20]
count = 0
for n in numbers:
    if is_even(n):
        print(n, "짝수")
        count = count + 1
print("짝수 개수:", count)
''',
    },
    {
        "id": "passcount",
        "concept": "함수",
        "title": "합격자 세기",
        "client": "자격증 시험장",
        "story": "합격자가 몇 명인지 세어 주는 함수가 엉뚱한 숫자를 말해요. 합격증을 몇 장 뽑아야 할지 모르겠어요.",
        "inputs": [],
        "code": '''def count_pass(scores, cut):
    count = 0
    for s in scores:
        if s >= cut:
            count = count + 1
    return count

morning = [55, 80, 60, 92]
evening = [71, 48, 60]
a = count_pass(morning, 60)
b = count_pass(evening, 60)
print("오전 합격:", a, "명")
print("오후 합격:", b, "명")
print("합격증:", a + b, "장")
''',
    },
    {
        "id": "longest",
        "concept": "함수",
        "title": "가장 긴 단어",
        "client": "끝말잇기 동아리",
        "story": "가장 긴 단어를 찾아 주는 함수가 이상한 단어를 골라요. 결승전에 쓸 거예요!",
        "inputs": [],
        "code": '''def longest(words):
    best = words[0]
    for w in words:
        if len(w) > len(best):
            best = w
    return best

animals = ["곰", "고양이", "도마뱀붙이", "오리"]
answer = longest(animals)
print("가장 긴 단어:", answer)
print("글자 수:", len(answer))
''',
    },
    {
        "id": "greet",
        "concept": "함수",
        "title": "인사 로봇",
        "client": "로봇 박물관",
        "story": "인사 로봇이 인사를 이상하게 해요. 관람객이 당황하고 있어요.",
        "inputs": [],
        "code": '''def line():
    print("-" * 10)

def greet(name, times):
    for i in range(times):
        print(name, "안녕!")

line()
greet("브라운", 2)
line()
greet("도일남", 1)
''',
    },
    {
        "id": "scoreboard",
        "concept": "변수 범위 (global)",
        "title": "점수판",
        "client": "농구 동아리",
        "story": "골을 넣어도 점수판이 이상해요. 경기가 멈췄어요.",
        "inputs": [],
        "code": '''score = 0
name = "우리 팀"

def goal(point):
    global score
    score = score + point

def show():
    name = "점수판"
    print(name, score)

goal(2)
goal(3)
show()
print(name, score)
''',
    },
    {
        "id": "lamp",
        "concept": "변수 범위 (global)",
        "title": "전등 스위치",
        "client": "기숙사 관리실",
        "story": "전등 스위치 프로그램이 이상해서 복도가 깜깜해요.",
        "inputs": [],
        "code": '''is_on = False

def switch():
    global is_on
    if is_on == True:
        is_on = False
    else:
        is_on = True

switch()
print("한 번:", is_on)
switch()
print("두 번:", is_on)
switch()
print("세 번:", is_on)
''',
    },
    {
        "id": "scorefile",
        "concept": "파일 입출력",
        "title": "점수 파일 합계",
        "client": "학과 조교님",
        "story": "점수 파일을 읽어 합계를 내는 프로그램이 이상하대요.",
        "inputs": [],
        "code": '''f = open("score.txt", "w")
f.write("80\\n")
f.write("95\\n")
f.write("70\\n")
f.close()

f = open("score.txt", "r")
total = 0
for line in f.readlines():
    total = total + int(line)
f.close()
print("합계:", total)
''',
    },
    {
        "id": "memo",
        "concept": "파일 입출력",
        "title": "메모장",
        "client": "건망증 탐험가",
        "story": "메모를 파일에 이어 적는 프로그램이 이상해서 할 일을 까먹었어요.",
        "inputs": [],
        "code": '''todo = ["물 마시기", "책 읽기", "잠자기"]
f = open("memo.txt", "w", encoding="utf-8")
for t in todo:
    f.write(t + "\\n")
f.close()

f = open("memo.txt", "r", encoding="utf-8")
first = f.readline()
print("첫 번째 할 일:", first.strip())
rest = f.readlines()
print("남은 할 일:", len(rest), "개")
f.close()
''',
    },
    {
        "id": "agecheck",
        "concept": "예외 처리",
        "title": "숫자만 받는 문지기",
        "client": "놀이터 관리인",
        "story": "숫자가 아닌 걸 넣어도 멈추지 않아야 하는데 문지기가 이상해요.",
        "inputs": ["열살", "10"],
        "code": '''while True:
    try:
        age = int(input("나이: "))
        break
    except ValueError:
        print("숫자로 적어 주세요")
if age < 14:
    print("보호자와 함께 오세요")
else:
    print("들어오세요")
''',
    },
    {
        "id": "safelist",
        "concept": "예외 처리",
        "title": "사물함 찾기",
        "client": "체육관 관장님",
        "story": "없는 사물함 번호를 넣어도 안내가 나와야 하는데 이상해요.",
        "inputs": [],
        "code": '''lockers = ["신발", "가방", "모자"]
for number in [0, 2, 5]:
    try:
        print(number, "번:", lockers[number])
    except IndexError:
        print(number, "번 사물함은 없어요")
print("확인 끝")
''',
    },
    {
        "id": "account",
        "concept": "클래스",
        "title": "통장 만들기",
        "client": "은행 창구",
        "story": "통장 프로그램이 돈을 넣고 빼는 계산을 이상하게 해요.",
        "inputs": [],
        "code": '''class Account:
    def __init__(self, owner, money):
        self.owner = owner
        self.money = money

    def deposit(self, amount):
        self.money = self.money + amount

    def withdraw(self, amount):
        if amount > self.money:
            print("잔액이 부족해요")
        else:
            self.money = self.money - amount

    def show(self):
        print(self.owner, "잔액:", self.money)

a = Account("도일남", 5000)
a.deposit(3000)
a.withdraw(10000)
a.withdraw(8000)
a.show()
''',
    },
    {
        "id": "duckfarm",
        "concept": "클래스",
        "title": "오리 농장",
        "client": "오리 농장 주인",
        "story": "오리들이 우는 횟수를 세는 프로그램이 이상해요. 브라운도 걱정하고 있어요.",
        "inputs": [],
        "code": '''class Duck:
    def __init__(self, name):
        self.name = name
        self.count = 0

    def quack(self, times):
        self.count = self.count + times
        print(self.name, "꽥!" * times)

brown = Duck("브라운")
white = Duck("하양이")
brown.quack(2)
white.quack(1)
brown.quack(1)
print(brown.name, brown.count, "번")
print(white.name, white.count, "번")
''',
    },
    {
        "id": "safediv",
        "concept": "클래스",
        "title": "안전한 계산기",
        "client": "계산기 회사",
        "story": "객체로 만든 계산기가 이상한 답을 내요. 출시가 내일이에요!",
        "inputs": [],
        "code": '''class Calc:
    def __init__(self, a, b):
        self.a = a
        self.b = b

    def divide(self):
        try:
            result = self.a / self.b
            print("결과:", result)
        except ZeroDivisionError:
            print("0으로 나눌 수 없어요")

c1 = Calc(10, 4)
c2 = Calc(7, 0)
c1.divide()
c2.divide()
''',
    },
]

# 배우는 순서. 사건 받기 화면이 이 순서로 묶어서 보여 준다.
COURSE = ["출력·변수", "자료형·형 변환", "연산자", "문자열", "조건문", "반복문 (for, range)", "반복문 (while)", "리스트",
          "튜플·딕셔너리", "함수", "변수 범위 (global)", "파일 입출력", "예외 처리", "클래스"]
PROGRAMS.sort(key=lambda p: COURSE.index(p["concept"]))
