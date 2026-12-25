// 每日任務、經驗值與等級。存在本機，每天重置任務進度，經驗值累積。
import { ROLES } from "./config.js";

const KEY = "cw_progress_v1";
export const LEVELS = [
  { pts: 0, name: "菜鳥市民" },
  { pts: 30, name: "見習鄰居" },
  { pts: 80, name: "熱心鄰居" },
  { pts: 160, name: "巡守隊員" },
  { pts: 280, name: "巡守達人" },
  { pts: 450, name: "社區守護者" },
  { pts: 700, name: "街區英雄" },
  { pts: 1000, name: "汐止傳奇" },
];
export const POINTS = { login: 3, report: 5, safe: 2, confirm: 2, call: 3, resolve: 5, mission: 10 };

// 每個角色都有的每日任務
export const DAILY = [
  { id: "d_login", text: "登入巡視", type: "login", goal: 1 },
  { id: "d_report", text: "回報 1 次（平安或問題）", type: "anyreport", goal: 1 },
  { id: "d_watch", text: "關注 1 件別人的回報", type: "watch", goal: 1 },
];

export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function loadProgress(storage = localStorage, now = new Date()) {
  let p;
  try { p = JSON.parse(storage.getItem(KEY) || "null"); } catch { p = null; }
  if (!p) p = { points: 0, date: today(now), counts: {}, done: {}, total: {} };
  p.total = p.total || {};
  if (p.date !== today(now)) { p.date = today(now); p.counts = {}; p.done = {}; }
  return p;
}

export function saveProgress(p, storage = localStorage) { storage.setItem(KEY, JSON.stringify(p)); }

export function levelOf(points) {
  let i = 0;
  LEVELS.forEach((l, k) => { if (points >= l.pts) i = k; });
  const cur = LEVELS[i], next = LEVELS[i + 1];
  return { lv: i + 1, name: cur.name, from: cur.pts, to: next ? next.pts : null,
    ratio: next ? (points - cur.pts) / (next.pts - cur.pts) : 1 };
}
export const titleFor = (points) => levelOf(points).name;

// 計數鍵：login / report / report:light / safe / confirm / confirm:clutter / watch / walk / visit:school / arcade
function countFor(m, c) {
  switch (m.type) {
    case "login": return c.login || 0;
    case "anyreport": return (c.report || 0) + (c.safe || 0);
    case "watch": return c.watch || 0;
    case "report": return c[m.cat ? `report:${m.cat}` : "report"] || 0;
    case "confirm": return c[m.cat ? `confirm:${m.cat}` : "confirm"] || 0;
    case "any": return (c[`report:${m.cat}`] || 0) + (c[`confirm:${m.cat}`] || 0);
    case "walk": return Math.floor(c.walk || 0);
    case "visit": return c[`visit:${m.target}`] || 0;
    case "arcade": return c.arcade || 0;
    default: return 0;
  }
}

export function missionsFor(roleId, p) {
  const role = ROLES.find((r) => r.id === roleId) || ROLES[0];
  return [...DAILY, ...role.missions].map((m) => ({ ...m, value: Math.min(countFor(m, p.counts), m.goal), done: Boolean(p.done[m.id]) }));
}

// 記錄一個事件；回傳 { finished: 新完成的任務, levelUp: 新等級或 null }
export function record(p, roleId, event, opts = {}) {
  const c = p.counts;
  const lv0 = levelOf(p.points).lv;
  const add = (k, v = 1) => { c[k] = (c[k] || 0) + v; };
  const gain = (k) => { p.points += POINTS[k]; p.total[k] = (p.total[k] || 0) + 1; };
  if (event === "login") { if (c.login) return { finished: [], levelUp: null }; add("login"); gain("login"); }
  else if (event === "report") { add("report"); if (opts.cat) add(`report:${opts.cat}`); gain("report"); }
  else if (event === "safe") { add("safe"); gain("safe"); }
  else if (event === "confirm") {
    add("confirm"); if (opts.cat) add(`confirm:${opts.cat}`); if (opts.watch) add("watch"); gain("confirm");
  }
  else if (event === "call") gain("call");
  else if (event === "resolve") gain("resolve");
  else if (event === "walk") add("walk", opts.meters || 0);
  else if (event === "visit") { if (!c[`visit:${opts.target}`]) add(`visit:${opts.target}`); }
  else if (event === "arcade") add("arcade");
  const finished = [];
  for (const m of missionsFor(roleId, p)) {
    if (!m.done && m.value >= m.goal) { p.done[m.id] = 1; p.points += POINTS.mission; finished.push(m); }
  }
  const L = levelOf(p.points);
  return { finished, levelUp: L.lv > lv0 ? L : null };
}
