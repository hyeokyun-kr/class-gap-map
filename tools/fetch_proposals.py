"""한국체육산업개발 '프로그램운영제안' 게시판(공개)을 목록→상세 순서로 내려받아 raw HTML로 저장한다.
요청 사이 1초 쉼. 사용: python3 fetch_proposals.py <저장폴더>"""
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
    if os.path.exists(p): continue
    open(p, "w").write(get(f"{BASE}/programProposal/{i}?mid=a10201060000")); time.sleep(1)
print("done")
