// 每日任務、經驗值與等級。存在本機，每天重置任務進度，經驗值累積。
import { ROLES } from "./config.js";

const KEY = "cw_progress_v1";
export const LEVEL_PTS = [0, 30, 80, 160, 280, 450, 700, 1000];
// 等級稱號依角色不同（config.js 的 titles）
export function levelsFor(roleId) {
  const role = ROLES.find((r) => r.id === roleId) || ROLES[0];
  return LEVEL_PTS.map((pts, i) => ({ pts, name: role.titles[i] }));
}
export const LEVELS = levelsFor("resident");
export const POINTS = { login: 3, report: 5, safe: 2, confirm: 2, call: 3, resolve: 5, mission: 10,
  flower: 2, share: 2, invite: 15, pick: 3, picked: 3, perk: 5, perkOk: 10, perkReport: 5, infoFix: 3, whisperOk: 5, dataCheck: 2 };

// 每個角色都有的每日任務（其餘依角色不同，見 config.js）
export const DAILY = [
  { id: "d_login", text: "登入巡視", type: "login", goal: 1 },
  { id: "d_kind", text: "在路上灑花，或分享好友碼", type: "kind", goal: 1 },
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

export function levelOf(points, roleId) {
  const LV = levelsFor(roleId);
  let i = 0;
  LV.forEach((l, k) => { if (points >= l.pts) i = k; });
  const cur = LV[i], next = LV[i + 1];
  return { lv: i + 1, name: cur.name, from: cur.pts, to: next ? next.pts : null,
    ratio: next ? (points - cur.pts) / (next.pts - cur.pts) : 1 };
}
export const titleFor = (points, roleId) => levelOf(points, roleId).name;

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
    case "safe": return c.safe || 0;
    case "call": return c.call || 0;
    case "care": return (c.call || 0) + (c.confirm || 0);   // 通報、關注、我也遇到都算，不一定要打電話
    case "kind": return (c.flower || 0) + (c.share || 0);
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
  const lv0 = levelOf(p.points, roleId).lv;
  const add = (k, v = 1) => { c[k] = (c[k] || 0) + v; };
  const gain = (k) => { p.points += POINTS[k]; p.total[k] = (p.total[k] || 0) + 1; };
  if (event === "login") { if (c.login) return { finished: [], levelUp: null }; add("login"); gain("login"); }
  else if (event === "report") { add("report"); if (opts.cat) add(`report:${opts.cat}`); gain("report"); }
  else if (event === "safe") { add("safe"); gain("safe"); }
  else if (event === "confirm") {
    add("confirm"); if (opts.cat) add(`confirm:${opts.cat}`); if (opts.watch) add("watch"); gain("confirm");
  }
  else if (event === "call") { add("call"); gain("call"); }
  else if (event === "resolve") { add("resolve"); gain("resolve"); }
  else if (event === "flower") { add("flower"); gain("flower"); }
  else if (event === "share") { if (c.share) return { finished: [], levelUp: null }; add("share"); gain("share"); }   // 分享每天算一次
  else if (["invite", "pick", "picked", "perk", "perkOk", "perkReport", "infoFix", "whisperOk", "dataCheck"].includes(event)) { add(event); gain(event); }
  else if (event === "walk") add("walk", opts.meters || 0);
  else if (event === "visit") { if (!c[`visit:${opts.target}`]) add(`visit:${opts.target}`); }
  else if (event === "arcade") add("arcade");
  const finished = [];
  for (const m of missionsFor(roleId, p)) {
    if (!m.done && m.value >= m.goal) { p.done[m.id] = 1; p.points += POINTS.mission; finished.push(m); }
  }
  const L = levelOf(p.points, roleId);
  return { finished, levelUp: L.lv > lv0 ? L : null };
}
