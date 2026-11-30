#!/bin/sh
# 공개 저장소(hyeokyun-kr/class-gap-map) 내용을 OUT 폴더에 맞춘다. OUT은 git 작업 사본.
# 사용: sh tools/make_repo.sh <OUT>
set -e
cd "$(dirname "$0")/.."
OUT="$1"; [ -n "$OUT" ] || { echo "OUT 필요"; exit 1; }
mkdir -p "$OUT/site" "$OUT/tools" "$OUT/data/제안게시판" "$OUT/data/원본"
rsync -a --delete --exclude '.DS_Store' site/ "$OUT/site/"
rsync -a --delete --exclude '.DS_Store' --exclude '__pycache__' tools/ "$OUT/tools/"
cp README.md "$OUT/README.md"
cp ../02_데이터/제안게시판/conditions_review.json "$OUT/data/제안게시판/"
touch "$OUT/site/.nojekyll"
printf '공공데이터포털에서 받은 강좌 CSV(cp949)를 이 폴더에 둡니다. 파일 이름은 받은 그대로(예: 15101610_올림픽수영장 강좌정보.csv).\n' > "$OUT/data/원본/README.txt"
cat > "$OUT/LICENSE" <<'LIC'
MIT License

Copyright (c) 2026 Hyeok Yun

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
LIC
printf '.DS_Store\n__pycache__/\nbuild/\ndata/원본/*.csv\ndata/제안게시판/raw/\ndata/제안게시판/proposals.json\n' > "$OUT/.gitignore"
echo "ok $OUT"
