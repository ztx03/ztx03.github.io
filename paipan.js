"use strict";
/* 莫问小馆 排盘纯逻辑（阶段二）：公历/农历互转、节气时刻、真太阳时、四柱、大运、
   藏干十神、刑冲合害、神煞、纳音、空亡。无 DOM 依赖，Node 可单测。
   依据与口径：
   - 节气时刻：太阳视黄经（Schlyter 低精度太阳位置 + 光行差/章动修正），精度约数分钟。
   - 朔时刻：Meeus《Astronomical Algorithms》新月公式（含主要修正项），精度约数分钟；
     农历月界以朔日（北京时间日期）为准，月序按「冬至所在月为十一月、两十一月间
     13 个月时首个无中气月为闰月」的中国历法规则推定。
   - 藏干/神煞/刑冲合害：从用户 65 篇典籍核对（巳藏丙戊庚、阴干无羊刃、午未合土、
     子初换日为典籍主口径），见制作日志阶段二。
   - 大运起运：到节天数÷3，1 天=4 个月、1 时辰=10 天（《大运流年详解总典》口径）。
   已知局限：未处理 1986–1991 年中国夏令时；节气/朔时刻为天文近似，
   出生时刻恰在交节/朔日零点前后数分钟内者，结论可能与权威历书差一线，界面会提示。 */
const PAIPAN = (() => {
  const STEMS = "甲乙丙丁戊己庚辛壬癸";
  const BRANCHES = "子丑寅卯辰巳午未申酉戌亥";
  const STEM_ELEM = {甲:"木",乙:"木",丙:"火",丁:"火",戊:"土",己:"土",庚:"金",辛:"金",壬:"水",癸:"水"};
  const BRANCH_ELEM = {子:"水",丑:"土",寅:"木",卯:"木",辰:"土",巳:"火",午:"火",未:"土",申:"金",酉:"金",戌:"土",亥:"水"};
  const GEN = {木:"火",火:"土",土:"金",金:"水",水:"木"};
  const CTRL = {木:"土",土:"水",水:"火",火:"金",金:"木"};
  /* 藏干：本气/中气/余气（典籍主流，巳为丙戊庚） */
  const HIDDEN = {子:["癸"],丑:["己","癸","辛"],寅:["甲","丙","戊"],卯:["乙"],
    辰:["戊","乙","癸"],巳:["丙","戊","庚"],午:["丁","己"],未:["己","丁","乙"],
    申:["庚","壬","戊"],酉:["辛"],戌:["戊","辛","丁"],亥:["壬","甲"]};
  const NAYIN = ["海中金","炉中火","大林木","路旁土","剑锋金","山头火","涧下水","城头土",
    "白蜡金","杨柳木","泉中水","屋上土","霹雳火","松柏木","长流水","沙中金","山下火",
    "平地木","壁上土","金箔金","覆灯火","天河水","大驿土","钗钏金","桑柘木","大溪水",
    "沙中土","天上火","石榴木","大海水"];
  const DAY_MS = 86400000, CST = 8 * 3600000;
  const rad = d => d * Math.PI / 180;
  const norm360 = d => ((d % 360) + 360) % 360;
  const angDiff = (a, b) => ((a - b + 540) % 360) - 180;

  function tenGod(dayStem, otherStem){
    const de = STEM_ELEM[dayStem], oe = STEM_ELEM[otherStem];
    const same = (STEMS.indexOf(dayStem) % 2) === (STEMS.indexOf(otherStem) % 2);
    if (de === oe) return same ? "比肩" : "劫财";
    if (GEN[de] === oe) return same ? "食神" : "伤官";
    if (CTRL[de] === oe) return same ? "偏财" : "正财";
    if (CTRL[oe] === de) return same ? "七杀" : "正官";
    if (GEN[oe] === de) return same ? "偏印" : "正印";
    return "";
  }
  const gz = idx => STEMS[((idx % 60) + 60) % 60 % 10] + BRANCHES[((idx % 60) + 60) % 60 % 12];
  function gzIndex(s){
    for (let i = 0; i < 60; i++) if (gz(i) === s) return i;
    return -1;
  }

  /* ---------- 日期基础 ---------- */
  const isLeapYear = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  function daysInSolarMonth(y, m){
    return [31, isLeapYear(y) ? 29 : 28, 31,30,31,30,31,31,30,31,30,31][m - 1];
  }
  function validSolarDate(y, m, d){
    return Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d)
      && y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= daysInSolarMonth(y, m);
  }
  const serialOf = (y, m, d) => Date.UTC(y, m - 1, d) / DAY_MS;
  function ymdOfSerial(s){
    const t = new Date(s * DAY_MS);
    return {y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate()};
  }
  const cstSerialOfTs = ts => Math.floor((ts + CST) / DAY_MS);
  function cstPartsOfTs(ts){
    const t = new Date(ts + CST);
    return {y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(),
      hour: t.getUTCHours(), minute: t.getUTCMinutes(), second: t.getUTCSeconds()};
  }
  const tsOfCst = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh || 0, mm || 0) - CST;
  const fmtDate = o => `${o.y}-${String(o.m).padStart(2,"0")}-${String(o.d).padStart(2,"0")}`;
  const fmtCst = ts => { const p = cstPartsOfTs(ts);
    return `${fmtDate(p)} ${String(p.hour).padStart(2,"0")}:${String(p.minute).padStart(2,"0")}`; };

  /* ---------- 太阳视黄经与节气 ---------- */
  function sunLongitude(ts){
    const jd = ts / DAY_MS + 2440587.5;
    const d = jd - 2451543.5; // Schlyter day number
    const w = 282.9404 + 4.70935e-5 * d;
    const e = 0.016709 - 1.151e-9 * d;
    const M = norm360(356.0470 + 0.9856002585 * d);
    const Mr = rad(M);
    let E = M + (180 / Math.PI) * e * Math.sin(Mr) * (1 + e * Math.cos(Mr));
    for (let i = 0; i < 3; i++){
      const Er = rad(E);
      E = E - (E - (180 / Math.PI) * e * Math.sin(Er) - M) / (1 - e * Math.cos(Er));
    }
    const Er = rad(E);
    const xv = Math.cos(Er) - e, yv = Math.sqrt(1 - e * e) * Math.sin(Er);
    const v = Math.atan2(yv, xv) * 180 / Math.PI;
    let lon = norm360(v + w);
    const T = (jd - 2451545.0) / 36525;
    const omega = 125.04 - 1934.136 * T;
    lon = norm360(lon - 0.00569 - 0.00478 * Math.sin(rad(omega))); // 光行差+章动
    return lon;
  }
  const TERMS = [
    ["小寒",285],["大寒",300],["立春",315],["雨水",330],["惊蛰",345],["春分",0],
    ["清明",15],["谷雨",30],["立夏",45],["小满",60],["芒种",75],["夏至",90],
    ["小暑",105],["大暑",120],["立秋",135],["处暑",150],["白露",165],["秋分",180],
    ["寒露",195],["霜降",210],["立冬",225],["小雪",240],["大雪",255],["冬至",270]];
  const JIE = [ // 节（定月界）：名称、黄经、月支
    ["立春",315,"寅"],["惊蛰",345,"卯"],["清明",15,"辰"],["立夏",45,"巳"],
    ["芒种",75,"午"],["小暑",105,"未"],["立秋",135,"申"],["白露",165,"酉"],
    ["寒露",195,"戌"],["立冬",225,"亥"],["大雪",255,"子"],["小寒",285,"丑"]];
  const ZHONGQI_LON = [270,300,330,0,30,60,90,120,150,180,210,240];
  const termCache = new Map();
  function termInstant(year, lon){
    const key = year + ":" + lon;
    if (termCache.has(key)) return termCache.get(key);
    const jan1 = Date.UTC(year, 0, 1);
    const guess = jan1 + ((lon - 280 + 360) % 360) / 0.98564736 * DAY_MS;
    let lo = guess - 4 * DAY_MS, hi = guess + 4 * DAY_MS;
    for (let i = 0; i < 60; i++){
      const mid = (lo + hi) / 2;
      if (angDiff(sunLongitude(mid), lon) < 0) lo = mid; else hi = mid;
    }
    const ts = (lo + hi) / 2;
    termCache.set(key, ts);
    return ts;
  }
  const lichunTs = year => termInstant(year, 315);

  /* ---------- 朔与农历 ---------- */
  function newMoonTs(k){ // Meeus 新月，返回 UTC 时间戳
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T, T4 = T3 * T;
    let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2
      - 0.000000150 * T3 + 0.00000000073 * T4;
    const E = 1 - 0.002516 * T - 0.0000074 * T2;
    const M = rad(2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3);
    const Mp = rad(201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4);
    const F = rad(160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4);
    const Om = rad(124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3);
    const s = Math.sin;
    jde += -0.40720 * s(Mp) + 0.17241 * E * s(M) + 0.01608 * s(2 * Mp)
      + 0.01039 * s(2 * F) + 0.00739 * E * s(Mp - M) - 0.00514 * E * s(Mp + M)
      + 0.00208 * E * E * s(2 * M) - 0.00111 * s(Mp - 2 * F) - 0.00057 * s(Mp + 2 * F)
      + 0.00056 * E * s(2 * Mp + M) - 0.00042 * s(3 * Mp) + 0.00042 * E * s(M + 2 * F)
      + 0.00038 * E * s(M - 2 * F) - 0.00024 * E * s(2 * Mp - M) - 0.00017 * s(Om)
      - 0.00007 * s(Mp + 2 * M) + 0.00004 * s(2 * Mp - 2 * F) + 0.00004 * s(3 * M)
      + 0.00003 * s(Mp + M - 2 * F) + 0.00003 * s(2 * Mp + 2 * F)
      - 0.00003 * s(Mp + M + 2 * F) + 0.00003 * s(Mp - M + 2 * F)
      - 0.00002 * s(Mp - M - 2 * F) - 0.00002 * s(3 * Mp + M) + 0.00002 * s(4 * Mp);
    return (jde - 2440587.5) * DAY_MS;
  }
  const monthCache = new Map();
  /* 构建覆盖农历 year 年的月序（自上一年冬至月起） */
  function lunarMonths(year){
    if (monthCache.has(year)) return monthCache.get(year);
    const from = serialOf(year - 1, 11, 1), to = serialOf(year + 1, 4, 1);
    const k0 = Math.round(((from * DAY_MS + 2440587.5 * DAY_MS) / DAY_MS - 2451550.09766) / 29.530588861) - 2;
    const starts = [];
    for (let k = k0; ; k++){
      const ts = newMoonTs(k), ser = cstSerialOfTs(ts);
      if (ser > to) break;
      if (ser >= from - 40) starts.push({start: ser, newMoonTs: ts});
    }
    starts.sort((a, b) => a.start - b.start);
    for (let i = 0; i < starts.length - 1; i++) starts[i].length = starts[i + 1].start - starts[i].start;
    starts.pop();
    // 中气日期集合
    const zq = new Set();
    for (let y = year - 2; y <= year + 1; y++)
      ZHONGQI_LON.forEach(lon => zq.add(cstSerialOfTs(termInstant(y, lon))));
    starts.forEach(mo => {
      mo.hasZhongqi = false;
      for (let s = mo.start; s < mo.start + mo.length; s++) if (zq.has(s)) { mo.hasZhongqi = true; break; }
    });
    const dzPrev = cstSerialOfTs(termInstant(year - 1, 270));
    const dzCurr = cstSerialOfTs(termInstant(year, 270));
    const i11a = starts.findIndex(mo => dzPrev >= mo.start && dzPrev < mo.start + mo.length);
    const i11b = starts.findIndex(mo => dzCurr >= mo.start && dzCurr < mo.start + mo.length);
    if (i11a < 0 || i11b < 0) throw new Error("农历推算失败（年份超出支持范围）");
    let leapIdx = -1;
    if (i11b - i11a === 13){
      for (let i = i11a + 1; i < i11b; i++) if (!starts[i].hasZhongqi){ leapIdx = i; break; }
    }
    let ly = year - 1, m = 11;
    for (let i = i11a; i < starts.length; i++){
      starts[i].lunarYear = ly; starts[i].month = m; starts[i].leap = (i === leapIdx);
      if (i === leapIdx) continue; // 闰月不推进月序，下月仍为 m 的下一月
      if (m === 12){ ly += 1; m = 1; } else m += 1;
      // 注意：闰月之后的一月应为 m（闰月重复上一月号），上面 continue 后 m 未变，
      // 但下一轮赋值会把 m 给下月，等于重复——需在闰月轮先推进一次：
      if (i + 1 === leapIdx){ /* 下一月是闰月，月号应与本月相同，故回退推进 */ 
        if (m === 1){ ly -= 1; m = 12; } else m -= 1;
      }
    }
    const out = starts.slice(i11a);
    monthCache.set(year, out);
    return out;
  }
  function solarToLunar(y, m, d){
    if (!validSolarDate(y, m, d)) throw new Error(`公历日期不存在：${y}-${m}-${d}`);
    const ser = serialOf(y, m, d);
    for (const yr of [y, y - 1, y + 1]){
      const months = lunarMonths(yr);
      const mo = months.find(x => ser >= x.start && ser < x.start + x.length);
      if (mo) return {lunarYear: mo.lunarYear, month: mo.month, day: ser - mo.start + 1,
        leap: !!mo.leap, monthLength: mo.length};
    }
    throw new Error("农历换算失败");
  }
  function lunarToSolar(ly, m, d, leap){
    if (!Number.isInteger(ly) || ly < 1900 || ly > 2100) throw new Error("农历年份须在 1900–2100 之间");
    if (!Number.isInteger(m) || m < 1 || m > 12) throw new Error("农历月份须在 1–12 之间");
    if (!Number.isInteger(d) || d < 1 || d > 30) throw new Error("农历日期须在 1–30 之间");
    const months = lunarMonths(ly);
    const mo = months.find(x => x.lunarYear === ly && x.month === m && !!x.leap === !!leap);
    if (!mo) throw new Error(leap ? `农历${ly}年没有闰${m}月` : `农历${ly}年${m}月不存在`);
    if (d > mo.length) throw new Error(`农历${ly}年${leap ? "闰" : ""}${m}月只有${mo.length}天，没有${d}日`);
    return ymdOfSerial(mo.start + d - 1);
  }

  /* ---------- 真太阳时 ---------- */
  function equationOfTimeMinutes(y, m, d, hour){
    const start = serialOf(y, 1, 1), doy = serialOf(y, m, d) - start + 1;
    const gamma = 2 * Math.PI / 365 * (doy - 1 + ((hour || 12) - 12) / 24);
    return 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
      - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  }

  /* ---------- 四柱 ---------- */
  const ANCHOR_SERIAL = 14155; // 历法锚点序号（丙子日）
  const ANCHOR_IDX = 12; // 丙子在六十甲子中序位 12（甲子0、乙丑1、丙寅2…丙子12）
  function jieInstantsAround(ts){
    const y = cstPartsOfTs(ts).y, out = [];
    for (const yr of [y - 1, y, y + 1])
      JIE.forEach(([name, lon, branch]) => out.push({name, branch, ts: termInstant(yr, lon)}));
    return out.sort((a, b) => a.ts - b.ts);
  }
  function pillarsAt(ts, ziSchool){
    const p = cstPartsOfTs(ts);
    const baziYear = ts < lichunTs(p.y) ? p.y - 1 : p.y;
    const yearIdx = ((baziYear - 4) % 60 + 60) % 60;
    const jies = jieInstantsAround(ts);
    let curJie = null;
    for (const j of jies){ if (j.ts <= ts) curJie = j; else break; }
    const monthBranchIdx = BRANCHES.indexOf(curJie.branch);
    const monthOffset = (monthBranchIdx - 2 + 12) % 12; // 寅为0
    const yearStemIdx = yearIdx % 10;
    const monthStemIdx = ((yearStemIdx % 5) * 2 + 2 + monthOffset) % 10;
    const monthIdx = gzIndex(STEMS[monthStemIdx] + curJie.branch);
    let daySerial = serialOf(p.y, p.m, p.d);
    if (ziSchool === "ziChu" && p.hour === 23) daySerial += 1;
    const dayIdx = ((daySerial - ANCHOR_SERIAL + ANCHOR_IDX) % 60 + 60) % 60;
    const hourBranchIdx = Math.floor((p.hour + 1) / 2) % 12;
    const hourStemIdx = ((dayIdx % 10) % 5 * 2 + hourBranchIdx) % 10;
    const hourIdx = gzIndex(STEMS[hourStemIdx] + BRANCHES[hourBranchIdx]);
    return {baziYear, yearIdx, monthIdx, dayIdx, hourIdx, curJie,
      pillars: [gz(yearIdx), gz(monthIdx), gz(dayIdx), gz(hourIdx)]};
  }

  /* ---------- 大运 ---------- */
  function dayun(birthTs, gender, base){
    const yearStemIdx = base.yearIdx % 10;
    const yangYear = yearStemIdx % 2 === 0;
    const forward = (yangYear && gender === "male") || (!yangYear && gender === "female");
    const jies = jieInstantsAround(birthTs);
    let target = null;
    if (forward){ target = jies.find(j => j.ts > birthTs); }
    else { for (const j of jies){ if (j.ts < birthTs) target = j; else break; } }
    const diffDays = Math.abs(target.ts - birthTs) / DAY_MS;
    const totalMonths = diffDays * 4; // 1天=4个月
    const qy = Math.floor(totalMonths / 12);
    const qm = Math.floor(totalMonths % 12);
    const qd = Math.round((totalMonths - Math.floor(totalMonths)) * 30);
    const startAge = totalMonths / 12;
    const birthYear = cstPartsOfTs(birthTs).y;
    const list = [];
    for (let i = 0; i < 10; i++){
      const idx = ((base.monthIdx + (forward ? i + 1 : -(i + 1))) % 60 + 60) % 60;
      const ageFrom = startAge + i * 10;
      list.push({pillar: gz(idx), ageFrom: Math.round(ageFrom * 10) / 10,
        ageTo: Math.round((ageFrom + 10) * 10) / 10,
        yearFrom: birthYear + Math.floor(ageFrom)});
    }
    return {forward, jieName: target.name, jieTs: target.ts, diffDays: Math.round(diffDays * 100) / 100,
      qiyun: {years: qy, months: qm, days: qd}, list};
  }

  /* ---------- 刑冲合害 / 神煞 / 空亡 ---------- */
  function relations(pillars){
    const stems = pillars.map(p => p[0]), branches = pillars.map(p => p[1]);
    const labels = ["年","月","日","时"], out = [];
    const pair = (table, kind, fmt) => {
      table.forEach(([a, b, extra]) => {
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++){
          const x = kind === "stem" ? stems : branches;
          if ((x[i] === a && x[j] === b) || (x[i] === b && x[j] === a))
            out.push(`${labels[i]}${labels[j]}${a}${b}${fmt(extra)}`);
        }
      });
    };
    pair([["甲","己","土"],["乙","庚","金"],["丙","辛","水"],["丁","壬","木"],["戊","癸","火"]],
      "stem", e => `天干五合（合${e}）`);
    pair([["子","丑","土"],["寅","亥","木"],["卯","戌","火"],["辰","酉","金"],["巳","申","水"],["午","未","土"]],
      "branch", e => `六合（合${e}）`);
    pair([["子","午"],["丑","未"],["寅","申"],["卯","酉"],["辰","戌"],["巳","亥"]],
      "branch", () => "相冲");
    pair([["子","卯"],["寅","巳"],["巳","申"],["寅","申"],["丑","戌"],["戌","未"],["丑","未"]],
      "branch", () => "相刑");
    pair([["子","未"],["丑","午"],["寅","巳"],["卯","辰"],["申","亥"],["酉","戌"]],
      "branch", () => "相害");
    pair([["子","酉"],["丑","辰"],["寅","亥"],["卯","午"],["巳","申"],["未","戌"]],
      "branch", () => "相破");
    // 自刑
    ["辰","午","酉","亥"].forEach(b => {
      const n = branches.filter(x => x === b).length;
      if (n >= 2) out.push(`${b}${b}自刑（${n}见）`);
    });
    // 三合 / 三会（全见）
    [["申","子","辰","水"],["亥","卯","未","木"],["寅","午","戌","火"],["巳","酉","丑","金"]]
      .forEach(([a,b,c,e]) => { if ([a,b,c].every(x => branches.includes(x))) out.push(`${a}${b}${c}三合${e}局`); });
    [["寅","卯","辰","木"],["巳","午","未","火"],["申","酉","戌","金"],["亥","子","丑","水"]]
      .forEach(([a,b,c,e]) => { if ([a,b,c].every(x => branches.includes(x))) out.push(`${a}${b}${c}三会${e}方`); });
    return out;
  }
  const TIANYI = {甲:["丑","未"],戊:["丑","未"],庚:["丑","未"],乙:["子","申"],己:["子","申"],
    丙:["亥","酉"],丁:["亥","酉"],壬:["卯","巳"],癸:["卯","巳"],辛:["午","寅"]};
  const WENCHANG = {甲:"巳",乙:"午",丙:"申",丁:"酉",戊:"申",己:"酉",庚:"亥",辛:"子",壬:"寅",癸:"卯"};
  const LUSHEN = {甲:"寅",乙:"卯",丙:"巳",丁:"午",戊:"巳",己:"午",庚:"申",辛:"酉",壬:"亥",癸:"子"};
  const YANGREN = {甲:"卯",丙:"午",戊:"午",庚:"酉",壬:"子"}; // 典籍口径：阴干无刃
  const SANHE_SHENSHA = [ // [局三支, 桃花, 驿马, 华盖, 将星]
    [["申","子","辰"],"酉","寅","辰","子"], [["亥","卯","未"],"子","巳","未","卯"],
    [["寅","午","戌"],"卯","申","戌","午"], [["巳","酉","丑"],"午","亥","丑","酉"]];
  function shensha(pillars){
    const labels = ["年","月","日","时"], branches = pillars.map(p => p[1]);
    const dayStem = pillars[2][0], yearStem = pillars[0][0], out = [];
    const mark = (name, branch, basis) => {
      branches.forEach((b, i) => { if (b === branch) out.push({name, at: labels[i] + "支" + b, basis}); });
    };
    (TIANYI[dayStem] || []).forEach(b => mark("天乙贵人", b, "日干查"));
    (TIANYI[yearStem] || []).forEach(b => mark("天乙贵人", b, "年干查"));
    mark("文昌贵人", WENCHANG[dayStem], "日干查");
    mark("禄神", LUSHEN[dayStem], "日干查");
    if (YANGREN[dayStem]) mark("羊刃", YANGREN[dayStem], "日干查（阳干）");
    [["桃花",1],["驿马",2],["华盖",3],["将星",4]].forEach(([name, col]) => {
      [["年支", branches[0]], ["日支", branches[2]]].forEach(([basis, br]) => {
        const row = SANHE_SHENSHA.find(r => r[0].includes(br));
        if (row) mark(name, row[col], basis + "查");
      });
    });
    // 同名同柱合并依据（如将星年支/日支双查同落一柱）
    const merged = new Map();
    out.forEach(x => {
      const k = x.name + x.at;
      if (merged.has(k)){ const m = merged.get(k);
        if (!m.basis.includes(x.basis)) m.basis += "、" + x.basis; }
      else merged.set(k, {...x});
    });
    return [...merged.values()];
  }
  function kongwang(dayPillar){
    const idx = gzIndex(dayPillar), xunStart = idx - (idx % 10);
    const branches = [];
    for (let i = 0; i < 10; i++) branches.push(BRANCHES[(xunStart + i) % 12]);
    return [...BRANCHES].filter(b => !branches.includes(b));
  }

  /* ---------- 主入口 ---------- */
  function computeChart(input){
    const {calendar, year, month, day, hour, minute, leap, gender,
      longitude, useTrueSolar, ziSchool} = input;
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error("小时须在 0–23 之间");
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) throw new Error("分钟须在 0–59 之间");
    if (gender !== "male" && gender !== "female") throw new Error("请选择性别（大运顺逆要用）");
    let solar;
    if (calendar === "lunar") solar = lunarToSolar(year, month, day, leap);
    else {
      if (!validSolarDate(year, month, day))
        throw new Error(`公历日期不存在：${year}年${month}月${day}日，请检查（年份支持 1900–2100）`);
      solar = {y: year, m: month, d: day};
    }
    const beijingTs = tsOfCst(solar.y, solar.m, solar.d, hour, minute);
    let corrMin = 0, lonCorr = 0, eot = 0;
    if (useTrueSolar){
      const lon = Number(longitude);
      if (!Number.isFinite(lon) || lon < -180 || lon > 180)
        throw new Error("经度须在 -180–180 之间（东经填正数，如东部沿海约 120.4）");
      lonCorr = (lon - 120) * 4;
      eot = equationOfTimeMinutes(solar.y, solar.m, solar.d, hour);
      corrMin = lonCorr + eot;
    }
    const ts = beijingTs + corrMin * 60000;
    const school = ziSchool === "ziZheng" ? "ziZheng" : "ziChu";
    const base = pillarsAt(ts, school);
    const dayStem = base.pillars[2][0];
    const labels = ["年柱","月柱","日柱","时柱"];
    const detail = base.pillars.map((p, i) => ({
      label: labels[i], pillar: p, stem: p[0], branch: p[1],
      stemElem: STEM_ELEM[p[0]], branchElem: BRANCH_ELEM[p[1]],
      tenGod: i === 2 ? "日主" : tenGod(dayStem, p[0]),
      hidden: HIDDEN[p[1]].map((h, hi) => ({stem: h, role: ["本气","中气","余气"][hi],
        tenGod: tenGod(dayStem, h), elem: STEM_ELEM[h]})),
      nayin: NAYIN[Math.floor(gzIndex(p) / 2)]
    }));
    const surface = {木:0,火:0,土:0,金:0,水:0}, hiddenCount = {木:0,火:0,土:0,金:0,水:0};
    base.pillars.forEach(p => {
      surface[STEM_ELEM[p[0]]]++; surface[BRANCH_ELEM[p[1]]]++;
      HIDDEN[p[1]].forEach(h => hiddenCount[STEM_ELEM[h]]++);
    });
    const lunar = solarToLunar(solar.y, solar.m, solar.d);
    const dy = dayun(ts, gender, base);
    // 边界提示：校正后时刻距交节/立春 30 分钟内，或钟表时间在 23 点档
    const warnings = [];
    const jies = jieInstantsAround(ts);
    const nearJie = jies.find(j => Math.abs(j.ts - ts) <= 30 * 60000);
    if (nearJie) warnings.push(`出生时刻距「${nearJie.name}」交节约 ${Math.round(Math.abs(nearJie.ts - ts) / 60000)} 分钟，节气时刻为天文近似，月柱（或年柱）请与权威历书复核。`);
    const cp = cstPartsOfTs(ts);
    if (cp.hour === 23) warnings.push("校正后为 23 点档（晚子时），两派日柱不同：本盘按所选口径排，另一派日柱顺延/回退一日，典籍建议双盘对照。");
    return {
      input: {...input, ziSchool: school},
      solar, lunar,
      beijingText: fmtCst(beijingTs),
      correctedText: fmtCst(ts),
      correction: {total: Math.round(corrMin * 10) / 10,
        longitude: Math.round(lonCorr * 10) / 10, eot: Math.round(eot * 10) / 10},
      baziYear: base.baziYear,
      pillars: base.pillars, detail,
      wuxingSurface: surface, wuxingHidden: hiddenCount,
      relations: relations(base.pillars),
      shensha: shensha(base.pillars),
      kongwang: kongwang(base.pillars[2]),
      dayun: {...dy, jieText: fmtCst(dy.jieTs)},
      warnings
    };
  }
  /* 手动四柱的完整命盘详情（无大运） */
  function chartFromPillars(pillars){
    const dayStem = pillars[2][0], labels = ["年柱","月柱","日柱","时柱"];
    const detail = pillars.map((p, i) => ({
      label: labels[i], pillar: p, stem: p[0], branch: p[1],
      stemElem: STEM_ELEM[p[0]], branchElem: BRANCH_ELEM[p[1]],
      tenGod: i === 2 ? "日主" : tenGod(dayStem, p[0]),
      hidden: HIDDEN[p[1]].map((h, hi) => ({stem: h, role: ["本气","中气","余气"][hi],
        tenGod: tenGod(dayStem, h), elem: STEM_ELEM[h]})),
      nayin: NAYIN[Math.floor(gzIndex(p) / 2)]
    }));
    const surface = {木:0,火:0,土:0,金:0,水:0}, hiddenCount = {木:0,火:0,土:0,金:0,水:0};
    pillars.forEach(p => {
      surface[STEM_ELEM[p[0]]]++; surface[BRANCH_ELEM[p[1]]]++;
      HIDDEN[p[1]].forEach(h => hiddenCount[STEM_ELEM[h]]++);
    });
    return {pillars, detail, wuxingSurface: surface, wuxingHidden: hiddenCount,
      relations: relations(pillars), shensha: shensha(pillars),
      kongwang: kongwang(pillars[2]), warnings: []};
  }

  return {STEMS, BRANCHES, STEM_ELEM, BRANCH_ELEM, HIDDEN, NAYIN, tenGod, gz, gzIndex,
    validSolarDate, daysInSolarMonth, solarToLunar, lunarToSolar, termInstant, lichunTs,
    equationOfTimeMinutes, pillarsAt, computeChart, chartFromPillars, relations, shensha,
    kongwang, fmtCst, TERMS};
})();
if (typeof module !== "undefined" && module.exports) module.exports = PAIPAN;
if (typeof window !== "undefined") window.PAIPAN = PAIPAN;
