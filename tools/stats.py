"""기획서에 넣을 숫자를 build 결과에서 뽑는다(손으로 옮겨 적지 않기 위해). 사용: python3 stats.py <build> <proposals.json> → <build>/stats.json"""
import json, os, sys, statistics
from collections import Counter
from datetime import datetime
B, PJ = sys.argv[1], sys.argv[2]
V = json.load(open(os.path.join(B, "course_versions.json")))
M = json.load(open(os.path.join(B, "memos.json")))
COV = json.load(open(os.path.join(B, "coverage.json")))
REL = json.load(open(os.path.join(B, "reliable_months.json")))
P = json.load(open(PJ))
out = {}
out["rows_by_center"] = Counter(v["center"] for v in V)
out["rows_total"] = len(V)
out["period_by_center"] = {c: [min(v["start"] for v in V if v["center"] == c and not v["bad"]), COV["last_month"][c]] for c in COV["last_month"]}
out["reliable_from"] = {c: (REL[c][0] if REL[c] else None) for c in REL}
out["courses_unique"] = len({(v["center"], v["cid"]) for v in V})
out["closed_flag_versions"] = sum(v["closed"] for v in V); out["new_flag_versions"] = sum(v["new"] for v in V)
out["proposals"] = len(P); out["states"] = Counter(p["state"] for p in P); out["years"] = Counter(p["date"][:4] for p in P)
out["first_date"] = min(p["date"] for p in P); out["last_date"] = max(p["date"] for p in P)
lags = [(datetime.strptime(p["answer_date"][:10], "%Y/%m/%d") - datetime.strptime(p["date"], "%Y-%m-%d")).days for p in P if p.get("answer_date")]
out["answered"] = len(lags); out["answer_lag_median"] = statistics.median(lags)
out["verdicts"] = Counter(m["verdict"] for m in M)
out["linkable"] = sum(1 for m in M if m.get("linkable") and m.get("month_last"))
out["themes"] = Counter(m["theme"] for m in M).most_common()
out["theme_none"] = Counter(m["theme"] for m in M if m["verdict"] == "자료 기간 내내 공개 시간표에 없음").most_common()
out["adopted"] = [dict(id=m["id"], title=m["title"], center=m["center"], date=m["date"], new=(m.get("after_new") or [None])[0], n_now=m.get("n_now")) for m in M if m["state"] == "추진완료"]
out["by_center"] = Counter(p["center"] for p in P)
json.dump(out, open(os.path.join(B, "stats.json"), "w"), ensure_ascii=False, indent=1, default=str)
print(json.dumps({k: out[k] for k in ["rows_total", "courses_unique", "proposals", "states", "answered", "answer_lag_median", "verdicts", "linkable", "period_by_center", "reliable_from"]}, ensure_ascii=False, default=str, indent=0))
print(out["themes"][:6]); print(out["theme_none"][:6])
