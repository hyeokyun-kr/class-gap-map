#!/bin/sh
# 전체 다시 굽기: 원본 CSV·제안게시판 → build/ → site/data.js
set -e
cd "$(dirname "$0")/.."
# 자료 폴더: 공개 저장소에서는 data/, 작업 폴더에서는 ../02_데이터 (R=경로 로 바꿀 수 있음)
if [ -z "$R" ]; then if [ -d data/원본 ]; then R=data; else R=../02_데이터; fi; fi
python3 -I tools/build_courses.py $R/원본 build
python3 -I tools/slots.py build
python3 -I tools/extract_conditions.py $R/제안게시판/proposals.json build/conditions.json $R/제안게시판/conditions_review.json
python3 -I tools/link.py build $R/제안게시판/proposals.json
python3 -I tools/build_site.py build $R/제안게시판/proposals.json site
python3 -I tools/stats.py build $R/제안게시판/proposals.json
