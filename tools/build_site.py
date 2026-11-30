"""가공 결과를 웹 시제품이 읽는 data.js 한 파일로 굽는다(서버 없이 파일만으로 열리게 window.DATA로 넣음).
사용: python3 build_site.py <build폴더> <proposals.json> <site폴더>
"""
import json, os, sys, datetime
from collections import Counter

B, PJ, SITE = sys.argv[1], sys.argv[2], sys.argv[3]
V = json.load(open(os.path.join(B, "course_versions.json")))
S = json.load(open(os.path.join(B, "slots.json")))
COV = json.load(open(os.path.join(B, "coverage.json")))
M = json.load(open(os.path.join(B, "memos.json")))
REL = json.load(open(os.path.join(B, "reliable_months.json")))
P = json.load(open(PJ))
LAST = COV["last_month"]
CENTERS = ["올림픽수영장", "올림픽공원스포츠센터", "분당올림픽스포츠센터", "일산올림픽스포츠센터"]
SHORT = ["올림픽수영장", "올림픽공원스포츠센터", "분당올림픽스포츠센터", "일산올림픽스포츠센터"]
DSTITLE = {"올림픽수영장": "올림픽수영장 강좌정보", "올림픽공원스포츠센터": "올림픽스포츠센터 강좌정보", "일산올림픽스포츠센터": "일산스포츠센터 강좌정보", "분당올림픽스포츠센터": "분당스포츠센터 강좌정보"}
DSID = {"올림픽수영장": "15101610", "올림픽공원스포츠센터": "15110953", "일산올림픽스포츠센터": "15114776", "분당올림픽스포츠센터": "15118652"}
CI = {c: i for i, c in enumerate(CENTERS)}

# 기준월에 공개 시간표에 있던 강좌(강좌번호별 최신 판)
now = {}
for v in sorted(V, key=lambda v: v["start"]):
    if v["bad"]: continue
    if v["start"] <= LAST[v["center"]] <= v["eff_end"]:
        now[(v["center"], v["cid"])] = v
# 강좌번호별 기준월 최신판을 먼저 정한 뒤, 시간 고정 강좌가 아니거나 '폐강'이 붙은 것을 뺀다
now = {k: v for k, v in now.items() if not v["nonclass"] and v["t0"] is not None and not v["closed"]}
classes = [[CI[v["center"]], v["group"], v["name"], v["t0"], v["t1"] or v["t0"], "".join(v["days"]), "".join(v["days_opt"]),
            v["targets"], v["levels"], v["cap"], v["price"], v["closed"]] for v in now.values()]

slots = [[CI[s["center"]], s["group"], s["t0"], s["days"], s["runs"], s["n_months"], int(s["alive"]), int(s["closed_flag"]), s["targets"], s["names"][0]]
         for s in S if not s["seasonal"]]

keep = ["id", "center", "date", "state", "title", "kind", "theme", "note", "groups", "days", "band", "hours", "targets", "level", "linkable",
        "alt_counts", "after_cutoff", "keyword", "keyword_label", "alts_label", "mode", "unchecked", "alts", "t0_range", "days_any", "days_not", "regular", "alts_all", "answer_date", "answer", "url", "same_theme", "same_theme_center", "same_group", "same_group_center", "verdict", "month_at_proposal", "month_last", "reliable_at_proposal",
        "at_proposal", "n_at_proposal", "now", "n_now", "group_now", "same_time_other_days", "history_spans", "history_any_days",
        "n_months_any_days", "trend", "first_reliable", "closed_months", "after_new", "others"]
# 강좌 설명(15147992): 센터·강좌명·설명 → 종목 묶음
import csv, io, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vocab import group_of  # noqa: E402
RAW = os.path.join(os.path.dirname(PJ), "..", "원본", "15147992_스포츠센터 강좌 정보.csv")
desc = []
if os.path.exists(RAW):
    rows = list(csv.reader(io.StringIO(open(RAW, "rb").read().decode("cp949"))))[1:]
    for r in rows:
        cen = next((i for i, c in enumerate(CENTERS) if c.replace("올림픽", "")[:2] in r[0] or c == r[0]), None)
        if r[0].startswith("올림픽공원") or r[0] == "올림픽스포츠센터": cen = 1
        if r[0] == "올림픽수영장": cen = 0
        if cen is None: continue
        desc.append([cen, group_of(r[1], r[1]), r[1], re.sub(r"\s+", " ", r[2]).strip()[:300], r[3]])

props = [{k: m.get(k) for k in keep if k in m} for m in M]

meta = dict(
    built=datetime.date.today().isoformat(),
    centers=[dict(name=c, last=LAST[c], reliable_from=(REL[c][0] if REL[c] else None), dataset=DSID[c], dataset_title=DSTITLE[c]) for c in CENTERS],
    # 지금 강좌가 있는 종목(많은 순) 뒤에, 예전에만 있던 종목도 고를 수 있게 붙인다
    groups=[g for g, _ in Counter(c[1] for c in classes).most_common()] + sorted({x[1] for x in slots} - {c[1] for c in classes}),
    proposal_states=Counter(p["state"] for p in P),
    n_proposals=len(P),
    proposal_years=dict(sorted(Counter(p["date"][:4] for p in P).items())),
)
data = dict(meta=meta, classes=classes, slots=slots, proposals=props, desc=desc)
os.makedirs(SITE, exist_ok=True)
with open(os.path.join(SITE, "data.js"), "w") as f:
    f.write("window.DATA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("desc", len(desc), "classes", len(classes), "slots", len(slots), "proposals", len(props), "bytes", os.path.getsize(os.path.join(SITE, "data.js")))
