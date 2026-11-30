"""스포츠센터 강좌 4종(공공데이터포털 파일, cp949)을 공통 형식으로 정규화하고 강좌별 이력(살아 있던 달)을 재구성한다.

입력: 02_데이터/원본/ 의 4개 CSV
출력: <out>/course_versions.json (판 단위), <out>/courses.json (강좌 단위 요약), <out>/coverage.json (센터·월별 판 수)

판(版) = 원본 한 행. 같은 강좌번호의 판들이 이어진 기간이 그 강좌가 공개 시간표에 있던 기간이다.
종료일 9999-12-31은 '추출 시점까지 유효'로 보고, 센터별 공개 기준월에서 자른다.
사용: python3 build_courses.py <원본폴더> <출력폴더>
"""
import csv, io, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from collections import Counter, defaultdict

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

# 센터별 열 위치(0부터). period = (시작, 종료) 또는 ('range', 열) — '2026-10-01~9999-12-31' 형식
SPEC = {
    "올림픽수영장": dict(file="15101610_올림픽수영장 강좌정보.csv", cid=1, ver=2, month=3, sport=4, name=5, time=6, cap=7, days=8, target=9, price=10, period=("range", 11)),
    "올림픽공원스포츠센터": dict(file="15110953_올림픽스포츠센터 강좌정보.csv", cid=1, ver=2, month=3, sport=4, name=5, time=6, cap=7, days=8, target=9, price=10, period=(11, 12)),
    "일산올림픽스포츠센터": dict(file="15114776_일산스포츠센터 강좌정보.csv", cid=1, ver=None, month=2, sport=3, name=4, time=5, cap=6, days=7, target=8, price=9, period=("range", 10)),
    "분당올림픽스포츠센터": dict(file="15118652_분당스포츠센터 강좌정보.csv", cid=1, ver=2, month=3, sport=4, name=5, time=6, cap=7, days=8, target=9, price=10, period=(11, 12)),
}
DATASET_ID = {"올림픽수영장": "15101610", "올림픽공원스포츠센터": "15110953", "일산올림픽스포츠센터": "15114776", "분당올림픽스포츠센터": "15118652"}
DAYS = "월화수목금토일"

from vocab import GROUPS, TARGETS, NONCLASS, group_of, targets_of, level_of  # noqa: E402


def read(path):
    raw = open(path, "rb").read()
    return list(csv.reader(io.StringIO(raw.decode("cp949"))))


def parse_date(s):
    m = re.match(r"\s*(\d{4})-(\d{2})-(\d{2})", s or "")
    return (int(m.group(1)), int(m.group(2)), int(m.group(3))) if m else None


def ym(t):
    return f"{t[0]:04d}-{t[1]:02d}"


def month_range(a, b):
    """'YYYY-MM' a..b 포함"""
    y, m = map(int, a.split("-")); y2, m2 = map(int, b.split("-"))
    out = []
    while (y, m) <= (y2, m2):
        out.append(f"{y:04d}-{m:02d}"); m += 1
        if m == 13: y, m = y + 1, 1
    return out


def parse_time(s):
    m = re.match(r"\s*(\d{1,2}):?(\d{2})\s*[~\-]\s*(\d{1,2}):?(\d{2})", s or "")
    if not m: return None, None
    a = int(m.group(1)) * 60 + int(m.group(2)); b = int(m.group(3)) * 60 + int(m.group(4))
    return a, b


def parse_days(s):
    s = s or ""
    sure = [d for d in DAYS if re.search(rf"(?<!\(){d}(?!\))", s)]
    maybe = [d for d in DAYS if f"({d})" in s]
    if "~" in s and not sure:  # '월~금'
        m = re.search(r"([월화수목금토일])~([월화수목금토일])", s)
        if m: sure = list(DAYS[DAYS.index(m.group(1)):DAYS.index(m.group(2)) + 1])
    return sure, maybe


def to_int(s):
    s = re.sub(r"[^\d]", "", s or "")
    return int(s) if s else None


versions = []
for center, sp in SPEC.items():
    rows = read(os.path.join(SRC, sp["file"]))[1:]
    for r in rows:
        if sp["period"][0] == "range":
            parts = (r[sp["period"][1]] or "").split("~")
            d0, d1 = parse_date(parts[0]), parse_date(parts[1] if len(parts) > 1 else "")
        else:
            d0, d1 = parse_date(r[sp["period"][0]]), parse_date(r[sp["period"][1]])
        mon = parse_date(r[sp["month"]])
        if d0 is None: d0 = mon
        if d0 is None: continue
        t0, t1 = parse_time(r[sp["time"]])
        sure, maybe = parse_days(r[sp["days"]])
        name = r[sp["name"]].strip(); sport = r[sp["sport"]].strip()
        nonclass = any(k in name or k in sport for k in NONCLASS) or (t0 is not None and t1 is not None and t1 - t0 >= 240)
        versions.append(dict(
            center=center, dataset=DATASET_ID[center], cid=r[sp["cid"]].strip(), ver=(r[sp["ver"]].strip() if sp["ver"] is not None else ""),
            month=ym(mon) if mon else ym(d0), start=ym(d0), end=(ym(d1) if d1 else None), open_end=bool(d1 and d1[0] >= 9000),
            sport=sport, group=group_of(sport, name), name=name, t0=t0, t1=t1, days=sure, days_opt=maybe,
            target_raw=r[sp["target"]].strip(), targets=targets_of(r[sp["target"]], name),
            cap=to_int(r[sp["cap"]]), price=to_int(r[sp["price"]]),
            levels=level_of(name), closed="폐강" in name, seasonal=any(k in (name + sport) for k in ["방학", "방특", "특강", "특별강습"]), new=("신설" in name or "신규개설" in name), nonclass=nonclass,
            bad=(d0[0] < 2000 or d0[0] > 2030)))

# 센터별 공개 기준월: 판 시작월 분포에서 이상치(2030년 이후·2000년 이전)를 빼고 가장 늦은 달
coverage = defaultdict(Counter)
for v in versions:
    if not v["bad"]: coverage[v["center"]][v["start"]] += 1
last_month = {c: max(cnt) for c, cnt in coverage.items()}
first_month = {c: min(m for m in cnt if cnt[m] >= 5) for c, cnt in coverage.items()}

# 판의 실제 끝 달(eff_end). 기본은 종료일(9999면 기준월). 올림픽공원스포츠센터는 모든 판이 9999로 끝나고
# 종목별로 묶음(같은 달 5개 이상)으로 다시 올라오므로, 다음 묶음 달 직전에서 끊는다(그 묶음에 다시 나오면 새 판이 이어 받음).
def _prev(m):
    y, mm = map(int, m.split("-")); n = y * 12 + mm - 2
    return f"{n // 12:04d}-{n % 12 + 1:02d}"


batch = defaultdict(Counter)
for v in versions:
    if not v["bad"]: batch[(v["center"], v["group"])][v["start"]] += 1
BATCH_CENTERS = {"올림픽공원스포츠센터"}
for v in versions:
    c = v["center"]
    if v["bad"]: v["eff_end"] = v["start"]; continue
    end = last_month[c] if (v["open_end"] or not v["end"]) else min(v["end"], last_month[c])
    if c in BATCH_CENTERS and v["open_end"]:
        later = sorted(m for m, n in batch[(c, v["group"])].items() if m > v["start"] and n >= 5)
        if later: end = min(end, _prev(later[0]))
    v["eff_end"] = max(end, v["start"])


# 강좌별 살아 있던 달
courses = defaultdict(lambda: dict(months=set(), versions=[]))
for v in versions:
    if v["bad"]: continue
    ms = month_range(v["start"], v["eff_end"])
    key = (v["center"], v["cid"])
    courses[key]["months"].update(ms); courses[key]["versions"].append(v)

summary = []
for (center, cid), c in courses.items():
    vs = sorted(c["versions"], key=lambda v: v["start"])
    last = vs[-1]; ms = sorted(c["months"])
    summary.append(dict(
        center=center, cid=cid, name=last["name"], names=sorted({v["name"] for v in vs})[:6], sport=last["sport"], group=last["group"],
        t0=last["t0"], t1=last["t1"], days=last["days"], days_opt=last["days_opt"], targets=sorted({t for v in vs for t in v["targets"]}),
        cap=last["cap"], price=last["price"], first=ms[0], last=ms[-1], n_months=len(ms), months=ms,
        alive_at_cutoff=(ms[-1] == last_month[center]), ever_closed=any(v["closed"] for v in vs), ever_new=any(v["new"] for v in vs),
        nonclass=all(v["nonclass"] for v in vs), left_censored=(ms[0] <= first_month[center]), n_versions=len(vs)))

json.dump(versions, open(os.path.join(OUT, "course_versions.json"), "w"), ensure_ascii=False)
json.dump(summary, open(os.path.join(OUT, "courses.json"), "w"), ensure_ascii=False)
json.dump(dict(last_month=last_month, first_month=first_month, by_month={c: dict(sorted(cnt.items())) for c, cnt in coverage.items()}),
          open(os.path.join(OUT, "coverage.json"), "w"), ensure_ascii=False, indent=1)

print("versions", len(versions), "bad", sum(v["bad"] for v in versions), "courses", len(summary))
print("last_month", last_month); print("first_month", first_month)
print("groups", Counter(s["group"] for s in summary if not s["nonclass"]).most_common())
print("closed flag courses", sum(s["ever_closed"] for s in summary), "new flag", sum(s["ever_new"] for s in summary))
