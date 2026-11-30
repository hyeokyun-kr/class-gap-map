"""제안 글(제목+본문)에서 종목 묶음·요일·시간대·대상·요청 유형을 규칙으로 뽑는다.
사람이 검토한 값(conditions_review.json, id별 덮어쓰기)이 있으면 그것이 우선한다.
사용: python3 extract_conditions.py <proposals.json> <출력 conditions.json> [conditions_review.json]
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vocab import GROUPS, TARGETS  # noqa: E402

P = json.load(open(sys.argv[1]))
REVIEW = json.load(open(sys.argv[3])) if len(sys.argv) > 3 and os.path.exists(sys.argv[3]) else {}
DAYS = "월화수목금토일"

KIND = [  # 앞에 있는 것이 우선
    ("시설·운영", ["강단", "샤워", "락커", "사물함", "주차", "온도", "수온", "에어컨", "청소", "시설", "탈의", "환불", "결제", "예약취소", "앱", "홈페이지", "접수 방법", "등록방법", "등록 방법", "추첨", "재등록"]),
    ("시간 변경", ["시간 조정", "시간조정", "시간 변경", "시간변경", "시간대 변경", "옮겨", "바꿔"]),
    ("증설", ["증설", "늘려", "추가 개설", "추가개설", "더 많", "확대", "반을 더", "주5일", "주 5일"]),
    ("재개설", ["재개설", "재 강좌", "재강좌", "다시 개설", "부활", "다시 열", "폐강"]),
    ("신설", ["개설", "신설", "만들어", "생기", "열어", "운영해", "있었으면"]),
]


def groups_in(text):
    out = []
    for g, keys in GROUPS:
        if any(k in text for k in keys) and g not in out: out.append(g)
    return out


def days_in(text):
    t = text.replace(" ", "")
    if re.search(r"주\s*5일|월~금|월-금|평일", text): return list("월화수목금")
    if re.search(r"주말", text): return ["토", "일"]
    found = []
    for m in re.finditer(r"([월화수목금토일](?:[,.·/]?[월화수목금토일]){1,6})", t):
        for d in m.group(1):
            if d in DAYS and d not in found: found.append(d)
    for m in re.finditer(r"([월화수목금토일])요일", t):
        if m.group(1) not in found: found.append(m.group(1))
    return [d for d in DAYS if d in found]


def hours_in(text):
    hs = []
    for m in re.finditer(r"(오전|오후|저녁|새벽|아침|밤)?\s*(\d{1,2})\s*(?:시|:\d{2})(?:\s*반)?", text):
        h = int(m.group(2)); ap = m.group(1)
        if h > 24: continue
        if ap in ("오후", "저녁", "밤") and h < 12: h += 12
        if not ap and 1 <= h <= 6 and not re.search(r"새벽|아침", text): h += 12 if h < 6 else 0
        hs.append(h)
    band = None
    if re.search(r"새벽|이른 아침|출근 전", text): band = "새벽"
    elif re.search(r"오전|아침", text): band = "오전"
    elif re.search(r"점심|낮|오후", text): band = "낮"
    if re.search(r"저녁|퇴근|직장인|야간|밤", text): band = "저녁"
    return sorted(set(hs)), band


def targets_in(text):
    out = [t for t, keys in TARGETS if any(k in text for k in keys)]
    if re.search(r"초\s*[1-6]|초등", text) and "초등" not in out: out.append("초등")
    return out


def kind_of(text):
    for k, keys in KIND:
        if any(x in text for x in keys): return k
    return "기타"


out = []
for p in P:
    text = f"{p['title']} {p['body']}"
    hs, band = hours_in(text)
    c = dict(id=p["id"], center=p["center"], date=p["date"], state=p["state"], title=p["title"],
             groups=groups_in(text), days=days_in(text), hours=hs, band=band, targets=targets_in(text), kind=kind_of(text),
             reviewed=False)
    if str(p["id"]) in REVIEW:
        c.update(REVIEW[str(p["id"])]); c["reviewed"] = True
    out.append(c)
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
from collections import Counter
print(len(out), Counter(c["kind"] for c in out), "no group", sum(1 for c in out if not c["groups"]))
