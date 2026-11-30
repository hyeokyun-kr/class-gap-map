"""raw 제안게시판 HTML → proposals.json (센터·상태·제목·본문·날짜·추천·답변). 사용: python3 parse_proposals.py <raw폴더> <출력json>"""
import glob, html, json, os, re, sys
RAW, OUT = sys.argv[1], sys.argv[2]
def clean(x): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).strip()
items = {}
for f in sorted(glob.glob(os.path.join(RAW, "list_*.html"))):
    s = open(f, encoding="utf-8").read()
    for m in re.finditer(r'<a href="/programProposal/(\d+)\?mid=a10201060000[^"]*" class="item">(.*?)</a>', s, re.S):
        b = m.group(2)
        g = lambda pat: (clean(re.search(pat, b, re.S).group(1)) if re.search(pat, b, re.S) else "")
        items[m.group(1)] = dict(id=int(m.group(1)), center=g(r'class="kind[^"]*">(.*?)</strong>'), state=g(r'class="state[^"]*">(.*?)</span>'),
                                 title=g(r'class="title">(.*?)</strong>'), date=g(r'class="date">(.*?)</span>'))
for pid, it in items.items():
    s = open(os.path.join(RAW, f"post_{int(pid):04d}.html"), encoding="utf-8").read()
    t = re.sub(r"<script.*?</script>|<style.*?</style>|<!--.*?-->", "", s, flags=re.S)
    txt = clean(re.sub(r"<[^>]+>", " | ", t))
    txt = re.sub(r"(\|\s*)+", "| ", txt)
    m = re.search(r"제안일 \| (\d{4}-\d{2}-\d{2} \d{2}:\d{2})", txt); it["datetime"] = m.group(1) if m else ""
    m = re.search(r"(?:현재 진행중인 단계 \| )?(논의중|논의완료|추진완료) \| (.*?) \| (?:답변 \| (\d{4}/\d{2}/\d{2} \d{2}:\d{2}) \| (.*?) \| )?목록 \|", txt)
    if m:
        it["stage"] = m.group(1); it["body"] = m.group(2).replace(" | ", " ").strip()
        it["answer_date"] = m.group(3) or ""; it["answer"] = (m.group(4) or "").replace(" | ", " ").strip()
    else:
        it["stage"] = it["body"] = it["answer_date"] = it["answer"] = ""
json.dump(sorted(items.values(), key=lambda x: x["id"]), open(OUT, "w"), ensure_ascii=False, indent=1)
print(len(items))
