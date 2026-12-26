// 營業時間：讀 OpenStreetMap 的 opening_hours（例：Mo-Fr 08:00-12:00,14:00-21:00; Sa 08:00-12:00; Su off），
// 轉成中文並判斷現在是否營業。只支援常見寫法；看不懂的原樣顯示。
const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const DAY_ZH = ["一", "二", "三", "四", "五", "六", "日"];
const DAY_RE = "(?:Mo|Tu|We|Th|Fr|Sa|Su)";
const DAYSPEC = new RegExp(`^${DAY_RE}(?:-${DAY_RE})?(?:,${DAY_RE}(?:-${DAY_RE})?)*$`);
const TIME = /^\d{1,2}:\d{2}-\d{1,2}:\d{2}$/;

const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };

function daysOf(spec) {
  const out = new Set();
  for (const part of spec.split(",")) {
    const [a, b] = part.split("-");
    let i = DAYS.indexOf(a);
    const j = b ? DAYS.indexOf(b) : i;
    for (let n = 0; n < 7; n++) { out.add(i); if (i === j) break; i = (i + 1) % 7; }
  }
  return [...out];
}

// 回傳 { week: [[ [開, 關](分鐘) ... ] × 7 ], always } 或 null（看不懂）
export function parseHours(str) {
  const s = String(str || "").trim();
  if (!s) return null;
  if (/^24\/7$/.test(s) || /^Mo-Su 00:00-24:00$/.test(s)) return { always: true, week: DAYS.map(() => [[0, 1440]]) };
  const week = DAYS.map(() => null);
  for (const rule of s.split(";").map((x) => x.trim()).filter(Boolean)) {
    // 同一條規則裡可能有多組「星期 時間」（例：Mo-Sa 09:30-12:00 Mo-Sa 14:30-17:30）
    const toks = rule.replace(/\s*,\s*(?=\d)/g, ",").split(/\s+/);
    let days = null, seen = new Set();
    for (const tk of toks) {
      if (DAYSPEC.test(tk)) { days = daysOf(tk); continue; }
      if (tk === "PH" || /^PH,?/.test(tk)) continue;
      const d = days || [0, 1, 2, 3, 4, 5, 6];
      if (tk === "off" || tk === "closed") { for (const i of d) { week[i] = []; seen.add(i); } continue; }
      const ranges = tk.split(",").filter(Boolean);
      if (!ranges.every((r) => TIME.test(r))) return null;
      const rs = ranges.map((r) => r.split("-").map(toMin));
      for (const i of d) {
        if (!seen.has(i)) { week[i] = []; seen.add(i); }   // 新的一條規則蓋掉前面的
        week[i].push(...rs);
      }
    }
  }
  if (week.every((w) => w === null)) return null;
  return { always: false, week: week.map((w) => (w || []).sort((a, b) => a[0] - b[0])) };
}

const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const rangesText = (rs) => (rs.length ? rs.map(([a, b]) => (a === 0 && b === 1440 ? "24 小時" : `${hhmm(a)}–${b === 1440 ? "24:00" : hhmm(b)}`)).join("、") : "休息");

// 中文：相同時段的連續日合併（週一至週五 08:00–12:00、14:00–21:00；週六 08:00–12:00；週日 休息）
export function hoursText(h) {
  if (!h) return "";
  if (h.always) return "24 小時";
  const groups = [];
  h.week.forEach((rs, i) => {
    const t = rangesText(rs), g = groups[groups.length - 1];
    if (g && g.t === t && g.to === i - 1) g.to = i; else groups.push({ from: i, to: i, t });
  });
  if (groups.length === 1) return `每天 ${groups[0].t}`;
  return groups.map((g) => `週${DAY_ZH[g.from]}${g.to > g.from ? (g.to === g.from + 1 ? "、" : "至") + DAY_ZH[g.to] : ""} ${g.t}`).join("；");
}

// 現在是否營業：true / false（跨午夜的時段也算）
export function isOpenNow(h, now = new Date()) {
  if (!h) return null;
  if (h.always) return true;
  const d = (now.getDay() + 6) % 7, m = now.getHours() * 60 + now.getMinutes();
  if (h.week[d].some(([a, b]) => (b > a ? m >= a && m < b : m >= a))) return true;
  const y = (d + 6) % 7;   // 前一天跨午夜到今天
  return h.week[y].some(([a, b]) => b <= a && m < b);
}
