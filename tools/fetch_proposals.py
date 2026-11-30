"""한국체육산업개발 '프로그램운영제안' 게시판(공개)을 목록→상세 순서로 내려받아 raw HTML로 저장한다.
요청 사이 1초 쉼. 이미 받은 글은 건너뛰되, 답변이 끝나지 않았던 글은 다시 받는다.
사용: python3 fetch_proposals.py <저장폴더>"""
import os, re, sys, time, urllib.request
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
BASE = "https://www.ksponco.or.kr"
UA = {"User-Agent": "Mozilla/5.0", "Referer": BASE + "/programProposal?mid=a10201060000"}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read().decode("utf-8", "ignore")
ids, page = [], 1
while True:
    s = get(f"{BASE}/programProposal?mid=a10201060000&pageNum={page}")
    open(os.path.join(OUT, f"list_{page:02d}.html"), "w").write(s)
    found = [i for i in re.findall(r'href="/programProposal/(\d+)\?mid=a10201060000', s) if i not in ids]
    if not found: break
    ids += found; page += 1; time.sleep(1)
    if page > 40: break
print("list pages", page - 1, "ids", len(ids))
for i in ids:
    p = os.path.join(OUT, f"post_{int(i):04d}.html")
    # 이미 받은 글도 답변이 끝나지 않았던 글('논의중'·답변 없음)은 다시 받아 새 답변을 반영한다
    if os.path.exists(p):
        old = open(p, encoding="utf-8", errors="ignore").read()
        if ("논의완료" in old or "추진완료" in old) and "답변" in old: continue
    open(p, "w").write(get(f"{BASE}/programProposal/{i}?mid=a10201060000")); time.sleep(1)
print("done")
