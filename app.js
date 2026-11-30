/* 강좌 빈칸 지도 — 서버 없이 data.js(window.DATA)만 읽는다. */
(function () {
  "use strict";
  const D = window.DATA;
  const CEN = D.meta.centers;
  const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
  const HOURS = []; for (let h = 6; h <= 22; h++) HOURS.push(h);
  const BANDS = [["새벽", 6, 7], ["오전", 8, 11], ["낮", 12, 17], ["저녁", 18, 22]];
  const KIDS = new Set(["초등", "유아", "청소년", "연령지정"]);
  const BOARD_URL = "https://www.ksponco.or.kr/programProposal?mid=a10201060000";
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ym = (m) => { if (!m) return ""; const [y, mm] = m.split("-"); return `${y}년 ${+mm}월`; };
  const hhmm = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  const won = (n) => (n ? n.toLocaleString("ko-KR") + "원" : "금액 없음");
  const short = (name) => name.replace("올림픽스포츠센터", "").replace("올림픽공원스포츠센터", "올림픽공원스포츠센터");
  const cname = (i) => CEN[i].name;
  const CSHORT = ["올림픽수영장", "올림픽공원", "분당", "일산"];
  const bandOf = (h) => (BANDS.find((b) => h >= b[1] && h <= b[2]) || [""])[0];

  // 원본 배열 → 객체
  const CLASSES = D.classes.map((c) => ({ ci: c[0], group: c[1], name: c[2], t0: c[3], t1: c[4], days: c[5], opt: c[6], targets: c[7], levels: c[8], cap: c[9], price: c[10], closed: c[11] }));
  const SLOTS = D.slots.map((s) => ({ ci: s[0], group: s[1], t0: s[2], days: s[3], runs: s[4], n: s[5], alive: !!s[6], closed: !!s[7], targets: s[8], name: s[9] }));
  const DESC = (D.desc || []).map((d) => ({ ci: d[0], group: d[1], name: d[2], text: d[3], url: d[4] }));
  const PROPS = D.proposals.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  const PBYID = Object.fromEntries(PROPS.map((p) => [p.id, p]));

  function targetOk(t, want) {
    if (!want) return true;
    const s = new Set(t || []);
    const kidsOnly = s.size > 0 && [...s].every((x) => KIDS.has(x));
    if (want === "성인" || want === "시니어") return !kidsOnly;
    if (want === "초등") return [...s].some((x) => x !== "유아" && KIDS.has(x));
    return true;
  }

  /* ---------------- 1. 시간표 찾기 ---------------- */
  const st = { group: "줌바·에어로빅", center: "1", target: "", sel: null, band: null };
  const qg = $("#q-group"), qc = $("#q-center"), qt = $("#q-target");
  const groupsWithProps = new Set(PROPS.flatMap((p) => p.groups || []));
  const groups = D.meta.groups.filter((g) => g !== "기타");
  qg.innerHTML = groups.map((g) => `<option${g === st.group ? " selected" : ""}>${esc(g)}</option>`).join("");
  qc.innerHTML = `<option value="all">4개 센터 모두</option>` + CEN.map((c, i) => `<option value="${i}"${String(i) === st.center ? " selected" : ""}>${esc(c.name)}</option>`).join("");
  const PRESETS = [
    ["올림픽공원 저녁 줌바", { group: "줌바·에어로빅", center: "1", target: "성인", sel: { d: 1, h: 19 } }],
    ["분당 저녁 요가", { group: "요가", center: "2", target: "성인", sel: { d: 1, h: 19 } }],
    ["올림픽수영장 수영", { group: "수영", center: "0", target: "성인", sel: { d: 0, h: 20 } }],
    ["일산 저녁 댄스", { group: "댄스", center: "3", target: "성인", sel: { d: 1, h: 19 } }],
  ];
  $("#presets").innerHTML = `조회 예시` + PRESETS.map((p, i) => `<button type="button" data-p="${i}">${esc(p[0])}</button>`).join("");
  $("#presets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-p]"); if (!b) return;
    Object.assign(st, PRESETS[+b.dataset.p][1], { band: null });
    qg.value = st.group; qc.value = st.center; qt.value = st.target; renderFind();
  });
  [qg, qc, qt].forEach((el) => el.addEventListener("change", () => { st.group = qg.value; st.center = qc.value; st.target = qt.value; st.sel = null; st.band = null; renderFind(); }));

  const inCenter = (ci) => st.center === "all" || String(ci) === st.center;
  const nowAt = (d, h) => CLASSES.filter((c) => c.group === st.group && inCenter(c.ci) && targetOk(c.targets, st.target) && c.days.includes(DAYS[d]) && Math.floor(c.t0 / 60) === h);
  const pastAt = (d, h) => SLOTS.filter((s) => !s.alive && s.group === st.group && inCenter(s.ci) && targetOk(s.targets, st.target) && s.days.includes(DAYS[d]) && Math.floor(s.t0 / 60) === h);
  function propTargetOk(p) {
    const t = p.targets || [];
    if (!st.target || !t.length) return true;
    if (st.target === "초등") return t.some((x) => ["초등", "청소년", "유아"].includes(x));
    return t.some((x) => ["성인", "여성", "시니어"].includes(x));
  }
  // 제안 조건(대안·시작 시각 범위·요일 조건 포함)이 이 종목·시간대(·요일)에 걸리는지
  const BAND_H = { 새벽: [6, 7], 오전: [8, 11], 낮: [12, 17], 저녁: [18, 22] };
  function condHits(c, band, day, hour) {
    const groups = c.groups || [];
    if (!groups.includes(st.group)) return false;
    const [b0, b1] = hour != null ? [hour, hour] : (BAND_H[band] || [0, 23]);
    if (band === "주말") return c.band === "주말" || [...(c.days || []), ...(c.days_any || [])].some((d) => d === "토" || d === "일");
    let timeOk;
    if (c.t0_range) timeOk = c.t0_range[0] <= b1 * 60 + 59 && c.t0_range[1] >= b0 * 60;
    else if ((c.hours || []).length) timeOk = c.hours.some((h) => h >= b0 && h <= b1);
    else if (c.band) timeOk = c.band === band || (c.band === "오전" && band === "새벽");
    else return false; // 시간 조건이 없는 제안은 시간대 칸에 올리지 않음
    if (!timeOk) return false;
    if (day != null) {
      const dd = DAYS[day];
      if ((c.days || []).length && !c.days.includes(dd)) return false;
      if ((c.days_any || []).length && !c.days_any.includes(dd)) return false;
    }
    return true;
  }
  function propHits(p, band, day, hour) {
    const base = { ...p }; delete base.alts;
    const conds = p.alts ? p.alts.map((a) => ({ ...base, ...a, groups: a.groups || p.groups })) : [p];
    // 대안 안의 '여러 개 중 하나'(any)를 풀어서 본다
    return conds.flatMap((c) => (c.any ? c.any.map((x) => { const y = { ...c, ...x }; delete y.any; return y; }) : [c])).some((c) => condHits(c, band, day, hour));
  }
  function propsFor(band, day, hour) {
    return PROPS.filter((p) => p.linkable && p.mode !== "change" && (st.center === "all" || p.center === cname(+st.center)) && propTargetOk(p) && propHits(p, band, day, hour));
  }

  function renderFind() {
    const cTxt = st.center === "all" ? "4개 센터" : cname(+st.center);
    const lasts = (st.center === "all" ? CEN : [CEN[+st.center]]).map((c) => `${c.name} ${ym(c.last)}`).join(", ");
    const lastsTxt = (st.center === "all" ? CEN : [CEN[+st.center]]).map((c) => `${st.center === "all" ? CSHORT[CEN.indexOf(c)] + " " : ""}${ym(c.last)}`).join(", ");
    $("#board-caption").innerHTML = `<b class="cap-t">${esc(cTxt)} / ${esc(st.group)}</b><span class="cap-s">자료 기준월 ${lastsTxt}. 접수 여부와 수강 자격은 센터 안내에서 확인하세요. 19:00 줄에는 19:00~19:59에 시작하는 강좌가 들어갑니다.${st.target === "성인" || st.target === "시니어" ? " 미성년 전용반은 빼고, 대상이 적혀 있지 않은 강좌는 포함합니다." : ""}</span>`;
    let html = `<colgroup><col class="c-time">${DAYS.map(() => "<col>").join("")}</colgroup>`;
    html += `<thead><tr><th scope="col">시간대</th>${DAYS.map((d, i) => `<th scope="col"${i > 4 ? ' class="we"' : ""}>${d}</th>`).join("")}</tr></thead><tbody>`;
    const wk = propsFor("주말").length;
    if (wk) html += `<tr class="band"><th colspan="8">주말 <button class="ask-btn" data-band="주말" type="button">주말 전체 제안 ${wk}건</button></th></tr>`;
    BANDS.forEach(([b, h0, h1]) => {
      const k = propsFor(b).length;
      html += `<tr class="band"><th colspan="8">${b} ${h0}~${h1}시${k ? ` <button class="ask-btn" data-band="${b}" type="button">${b} 전체 제안 ${k}건</button>` : ""}</th></tr>`;
      for (let h = h0; h <= h1; h++) {
        html += `<tr><th class="t" scope="row">${String(h).padStart(2, "0")}:00</th>`;
        DAYS.forEach((_, d) => {
          const now = nowAt(d, h), past = !now.length ? pastAt(d, h) : [];
          const sel = st.sel && st.sel.d === d && st.sel.h === h;
          let cls = "c", txt = "", n = "";
          if (now.length === 1) { cls += " now single"; txt = (now[0].t0 % 60 ? `${hhmm(now[0].t0)} ` : "") + now[0].name.replace(/(\d{1,2}:\d{2})/, " $1"); n = "1"; }
          else if (now.length > 1) { cls += " now many"; txt = `강좌 ${now.length}개`; n = `${now.length}개`; }
          else if (past.length) { const last = Math.max(...past.flatMap((s) => s.runs.map((r) => +r[1].slice(0, 4)))); cls += " past"; txt = `이전 (~${last})`; n = "이전"; }
          const label = `${DAYS[d]}요일 ${h}시대, ${now.length === 1 ? now[0].name : now.length ? `강좌 ${now.length}개` : past.length ? "과거 시간표에만 있음" : "강좌 없음"}`;
          html += `<td><button class="${cls}" type="button" data-d="${d}" data-h="${h}" aria-label="${label}" aria-selected="${!!sel}" title="${esc(txt)}"><span class="nm">${esc(txt)}</span><span class="n">${n}</span></button></td>`;
        });
        html += `</tr>`;
      }
    });
    $("#board").innerHTML = html + `</tbody>`;
    if (!st.sel && !st.band) {
      // 처음 열면 제안이 가장 많은 시간대의 칸 하나를 골라 보여 준다
      const best = BANDS.map(([b, h0]) => [b, h0, propsFor(b).length]).sort((a, b) => b[2] - a[2])[0];
      if (best && best[2]) { const h = best[1] + (best[0] === "저녁" ? 1 : 0); st.sel = { d: 1, h }; }
      else st.sel = { d: 0, h: 19 };
      $("#board").querySelector(`[data-d="${st.sel.d}"][data-h="${st.sel.h}"]`)?.setAttribute("aria-selected", "true");
    }
    st.band ? renderBand(st.band) : renderCell(st.sel.d, st.sel.h);
  }
  $("#board").addEventListener("click", (e) => {
    const c = e.target.closest(".c"); const chip = e.target.closest(".ask-btn");
    if (c) { st.sel = { d: +c.dataset.d, h: +c.dataset.h }; st.band = null; $("#board").querySelectorAll(".c").forEach((x) => x.setAttribute("aria-selected", x === c)); renderCell(st.sel.d, st.sel.h); }
    if (chip) { st.band = chip.dataset.band; renderBand(st.band); }
    if ((c || chip) && window.innerWidth < 980) $("#cell").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  const multi = () => st.center === "all";
  function classTable(xs) {
    if (!xs.length) return "";
    return `<table class="mini"><thead><tr>${multi() ? "<th>센터</th>" : ""}<th>시간·요일</th><th>강좌명</th><th>정원</th><th>금액</th></tr></thead><tbody>${xs.slice(0, 12).map((c) => `<tr>${multi() ? `<td>${esc(CSHORT[c.ci])}</td>` : ""}<td>${hhmm(c.t0)}~${hhmm(c.t1)}<br>${esc(c.days)}${c.opt ? `(${esc(c.opt)})` : ""}</td><td class="nm">${esc(c.name)}</td><td class="num">${c.cap ?? "-"}</td><td class="num">${c.price ? c.price.toLocaleString("ko-KR") : "-"}</td></tr>`).join("")}</tbody></table>${xs.length > 12 ? `<p class="more">외 ${xs.length - 12}개는 다른 대상·센터로 좁혀 보세요.</p>` : ""}`;
  }
  function pastTable(xs) {
    return `<table class="mini"><thead><tr>${multi() ? "<th>센터</th>" : ""}<th>시간·요일</th><th>강좌명</th><th>운영 기간</th></tr></thead><tbody>${xs.slice(0, 8).map((s) => `<tr>${multi() ? `<td>${esc(CSHORT[s.ci])}</td>` : ""}<td>${hhmm(s.t0)}<br>${esc(s.days)}</td><td class="nm">${esc(s.name)}${s.closed ? " (강좌명에 '폐강')" : ""}</td><td>${s.runs.map((r) => `${r[0].replace("-", ".")}~${r[1].replace("-", ".")}`).join("<br>")}</td></tr>`).join("")}</tbody></table>`;
  }
  function propTableAll(xs) { return `<table class="mini"><thead><tr><th>제안 글</th><th>제안일</th><th>처리</th></tr></thead><tbody>${xs.map((p) => `<tr><td><a href="#" data-goto="${p.id}">${esc(p.title)}</a></td><td class="num">${p.date}</td><td class="st">${esc(p.state)}</td></tr>`).join("")}</tbody></table>`; }
  function propTable(xs) {
    return `<table class="mini"><thead><tr><th>제안 글</th><th>제안일</th><th>처리</th></tr></thead><tbody>${xs.slice(0, 8).map((p) => `<tr><td><a href="#" data-goto="${p.id}">${esc(p.title)}</a>${multi() ? `<br><span class="nm">${esc(p.center)}</span>` : ""}</td><td class="num">${p.date}</td><td class="st">${esc(p.state)}</td></tr>`).join("")}</tbody></table>${xs.length > 8 ? `<p class="more">외 ${xs.length - 8}건</p>` : ""}`;
  }

  function renderCell(d, h) {
    const now = nowAt(d, h), past = pastAt(d, h);
    const band = bandOf(h);
    const asksBand = propsFor(band, d);
    const exactC = (a) => a.t0_range || (a.hours || []).length || (a.any || []).some(exactC);
    const exact = (p) => (p.hours || []).length || p.t0_range || (p.alts || []).some(exactC);
    const asks = asksBand.filter((p) => exact(p) && propHits(p, band, d, h));
    const asksWide = asksBand.filter((p) => !exact(p));
    const sameHourOther = DAYS.map((_, dd) => dd).filter((dd) => dd !== d && nowAt(dd, h).length).map((dd) => DAYS[dd]);
    const near = [h - 1, h + 1].filter((x) => x >= 6 && x <= 22 && nowAt(d, x).length).map((x) => `${x}시`);
    const scope = (st.center === "all" ? CEN : [CEN[+st.center]]);
    let html = `<h2>${DAYS[d]}요일 ${h}시대 ${esc(st.group)}</h2><p class="sub">${st.center === "all" ? "4개 센터" : esc(cname(+st.center))} / 대상 ${st.target ? esc(qt.selectedOptions[0].text) : "전체"}</p>`;
    if (now.length) {
      html += `<span class="state s-now">최근 공개 시간표 강좌 ${now.length}개</span>${classTable(now)}`;
    } else if (past.length) {
      html += `<span class="state s-past">과거 시간표에만 있음</span>${pastTable(past)}`;
    } else {
      html += `<span class="state s-none">확인 기간 내 강좌 없음<small>${scope.map((c) => `${multi() ? CSHORT[CEN.indexOf(c)] + " " : ""}${ym(c.reliable_from)}~${ym(c.last)}`).join(", ")}</small></span>`;
    }
    if (!now.length && (sameHourOther.length || near.length)) {
      html += `<h3>가까운 대안</h3><table class="mini"><tbody>`;
      if (sameHourOther.length) html += `<tr><th>${h}시대 다른 요일</th><td>${sameHourOther.join(", ")}</td></tr>`;
      if (near.length) html += `<tr><th>${DAYS[d]}요일 앞뒤 시간</th><td>${near.join(", ")}</td></tr>`;
      html += `</tbody></table>`;
    }
    html += `<h3>${DAYS[d]}요일 ${h}시대 제안 ${asks.length}건</h3>`;
    html += asks.length ? propTable(asks) : `<p class="hint">없음</p>`;
    if (asksWide.length) html += `<h3>${DAYS[d]}요일 ${band} 제안 ${asksWide.length}건 (시작 시각 미지정)</h3>${propTable(asksWide)}`;
    html += `<p class="hint">요일을 지정하지 않은 글도 포함합니다. 건수는 게시글 수입니다.</p>`;
    const ds = DESC.filter((x) => x.group === st.group && inCenter(x.ci));
    if (ds.length) html += `<h3>센터 안내</h3><details class="desc"><summary>강좌 소개 ${ds.length}개</summary>${ds.slice(0, 6).map((x) => `<p><b>${esc(x.name)}</b> (${esc(CSHORT[x.ci])}) ${esc(x.text)}</p>`).join("")}</details>`;
    if (!now.length) {
      const opts = st.center === "all" ? CEN.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join("") : "";
      html += `<h3 id="draft-heading">강좌 개설 제안</h3>`;
      html += opts ? `<label class="f" style="margin-bottom:8px"><span>제안할 센터</span><select id="draft-center">${opts}</select></label>` : "";
      html += `<div class="btn-row"><button class="btn btn-main" id="make-draft" type="button">제안 초안 만들기</button></div><div id="draft-box"></div>`;
    }
    $("#cell").innerHTML = html;
    $("#make-draft")?.addEventListener("click", () => {
      const ci = st.center === "all" ? +$("#draft-center").value : +st.center;
      const txt = draftText(ci, d, h);
      $("#draft-box").innerHTML = `<textarea class="draft" id="draft" aria-label="만든 제안 글(고쳐 쓸 수 있음)">${esc(txt)}</textarea>
        <div class="btn-row"><button class="btn btn-main" id="copy-draft" type="button">글 복사</button><a class="btn btn-line" href="${BOARD_URL}" target="_blank" rel="noopener">기관 제안 게시판 열기</a></div>
        <p class="hint">초안을 고쳐 쓴 뒤 복사해 기관 게시판에 직접 등록하세요.</p>`;
      const ta = $("#draft"); ta.style.height = ta.scrollHeight + 4 + "px";
      $("#copy-draft").addEventListener("click", () => copy($("#draft").value, $("#copy-draft"), "복사됨"));
    });
  }

  function draftText(ci, d, h) {
    const c = CEN[ci];
    const here = CLASSES.filter((x) => x.ci === ci && x.group === st.group && targetOk(x.targets, st.target));
    const times = [...new Set(here.map((x) => `${hhmm(x.t0)} ${x.days}`))].sort().slice(0, 8);
    const past = SLOTS.filter((s) => !s.alive && s.ci === ci && s.group === st.group && targetOk(s.targets, st.target) && s.days.includes(DAYS[d]) && Math.floor(s.t0 / 60) === h);
    const keep = SLOTS.filter((s) => s.alive && s.ci === ci && s.group === st.group && targetOk(s.targets, st.target) && Math.floor(s.t0 / 60) === h).sort((a, b) => b.n - a.n)[0];
    const asks = PROPS.filter((p) => p.linkable && p.mode !== "change" && p.center === c.name && propTargetOk(p) && propHits(p, bandOf(h), d));
    const others = CEN.map((cc, i) => [i, CLASSES.filter((x) => x.ci === i && i !== ci && x.group === st.group && targetOk(x.targets, st.target) && x.days.includes(DAYS[d]) && Math.floor(x.t0 / 60) === h)]).filter((x) => x[1].length);
    const L = [];
    L.push(`${c.name}에 ${st.group} ${DAYS[d]}요일 ${h}시대 강좌 개설을 제안합니다.`);
    L.push("");
    L.push(`- ${ym(c.last)} 공개 시간표 기준, 이 센터의 ${st.group} 강좌는 ${times.length ? times.join(", ") + (here.length > times.length ? " 등" : "") + "에 있고" : "없고"}, ${DAYS[d]}요일 ${h}시대에는 없습니다.`);
    if (past.length) L.push(`- 이 시간대에는 예전에 ${past.map((s) => `'${s.name}'(${s.runs.map((r) => `${ym(r[0])}~${ym(r[1])}`).join(", ")})`).join(", ")}이 있었습니다.`);
    else L.push(`- 공개 자료로 확인한 기간(${ym(c.reliable_from)}~${ym(c.last)}) 동안 이 시간대에 같은 종목 강좌는 없었습니다.`);
    if (keep) L.push(`- 같은 ${h}시대에 ${keep.days} 반('${keep.name}')은 ${ym(keep.runs[keep.runs.length - 1][0])}부터 ${ym(c.last)}까지 이어지고 있습니다. 다른 요일에도 같은 시간대 수요가 있을 수 있습니다.`);
    if (asks.length) L.push(`- 이 게시판에 같은 종목의 ${DAYS[d]}요일 ${bandOf(h)} 시간대를 바란 제안 글이 ${asks.length}건 있었습니다(가장 최근 ${asks[0].date}).`);
    if (others.length) L.push(`- 다른 센터에는 같은 요일·시간대 강좌가 있습니다: ${others.map(([i, xs]) => `${CEN[i].name} ${xs.length}개(${ym(CEN[i].last)} 시간표)`).join(", ")}.`);
    L.push("");
    L.push(`근거: 한국체육산업개발주식회사_${c.dataset_title}(공공데이터포털 ${c.dataset}), 프로그램운영제안 게시판 공개 목록. '강좌 빈칸 지도'로 정리함.`);
    return L.join("\n");
  }

  function renderBand(b) {
    const asks = propsFor(b);
    $("#cell").innerHTML = `<h2>${esc(st.group)} ${b} 전체 제안</h2><p class="sub">${st.center === "all" ? "4개 센터" : esc(cname(+st.center))} / ${asks.length}건</p>${propTableAll(asks)}<p class="hint">제목을 누르면 '제안 검토'에서 근거 메모를 봅니다.</p>`;
  }

  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-goto]"); if (!a) return;
    e.preventDefault(); showView("review"); selectProp(+a.dataset.goto);
  });

  function copy(text, btn, done) {
    const show = (msg) => { const t = btn.dataset.label || btn.textContent; btn.dataset.label = t; btn.textContent = msg; setTimeout(() => (btn.textContent = t), 2400); };
    const ok = () => show(done);
    const fail = () => show("복사 실패: 본문을 선택해 복사하세요");
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(ok, () => fallback());
    else fallback();
    function fallback() { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); let r = false; try { r = document.execCommand("copy"); } catch (_) { r = false; } ta.remove(); r ? ok() : fail(); }
  }

  /* ---------------- 2. 제안 검토 ---------------- */
  const VERDICT_CLASS = { "제안 뒤 새로 생긴 강좌 있음": "s-new", "자료 기간 내내 공개 시간표에 없음": "s-none", "지금은 없음 · 예전에 있었음": "s-past", "제안 때 이미 같은 조건 강좌 있음": "s-now", "지금은 같은 조건 강좌 있음": "s-now", "제안 때 있었고 지금은 없음": "s-past", "바꿔 달라는 강좌가 지금도 그대로": "s-none", "바꿔 달라는 조건의 강좌가 지금은 없음": "s-new", "그 조건의 강좌가 자료에 없음": "s-past", "공개 자료로 확인할 수 없는 제안": "s-past", "요청한 반 중 일부만 지금 있음": "s-past" };
  const VERDICT_LABEL = { "제안 뒤 새로 생긴 강좌 있음": "제안 이후 처음 확인", "자료 기간 내내 공개 시간표에 없음": "확인한 기간 내내 없음", "지금은 없음 · 예전에 있었음": "예전에만 있었음", "제안 때 이미 같은 조건 강좌 있음": "제안 때 이미 있었음", "지금은 같은 조건 강좌 있음": "최근 시간표에 있음", "제안 때 있었고 지금은 없음": "제안 때 있었고 지금은 없음", "바꿔 달라는 강좌가 지금도 그대로": "변경 대상 강좌 그대로", "바꿔 달라는 조건의 강좌가 지금은 없음": "바꿔 달라는 강좌가 지금은 없음", "그 조건의 강좌가 자료에 없음": "그 조건의 강좌가 자료에 없음", "공개 자료로 확인할 수 없는 제안": "공개 자료로 확인 불가", "요청한 반 중 일부만 지금 있음": "요청한 반 중 일부만 있음", "강좌 시간표로 확인할 수 없는 제안": "시설·운영 제안", "종목 자료 없음": "공개 자료에 없는 종목" };
  const rc = $("#r-center"), rs = $("#r-state"), rv = $("#r-verdict"), rq = $("#r-search");
  rc.innerHTML = `<option value="">전체</option>` + CEN.map((c, i) => `<option value="${esc(c.name)}">${esc(CSHORT[i])}</option>`).join("");
  rs.innerHTML = `<option value="">전체</option>` + ["논의중", "논의완료", "추진완료"].map((s) => `<option>${s}</option>`).join("");
  rv.innerHTML = `<option value="">전체</option>` + Object.keys(VERDICT_LABEL).map((v) => `<option value="${esc(v)}">${esc(VERDICT_LABEL[v])}</option>`).join("");
  let curId = null;
  [rc, rs, rv].forEach((el) => el.addEventListener("change", renderList)); rq.addEventListener("input", renderList);

  function renderList() {
    const q = rq.value.trim();
    const xs = PROPS.filter((p) => (!rc.value || p.center === rc.value) && (!rs.value || p.state === rs.value) && (!rv.value || p.verdict === rv.value) && (!q || p.title.includes(q)));
    if (!xs.length && curId != null) $("#memo").innerHTML = "";
    $("#r-list").innerHTML = xs.map((p) => `<tr aria-current="${p.id === curId}"><td><button type="button" data-id="${p.id}">${esc(p.title)}<span class="r-sub">${esc(CSHORT[CEN.findIndex((c) => c.name === p.center)])} ${p.date}</span></button></td><td class="m hide-s">${esc(CSHORT[CEN.findIndex((c) => c.name === p.center)])}</td><td class="m hide-s">${p.date}</td><td class="v"><span class="vt ${VERDICT_CLASS[p.verdict] || "s-past"}">${esc(VERDICT_LABEL[p.verdict] || p.verdict)}</span></td></tr>`).join("") || `<tr><td colspan="4" class="m">조건에 맞는 제안이 없습니다. 필터나 검색어를 바꿔 보세요.</td></tr>`;
  }
  $("#r-list").addEventListener("click", (e) => { const b = e.target.closest("button[data-id]"); if (b) selectProp(+b.dataset.id); });

  function cBrief(x) { return `${hhmm0(x.time)} ${esc(x.days)} '${esc(x.name)}'`; }
  function hhmm0(t) { return esc(t.split("~")[0]); }
  function spansTxt(sp) { return (sp || []).map((r) => (r[0] === r[1] ? ym(r[0]) : `${ym(r[0])}~${ym(r[1])}`)).join(", "); }
  function condTxt(p) {
    const a = [];
    (p.groups || []).forEach((g) => a.push(g));
    if ((p.days || []).length) a.push(p.days.join(""));
    if ((p.days_any || []).length) a.push(`${p.days_any.join("")} 중 하루 이상`);
    if ((p.days_not || []).length) a.push(`${p.days_not.join("·")}반 제외`);
    if (p.t0_range) a.push(`${hhmm(p.t0_range[0])}~${hhmm(p.t0_range[1])} 시작`);
    else if ((p.hours || []).length) a.push(p.hours.map((h) => h + "시").join("·"));
    else if (p.band) a.push(p.band);
    if (p.alts && p.alts_label) a.push((p.alts_all ? "모두 필요: " : "대안(하나라도): ") + p.alts_label);
    else if (p.alts) a.push("대안: " + p.alts.map((x) => [x.keyword ? `'${x.keyword}'` : "", (x.days_any || []).join(""), x.t0_range ? hhmm(x.t0_range[0]) + (x.t0_range[1] !== x.t0_range[0] ? "~" + hhmm(x.t0_range[1]) : "") : "", (x.targets || []).join("")].filter(Boolean).join(" ")).join(" / "));
    if (p.regular) a.push("방학특강 제외");
    (p.targets || []).forEach((t) => a.push(t));
    if (p.level) a.push(p.level);
    if (p.keyword) a.push(`강좌명 조건: ${p.keyword_label || kwText(p.keyword)}`);
    return a;
  }

  function kwText(k) {
    // 정규식을 사람이 읽는 말로: (?=.*A)(?=.*B) → A 그리고 B, A.*B|B.*A → A와 B, | → 또는
    const ands = [...k.matchAll(/\(\?=\.\*\(?([^)]*)\)?\)/g)].map((m) => m[1].replace(/\|/g, "·"));
    if (ands.length) return ands.map((x) => `'${x}'`).join(" 그리고 ");
    const pair = k.match(/^([^.|()]+)\.\*\(?([^)]+?)\)?\|/);
    if (pair) return `'${pair[1]}'와 '${pair[2].replace(/\|/g, "·")}' 함께`;
    return k.replace(/\\s\?| \?|\?/g, "").replace(/:\?/g, ":").split("|").map((x) => `'${x}'`).join(" 또는 ");
  }

  function selectProp(id) {
    curId = id; renderList();
    const p = PBYID[id]; if (!p) return;
    const c = CEN.find((x) => x.name === p.center);
    let h = `<h2>${esc(p.title)}</h2><p class="sub">${esc(p.center)} | 제안일 ${p.date} | 처리상태 ${esc(p.state)} | <a href="${esc(p.url)}" target="_blank" rel="noopener">게시판 원문</a></p>`;
    h += `<span class="state ${VERDICT_CLASS[p.verdict] || "s-past"}">${esc(VERDICT_LABEL[p.verdict] || p.verdict)}</span>`;
    h += `<p class="cond"><b>비교 조건</b> ${esc(condTxt(p).join(", "))}${p.note ? `<br><b>제안 요지</b> ${esc(p.note)}` : ""}</p>`;
    if (p.unchecked) h += `<p class="hint">확인하지 못한 조건: ${esc(p.unchecked)}</p>`;
    if (p.mode === "change") h += `<p class="hint">이 제안은 지금 있는 강좌를 바꿔 달라는 요청입니다. 아래 '같은 조건 강좌'는 바꿔 달라는 대상 강좌를 셉니다.</p>`;
    const facts = [];
    if (p.linkable && p.month_last) {
      if (p.reliable_at_proposal === false) facts.push(["자료 주의", `${esc(p.center)}의 비교 시작월은 ${ym(c.reliable_from)}입니다. 제안 당시(${ym(p.month_at_proposal)}) 시간표는 일부만 확인됩니다.`]);
      if (p.after_cutoff) facts.push(["제안 당시", `제안한 달(${ym(p.date.slice(0, 7))})의 공개 시간표는 아직 자료에 없어 확인할 수 없습니다. 아래 '최근 공개 시간표'는 제안보다 앞선 달입니다.`]);
      else facts.push([`제안 당시 (${ym(p.month_at_proposal)} 공개 시간표)`, p.n_at_proposal ? `같은 조건 강좌 ${p.n_at_proposal}개: ${p.at_proposal.slice(0, 4).map(cBrief).join(", ")}` : "같은 조건 강좌 없음"]);
      facts.push([`최근 공개 시간표 (${ym(p.month_last)})`, p.n_now ? `같은 조건 강좌 ${p.n_now}개: ${p.now.slice(0, 4).map(cBrief).join(", ")}` : `같은 조건 강좌 없음 (같은 종목 전체로는 ${p.group_now}개)`]);
      if ((p.same_time_other_days || []).length) facts.push(["같은 시간대, 다른 요일", p.same_time_other_days.slice(0, 4).map(cBrief).join(", ") + (p.n_months_any_days ? `. 요일을 따지지 않으면 이 시간대 ${esc((p.groups || [])[0])} 강좌는 ${spansTxt(p.history_any_days)} 동안 있었습니다(${p.n_months_any_days}개월).` : "")]);
      facts.push(["같은 조건 강좌가 있던 기간", (p.history_spans || []).length ? spansTxt(p.history_spans) + ((p.closed_months || []).length ? `. 강좌명에 '폐강' 표시: ${ym(p.closed_months[0])}${p.closed_months.length > 1 ? ` 외 ${p.closed_months.length - 1}개월` : ""}` : "") : `확인한 기간(${ym(c.reliable_from)}~${ym(p.month_last)}) 동안 없음`]);
      if ((p.after_new || []).length) facts.push(["제안 이후 처음 확인한 강좌", p.after_new.slice(0, 4).map((a) => `${ym(a.month)} ${cBrief(a)}${a.until && a.until !== a.month ? `, ${ym(a.until)}까지 매월 공개 시간표에서 확인` : " (그달 시간표에만 있음)"}${a.data_start ? " (비교에 쓴 첫 달에 확인돼 실제 개설은 더 이를 수 있음)" : ""}`).join(", ")]);
      if (p.alt_counts && p.alts_label) {
        const names = p.alts_label.split(" / ");
        facts.push(["대안별 최근 강좌 수", p.alt_counts.map((x, i) => `${esc((names[i] || "대안 " + (i + 1)).replace(/ 중 하나$/, ""))} ${x.n_now}개`).join(" · ")]);
      }
      const oth = Object.entries(p.others || {}).filter(([, v]) => v.n);
      facts.push(["다른 센터", oth.length ? oth.map(([k, v]) => `${esc(k)} ${v.n}개(${ym(v.month)}${k === "올림픽공원스포츠센터" ? ", 종료일 추정 적용" : ""})`).join(", ") : "다른 센터에도 같은 조건 강좌 없음"]);
    } else {
      facts.push(["강좌 시간표 대조", p.verdict === "종목 자료 없음" ? "공개 강좌 자료에 이 종목이 없습니다." : p.verdict === "공개 자료로 확인할 수 없는 제안" ? "강좌 자료만으로는 제안한 프로그램과 같은 강좌인지 가릴 수 없습니다." + (p.note ? ` (${esc(p.note)})` : "") : "시설·등록 방식·운영에 관한 제안이라 강좌 시간표로 확인할 수 없습니다."]);
    }
    const sg = (p.same_group || []).map((i) => PBYID[i]).filter(Boolean);
    const sgc = sg.filter((x) => x.center === p.center);
    const sta = (p.same_theme || []).length;
    const linkList = (xs) => xs.slice(0, 5).map((x) => `<a href="#" data-goto="${x.id}">${esc(x.title)}</a>(${esc(x.center === p.center ? "" : x.center + ", ")}${x.date.slice(0, 7)})`).join(", ");
    facts.push(["같은 유형·종목의 제안", sg.length ? `${sg.length}건 (이 센터 ${sgc.length}건): ${linkList(sgc.concat(sg.filter((x) => x.center !== p.center)))}` : "없음"]);
    if (sta > sg.length) facts.push([`같은 유형의 제안 (${esc(p.theme)})`, `전체 종목 ${sta}건`]);
    h += `<table class="facts"><tbody>${facts.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join("")}</tbody></table>`;
    if (p.linkable && p.month_last) h += timeline(p, c);
    if (p.answer) h += `<h3>기관 답변 (${esc(p.answer_date.slice(0, 10))})</h3><p class="answer">${esc(p.answer.slice(0, 260))}${p.answer.length > 260 ? "…" : ""}</p>`;
    h += `<div class="btn-row"><button class="btn btn-main" id="copy-memo" type="button">검토 메모 복사</button></div>`;
    $("#memo").innerHTML = h;
    $("#copy-memo").addEventListener("click", () => copy(memoText(p, facts), $("#copy-memo"), "복사됨"));
  }

  function memoText(p, facts) {
    const strip = (s) => s.replace(/<[^>]+>/g, "");
    const extra = [];
    if (p.note) extra.push(`제안 요지: ${p.note}`);
    if (p.unchecked) extra.push(`확인하지 못한 조건: ${p.unchecked}`);
    if (p.mode === "change") extra.push("이 제안은 지금 있는 강좌를 바꿔 달라는 요청이며, 아래 '같은 조건 강좌'는 바꿔 달라는 대상 강좌를 셈.");
    return [`[검토 메모] ${p.title} (${p.center}, ${p.date})`, `근거 판정: ${VERDICT_LABEL[p.verdict] || p.verdict}`, `조건: ${condTxt(p).join(", ")}`, ...extra, ...facts.map(([k, v]) => `- ${strip(k)}: ${strip(v)}`), `원문: ${p.url}`, `자료: 한국체육산업개발 강좌정보(공공데이터포털), 강좌 빈칸 지도`].join("\n");
  }

  function timeline(p, c) {
    const toN = (m) => { const [y, mm] = m.split("-").map(Number); return y * 12 + mm - 1; };
    const pm = p.date.slice(0, 7);
    const all = [...(p.history_any_days || []).flat(), ...(p.history_spans || []).flat(), pm, c.reliable_from, p.month_last].filter(Boolean);
    const lo = Math.min(...all.map(toN)), hi = Math.max(...all.map(toN)) + 1;
    const W = 640, X0 = 120, X1 = W - 10, sx = (n) => X0 + ((n - lo) / Math.max(1, hi - lo)) * (X1 - X0);
    const bar = (sp, y, col) => (sp || []).map((r) => `<rect x="${sx(toN(r[0]))}" y="${y}" width="${Math.max(2, sx(toN(r[1]) + 1) - sx(toN(r[0])))}" height="12" rx="2" fill="${col}"/>`).join("");
    let ticks = "";
    for (let y = Math.ceil(lo / 12); y * 12 <= hi; y++) ticks += `<line x1="${sx(y * 12)}" x2="${sx(y * 12)}" y1="14" y2="66" stroke="#E6EAEE"/><text x="${sx(y * 12) + 2}" y="78" font-size="11" fill="#7A8794">${y}</text>`;
    const px = sx(toN(pm));
    return `<svg class="timeline" viewBox="0 0 ${W} 84" role="img" aria-label="같은 조건 강좌가 공개 시간표에 있던 기간">
      ${ticks}
      <rect x="${sx(toN(c.reliable_from))}" y="16" width="${Math.max(0, sx(toN(p.month_last) + 1) - sx(toN(c.reliable_from)))}" height="48" fill="#F4F6F8"/>
      <text x="0" y="28" font-size="12" fill="#4A5866">같은 시간대(요일 무관)</text>${bar(p.history_any_days, 18, "#BCD0EE")}
      <text x="0" y="52" font-size="12" fill="#4A5866">제안과 같은 조건</text>${bar(p.history_spans, 42, "#1F5FBF")}
      <line x1="${px}" x2="${px}" y1="10" y2="68" stroke="#F2C230" stroke-width="3"/><text x="${Math.min(px + 4, W - 60)}" y="11" font-size="11" fill="#6B5200">제안</text>
    </svg><p class="hint tl-note">회색 영역은 비교 기준 기간(${ym(c.reliable_from)}~${ym(p.month_last)}), 노란 선은 제안월입니다.</p>
    <table class="mini tl-text"><tbody><tr><th>제안월</th><td>${ym(pm)}</td></tr><tr><th>비교 기준 기간</th><td>${ym(c.reliable_from)}~${ym(p.month_last)}</td></tr><tr><th>같은 시간대(요일 무관)</th><td>${spansTxt(p.history_any_days) || "없음"}</td></tr><tr><th>제안과 같은 조건</th><td>${spansTxt(p.history_spans) || "없음"}</td></tr></tbody></table>`;
  }

  /* ---------------- 3. 한눈에 보기 ---------------- */
  function renderOverview() {
    const n = PROPS.length, link = PROPS.filter((p) => p.linkable && p.month_last);
    const vc = (v) => PROPS.filter((p) => p.verdict === v).length;
    const states = D.meta.proposal_states;
    const themes = {};
    PROPS.forEach((p) => { (themes[p.theme] = themes[p.theme] || []).push(p); });
    const order = Object.entries(themes).sort((a, b) => b[1].length - a[1].length);
    const heat = (k, mx) => `<span class="heat" style="background:${k ? `rgba(255,216,77,${0.25 + 0.75 * (k / mx)})` : "transparent"};color:${k ? "#4A3A00" : "#636D7A"}">${k}</span>`;
    const mx = Math.max(...order.flatMap(([, ps]) => CEN.map((c) => ps.filter((p) => p.center === c.name).length)));
    const adopted = PROPS.filter((p) => p.state === "추진완료");
    let h = `<p class="ov-lead">제안 ${n}건 중 ${link.length}건을 공개 시간표와 대조했습니다.</p>`;
    h += `<p class="ov-sub">대상 기간 ${ym(PROPS[PROPS.length - 1].date.slice(0, 7))}~${ym(PROPS[0].date.slice(0, 7))}. 처리상태 논의완료 ${states["논의완료"] || 0}건, 논의중 ${states["논의중"] || 0}건, 추진완료 ${states["추진완료"] || 0}건. 비교 기준은 종목·요일·시간대·대상이며, 공개 시간표에 무엇이 있었는지만 판단하고 수요의 크기는 추정하지 않습니다.</p>`;
    const VR = [["자료 기간 내내 공개 시간표에 없음", "확인한 기간 내내 같은 조건 강좌 없음"], ["지금은 없음 · 예전에 있었음", "예전에만 있었음"], ["제안 때 이미 같은 조건 강좌 있음", "제안 때 이미 있었음"], ["제안 뒤 새로 생긴 강좌 있음", "제안 이후 공개 시간표에 처음 확인(인과는 따지지 않음)"], ["지금은 같은 조건 강좌 있음", "최근 공개 시간표에 있음"], ["요청한 반 중 일부만 지금 있음", "요청한 반 중 일부만 있음"]];
    const change = PROPS.filter((p) => p.mode === "change").length;
    h += `<h2 class="ov-h">시간표 대조 결과</h2><div class="t-wrap"><table class="t t-free"><thead><tr><th>대조 결과</th><th>건수</th></tr></thead><tbody>${VR.map(([k, lab]) => `<tr><td>${lab}</td><td class="n">${vc(k)}</td></tr>`).join("")}<tr><td>지금 강좌를 바꿔 달라는 제안</td><td class="n">${change}</td></tr><tr><td>시간표 대조 불가(시설·등록 방식, 공개 자료에 없는 종목 등)</td><td class="n">${n - link.length}</td></tr></tbody></table></div>`;
    h += `<h2 class="ov-h">센터별 제안 유형</h2><p class="ov-p">많은 유형은 ${order.slice(0, 3).map(([t, ps]) => `'${esc(t)}' ${ps.length}건`).join(", ")}입니다. 숫자는 게시글 수입니다.</p><p class="hint swipe">표를 좌우로 밀면 다른 센터와 합계를 볼 수 있습니다.</p>`;
    h += `<div class="t-wrap"><table class="t t-matrix"><thead><tr><th>제안 유형</th>${CEN.map((c, i) => `<th>${esc(CSHORT[i])}</th>`).join("")}<th>합계</th><th>확인 기간 내 강좌 없음</th></tr></thead><tbody>`;
    order.forEach(([t, ps]) => {
      h += `<tr><td>${esc(t)}</td>${CEN.map((c) => `<td>${heat(ps.filter((p) => p.center === c.name).length, mx)}</td>`).join("")}<td class="n">${ps.length}</td><td class="n">${ps.filter((p) => p.verdict === "자료 기간 내내 공개 시간표에 없음").length}</td></tr>`;
    });
    h += `</tbody></table></div>`;
    h += `<h2 class="ov-h">추진완료 제안과 공개 시간표 기록</h2><p class="ov-p">게시판에서 '추진완료'로 표시된 ${adopted.length}건에 대해, 제안 뒤 공개 시간표에 대응하는 강좌가 올라왔는지 찾아봤습니다. 시간표 목록에 오른 달과 이어진 기간만 확인하며, 제안 때문에 개설됐는지는 기관 답변으로만 알 수 있습니다.</p>`;
    h += `<div class="t-wrap"><table class="t"><thead><tr><th>제안</th><th>센터, 제안일</th><th>공개 자료에서 확인한 것</th></tr></thead><tbody>`;
    adopted.forEach((p) => {
      const a = (p.after_new || [])[0];
      const txt = a ? `${ym(a.month)} '${esc(a.name)}' ${esc(a.time)} ${esc(a.days)}가 시간표에 처음 보임${a.until && a.until !== a.month ? `, ${ym(a.until)}까지 매월 확인` : ", 그달 시간표에만 있음"}${a.data_start ? " (비교에 쓴 첫 달에 확인돼 실제 개설은 더 이를 수 있음)" : ""}` : (p.n_now ? `지금 같은 조건 강좌 ${p.n_now}개 (제안 전부터 있던 시간대 포함)` : "공개 자료에서 확인되지 않음(방학 특강 등 단기 강좌일 수 있음)");
      h += `<tr><td><a href="#" data-goto="${p.id}">${esc(p.title)}</a></td><td>${esc(p.center)}<br><span style="color:var(--ink-3)">${p.date}</span></td><td>${txt}</td></tr>`;
    });
    h += `</tbody></table></div>`;
    h += `<h2 class="ov-h">자료 기준과 한계</h2><ul class="notes">
      ${CEN.map((c) => `<li>${esc(c.name)}: 공개 시간표 기준월 ${ym(c.last)}, 비교 시작월 ${ym(c.reliable_from)} (공공데이터포털 ${c.dataset})</li>`).join("")}
      <li>강좌 자료에는 정원만 있고 실제 수강 인원·대기 인원은 없습니다. '있다/없다/예전에 있었다'만 판단합니다.</li>
      <li>올림픽공원스포츠센터 자료는 종목별로 몇 달에 한 번 묶음으로 올라오고, 2,137행 중 1,344행의 종료일이 9999-12-31로 열려 있습니다. 종료일이 열린 판은 같은 종목 묶음이 다음에 올라온 달의 직전 달에 끝난 것으로 보고(추정), 종료일이 적힌 판은 그 날짜를 그대로 씁니다.</li>
      <li>강좌명에 '폐강'이 붙은 판은 공개 목록에는 올랐지만 운영되지 않은 것으로 보고 '있음' 수에서 뺐습니다.</li>
      <li>대상 조건에서 '성인·어르신'은 성인 전용반만이 아니라 '미성년 전용이 아닌 강좌'를 뜻합니다. 대상 칸이 비어 있는 강좌도 결과에 들어가므로, 수강 연령·전용반 조건·모집 여부는 센터 접수 안내에서 확인해야 합니다. 강좌명에 나이('8세' 등)가 적힌 강좌는 어린이 강좌로 봅니다.</li>
      <li>비교 시작월: 강좌 수가 최근 12개 자료월 중앙값의 절반 이상이고 종목 묶음이 기준월의 60% 이상 보이기 시작한 달입니다. 그 전 달의 '없음'은 자료가 성겨서일 수 있어 판정에 쓰지 않습니다.</li>
      <li>제안 글은 제목·센터·날짜·처리상태와 우리가 뽑은 조건만 보여 주고, 본문은 기관 게시판 원문 링크로 연결합니다.</li>
    </ul>`;
    h += `<h2 class="ov-h">더 열리면 좋은 데이터</h2><ul class="notes">
      <li>강좌별 월 등록 인원·대기 인원(정원 대비 마감 여부) — 빈칸이 '수요 없음'인지 '공급 없음'인지 가를 수 있습니다.</li>
      <li>프로그램운영제안 게시판의 파일 데이터(제목·센터·처리상태·답변일) — 지금은 웹 화면에서만 볼 수 있습니다.</li>
      <li>폐강 사유 코드(인원 미달·강사 사정·시설) — 강좌명 속 '폐강' 표시를 대신할 수 있습니다.</li>
    </ul>`;
    $("#ov").innerHTML = h;
  }

  /* ---------------- 공통 ---------------- */
  function showView(v) {
    document.querySelectorAll(".view").forEach((s) => (s.hidden = s.id !== "view-" + v));
    document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-current", t.dataset.view === v ? "page" : "false"));
    if (history.replaceState) history.replaceState(null, "", "#" + v);
  }
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showView(t.dataset.view)));

  $("#foot").innerHTML = `<p>한국체육산업개발(주) 2026년 공공데이터 활용 경진대회 출품작(개인). 기관 공식 서비스가 아닙니다.</p>
    <p>자료: 공공데이터포털 한국체육산업개발주식회사 강좌정보 ${CEN.map((c) => `<a href="https://www.data.go.kr/data/${c.dataset}/fileData.do" target="_blank" rel="noopener">${c.dataset}</a>`).join(", ")} (이용허락범위 제한 없음), 기관 누리집 프로그램운영제안 게시판 공개 목록. 데이터 정리일 ${D.meta.built.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, "$1년 $2월 $3일")}.</p>`;

  // 주소 뒤 ?prop=32 → 그 제안 메모, ?draft=1 → 첫 화면 칸의 제안 글을 펼침(기획서 그림·시연용)
  const qs = new URLSearchParams(location.search);
  renderFind(); renderList(); renderOverview();
  const first = PROPS.find((p) => p.id === (+qs.get("prop") || 153)) || PROPS[0]; selectProp(first.id);
  if (qs.get("draft") === "1") $("#make-draft")?.click();
  if (qs.get("shot") === "panel") document.body.classList.add("shot-panel");
  if (qs.get("shot") === "memo") document.body.classList.add("shot-memo");
  if (qs.get("shot") === "draft") { // 기획서 그림용: 칸 제목과 제안 글만 남김
    document.body.classList.add("shot-panel");
    const kids = [...$("#cell").children]; const i = kids.findIndex((k) => k.id === "draft-heading");
    kids.forEach((k, j) => { if (j > 1 && j < i) k.remove(); });
  }
  const v = (location.hash || "").slice(1); if (["find", "review", "overview"].includes(v)) showView(v);
})();
