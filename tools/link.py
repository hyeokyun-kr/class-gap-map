"""제안(conditions.json) ↔ 강좌 이력(course_versions.json) 연결, 제안별 '검토 메모' 생성.

메모는 사실만 적는다: 공개 시간표에 무엇이 언제 있었는지, 제안 뒤 무엇이 새로 보였는지, 다른 센터는 어떤지,
같은 취지의 제안이 몇 건인지. 수요를 수치로 추정하거나 개설을 권고하지 않는다.

v2(2026-11-18, codex 2차 사실 대조 반영)
- 강좌명에 '폐강'이 붙은 판은 '있음' 수에서 뺀다(공개 목록에는 올랐지만 운영 증거가 아님). 폐강 달은 따로 적는다.
- 기준월 뒤에 올라온 제안은 '제안 당시' 값을 비워 둔다(after_cutoff).
- '제안 뒤 새로 보인 강좌'의 유지 기간은 같은 강좌번호가 매달 이어진 기간으로 센다.
- keyword가 있으면 자유수영·자율이용 같은 시간 고정 프로그램도 본다.
- 주말 제안에 특정 요일(토/일)이 적혀 있으면 그 요일이 겹쳐야 한다.
사용: python3 link.py <build폴더> <proposals.json>  → <build>/memos.json, <build>/reliable_months.json
"""
import json, os, re, sys
from collections import defaultdict, Counter

B, PJ = sys.argv[1], sys.argv[2]
VALL = [v for v in json.load(open(os.path.join(B, "course_versions.json"))) if not v["bad"] and v["t0"] is not None]
V = [v for v in VALL if not v["nonclass"]]
COV = json.load(open(os.path.join(B, "coverage.json")))
C = json.load(open(os.path.join(B, "conditions.json")))
P = {p["id"]: p for p in json.load(open(PJ))}
LAST = COV["last_month"]
CENTERS = ["올림픽수영장", "올림픽공원스포츠센터", "분당올림픽스포츠센터", "일산올림픽스포츠센터"]
JUNK = re.compile(r"보관|사물함|락카|락커|피팅|주차")


def month_range(a, b):
    y, m = map(int, a.split("-")); y2, m2 = map(int, b.split("-")); out = []
    while (y, m) <= (y2, m2):
        out.append(f"{y:04d}-{m:02d}"); m += 1
        if m == 13: y, m = y + 1, 1
    return out


def mshift(m, k):
    y, mm = map(int, m.split("-")); n = y * 12 + mm - 1 + k
    return f"{n // 12:04d}-{n % 12 + 1:02d}"


def build_index(vs):
    """센터·월 → 그달 공개 시간표에 있던 강좌(강좌번호별 가장 늦게 시작한 판 1개)"""
    idx = defaultdict(dict)
    for v in sorted(vs, key=lambda v: v["start"]):
        for m in month_range(v["start"], v["eff_end"]):
            idx[(v["center"], m)][v["cid"]] = v
    return idx


alive_all = build_index([v for v in VALL if not JUNK.search(v["name"])])
# 강좌번호별 그달 최신판을 먼저 정하고, 그 최신판이 시간 고정 강좌일 때만 '강좌' 색인에 넣는다
alive = defaultdict(dict)
for key, d in alive_all.items():
    for cid, v in d.items():
        if not v["nonclass"]: alive[key][cid] = v


def idx(c):
    """시간·요일 조건이 없거나 프로그램 이름(keyword)이 정해진 제안은 시간 고정이 아닌 프로그램(자율이용·자유수영·패키지)까지 본다"""
    has_kw = c.get("keyword") or any(a.get("keyword") for a in c.get("alts", []))
    has_time = c.get("band") or c.get("hours") or c.get("days") or c.get("t0_range") or c.get("alts")
    return alive_all if (has_kw or not has_time) else alive


# 자료가 촘촘한 달: 강좌 수가 최근 12개월 중앙값의 절반 이상이고, 기준월에 있는 종목 묶음의 60% 이상이 보이는 달
reliable = {}
for c in CENTERS:
    ms = sorted(m for (cc, m) in alive if cc == c)
    counts = [len(alive[(c, m)]) for m in ms]
    recent = sorted(counts[-12:]); med = recent[len(recent) // 2] if recent else 0
    groups_last = {v["group"] for v in alive[(c, LAST[c])].values()}
    reliable[c] = {m for m, n in zip(ms, counts)
                   if n >= med * 0.5 and len({v["group"] for v in alive[(c, m)].values()} & groups_last) >= 0.6 * len(groups_last)}


def fmt_t(t): return f"{t // 60:02d}:{t % 60:02d}"


def band_ok(v, band, hours):
    t = v["t0"]
    if hours: return (t // 60) in hours
    if band == "새벽": return t < 8 * 60
    if band == "오전": return 5 * 60 <= t < 12 * 60
    if band == "낮": return 12 * 60 <= t < 18 * 60
    if band == "저녁": return t >= 18 * 60
    if band == "주말": return bool(set(v["days"]) & {"토", "일"})
    return True


KIDS = {"초등", "유아", "청소년", "연령지정"}
# '기초 08시'의 '초 0'을 학년으로 읽지 않도록: 앞 글자가 '기'가 아니고 뒤에 숫자·'시'·':'가 오지 않는 '초1~초6'만 학년으로 본다
KID_NAME = re.compile(r"초등|(?<!기)초\s?[1-6](?![0-9시:])|어린이|아동|키즈|유소년|주니어|쥬니어")
TEEN_NAME = re.compile(r"청소년|중학|고등|중고|유소년")


def target_ok(v, targets):
    """대상 조건. 성인·여성·시니어는 '미성년 전용이 아닌 강좌'까지 넓게 인정한다(전용반만 뜻하지 않음)."""
    if not targets: return True
    vt = set(v["targets"]); name = v["name"]
    young = bool(KID_NAME.search(name) or re.search(r"(?<![0-9])([3-9]|1[0-2])\s*세(?!\s*이상)", name) or "유아" in name)
    if "성인" in targets or "여성" in targets or "시니어" in targets:
        if (vt and vt <= KIDS) or young: return False
    if "여성" in targets and not ("여성" in vt or "여" in name): return False
    # 분당 자료는 초·중학생 강좌의 대상 열을 '청소년'으로 적는 경우가 많아 인정하되, '성인남여및청소년' 같은 일반 강좌는 뺀다
    minor_col = "청소년" in vt and "성인" not in vt
    if "초등" in targets and not (vt & {"초등", "연령지정"} or minor_col or KID_NAME.search(name)): return False
    if "초등" in targets and ("유아" in vt or "유아" in name) and not ("초등" in vt or KID_NAME.search(name)): return False
    if "유아" in targets and not ("유아" in vt or "유아" in name): return False
    if "청소년" in targets and "초등" not in targets and not ("연령지정" in vt or minor_col or TEEN_NAME.search(name)): return False
    return True


def level_ok(v, level):
    if not level: return True
    want = [w for w in level.split("·") if w not in ("신규",)] or ["신기초", "기초", "초급"]
    return bool(set(v.get("levels", [])) & set(want))


def _match_one(v, c, use_days, use_time):
    # 대안 안의 '여러 개 중 하나'(예: 저녁 또는 새벽, 화목 또는 월수금)
    if c.get("any"):
        rest = {k: x for k, x in c.items() if k != "any"}
        return any(_match_one(v, {**rest, **sub}, use_days, use_time) for sub in c["any"])
    if v["group"] not in c["groups"]: return False
    if c.get("keyword") and not re.search(c["keyword"], v["name"] + " " + v["sport"]): return False
    if c.get("regular") and v.get("seasonal"): return False
    if use_time:
        if c.get("t0_range"):
            lo, hi = c["t0_range"]
            if not (lo <= v["t0"] <= hi): return False
        elif not band_ok(v, c.get("band"), c.get("hours")): return False
    if use_days:
        if c.get("days"):
            if c.get("band") == "주말":
                if not (set(v["days"]) & set(c["days"])): return False
            elif set(v["days"]) != set(c["days"]): return False
        if c.get("days_any") and not (set(v["days"]) & set(c["days_any"])): return False
        if c.get("days_not") and "".join(v["days"]) in c["days_not"]: return False
        if c.get("n_days") and len(v["days"]) != c["n_days"]: return False
    if not target_ok(v, c.get("targets")): return False
    if not level_ok(v, c.get("level")): return False
    return True


def matches(v, c, use_days=True, use_time=True):
    """alts가 있으면 각 대안(기본 조건 위에 덮어쓴 조건) 중 하나라도 맞으면 참"""
    if c.get("alts"):
        base = {k: x for k, x in c.items() if k != "alts"}
        return any(_match_one(v, {**base, **alt}, use_days, use_time) for alt in c["alts"])
    return _match_one(v, c, use_days, use_time)


def supply(center, month, c, **kw):
    """그달 공개 시간표에서 조건에 맞고 '폐강' 표시가 없는 강좌"""
    return [v for v in idx(c).get((center, month), {}).values() if matches(v, c, **kw) and not v["closed"]]


def brief(v):
    days = "".join(v["days"]) + ("(" + "".join(v["days_opt"]) + ")" if v["days_opt"] else "")
    return dict(cid=v["cid"], name=v["name"], time=f"{fmt_t(v['t0'])}~{fmt_t(v['t1'] or v['t0'])}", days=days, cap=v["cap"], price=v["price"], closed=v["closed"])


def months_with(center, c, **kw):
    A = idx(c)
    return sorted(m for (cc, m) in A if cc == center and any(matches(v, c, **kw) and not v["closed"] for v in A[(cc, m)].values()))


def closed_months(center, c):
    A = idx(c)
    return sorted({m for (cc, m) in A if cc == center for v in A[(cc, m)].values() if matches(v, c) and v["closed"]})


def spans(ms):
    def n(s): y, m = map(int, s.split("-")); return y * 12 + m
    out = []
    for m in ms:
        if out and n(m) - n(out[-1][1]) == 1: out[-1][1] = m
        else: out.append([m, m])
    return out


def cid_until(center, cid, m, A, t0, days, c=None):
    """강좌번호 cid가 같은 시작 시각·요일로 m부터 매달 끊김 없이 공개 시간표 목록에 있던 마지막 달(폐강 표시 판 제외)"""
    until = m
    while True:
        nxt = mshift(until, 1)
        v = A.get((center, nxt), {}).get(cid)
        if v is None or v["closed"] or v["t0"] != t0 or v["days"] != days or (c is not None and not matches(v, c)): return until
        until = nxt


CBY = {c["id"]: c for c in C}
theme_members = defaultdict(list)
for c in C: theme_members[c.get("theme", "")].append(c["id"])

memos = []
for c in C:
    p = P[c["id"]]; center = c["center"]; last = LAST[center]
    pm = p["date"][:7]
    after_cutoff = pm > last
    m0 = None if after_cutoff else pm
    same = [i for i in theme_members[c.get("theme", "")] if i != c["id"]]
    memo = dict(id=c["id"], center=center, date=p["date"], state=p["state"], title=p["title"], kind=c.get("kind"), theme=c.get("theme"),
                note=c.get("note", ""), groups=c.get("groups", []), days=c.get("days", []), band=c.get("band"), hours=c.get("hours", []),
                targets=c.get("targets", []), level=c.get("level"), keyword=c.get("keyword"), linkable=c.get("linkable", False),
                mode=c.get("mode"), unchecked=c.get("unchecked", ""), keyword_label=c.get("keyword_label"), alts_label=c.get("alts_label"), alts=c.get("alts"), t0_range=c.get("t0_range"),
                days_any=c.get("days_any"), days_not=c.get("days_not"), regular=c.get("regular", False), alts_all=c.get("alts_all", False),
                answer_date=p.get("answer_date", ""), answer=p.get("answer", "")[:400],
                url=f"https://www.ksponco.or.kr/programProposal/{c['id']}?mid=a10201060000",
                same_theme=same, same_theme_center=[i for i in same if P[i]["center"] == center],
                same_group=[i for i in same if set(CBY[i].get("groups", [])) & set(c.get("groups", []))],
                same_group_center=[i for i in same if P[i]["center"] == center and set(CBY[i].get("groups", [])) & set(c.get("groups", []))])
    if c.get("verdict_override"):
        memo["verdict"] = c["verdict_override"]; memos.append(memo); continue
    if c.get("alts"):
        c = {**c, "groups": sorted({g for a in c["alts"] for g in a.get("groups", c.get("groups", []))} | set(c.get("groups", [])))}
    if c.get("linkable") and c.get("groups"):
        A = idx(c)
        at_prop = supply(center, m0, c) if m0 else []
        now = supply(center, last, c)
        any_time_now = [v for v in alive.get((center, last), {}).values() if v["group"] in c["groups"] and not v["closed"]]
        now_ids = {v["cid"] for v in now}
        same_time_other_days = [v for v in supply(center, last, c, use_days=False) if v["cid"] not in now_ids]
        hist = months_with(center, c); closed = closed_months(center, c)
        hist_any_days = months_with(center, c, use_days=False)
        first_rel = min(reliable[center]) if reliable[center] else None
        trend = {k: len(supply(center, mshift(m0, k), c)) for k in (-24, -12, 0)} if m0 else {}
        trend["last"] = len(now)
        # 제안 뒤 새로 보인 강좌: 제안월 이후 처음 나타난 (시작시각, 요일, 종목명) 자리. 유지 기간은 그 강좌번호 기준.
        after_new = []
        if m0:
            key = lambda v: (v["t0"], "".join(v["days"]), re.sub(r"[^가-힣A-Za-z]", "", v["sport"]))
            seen = {key(v) for m in hist if m <= m0 for v in A[(center, m)].values() if matches(v, c) and not v["closed"]}
            for m in hist:
                if m <= m0: continue
                for v in sorted(A[(center, m)].values(), key=lambda v: (v["t0"], v["cid"])):
                    if matches(v, c) and not v["closed"] and key(v) not in seen:
                        seen.add(key(v))
                        after_new.append(dict(month=m, until=cid_until(center, v["cid"], m, A, v["t0"], v["days"], c), data_start=(first_rel is not None and m <= first_rel), **brief(v)))
        others = {}
        for oc in CENTERS:
            if oc == center: continue
            s = supply(oc, LAST[oc], c)
            others[oc] = dict(month=LAST[oc], n=len(s), items=[brief(v) for v in s[:4]])
        alt_counts = None
        if c.get("alts"):
            base = {k: x for k, x in c.items() if k != "alts"}
            alt_counts = [dict(n_now=len(supply(center, last, {**base, **alt})), n_at=(len(supply(center, m0, {**base, **alt})) if m0 else None)) for alt in c["alts"]]
        memo.update(alt_counts=alt_counts, after_cutoff=after_cutoff, month_at_proposal=m0, month_last=last, reliable_at_proposal=(m0 in reliable[center]) if m0 else None,
                    at_proposal=[brief(v) for v in at_prop][:8], n_at_proposal=(len(at_prop) if m0 else None),
                    now=[brief(v) for v in now][:8], n_now=len(now),
                    group_now=len(any_time_now), same_time_other_days=[brief(v) for v in same_time_other_days][:6],
                    history_spans=spans(hist), history_any_days=spans(hist_any_days), n_months_any_days=len(hist_any_days), trend=trend,
                    first_reliable=first_rel, closed_months=closed, after_new=after_new[:8], others=others)
        real_new = [a for a in after_new if not a["data_start"]]
        if c.get("alts_all") and alt_counts:
            have_now = sum(1 for x in alt_counts if x["n_now"]); have_at = sum(1 for x in alt_counts if x["n_at"])
            if have_now == len(alt_counts): verdict = "지금은 같은 조건 강좌 있음"
            elif have_now: verdict = "요청한 반 중 일부만 지금 있음"
            elif hist: verdict = "지금은 없음 · 예전에 있었음"
            else: verdict = "자료 기간 내내 공개 시간표에 없음"
        elif c.get("mode") == "change":
            verdict = ("바꿔 달라는 강좌가 지금도 그대로" if now else "바꿔 달라는 조건의 강좌가 지금은 없음" if hist else "그 조건의 강좌가 자료에 없음")
        elif real_new: verdict = "제안 뒤 새로 생긴 강좌 있음"
        elif not now and not hist: verdict = "자료 기간 내내 공개 시간표에 없음"
        elif not now and not at_prop: verdict = "지금은 없음 · 예전에 있었음"
        elif at_prop and not now: verdict = "제안 때 있었고 지금은 없음"
        elif at_prop: verdict = "제안 때 이미 같은 조건 강좌 있음"
        else: verdict = "지금은 같은 조건 강좌 있음"
        memo["verdict"] = verdict
    elif c.get("verdict_override"):
        memo["verdict"] = c["verdict_override"]
    else:
        memo["verdict"] = "강좌 시간표로 확인할 수 없는 제안" if c.get("kind") in ("시설·운영", "등록방식", "문의·기타") else "종목 자료 없음"
    memos.append(memo)

json.dump(memos, open(os.path.join(B, "memos.json"), "w"), ensure_ascii=False, indent=1)
json.dump({c: sorted(reliable[c]) for c in CENTERS}, open(os.path.join(B, "reliable_months.json"), "w"), ensure_ascii=False)
print(Counter(m["verdict"] for m in memos))
