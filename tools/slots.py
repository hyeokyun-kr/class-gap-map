"""강좌 판 이력(course_versions.json)에서 '시간대 자리(slot)' 이력을 만든다.

자리 = (센터, 종목 묶음, 시작 시각, 요일 묶음). 강좌번호가 달마다 바뀌는 센터가 있어
강좌번호 대신 자리 단위로 '언제부터 언제까지 공개 시간표에 있었는지'를 본다.
- 같은 센터·강좌번호·달에 판이 여러 개면 가장 늦게 시작한 판 하나만 그달의 상태로 본다(link.py와 같은 규칙).
- 강좌명에 '폐강'이 붙은 판은 운영 증거가 아니므로 달 수에 넣지 않고 closed_months로 따로 적는다.
- 연속 구간(runs)은 빈 달 없이 이어진 달만 묶는다.
사용: python3 slots.py <build폴더>  → <build>/slots.json
"""
import json, os, sys
from collections import defaultdict

B = sys.argv[1] if len(sys.argv) > 1 else "."
V = json.load(open(os.path.join(B, "course_versions.json")))
COV = json.load(open(os.path.join(B, "coverage.json")))
LAST = COV["last_month"]


def month_range(a, b):
    y, m = map(int, a.split("-")); y2, m2 = map(int, b.split("-")); res = []
    while (y, m) <= (y2, m2):
        res.append(f"{y:04d}-{m:02d}"); m += 1
        if m == 13: y, m = y + 1, 1
    return res


def mnum(s):
    y, m = map(int, s.split("-")); return y * 12 + m - 1


def runs(months, gap=0):
    """연속 구간(사이 빈 달 gap개까지 허용, 기본 0 = 빈 달 없이 이어진 달만)"""
    res = []
    for m in sorted(set(months)):
        if res and mnum(m) - mnum(res[-1][1]) <= gap + 1: res[-1][1] = m
        else: res.append([m, m])
    return res


latest = {}
for v in sorted(V, key=lambda v: v["start"]):
    if v["bad"]: continue
    for m in month_range(v["start"], v["eff_end"]):
        latest[(v["center"], v["cid"], m)] = v
# 최신판을 정한 뒤에 시간 고정 강좌가 아닌 판(자유이용·장시간 이용권·시각 없음)을 거른다
latest = {k: v for k, v in latest.items() if not v["nonclass"] and v["t0"] is not None and v["days"]}

slots = defaultdict(lambda: dict(months=defaultdict(list)))
for (center, cid, m), v in latest.items():
    key = (v["center"], v["group"], v["t0"], "".join(v["days"]))
    if v["closed"]:
        slots[key].setdefault("closed_only", set()).add(m); continue
    slots[key]["months"][m].append(v)

result = []
for (center, group, t0, days), s in slots.items():
    ms = sorted(s["months"])
    if not ms: continue
    allv = [v for m in ms for v in s["months"][m]]
    lastv = s["months"][ms[-1]]
    result.append(dict(
        center=center, group=group, t0=t0, t1=max(v["t1"] or t0 for v in lastv), days=days,
        targets=sorted({t for v in allv for t in v["targets"]}),
        names=sorted({v["name"] for v in allv})[:8], n_names=len({v["name"] for v in allv}),
        cap_last=sum((v["cap"] or 0) for v in lastv), price_last=min((v["price"] for v in lastv if v["price"]), default=None),
        first=ms[0], last=ms[-1], n_months=len(ms), runs=runs(ms), alive=(ms[-1] == LAST[center]),
        closed_flag=bool(s.get("closed_only")), closed_months=sorted(s.get("closed_only", [])),
        new_flag=any(v["new"] for v in allv), seasonal=all(v.get("seasonal") for v in allv),
        n_classes_last=len(lastv)))

json.dump(result, open(os.path.join(B, "slots.json"), "w"), ensure_ascii=False)
print("slots", len(result), "alive", sum(o["alive"] for o in result))
