// 每日任務與貢獻值。存在本機，每天重置任務進度，貢獻值累積。
import { ROLES } from "./config.js";

const KEY = "cw_progress_v1";
export const TITLES = [
  { pts: 0, name: "新住戶" },
  { pts: 30, name: "熱心鄰居" },
  { pts: 100, name: "巡守達人" },
  { pts: 250, name: "社區守護者" },
];
export const POINTS = { report: 5, confirm: 2, mission: 10 };

export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function loadProgress(storage = localStorage, now = new Date()) {
  let p;
  try { p = JSON.parse(storage.getItem(KEY) || "null"); } catch { p = null; }
  if (!p) p = { points: 0, date: today(now), counts: {}, done: {} };
  if (p.date !== today(now)) { p.date = today(now); p.counts = {}; p.done = {}; }
  return p;
}

export function saveProgress(p, storage = localStorage) { storage.setItem(KEY, JSON.stringify(p)); }

export function titleFor(points) {
  let t = TITLES[0].name;
  for (const x of TITLES) if (points >= x.pts) t = x.name;
  return t;
}

// 計數鍵：report / report:light / confirm / confirm:clutter / walk / visit:樟樹國小 / arcade
function countFor(m, c) {
  switch (m.type) {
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
  return role.missions.map((m) => ({ ...m, value: Math.min(countFor(m, p.counts), m.goal), done: Boolean(p.done[m.id]) }));
}

// 記錄一個事件；回傳新完成的任務清單
export function record(p, roleId, event, opts = {}) {
  const c = p.counts;
  const add = (k, v = 1) => { c[k] = (c[k] || 0) + v; };
  if (event === "report") { add("report"); if (opts.cat) add(`report:${opts.cat}`); p.points += POINTS.report; }
  else if (event === "confirm") { add("confirm"); if (opts.cat) add(`confirm:${opts.cat}`); p.points += POINTS.confirm; }
  else if (event === "walk") add("walk", opts.meters || 0);
  else if (event === "visit") { if (!c[`visit:${opts.target}`]) add(`visit:${opts.target}`); }
  else if (event === "arcade") add("arcade");
  const finished = [];
  for (const m of missionsFor(roleId, p)) {
    if (!m.done && m.value >= m.goal) { p.done[m.id] = 1; p.points += POINTS.mission; finished.push(m); }
  }
  return finished;
}
