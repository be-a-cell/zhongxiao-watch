import { TICKER_TIPS, NEWS_PINNED, NEWS_PROGRESS, ROADMAP, ROAD_SETTLE, NEWS_UPDATES, CALL_GUIDE, APP_TITLE, CATEGORIES, LIGHT_CHANNELS, FREQ_OPTIONS, ROLES, LOCAL_CONTACTS, NEAR_ALERT_M, ARCADE_ENTER_M, CALL_CHANNELS, RESOLVE_METHODS, RESOLVE_N, PERSON_ROLES, CANCEL_HOURS,
  HOME_VILLAGE, GOOGLE_CLIENT_ID, TICKER_NEWS, BODY_COLORS, OLD_ROLE_BODY, SPONSOR_URL, SPONSOR_LINKS, EVIDENCE_GUIDE, EVIDENCE_MB } from "./config.js";
import { MapRenderer, POI_STYLE, poiShown, drawPoiIcon, VEC_SCALE } from "./render.js";
import { buildGraph, findPath, trimPath, pathLength } from "./route.js";
import { PET_KINDS, PET_LINES, PET_NEAR_M, PET_MAX, PET_LIFE_S, petAnimal, petsLeft, drawPet } from "./pets.js";
import { makeGeo, nearestArcade, polylineDist, pointInPoly, bbox, pointAlong, polyLength } from "./geo.js";
import { drawSlime, drawBubble, roleIcon } from "./characters.js";
import { DECOS, SLOTS, SLOT_NAME, BLESS_EXP, HEALTH_SPEED, bless, blessOf, toggleDeco, wornOf, addZeal, unlockDecos, needText, zealWord, warmWord, pickEvent, choose, needItem, eventsLeft, EVENT_DAILY } from "./life.js";
import * as api from "./api.js";
import { parseHours, hoursText, isOpenNow } from "./hours.js";
import { loadProgress, saveProgress, missionsFor, record, levelOf, levelsFor, POINTS, today } from "./missions.js";
import { drawActor3D } from "./actors3d.js";
import { GIFT_COUNT, GIFT_NEAR_M, GIFT_SKINS, GIFT_DAILY, pickGift, receiveGift, giftsLeft, bagOf, isLucky } from "./gifts.js";

const $ = (id) => document.getElementById(id);
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const WALK_SPEED = 5;            // 步行模式 m/s（遊戲用，比真實快）
export const RUN_SPEED = 16;     // 連點地圖：跑到點的位置
const DOUBLE_TAP_MS = 380, DOUBLE_TAP_PX = 40;
const PERSP = 700;
const ARCADE_DEG = 36, FP_DEG = 58;
const FP_SCALE = 8;   // 第一人稱的縮放（越大視點越低）
// 視角：指北 → 手機方向 → 第一人稱
// 視角：俯視（指北）→ 俯視（跟著手機方向轉）→ 第一人稱（手機方向，房屋立體）
const VIEWS = [
  { id: "north", name: "俯視", label: "指北" },
  { id: "heading", name: "俯視・手機方向", label: "方向" },
  { id: "fp", name: "第一人稱", label: "第一人稱" },
];
const SET_KEY = "cw_settings_v1";
const loadSettings = () => { try { return { joy: "left", ...JSON.parse(localStorage.getItem(SET_KEY) || "{}") }; } catch { return { joy: "left" }; } };
const FZ = { 1: 1, 2: 1.15, 3: 1.3 };   // 字的大小：小、中、大
function applySettings() {
  document.body.classList.toggle("joy-right", S.settings.joy === "right");
  document.body.classList.toggle("web", !api.isApp());   // 網頁版（不是 Google Play 的 App）：沒有通知
  const fz = FZ[S.settings.fz] || 1;
  document.documentElement.style.setProperty("--fz", fz);
  fitTopbar();
}
// 上方列：手機寬度不夠或字放大時，標題一行、按鈕一行；地圖上其他按鈕跟著上方列的高度往下排
function fitTopbar() {
  const tb = $("topbar");
  if (!tb) return;
  document.body.classList.toggle("tb2", (FZ[S.settings?.fz] || 1) > 1 || innerWidth < 480);
  document.documentElement.style.setProperty("--tbh", Math.round(tb.getBoundingClientRect().bottom) + "px");
}
addEventListener("resize", () => fitTopbar());
if (window.ResizeObserver && $("topbar")) new ResizeObserver(() => fitTopbar()).observe($("topbar"));

const S = {
  map: null, geo: null, r: null, vil: null,
  profile: null, progress: null,
  player: { x: 0, y: 0, moving: false, facing: "down", t: 0, hx: 0, hy: 1 },
  mode: "walk", gpsWatch: null, gpsTarget: null, gpsAcc: 0,
  cam: { x: 0, y: 0, scale: 2.4, anchorY: 0.5, rot: 0 }, follow: true,
  view: "north", compass: null, compassAt: 0, moveHeading: 0, prevScale: null,
  tiltDeg: 0, arcade: null, arcadesVisited: new Set(),
  reports: [], filters: { cats: new Set(CATEGORIES.map((c) => c.id)), days: 30, showResolved: true, showStale: false },
  pick: null, picking: false, moveTarget: null, route: null,
  joy: { x: 0, y: 0 }, keys: new Set(),
  npcs: [], pets: [], bubble: null, alerted: new Set(), walkAcc: 0, fx: null, pins: [], curVil: "",
};

// Google Play 版（TWA）：從 App 開啟時網址帶 ?src=twa，或 referrer 是 android-app://
const IS_APP = (() => {
  try {
    if (new URLSearchParams(location.search).get("src") === "twa" || document.referrer.startsWith("android-app://")) sessionStorage.setItem("cw_twa", "1");
    return sessionStorage.getItem("cw_twa") === "1";
  } catch { return false; }
})();
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "localhost")) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

// ---------- 啟動 ----------
async function init() {
  $("appTitle").textContent = APP_TITLE;
  document.title = APP_TITLE;
  $("modeBadge").textContent = api.isOnline() ? "連線" : "單機";
  S.settings = loadSettings();
  applySettings();
  const res = await fetch("data/map.json");
  S.map = await res.json();
  S.geo = makeGeo(S.map);
  await loadVillages();
  S.r = new MapRenderer($("map"), S.map, { villages: S.vilPolys, town: S.townRings });
  S.r.onLoad = onChunkLoad;
  S.r.addStatic("pois", S.placePois);
  try {
    const manual = await (await fetch("data/arcades_manual.json")).json();
    S.r.addStatic("arcades", manual.map((a) => ({ n: a.n || "騎樓", pts: a.pts || a.latlon.map(([lat, lon]) => toXYArr(lat, lon)), src: "manual" })));
  } catch { /* 沒有手動檔就略過 */ }
  try { S.hoursManual = await (await fetch("data/hours_manual.json")).json(); } catch { S.hoursManual = {}; }
  try {
    const extra = await (await fetch("data/pois_manual.json")).json();
    S.r.addStatic("pois", extra.map((p) => { const q = toXYArr(p.lat, p.lon); return { n: p.n, k: p.k, x: q[0], y: q[1] }; }));
  } catch { /* 沒有手動地標就略過 */ }
  layoutStage();
  try {
    const em = await (await fetch("tiles/emap/index.json")).json();
    S.r.setBasemap(em, (lat, lon) => S.geo.toXY(lat, lon), (x, y) => S.geo.toLatLon(x, y));
    S.map.attribution += "；" + em.attribution;
  } catch { /* 沒有底圖就只畫街道圖 */ }

  // 起點：網址 ?v=樟樹里 指定的里，否則預設的里；放在里中心附近的道路上
  const want = new URLSearchParams(location.search).get("v");
  const start = S.vilPolys.find((v) => v.name === want) || S.vilPolys.find((v) => v.name === HOME_VILLAGE) || S.vilPolys[0];
  const office = chiefPoi(start.name);
  const p0 = office && villageAt(office.x, office.y) === start.name ? office : { x: start.lx, y: start.ly };
  S.player.x = S.cam.x = p0.x;
  S.player.y = S.cam.y = p0.y;
  await S.r.loadArea(p0.x - 300, p0.y - 300, p0.x + 300, p0.y + 300, 0);
  snapStart();

  S.profile = JSON.parse(localStorage.getItem("cw_profile") || "null");
  if (S.profile?.body && OLD_ROLE_BODY[S.profile.role] === S.profile.body.toLowerCase()) {
    S.profile.body = (ROLES.find((r) => r.id === S.profile.role) || {}).body || S.profile.body;
    localStorage.setItem("cw_profile", JSON.stringify(S.profile));
  }
  S.progress = loadProgress();
  await devHooks();
  buildLegend();
  bindInput();
  bindDrop();
  bindLegend();
  startTicker();
  spawnNpcs();
  updateVillage(true);
  updateWho();
  setMode("walk");
  window.addEventListener("resize", layoutStage);
  const ref = api.cleanCode(new URLSearchParams(location.search).get("ref"));
  if (api.CODE_RE.test(ref)) localStorage.setItem(REF_KEY, ref);   // 朋友分享的邀請連結
  if (!S.profile) openProfile(true);
  else track("login");
  bindSync();
  await refreshReports();
  refreshSocial();
  loadPerks();
  newsDot();
  inboxDot();
  setInterval(() => { checkPerkRemind(); maybeAskCheck(); }, 60000);
  const h = location.hash.slice(1).split(",");
  if (h.includes("demo") && !api.isOnline()) {
    if (h.includes("detail") && S.reports[0]) openDetail(S.reports[0]);
    if (h.includes("report")) openReportForm();
    if (h.includes("missions")) openMissions();
    if (h.includes("profile")) openProfile(false);
    if (h.includes("fp")) setView("fp");
  }
  // 地圖資料每 2 分鐘更新一次（畫面在背景時不抓，省流量也減輕後台負擔）
  setInterval(() => { if (api.isOnline() && document.visibilityState === "visible") { refreshReports(); refreshSocial(); } }, 120000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && api.isOnline() && Date.now() - (S.lastRefresh || 0) > 60000) refreshReports(); });
  requestAnimationFrame(loop);
}

function toXYArr(lat, lon) { const p = S.geo.toXY(lat, lon); return [p.x, p.y]; }

// 新分塊載入：路名候選要重算
function onChunkLoad() { S._roads = null; }

function snapStart() {
  // 找最接近目前起點、而且在同一個里裡的有名字街道上的一點
  const vil = villageAt(S.player.x, S.player.y);
  let q = null, qd = 400;
  for (const r of S.map.roads) {
    if (!r.n || !["tertiary", "residential", "unclassified", "secondary", "living_street"].includes(r.k)) continue;
    if (polylineDist(S.player.x, S.player.y, r.pts) >= qd) continue;
    const L = polyLength(r.pts);
    for (let t = 0; t <= L; t += 5) {
      const p = pointAlong(r.pts, t), d = Math.hypot(p.x - S.player.x, p.y - S.player.y);
      if (d < qd && (!vil || villageAt(p.x, p.y) === vil)) { qd = d; q = p; }
    }
  }
  if (q) { S.player.x = S.cam.x = q.x; S.player.y = S.cam.y = q.y; }
}

// ---------- 村里、里長、派出所 ----------
async function loadVillages() {
  try { S.vil = await (await fetch("data/villages.json")).json(); }
  catch { S.vil = { polys: {}, chiefs: {}, police: [], labels: {}, townRings: [] }; }
  // 村里界（官方）轉成地圖座標
  S.vilPolys = Object.entries(S.vil.polys || {}).map(([name, rings]) => {
    const xy = rings.map((ring) => ring.map(([lon, lat]) => toXYArr(lat, lon)));
    const lab = S.vil.labels?.[name];
    const [x0, y0, x1, y1] = bbox(xy.flat());
    const c = lab ? S.geo.toXY(lab[1], lab[0]) : { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    return { name, rings: xy, bb: [x0, y0, x1, y1], lx: c.x, ly: c.y };
  });
  S.townRings = (S.vil.townRings || []).map((ring) => ring.map(([lon, lat]) => toXYArr(lat, lon)));
  S.placePois = [];
  for (const [v, c] of Object.entries(S.vil.chiefs || {})) {
    const p = S.geo.toXY(c.lat, c.lon);
    // 同一地址（區公所）只放一個圖示
    const dup = S.placePois.find((q) => q.k === "chief" && Math.hypot(q.x - p.x, q.y - p.y) < 3);
    if (dup) { dup.villages.push(v); dup.n = `區公所（${dup.villages.length} 里辦公處）`; continue; }
    S.placePois.push({ n: `${v}辦公處`, k: "chief", x: p.x, y: p.y, villages: [v] });
  }
  for (const s of S.vil.police || []) {
    const p = S.geo.toXY(s.lat, s.lon);
    S.placePois.push({ n: s.n, k: "police", x: p.x, y: p.y, station: s });
  }
}

// 依位置判斷里別：內政部國土測繪中心村里界；汐止區外回傳 ""
function villageAt(x, y) {
  for (const v of S.vilPolys || []) {
    const [x0, y0, x1, y1] = v.bb;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    let inside = false;
    for (const ring of v.rings) if (pointInPoly(x, y, ring)) inside = !inside;
    if (inside) return v.name;
  }
  return "";
}
const reportVillage = (r) => r.village || villageAt(r.x, r.y);
// 汐止區外（台灣其他地方）：可以走、可以回報，但只提供 110、119
export const TW_BOX = { s: 21.8, n: 26.4, w: 118.1, e: 122.1 };
const inTaiwan = (lat, lon) => lat >= TW_BOX.s && lat <= TW_BOX.n && lon >= TW_BOX.w && lon <= TW_BOX.e;
let twBox = null;
function twXY() {
  if (!twBox) { const a = S.geo.toXY(TW_BOX.n, TW_BOX.w), b = S.geo.toXY(TW_BOX.s, TW_BOX.e); twBox = { x0: a.x, y0: a.y, x1: b.x, y1: b.y }; }
  return twBox;
}
const isOutside = (r) => !reportVillage(r);
const inTownBox = (x, y) => { const [w, h] = S.map.size; return x >= 0 && y >= 0 && x <= w && y <= h; };
export const OUTSIDE_CHANNELS = ["110", "119", "其他"];
function outsideRows() {
  return telRow("緊急報案（警察）", "110") + telRow("火災、救護", "119") +
    `<p class="muted">汐止區外暫時只提供 110、119。</p>`;
}
const chiefPoi = (v) => S.placePois.find((p) => p.k === "chief" && p.villages.includes(v));
// 派出所：依汐止分局公告的轄區里別；查不到才用最近的
function policeFor(v, x, y) {
  const own = S.placePois.find((p) => p.k === "police" && (p.station.villages || []).includes(v));
  if (own) return own;
  let best = null, bd = Infinity;
  for (const p of S.placePois) {
    if (p.k !== "police") continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// 走到別的里：標題、里界高亮、畫面邊緣的里辦公處與派出所跟著換
function updateVillage(force) {
  const v = villageAt(S.player.x, S.player.y);
  if (v === S.curVil && !force) return;
  const prev = S.curVil;
  S.curVil = v;
  S.r.highlight = v;
  if (S.perks) perkDot();
  $("curVil").textContent = v ? `・${v}` : "・汐止區外";
  for (const p of S.placePois) p.pin = false;
  S.pins = v ? [chiefPoi(v), policeFor(v, S.player.x, S.player.y)].filter(Boolean) : [];
  for (const p of S.pins) p.pin = true;
  if (prev && v && !force) toast(`進入 ${v}`);
}

// ---------- 回報資料 ----------
async function refreshReports() {
  try {
    const list = await api.listReports(S.filters.days);
    S.lastRefresh = Date.now();
    const pending = S.reports.filter((r) => r.pending || r.practice);
    S.reports = [...list.map((r) => ({ ...r, ...S.geo.toXY(+r.lat, +r.lon) })), ...pending];
    checkWatched();
    if (api.isOnline()) await Promise.all(list.map((r) => api.adoptMine(r).catch(() => {})));
    buildLegend();
  } catch (e) {
    toast("讀取回報失敗：" + e.message);
  }
}

// 把後台回傳（或本機先行）的回報資料併進地圖
function upsertReport(rep) {
  if (!rep) return null;
  const xy = S.geo.toXY(+rep.lat, +rep.lon);
  const i = S.reports.findIndex((o) => o.id === rep.id);
  const item = { ...(i >= 0 ? S.reports[i] : {}), ...rep, ...xy };
  if (i >= 0) S.reports[i] = item; else S.reports.push(item);
  buildLegend();
  return item;
}
function removeReport(id) { S.reports = S.reports.filter((o) => o.id !== id); buildLegend(); }

const lastOf = (r) => new Date(r.lastAt || r.created).getTime();
// 改善後又有人回報 → 警報
const isAlarm = (r) => Boolean(r.resolvedAt) && lastOf(r) > new Date(r.resolvedAt).getTime();
const RES_COLOR = "#fde68a";   // 已改善：淡黃色
const isResolved = (r) => Boolean(r.resolvedAt) && !isAlarm(r);
// 未連結 Google 的人開的回報，還沒有人確認
const isUnverified = (r) => r.unverified === true || r.verified === false;
// 同一人短時間在附近開了好幾件 → 待確認（其他人也回報或按「我也遇到」就解除）
const isReview = (r) => r.review === true;
// 很久沒人回應：依回報的頻率決定等多久（沒刪除，篩選可再打開）
export const STALE_DAYS = { daily: 14, weekly: 30, sometimes: 90, once: 90 };
const isStale = (r) => !r.resolvedAt && !r.pending && Date.now() - lastOf(r) > (STALE_DAYS[r.freq] || 90) * 86400000;
const isFaint = (r) => isUnverified(r) || isReview(r) || isStale(r);
const people = (r) => 1 + (+r.merged || 0) + (+r.metoo || 0);

// 畫面上要顯示的回報：資料或篩選有變動才重算（每 5 秒也重算一次，讓過期的淡出）
function visibleReports() {
  const now = Date.now();
  if (S.vis && !S.visDirty && now - S.visAt < 5000) return S.vis;
  const since = now - S.filters.days * 86400000;
  S.vis = S.reports.filter((r) => S.filters.cats.has(r.cat) && lastOf(r) >= since
    && (S.filters.showResolved || !isResolved(r)) && (S.filters.showStale || !isStale(r)));
  S.visDirty = false; S.visAt = now;
  return S.vis;
}

// 縮小時把靠近的回報併成一個數字圈：用地圖上的固定格子（移動視角不會變），縮到很小時每個里一個圈
const CLUSTER_SCALE = 0.35, VIL_SCALE = 0.12;
let vilByName = null;
function clusters(V) {
  const byVil = S.cam.scale < VIL_SCALE, m = new Map();
  const cw = Math.pow(2, Math.round(Math.log2(40 / S.cam.scale)));   // 格子邊長（公尺）
  if (byVil && !vilByName) vilByName = new Map((S.vilPolys || []).map((v) => [v.name, v]));
  for (const r of visibleReports()) {
    let k = "", ax, ay;
    if (byVil) {
      if (r._vil === undefined) r._vil = reportVillage(r);
      const vg = vilByName.get(r._vil);
      if (vg) { k = "v:" + vg.name; ax = vg.lx; ay = vg.ly; }
    }
    if (!k) k = Math.floor(r.x / cw) + "," + Math.floor(r.y / cw);
    let g = m.get(k);
    if (!g) m.set(k, (g = { n: 0, wx: 0, wy: 0, ax, ay, cats: {}, alarm: 0, list: [] }));
    g.wx += r.x; g.wy += r.y; g.n++; g.list.push(r);
    if (!isResolved(r)) g.cats[r.cat] = (g.cats[r.cat] || 0) + 1;
    if (isAlarm(r)) g.alarm++;
  }
  const out = [];
  for (const g of m.values()) {
    const wx = g.wx / g.n, wy = g.wy / g.n;
    const s = S.r.toScreenV(V, g.ax ?? wx, g.ay ?? wy);
    if (s.x < -40 || s.y < -40 || s.x > S.r.w + 40 || s.y > S.r.h + 40) continue;
    const top = Object.entries(g.cats).sort((a, b) => b[1] - a[1])[0];
    out.push({ ...g, x: s.x, y: s.y, wx, wy, vil: g.ax !== undefined, color: g.alarm ? "#dc2626" : top ? CAT[top[0]].color : RES_COLOR, done: !g.alarm && !top });
  }
  return out;
}

function buildLegend() {
  S.visDirty = true;
  const el = $("legend");
  el.innerHTML = "";
  const since = Date.now() - S.filters.days * 86400000;
  for (const c of CATEGORIES) {
    const n = S.reports.filter((r) => r.cat === c.id && lastOf(r) >= since).length;
    const b = document.createElement("button");
    b.className = "chip" + (S.filters.cats.has(c.id) ? "" : " off");
    b.innerHTML = `<span class="dot" style="background:${c.color}"></span>${c.name}<span class="n">${n}</span>`;
    b.onclick = () => {
      if (el.dragged) return;
      S.filters.cats.has(c.id) ? S.filters.cats.delete(c.id) : S.filters.cats.add(c.id);
      const top = el.scrollTop; buildLegend(); el.scrollTop = top;
    };
    el.appendChild(b);
  }
  legendFade();
}
// 類別清單：滑到底就不顯示下方淡出；滑鼠也能按住拖曳（手機用手指滑）
function legendFade() { const el = $("legend"); el.classList.toggle("end", el.scrollTop + el.clientHeight >= el.scrollHeight - 2); }
// 種類清單收合（記在這支手機）
const LEGEND_MIN = "cw_legend_min";
function setLegendMin(on) {
  document.body.classList.toggle("lg-min", on);
  $("legendTog").textContent = on ? "種類 ▾" : "種類 ▴";
  localStorage.setItem(LEGEND_MIN, on ? "1" : "");
}
function bindLegend() {
  const el = $("legend");
  setLegendMin(localStorage.getItem(LEGEND_MIN) === "1");
  $("legendTog").onclick = () => setLegendMin(!document.body.classList.contains("lg-min"));
  el.addEventListener("scroll", legendFade);
  let y0 = null, t0 = 0;
  el.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") return; y0 = e.clientY; t0 = el.scrollTop; el.dragged = false; });
  addEventListener("pointermove", (e) => {
    if (y0 == null) return;
    if (Math.abs(e.clientY - y0) > 4) el.dragged = true;
    el.scrollTop = t0 - (e.clientY - y0);
  });
  addEventListener("pointerup", () => { y0 = null; setTimeout(() => { el.dragged = false; }, 0); });
}

// ---------- 模式：GPS / 步行 ----------
function setMode(mode) {
  S.mode = mode;
  $("btnCenter").classList.toggle("on", mode === "gps");
  $("joystick").classList.toggle("hidden", mode === "gps");
  if (mode === "walk" && S.gpsWatch != null) { navigator.geolocation.clearWatch(S.gpsWatch); S.gpsWatch = null; }
}

function startGps() {
  if (!("geolocation" in navigator)) return toast("這台裝置不支援定位");
  if (!window.isSecureContext) return toast("需以 https 網址開啟才能定位");
  toast("定位中…");
  let first = true;
  S.gpsWatch = navigator.geolocation.watchPosition((pos) => {
    const p = S.geo.toXY(pos.coords.latitude, pos.coords.longitude);
    if (!inTaiwan(pos.coords.latitude, pos.coords.longitude)) {
      if (first) { toast("目前不在台灣，先用步行模式逛逛"); setMode("walk"); }
      first = false;
      return;
    }
    if (first) { S.player.x = p.x; S.player.y = p.y; S.follow = true; setMode("gps"); toast("已開啟定位"); }
    first = false;
    S.gpsTarget = p; S.gpsAcc = pos.coords.accuracy;
  }, (err) => {
    toast(err.code === 1 ? "定位權限被拒絕，可到瀏覽器設定開啟" : "無法取得定位");
    setMode("walk");
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 });
}

// ---------- 視角：指北 / 手機方向 / 第一人稱 ----------
function setView(id) {
  const was = S.view;
  S.view = id;
  if (id === "fp" && was !== "fp") { S.prevScale = S.cam.scale; setScale(Math.max(S.cam.scale, FP_SCALE)); S.follow = true; }
  if (id !== "fp" && was === "fp" && S.prevScale) { setScale(S.prevScale); S.prevScale = null; }
  if (id !== "north") enableCompass();
  const v = VIEWS.find((x) => x.id === id);
  $("viewLabel").textContent = v.label;
  $("btnView").classList.toggle("on", id !== "north");
  document.body.classList.toggle("fp", id === "fp");
  layoutStage();
}

// 第一人稱時把畫布往上、左右延伸，遠處街道才會填滿畫面
function layoutStage() {
  const W = innerWidth, H = innerHeight;
  S.box = S.view === "fp" ? { l: -0.5 * W, t: -1.0 * H, w: 2 * W, h: 2 * H } : { l: 0, t: 0, w: W, h: H };
  const st = $("stage");
  Object.assign(st.style, { left: S.box.l + "px", top: S.box.t + "px", width: S.box.w + "px", height: S.box.h + "px" });
  S.r.dpr = Math.min(window.devicePixelRatio || 1, S.view === "fp" ? 1.25 : 2);
  S.r.resize();
  if (!S.c3d) { S.c3d = document.createElement("canvas"); S.c3d.id = "bld3d"; $("viewport").appendChild(S.c3d); }
}

let compassOn = false;
function enableCompass() {
  if (compassOn) return;
  const onOri = (e) => {
    let h = null;
    if (typeof e.webkitCompassHeading === "number") h = e.webkitCompassHeading;            // iOS
    else if (e.absolute && typeof e.alpha === "number") h = 360 - e.alpha;                 // Android
    if (h == null) return;
    const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    S.compass = (((h + so) % 360) * Math.PI) / 180;
    S.compassAt = performance.now();
  };
  const listen = () => {
    compassOn = true;
    if ("ondeviceorientationabsolute" in window) addEventListener("deviceorientationabsolute", onOri);
    else addEventListener("deviceorientation", onOri);
    setTimeout(() => { if (!S.compassAt && S.view !== "north") toast("沒有方向感測，改用行進方向"); }, 2000);
  };
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === "function") {
    D.requestPermission().then((r) => (r === "granted" ? listen() : toast("未允許方向感測，改用行進方向"))).catch(listen);
  } else listen();
}

const wrapAng = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- 輸入 ----------
// 角色在螢幕上的高度（0..1）：平面 0.5、騎樓 0.62、第一人稱 0.8
function screenAnchor() {
  const d = S.tiltDeg;
  return 0.5 + 0.12 * Math.min(d, ARCADE_DEG) / ARCADE_DEG + 0.18 * Math.max(0, d - ARCADE_DEG) / (FP_DEG - ARCADE_DEG);
}
// ox, oy：變形原點（畫布內座標）；sx0, sy0：原點在螢幕上的位置
function stageParams() {
  const deg = S.tiltDeg, b = S.box;
  const k = 1 + 0.35 * Math.min(deg, ARCADE_DEG) / ARCADE_DEG + 0.2 * Math.max(0, deg - ARCADE_DEG) / (FP_DEG - ARCADE_DEG);
  const ox = b.w / 2, oy = S.r.h * S.cam.anchorY;
  return { P: PERSP, th: (deg * Math.PI) / 180, k, ox, oy, sx0: b.l + ox, sy0: b.t + oy };
}
// 螢幕座標 → 畫布(未傾斜)座標：CSS perspective + rotateX + scale 的反運算
function unproject(sx, sy) {
  const { P, th, k, ox, oy, sx0, sy0 } = stageParams();
  if (th === 0) return { x: ox + (sx - sx0) / k, y: oy + (sy - sy0) / k };
  const Ys = sy - sy0;
  const Y1 = (Ys * P) / (P * Math.cos(th) + Ys * Math.sin(th));
  const f = P / (P - Y1 * Math.sin(th));
  return { x: ox + (sx - sx0) / f / k, y: oy + Y1 / k };
}
function screenToWorld(sx, sy) { const p = unproject(sx, sy); return S.r.toWorld(S.cam, p.x, p.y); }

function bindInput() {
  const cv = $("map");
  const ptrs = new Map();
  let moved = false, pinch0 = null;
  cv.addEventListener("pointerdown", (e) => {
    try { cv.setPointerCapture(e.pointerId); } catch { /* 合成事件或已放開 */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    moved = false; S.camAnim = null;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), s: S.cam.scale, w: screenToWorld(mx, my) };
    }
  });
  cv.addEventListener("pointermove", (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    if (ptrs.size === 1) {
      if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 8) moved = true;
      if (moved) {
        const w0 = screenToWorld(p.x, p.y), w1 = screenToWorld(e.clientX, e.clientY);
        S.cam.x -= w1.x - w0.x; S.cam.y -= w1.y - w0.y; S.follow = false;
      }
    }
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2 && pinch0) {
      moved = true;
      const [a, b] = [...ptrs.values()];
      setScale(pinch0.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch0.d);
      if (!S.follow) {  // 以兩指中間為中心縮放
        const now = screenToWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
        S.cam.x += pinch0.w.x - now.x; S.cam.y += pinch0.w.y - now.y;
      }
    }
  });
  const up = (e) => {
    const p = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch0 = null;
    if (p && !moved && ptrs.size === 0) onTap(e.clientX, e.clientY);
  };
  cv.addEventListener("pointerup", up);
  // 手機點地圖後瀏覽器會再補一個 click，會落在剛打開的卡片遮罩上把卡片關掉
  cv.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  cv.addEventListener("pointercancel", (e) => { ptrs.delete(e.pointerId); pinch0 = null; });
  cv.addEventListener("wheel", (e) => { e.preventDefault(); S.camAnim = null; setScale(S.cam.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, { passive: false });

  // 搖桿
  const joy = $("joystick"), stick = $("stick");
  let joyId = null;
  const joyMove = (e) => {
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const m = Math.hypot(dx, dy), max = r.width / 2 - 10;
    S.joyRun = m > r.width / 2;   // 手指移到移動鍵外面：奔跑
    if (m > max) { dx *= max / m; dy *= max / m; }
    stick.style.transform = `translate(${dx}px, ${dy}px)`;
    S.joy = { x: dx / max, y: dy / max };
    S.moveTarget = null;
  };
  let joyHide = setTimeout(() => joy.classList.add("idle"), 3000);
  joy.addEventListener("pointerdown", (e) => { clearTimeout(joyHide); joy.classList.remove("idle"); joyId = e.pointerId; try { joy.setPointerCapture(e.pointerId); } catch { /* 沒有真的手指 */ } joyMove(e); });
  joy.addEventListener("pointermove", (e) => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = (e) => { if (e.pointerId !== joyId) return; joyId = null; S.joy = { x: 0, y: 0 }; S.joyRun = false; stick.style.transform = "";
    clearTimeout(joyHide); joyHide = setTimeout(() => joy.classList.add("idle"), 1200); };
  joy.addEventListener("pointerup", joyEnd); joy.addEventListener("pointercancel", joyEnd);

  addEventListener("keydown", (e) => { if (e.target.tagName !== "TEXTAREA" && e.target.tagName !== "INPUT") S.keys.add(e.key.toLowerCase()); });
  addEventListener("keyup", (e) => S.keys.delete(e.key.toLowerCase()));

  // ◎：沒開定位 → 開定位；開著但在看別的地方 → 回到自己；已經在自己身上 → 關掉定位
  $("btnCenter").onclick = () => {
    if (S.mode !== "gps") { S.follow = true; return startGps(); }
    if (!S.follow) { S.follow = true; return; }
    setMode("walk"); toast("已關閉定位，用移動鍵走");
  };
  $("btnReport").onclick = () => openReportForm();
  $("btnMissions").onclick = openMissions;
  $("btnPerks").onclick = () => openPerks();
  $("btnInbox").onclick = () => openInbox();
  $("btnWhisper").onclick = () => openWhisper();
  $("btnMenu").onclick = openMenu;
  $("btnLamp").onclick = () => { setLamp((S.lamp + 1) % 3); toast(LAMP_NAME[S.lamp], S.lamp ? "#1e2547" : "#64748b"); };
  try { setLamp(+localStorage.getItem(NIGHT_KEY) || 0); } catch { /* ignore */ }
  $("btnView").onclick = () => {
    const i = VIEWS.findIndex((v) => v.id === S.view);
    const next = VIEWS[(i + 1) % VIEWS.length];
    setView(next.id);
    toast(`視角：${next.name}`);
  };
  $("routeX").onclick = () => stopRoute("已取消路線");
  $("pickCancel").onclick = () => { S.picking = false; $("pickHint").classList.add("hidden"); openReportForm(S.draft); };
  $("sheetBack").onclick = closeSheet;
}

function setScale(s) { S.cam.scale = Math.max(0.03, Math.min(10, s)); }

// 平順地移動、縮放到某處（點數字圈時用），讓人看得出是從哪裡放大的
export const ZOOM_MS = 650;
function zoomTo(x, y, scale, ms = ZOOM_MS) {
  S.camAnim = { x0: S.cam.x, y0: S.cam.y, s0: S.cam.scale, x1: x, y1: y, s1: Math.max(0.03, Math.min(10, scale)), t0: performance.now(), ms };
}
function stepCamAnim(now) {
  const a = S.camAnim; if (!a) return;
  const u = Math.min(1, (now - a.t0) / a.ms), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  // 縮放用對數內插；位置跟著螢幕比例走，放大點會一直留在畫面上
  const s = a.s0 * Math.pow(a.s1 / a.s0, e);
  const f = a.s1 === a.s0 ? e : (1 / a.s0 - 1 / s) / (1 / a.s0 - 1 / a.s1);
  S.cam.scale = s; S.cam.x = a.x0 + (a.x1 - a.x0) * f; S.cam.y = a.y0 + (a.y1 - a.y0) * f;
  if (u >= 1) S.camAnim = null;
}

function onTap(sx, sy) {
  const w = screenToWorld(sx, sy);
  if (S.picking) {
    S.picking = false;
    $("pickHint").classList.add("hidden");
    S.draft.x = w.x; S.draft.y = w.y; S.draft.picked = true;
    const g = guessAddress(w.x, w.y);
    Object.assign(S.draft.addr, { road: g.road, lane: g.lane, alley: g.alley });
    openReportForm(S.draft);
    return;
  }
  // 新手教學點練習圓點：優先打開練習回報（跟別人的回報疊在一起也一樣）
  if (S.tut?.steps[S.tut.i]?.id === "practiceDot") {
    const pr = practiceRect(), pr0 = S.reports.find((o) => o.practice);
    const q = unproject(sx, sy);
    if (pr && pr0 && Math.hypot(q.x - (pr.left + pr.width / 2), q.y - (pr.top + pr.height / 2)) < pr.width) return openDetail(pr0);
  }
  // 第一人稱：先看有沒有點到立起來的標記（後畫的在上面）
  const hit3 = (S.tap3d || []).filter((h) => Math.hypot(h.x - sx, h.y - sy) < h.r + 8).pop();
  if (hit3) return openDetail(hit3.r0);
  // 點到回報圓點或右上角的通報氣泡？（以未傾斜畫布座標比較）
  const p = unproject(sx, sy);
  const V = S.r.view(S.cam);
  if (S.cam.scale < CLUSTER_SCALE && !S.night) {   // 縮小時：點數字圈 → 放大到那裡
    const g = clusters(V).find((q) => Math.hypot(q.x - p.x, q.y - p.y) < 20);
    if (g) {
      if (g.n === 1) return openDetail(g.list[0]);
      S.follow = false;
      zoomTo(g.wx, g.wy, Math.max(CLUSTER_SCALE * 1.15, Math.min(S.cam.scale * 3, 2.4)));
      return;
    }
  }
  let hit = null, hd = Infinity, bubble = false;
  for (const r of S.cam.scale < CLUSTER_SCALE && !S.night ? [] : visibleReports()) {
    const s = S.r.toScreenV(V, r.x, r.y);
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < Math.max(16, dotRadius(r) + 6) && d < hd) { hd = d; hit = r; bubble = false; }
    if (+r.called > 0) {
      const b = bubblePos(r, s);
      const db = Math.hypot(b.x - p.x, b.y - p.y);
      if (db < 12 && db < hd) { hd = db; hit = r; bubble = true; }
    }
  }
  if (hit && hit.pending) return toast("回報送出中…");
  if (hit) return bubble ? openCallLog(hit) : openDetail(hit);
  // 畫面邊緣的方向箭頭
  for (const e of S.edgePins || []) {
    if (Math.hypot(e.x - p.x, e.y - p.y) < 20) return openPlace(e.poi);
  }
  let poi = null, pd = 14;
  for (const q of S.map.pois) {
    if (!poiShown(q, S.cam.scale)) continue;
    const s = S.r.toScreenV(V, q.x, q.y);
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < pd) { pd = d; poi = q; }
  }
  if (poi) {
    if (poi.k === "chief" || poi.k === "police") return openPlace(poi);
    return openPoi(poi);
  }
  const tapNpc = (n) => {
    if (n.god) {
      const d = Math.hypot(n.x - S.player.x, n.y - S.player.y);
      if (d < GOD_NEAR_M * 2) return giveBless(n);
      S.bubble = { npc: n, text: n.blessed ? "平平安安" : "孩子，過來一下", until: performance.now() + 3200 };
      return;
    }
    if (n.event) return openEvent(n);
    if (n.gift && !n.found) {
      const d = Math.hypot(n.x - S.player.x, n.y - S.player.y);
      if (d < GIFT_NEAR_M * 2) return giveGift(n);
      S.bubble = { npc: n, text: `走近一點就找得到我（約 ${Math.round(d)} 公尺）`, until: performance.now() + 3200 };
      return;
    }
    S.bubble = { npc: n, text: n.gift ? "下次再來找我" : n.line(), until: performance.now() + 3200 };
  };
  if (use3d()) {
    const hp = (S.tapPet3d || []).filter((q) => Math.hypot(q.x - sx, q.y - sy) < q.r).pop();
    if (hp) return openPet(hp.pet);
  } else for (const pet of S.pets) {
    const s = S.r.toScreenV(V, pet.x, pet.y);
    if (Math.hypot(s.x - p.x, s.y - (p.y + 8)) < 18) return openPet(pet);
  }
  if (use3d()) {
    const h = (S.tapNpc3d || []).filter((q) => Math.hypot(q.x - sx, q.y - sy) < 26).pop();
    if (h) return tapNpc(h.n);
  } else for (const n of S.npcs) {
    const s = S.r.toScreenV(V, n.x, n.y);
    if (Math.hypot(s.x - p.x, s.y - (p.y + 12)) < 20) return tapNpc(n);
  }
  if (S.mode === "walk") {
    // 連點兩下（同一處附近）→ 用跑的；點一下 → 走過去
    const now = performance.now(), lt = S.lastTap;
    const run = Boolean(lt && now - lt.t < DOUBLE_TAP_MS && Math.hypot(lt.x - sx, lt.y - sy) < DOUBLE_TAP_PX) || (S.moveTarget?.run && S.player.moving);
    S.lastTap = { t: now, x: sx, y: sy };
    S.moveTarget = { x: w.x, y: w.y, run };
    S.follow = true;
  }
}

// ---------- NPC 居民 ----------
const NPC_LINES = [
  "早安！", "騎樓的機車又擋住了", "這段晚上有點暗", "樓下的狗一直叫", "看到菸蒂記得回報",
  "巡守隊辛苦了", "今天市場好多人", "孩子上學走這條比較安全", "我按了「我已關注」", "有事打 1999",
  "里長電話點里辦公處圖示就有", "今天這條路很平安", "升到巡守隊員了！",
];
// 居民 NPC 在你附近的街上走；你走遠了，他們會換到你附近的街
function nearRoads(x, y, R = 350) {
  return S.map.roads.filter((r) => r.n && ["residential", "tertiary", "unclassified", "living_street"].includes(r.k)
    && r.bb[2] > x - R && r.bb[0] < x + R && r.bb[3] > y - R && r.bb[1] < y + R && polyLength(r.pts) > 50);
}
// 每條路 0–2 個人，先放沒人的路；同一條路的兩個人分開站。
// 只放在離你 NPC_NEAR_M 內的那一段（長的路才不會放到很遠、一放好又被搬走而閃來閃去）。
// 附近的路都滿了 → 這個人先休息（不出現），有空位再回來。
const NPC_PER_ROAD = 2, NPC_END_M = 8, NPC_NEAR_M = 350, NPC_FAR_M = 500;
function nearSpan(road, L) {
  let a = -1, b = -1, acc = 0;
  const pts = road.pts, step = 15;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1], seg = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let t = 0; t <= seg; t += step) {
      const k = seg ? t / seg : 0;
      if (Math.hypot(p[0] + (q[0] - p[0]) * k - S.player.x, p[1] + (q[1] - p[1]) * k - S.player.y) <= NPC_NEAR_M) { if (a < 0) a = acc + t; b = acc + t; }
    }
    acc += seg;
  }
  return a < 0 ? null : [a, Math.min(b, L)];
}
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function placeNpc(n, roads) {
  const load = new Map();
  for (const m of S.npcs) if (m !== n && m.road) load.set(m.road, (load.get(m.road) || 0) + 1);
  const cands = [...shuffle(roads.filter((r) => !load.get(r))), ...shuffle(roads.filter((r) => (load.get(r) || 0) === 1))];
  for (const road of cands) {
    if ((load.get(road) || 0) >= NPC_PER_ROAD) continue;
    const L = polyLength(road.pts), sp = nearSpan(road, L);
    if (!sp) continue;
    const end = Math.min(NPC_END_M, L / 4);
    let lo = Math.max(sp[0], end), hi = Math.min(sp[1], L - end);
    if (hi < lo) { const m = Math.max(end, Math.min(L - end, (sp[0] + sp[1]) / 2)); lo = hi = m; }
    const other = S.npcs.find((m) => m !== n && m.road === road);
    let pos = lo + Math.random() * (hi - lo);
    if (other) {
      // 往離另一個人遠的那一頭放
      pos = other.s - lo > hi - other.s ? lo + Math.random() * Math.max(0, other.s - lo) * 0.4 : hi - Math.random() * Math.max(0, hi - other.s) * 0.4;
    }
    n.road = road; n.L = L; n.s = Math.max(end, Math.min(L - end, pos));
    return true;
  }
  n.road = null;
  return false;
}
function spawnNpcs() {
  const roads = nearRoads(S.player.x, S.player.y);
  if (!roads.length) return;
  // 每條路隨機 0–2 個路人，總數最多 9 個
  const order = roads.slice().sort(() => Math.random() - 0.5);
  let want = 0;
  for (const r of order) { want += [0, 1, 1, 2][Math.floor(Math.random() * 4)]; if (want >= 9) break; }
  want = Math.max(1, Math.min(9, want, roads.length * NPC_PER_ROAD));
  for (let i = 0; i < want; i++) {
    const role = ROLES[i % ROLES.length];
    const n = {
      dir: Math.random() < 0.5 ? 1 : -1, speed: 1 + Math.random() * 0.6,
      pause: 0, x: 0, y: 0, t: Math.random() * 3, head: role.head, body: role.body, facing: "down", moving: true,
      line: () => NPC_LINES[Math.floor(Math.random() * NPC_LINES.length)],
      event: i % 3 === 0 ? pickEvent() : null,   // 約三分之一的路人有事情找你（頭上有「!」）
    };
    S.npcs.push(n);
    if (!placeNpc(n, roads)) restNpc(n);
  }
  for (let i = 0; i < GIFT_COUNT; i++) {
    const n = { dir: 1, speed: 0.5, pause: 0, x: 0, y: 0, t: Math.random() * 3, facing: "down", moving: false, gift: true, line: () => "" };
    S.npcs.push(n);
    newGift(n, roads);
    if (!n.road) restNpc(n);
  }
}
// 送禮的居民：換一個地方、換一個樣子
// 沒地方站的人先休息（不畫、不能點），附近有空的路再回來
function restNpc(n) { S.npcs = S.npcs.filter((m) => m !== n); (S.npcIdle = S.npcIdle || []).push(n); }
function fixNpcs(nowMs) {
  S.npcIdle = S.npcIdle || [];
  const lost = S.npcs.filter((n) => !n.god && !n.road);
  for (const n of lost) restNpc(n);
  if (nowMs - (S.npcFixAt || 0) < 1000) return;
  S.npcFixAt = nowMs;
  const far = S.npcs.filter((n) => !n.god && Math.hypot(n.x - S.player.x, n.y - S.player.y) > NPC_FAR_M);
  if (!far.length && !S.npcIdle.length) return;
  const roads = nearRoads(S.player.x, S.player.y);
  for (const n of far) if (!placeNpc(n, roads)) restNpc(n);
  for (const n of S.npcIdle.slice()) {
    S.npcs.push(n);
    if (placeNpc(n, roads)) S.npcIdle = S.npcIdle.filter((m) => m !== n);
    else S.npcs.pop();
  }
}
function newGift(n, roads) {
  Object.assign(n, GIFT_SKINS[Math.floor(Math.random() * GIFT_SKINS.length)], { found: false, cool: 0 });
  placeNpc(n, roads);
}
// 3 秒一次：走近送禮的居民就收到禮物
function giveGift(n) {
  if (!S.profile || n.found || n.cool > performance.now()) return;
  const before = levelOf(S.progress.points, S.profile.role).lv;
  const res = receiveGift(S.progress, pickGift(), today());
  const now = performance.now();
  if (!res) {
    n.cool = now + 20000;
    S.bubble = { npc: n, text: "今天的禮物送完了，明天再來找我", until: now + 3200 };
    return;
  }
  n.found = true; n.respawnAt = now + 45000;
  S.bubble = { npc: n, text: res.gift.line, until: now + 3500 };
  const extra = res.gift.deco ? (res.newDeco ? (wornOf(S.progress)[DECO_SLOT(res.gift.deco)] === res.gift.deco ? "新裝飾，已戴上・" : "新裝飾・") : "已經有了・") : "";
  toast(`${res.gift.icon ? res.gift.icon + " " : "⭐ "}${res.gift.name}（${extra}+${res.exp}${isLucky(S.progress, today()) && !res.gift.luck ? "・幸運加倍" : ""}）`, "#ca8a04");
  saveProgress(S.progress);
  const L = levelOf(S.progress.points, S.profile.role);
  if (L.lv > before) showLevelUp(L);
  updateWho();
  scheduleSync();
}
// ---------- 土地公：走到廟附近，有機會遇到，給一個祝福（每天一次）----------
const GOD_TEMPLE_M = 80, GOD_NEAR_M = 10, GOD_CHANCE = 0.5;
const GOD_LOOK = { head: "#fde7c4", body: "#b91c1c", deco: { head: "guanmao", face: "beard" } };
S.godTried = new Set();
function spawnGod(poi) {
  const dx = S.player.x - poi.x, dy = S.player.y - poi.y, d = Math.hypot(dx, dy) || 1, off = Math.min(8, d * 0.5);
  const n = { god: true, temple: poi.n, x: poi.x + (dx / d) * off, y: poi.y + (dy / d) * off, t: 0, facing: "down", moving: false, hx: dx / d, hy: dy / d, ...GOD_LOOK, line: () => "平平安安" };
  S.npcs = S.npcs.filter((m) => !m.god);
  S.npcs.push(n);
  S.bubble = { npc: n, text: "孩子，過來一下", until: performance.now() + 3500 };
  return n;
}
function updateGod(nowMs) {
  const g = S.npcs.find((m) => m.god);
  if (g) {
    const d = Math.hypot(g.x - S.player.x, g.y - S.player.y);
    if (!g.blessed && d < GOD_NEAR_M) giveBless(g);
    if ((g.leaveAt && nowMs > g.leaveAt) || d > 200) S.npcs = S.npcs.filter((m) => m !== g);
    return;
  }
  if (!S.profile || nowMs < (S.godCheck || 0)) return;
  S.godCheck = nowMs + 1000;
  const day = today();
  if (blessOf(S.progress, day)) return;
  const poi = (S.map.pois || []).filter((q) => q.k === "temple" && !S.godTried.has(day + q.n))
    .find((q) => Math.hypot(q.x - S.player.x, q.y - S.player.y) < GOD_TEMPLE_M);
  if (!poi) return;
  S.godTried.add(day + poi.n);
  if (Math.random() < GOD_CHANCE) spawnGod(poi);
}
function giveBless(n) {
  if (!S.profile || n.blessed) return;
  const before = levelOf(S.progress.points, S.profile.role).lv;
  const b = bless(S.progress, today());
  n.blessed = true; n.leaveAt = performance.now() + 5000;
  if (!b) { S.bubble = { npc: n, text: "今天已經保佑過你了", until: performance.now() + 3200 }; return; }
  S.bubble = { npc: n, text: b.line, until: performance.now() + 4500 };
  toast(`🙏 土地公保佑：${b.icon} ${b.name}・${b.desc}（+${BLESS_EXP}）`, "#b45309");
  addNote(`🙏 土地公保佑：${b.name}`);
  saveProgress(S.progress);
  const L = levelOf(S.progress.points, S.profile.role);
  if (L.lv > before) showLevelUp(L);
  updateWho();
  scheduleSync();
}
// ---------- 夜景（燈泡按鈕） ----------
let CLOUD = null;
function cloudTex() {
  if (CLOUD) return CLOUD;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d");
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const px = rnd() * 256, py = rnd() * 256, r = 14 + rnd() * 46;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {   // 四邊接得起來
      const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      g.addColorStop(0, "rgba(190,205,235,0.07)"); g.addColorStop(1, "rgba(190,205,235,0)");
      x.fillStyle = g; x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
    }
  }
  return (CLOUD = c);
}
function drawClouds(ctx, t) {
  const c = cloudTex(), k = 3, w = 256 * k;
  const ox = -((t * 6) % w), oy = -((t * 1.5) % w);
  ctx.save(); ctx.globalCompositeOperation = "screen";
  for (let x = ox; x < S.r.w; x += w) for (let y = oy; y < S.r.h; y += w) ctx.drawImage(c, x, y, w, w);
  ctx.restore();
}
const lampPhase = (r) => { let h = 0; const s = String(r.id || r.x); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997; return h / 997 * 6.283; };
// 越多人關注、我也遇到、通報（含合併的回報），燈越亮越大：0 人 = 0，約 16 人 = 1
export const lampPower = (r) => Math.min(1, Math.sqrt((+r.metoo || 0) + (+r.watch || 0) + (+r.called || 0) + (+r.merged || 0)) / 4);
// 燈的大小跟著比例尺：縮小時變小免得擠在一起，最小 2.2、最大 6 像素（平安白光是它的 4.2 倍）
const lampR = () => Math.max(2.2, Math.min(6, 4.5 * Math.pow(S.cam.scale / 0.6, 0.35)));
// 燈的顏色：已改善 = 黃；再犯 = 紅；有人通報 = 橘；其他事件 = 綠
// [光暈, 中段, 外圈, 燈心] RGB
export const LAMP_TONES = {
  done: [[255, 225, 130], [253, 224, 96], [250, 204, 21], [255, 248, 200]],
  event: [[120, 240, 150], [74, 222, 128], [34, 197, 94], [225, 255, 232]],
  called: [[255, 175, 90], [251, 146, 60], [249, 115, 22], [255, 236, 212]],
  again: [[255, 110, 100], [248, 113, 113], [239, 68, 68], [255, 222, 218]],
};
export const lampTone = (r) => isAlarm(r) ? "again" : isResolved(r) ? "done" : +r.called > 0 ? "called" : "event";
function drawLamps(ctx, V, t) {
  const R = lampR(), pts = [];
  for (const r of visibleReports()) {
    const s = S.r.toScreenV(V, r.x, r.y);
    if (s.x < -40 || s.y < -40 || s.x > S.r.w + 40 || s.y > S.r.h + 40) continue;
    pts.push([s.x, s.y, 0.6 + 0.4 * Math.sin(t * 2.2 + (r._ph ??= lampPhase(r))), lampPower(r), LAMP_TONES[lampTone(r)]]);
  }
  pts.sort((a, b) => a[3] - b[3]);   // 亮的畫在上面
  const rgb = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (const [x, y, tw, p, k] of pts) {
    const gr = R * (2.6 + 2.4 * p);
    const g = ctx.createRadialGradient(x, y, 0, x, y, gr);
    g.addColorStop(0, rgb(k[0], (0.28 + 0.4 * p) * tw)); g.addColorStop(1, rgb(k[2], 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, gr, 0, Math.PI * 2); ctx.fill();
  }
  // 燈心：中間偏白（越多人越白、越大），往外漸層淡掉，沒有硬邊
  ctx.globalCompositeOperation = "source-over";
  for (const [x, y, tw, p, k] of pts) {
    const cr = R * (1.5 + 0.8 * p), a = 0.75 + 0.25 * tw;
    const c0 = k[3].map((v) => v + (255 - v) * p | 0);
    const g = ctx.createRadialGradient(x, y, 0, x, y, cr);
    g.addColorStop(0, rgb(c0, a));
    g.addColorStop(0.25 + 0.2 * p, rgb(k[1], a * (0.85 + 0.15 * p)));
    g.addColorStop(0.7, rgb(k[2], a * 0.35));
    g.addColorStop(1, rgb(k[2], 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, cr, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
// 光線模式：有人回報「這裡平安」的地方，淡淡的白光（比燈大一點，跟道路差不多淡）
// 最後一次平安回報後，白光在 SAFE_FADE_DAYS 天內慢慢變暗到消失
export const SAFE_FADE_DAYS = 30;
export const safeFade = (at, now = Date.now()) => Math.max(0, 1 - (now - (at || now)) / (SAFE_FADE_DAYS * 86400000));
S.safeSpots = [];
let safeAt = 0;
async function loadSafeSpots() {
  if (Date.now() - safeAt < 10 * 60 * 1000) return;
  safeAt = Date.now();
  try { S.safeSpots = (await api.listSafe()).map(([lat, lon, n, age]) => ({ ...S.geo.toXY(lat, lon), n, at: Date.now() - (+age || 0) * 86400000 })); } catch { safeAt = 0; }
}
// 平安回報後：「+2」消失時，同一個位置提示去按燈泡看白光（只出現 5 次）
const SAFE_HINT_KEY = "cw_safe_hint";
function safeLampHint() {
  const n = +localStorage.getItem(SAFE_HINT_KEY) || 0;
  if (n >= 5 || S.lamp === 2) return;
  localStorage.setItem(SAFE_HINT_KEY, String(n + 1));
  setTimeout(() => {
    toast("💡 快去按燈泡，看看平安回報的亮光吧", "#facc15");
    $("btnLamp").classList.add("hint");
    setTimeout(() => $("btnLamp").classList.remove("hint"), 4000);
  }, 3200);
}
function drawSafeGlow(ctx, V) {
  if (!S.safeSpots.length) return;
  const R = lampR() * 4.2;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (const p of S.safeSpots) {
    const s = S.r.toScreenV(V, p.x, p.y);
    if (s.x < -R || s.y < -R || s.x > S.r.w + R || s.y > S.r.h + R) continue;
    const r = R * (1 + Math.min(0.5, (p.n - 1) * 0.1));
    const f = safeFade(p.at);
    if (f <= 0) continue;
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
    g.addColorStop(0, `rgba(255,255,255,${(0.24 * f).toFixed(3)})`); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
// 燈泡三段：0 白天、1 夜景（底圖變暗，回報是小燈）、2 光線（沒有底圖，只有路的光線、回報的燈、平安的白光）
const NIGHT_KEY = "cw_night";
const LAMP_NAME = ["白天", "夜景", "光線"];
S.lamp = 0;
let roadLinesJob = null;
function setLamp(n) {
  S.lamp = [0, 1, 2].includes(n) ? n : 0;
  S.night = S.lamp > 0;
  document.body.classList.toggle("night", S.night);
  $("btnLamp").classList.toggle("on", S.night);
  $("btnLamp").classList.toggle("lines", S.lamp === 2);
  try { localStorage.setItem(NIGHT_KEY, S.lamp ? String(S.lamp) : ""); } catch { /* ignore */ }
  if (S.lamp === 2) {
    loadSafeSpots();
    roadLinesJob ||= fetch("data/roadlines.json").then((r) => r.json()).then((d) => S.r.setRoadLines(d)).catch(() => { roadLinesJob = null; });
  }
}
const setNight = (on) => setLamp(on ? 1 : 0);
// 左下角比例尺
let scaleKey = "";
function updateScaleBar() {
  const el = $("scaleBar"); if (!el) return;
  const want = 70 / S.cam.scale;   // 大約 70 像素是幾公尺
  const steps = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const m = steps.find((v) => v >= want * 0.55) || 5000;
  const px = Math.round(m * S.cam.scale);
  const key = m + "," + px;
  if (key === scaleKey) return;
  scaleKey = key;
  el.style.width = `${px}px`;
  el.firstChild.textContent = m >= 1000 ? `${m / 1000} 公里` : `${m} 公尺`;
}

function drawHalo(ctx, x, y, t) {
  ctx.save();
  ctx.globalAlpha = 0.35 + 0.15 * Math.sin(t * 2);
  ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, y, 13, 4, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// 世界方向 → 螢幕上的面向
function facingOf(vx, vy) {
  const c = Math.cos(S.cam.rot), s = Math.sin(S.cam.rot);
  const sx = c * vx - s * vy, sy = s * vx + c * vy;
  return Math.abs(sx) > Math.abs(sy) ? (sx > 0 ? "right" : "left") : (sy > 0 ? "down" : "up");
}
function updateNpcs(dt) {
  if (!S.npcs.length && !(S.npcIdle || []).length) { if (S.map.roads.length) spawnNpcs(); return; }
  const nowMs = performance.now();
  fixNpcs(nowMs);
  updateGod(nowMs);
  for (const n of S.npcs) {
    n.t += dt;
    if (n.god) continue;
    if (n.gift) {
      if (n.found && nowMs > n.respawnAt) { newGift(n, nearRoads(S.player.x, S.player.y)); if (!n.road) continue; }
      if (!n.found && Math.hypot(n.x - S.player.x, n.y - S.player.y) < GIFT_NEAR_M) giveGift(n);
      if (Math.random() < dt * 0.3) n.pause = 2 + Math.random() * 4;   // 送禮的居民走走停停
    }
    if (!n.gift) {
      if (!n.event && n.evAt && nowMs > n.evAt && S.npcs.filter((m) => m.event).length < 3) { n.event = pickEvent(); n.evAt = 0; }
      if (n.event && canAutoEvent(nowMs) && Math.hypot(n.x - S.player.x, n.y - S.player.y) < EVENT_NEAR_M) openEvent(n);
    }
    if (n.pause > 0) { n.pause -= dt; n.moving = false; }
    else {
      n.moving = true;
      n.s += n.dir * n.speed * dt;
      const lo = Math.min(NPC_END_M, n.L / 4);   // 不走到路口，免得大家擠在路口
      if (n.s < lo || n.s > n.L - lo) { n.dir *= -1; n.s = Math.max(lo, Math.min(n.L - lo, n.s)); n.pause = 1 + Math.random() * 3; }
    }
    const p = pointAlong(n.road.pts, n.s);
    n.x = p.x; n.y = p.y;
    n.facing = facingOf(p.dx * n.dir, p.dy * n.dir);
    n.hx = p.dx * n.dir; n.hy = p.dy * n.dir;
  }
}

// ---------- 主迴圈 ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  stepCamAnim(now);
  update(dt, now);
  render(now);
  requestAnimationFrame(loop);
}

function update(dt, now) {
  const pl = S.player;
  const ox = pl.x, oy = pl.y;
  pl.t += dt;
  let vx = 0, vy = 0;
  if (S.mode === "gps" && S.gpsTarget) {
    const dx = S.gpsTarget.x - pl.x, dy = S.gpsTarget.y - pl.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.3) { const k = Math.min(1, dt * 3); pl.x += dx * k; pl.y += dy * k; vx = dx; vy = dy; }
  } else if (S.mode === "walk") {
    let kx = 0, ky = 0;
    const K = S.keys;
    if (K.has("arrowleft") || K.has("a")) kx -= 1;
    if (K.has("arrowright") || K.has("d")) kx += 1;
    if (K.has("arrowup") || K.has("w")) ky -= 1;
    if (K.has("arrowdown") || K.has("s")) ky += 1;
    let sx = 0, sy = 0, screen = false;   // 搖桿與方向鍵以螢幕方向為準
    if (kx || ky) { S.moveTarget = null; const m = Math.hypot(kx, ky); sx = kx / m; sy = ky / m; screen = true; }
    else if (S.joy.x || S.joy.y) { sx = S.joy.x; sy = S.joy.y; screen = true; }
    else if (S.moveTarget) {
      const dx = S.moveTarget.x - pl.x, dy = S.moveTarget.y - pl.y, d = Math.hypot(dx, dy);
      if (d < 1) S.moveTarget = null; else { vx = dx / d; vy = dy / d; }
    }
    pl.running = screen ? S.keys.has("shift") || Boolean(S.joyRun && (S.joy.x || S.joy.y)) : Boolean(S.moveTarget?.run);   // 方向鍵按住 Shift、手指移到搖桿外面就跑
    if (screen) {
      const c = Math.cos(S.cam.rot), s = Math.sin(S.cam.rot);
      vx = c * sx + s * sy; vy = -s * sx + c * sy;
    }
    // 跑的時候不要衝過頭
    const spd = (!screen && S.moveTarget?.spd ? S.moveTarget.spd : pl.running ? RUN_SPEED : WALK_SPEED) * (blessOf(S.progress, today())?.id === "health" ? HEALTH_SPEED : 1);
    const left = S.moveTarget && !screen ? Math.hypot(S.moveTarget.x - pl.x, S.moveTarget.y - pl.y) : Infinity;
    const stepLen = Math.min(spd * dt, left);
    const nx = pl.x + vx * stepLen, ny = pl.y + vy * stepLen;
    if (S.view !== "fp" || !blockedAt(nx, ny) || blockedAt(ox, oy)) { pl.x = nx; pl.y = ny; }
    else if (!blockedAt(nx, oy)) pl.x = nx;          // 第一人稱：碰到牆就沿著牆滑
    else if (!blockedAt(ox, ny)) pl.y = ny;
    else S.moveTarget = null;
    { const b = twXY(); pl.x = Math.max(b.x0, Math.min(b.x1, pl.x)); pl.y = Math.max(b.y0, Math.min(b.y1, pl.y)); }
  }
  const step = Math.hypot(pl.x - ox, pl.y - oy);
  pl.moving = step > 0.02;
  if (pl.moving) {
    pl.facing = facingOf(vx, vy);
    { const m = Math.hypot(vx, vy) || 1; pl.hx = vx / m; pl.hy = vy / m; }
    // 沒有方向感測時，用行進方向當作「手機方向」
    const hd = Math.atan2(vx, -vy);
    S.moveHeading += wrapAng(hd - S.moveHeading) * Math.min(1, dt * 2.5);
  }
  if (step < 30) S.walkAcc += step;
  if (S.walkAcc >= 10) { track("walk", { meters: S.walkAcc }); S.walkAcc = 0; }

  // 視角旋轉
  let target = 0;
  if (S.view !== "north") target = -(S.compassAt && now - S.compassAt < 3000 ? S.compass : S.moveHeading);
  S.cam.rot = wrapAng(S.cam.rot + wrapAng(target - S.cam.rot) * Math.min(1, dt * 5));
  if (S.view === "north" && Math.abs(S.cam.rot) < 0.001) S.cam.rot = 0;

  const td = S.view === "fp" ? FP_DEG : 0;
  S.tiltDeg += (td - S.tiltDeg) * Math.min(1, dt * 4);
  if (Math.abs(S.tiltDeg - td) < 0.05) S.tiltDeg = td;
  S.cam.anchorY = (screenAnchor() * innerHeight - S.box.t) / S.r.h;

  // 目前在哪一里（每 0.3 秒檢查一次）
  S.vilT = (S.vilT || 0) + dt;
  if (S.vilT > 0.3) { S.vilT = 0; updateVillage(); }

  // 任務：到某地點（target = school：任一所學校）
  for (const m of missionsFor(S.profile?.role, S.progress)) {
    if (m.type !== "visit" || m.done) continue;
    const list = m.target === "school" ? S.map.schools || [] : S.map.pois.filter((p) => p.n === m.target);
    if (list.some((q) => Math.hypot(q.x - pl.x, q.y - pl.y) < 60)) track("visit", { target: m.target });
  }

  // 靠近回報點提醒
  for (const r of visibleReports()) {
    if (isResolved(r)) continue;
    const d = Math.hypot(r.x - pl.x, r.y - pl.y);
    if (d < NEAR_ALERT_M && !S.alerted.has(r.id)) {
      S.alerted.add(r.id);
      toast(`${isAlarm(r) ? "警報・" : ""}前方約 ${Math.round(d)} 公尺：${CAT[r.cat]?.name || "回報"}`, isAlarm(r) ? "#dc2626" : CAT[r.cat]?.color);
      if (S.mode === "gps" && navigator.vibrate) navigator.vibrate(isAlarm(r) ? [80, 60, 80] : 80);
    } else if (d > NEAR_ALERT_M * 2) S.alerted.delete(r.id);
  }
  if (S.route) {
    if (Math.hypot(S.route.x - pl.x, S.route.y - pl.y) < 10) stopRoute("已抵達");
    else {
      const off = trimPath(S.route.pts, pl.x, pl.y);
      if (S.route.road && off > 25 && now - S.route.at > 2000) planRoute();   // 走偏了：重新找路
      if (now - (S.route.barAt || 0) > 500) { S.route.barAt = now; showRouteBar(); }
    }
  }

  updateNpcs(dt);
  updatePets(dt, now);
  updateFlowers(now);
  if (S.follow) { S.cam.x += (pl.x - S.cam.x) * Math.min(1, dt * 5); S.cam.y += (pl.y - S.cam.y) * Math.min(1, dt * 5); }
}

const bubblePos = (r, s) => { const rad = dotRadius(r); return { x: s.x + rad + 5, y: s.y - rad - 6 }; };
// 圓點大小：關注 + 我也遇到 + 我有通報 + 整併的人次；最大不蓋到旁邊的點（每幀算一次）
export const DOT_MIN = 6, DOT_MAX = 18;
export const dotWant = (r) => Math.min(DOT_MAX, DOT_MIN + Math.sqrt((+r.metoo || 0) + (+r.watch || 0) + (+r.called || 0) + (+r.merged || 0)) * 2.4);
const dotRadius = (r) => S.dotR?.get(r.id) ?? dotWant(r);
function sizeDots(list, V) {
  const m = new Map(), pts = [], cell = DOT_MAX * 2, grid = new Map();
  for (const r of list) {
    const q = S.r.toScreenV(V, r.x, r.y);
    if (q.x < -40 || q.y < -40 || q.x > S.r.w + 40 || q.y > S.r.h + 40) continue;
    const p = { r, x: q.x, y: q.y, gx: Math.floor(q.x / cell), gy: Math.floor(q.y / cell) };
    pts.push(p);
    const k = p.gx + "," + p.gy;
    (grid.get(k) || grid.set(k, []).get(k)).push(p);
  }
  for (const p of pts) {
    let near = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const o of grid.get(p.gx + dx + "," + (p.gy + dy)) || []) if (o !== p) near = Math.min(near, Math.hypot(o.x - p.x, o.y - p.y));
    m.set(p.r.id, Math.max(Math.min(DOT_MIN, near / 2), Math.min(dotWant(p.r), near / 2)));
  }
  S.dotR = m;
}

// 警報：警車燈
function drawSiren(ctx, x, y, t) {
  const on = Math.floor(t * 4) % 2;
  ctx.save();
  const ph = (t % 1) / 1;
  ctx.strokeStyle = on ? "#dc2626" : "#2563eb"; ctx.globalAlpha = 1 - ph; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, 10 + ph * 16, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#1f2937"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x - 11, y + 1, 22, 7, 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = on ? "#ef4444" : "#3b82f6";
  ctx.beginPath(); ctx.arc(x, y + 1, 8, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillRect(x - 1.2, y - 5, 2.4, 4);
  ctx.restore();
}

// 第一人稱（房屋立體）時，角色也畫成立體方塊
const use3d = () => S.tiltDeg > 20 && S.cam.scale >= 0.9;
// 送禮居民頭上的星星（會轉）
// 地上的一小束花
function drawFlower(ctx, x, y, seed, k = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  const cols = ["#f472b6", "#facc15", "#fb7185", "#c084fc"];
  for (let i = 0; i < 3; i++) {
    const a = seed * 6.28 + i * 2.1, px = Math.cos(a) * 4, py = Math.sin(a) * 2;
    ctx.fillStyle = cols[(Math.floor(seed * 10) + i) % 4];
    for (let k2 = 0; k2 < 5; k2++) { const b = (k2 / 5) * Math.PI * 2; ctx.beginPath(); ctx.arc(px + Math.cos(b) * 1.8, py + Math.sin(b) * 1.8, 1.4, 0, 7); ctx.fill(); }
    ctx.fillStyle = "#fff7ed"; ctx.beginPath(); ctx.arc(px, py, 0.9, 0, 7); ctx.fill();
  }
  ctx.restore();
}
// 有事情找你的路人：頭上的「!」
function drawMark(ctx, x, y, t) {
  const by = y - Math.abs(Math.sin(t * 3)) * 3;
  ctx.save();
  ctx.fillStyle = "#f97316"; ctx.strokeStyle = "#9a3412"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, by - 7, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.fillRect(x - 1.2, by - 11.5, 2.4, 6); ctx.fillRect(x - 1.2, by - 4, 2.4, 2.2);
  ctx.restore();
}
function drawStar(ctx, x, y, R, t) {
  const w = Math.max(0.2, Math.abs(Math.cos(t * 2.5)));
  ctx.save(); ctx.translate(x, y); ctx.scale(w, 1);
  ctx.fillStyle = "#facc15"; ctx.strokeStyle = "#a16207"; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? R * 0.45 : R; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
}

function render(now) {
  const { P, th, k, ox, oy } = stageParams();
  const st = $("stage");
  st.style.transformOrigin = `${ox}px ${oy}px`;
  st.style.transform = th ? `perspective(${P}px) rotateX(${(th * 180) / Math.PI}deg) scale(${k})` : "";

  S.r.draw(S.cam, { tiltDeg: S.tiltDeg, arcade: S.arcade, night: S.night, lines: S.lamp === 2 });
  $("needle").style.transform = `rotate(${S.cam.rot}rad)`;   // 指北針
  const ctx = S.r.ctx;
  const V = S.r.view(S.cam);
  const sc = (x, y) => S.r.toScreenV(V, x, y);
  const t = now / 1000;

  // 第一人稱：遠處淡出，地平線上放山景
  const hills = $("hills");
  if (S.tiltDeg > ARCADE_DEG + 1) {
    const Y1 = k * (0 - oy), yTop = (Y1 * P * Math.cos(th)) / (P - Y1 * Math.sin(th)) + stageParams().sy0;
    hills.style.top = `${yTop - 64}px`;
    hills.style.opacity = (S.tiltDeg - ARCADE_DEG) / (FP_DEG - ARCADE_DEG);
    hills.classList.remove("hidden");
  } else hills.classList.add("hidden");
  if (S.tiltDeg > ARCADE_DEG + 1) {
    const a = (S.tiltDeg - ARCADE_DEG) / (FP_DEG - ARCADE_DEG);
    const g = ctx.createLinearGradient(0, 0, 0, S.r.h * 0.18);
    g.addColorStop(0, `rgba(214,230,244,${a})`); g.addColorStop(1, "rgba(214,230,244,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, S.r.w, S.r.h * 0.18);
  }

  // 導引線
  if (S.route) {
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    S.route.pts.forEach((p, i) => { const q = i ? sc(p.x, p.y) : sc(S.player.x, S.player.y); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = S.route.road ? "#1a73e8" : "rgba(26,115,232,0.5)"; ctx.lineWidth = 5.5; ctx.stroke();
    const b = sc(S.route.x, S.route.y);
    ctx.fillStyle = "#2563eb"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(b.x, b.y, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (S.moveTarget) {
    const m = sc(S.moveTarget.x, S.moveTarget.y);
    ctx.strokeStyle = S.moveTarget.run ? "rgba(234,88,12,0.75)" : "rgba(43,45,66,0.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(m.x, m.y, 6 + Math.sin(t * 6) * 2, 0, Math.PI * 2); ctx.stroke();
    if (S.moveTarget.run) { ctx.beginPath(); ctx.arc(m.x, m.y, 11 + Math.sin(t * 6) * 2, 0, Math.PI * 2); ctx.stroke(); }
  }

  updateScaleBar();
  // 夜景：雲慢慢飄，回報是淡黃色小燈，越多人關注越亮；光線模式另有平安白光
  if (S.night) { if (S.lamp === 2) drawSafeGlow(ctx, V); else drawClouds(ctx, t); drawLamps(ctx, V, t); }
  // 縮小時：數字圈（顏色 = 最多的類別；有警報 = 紅色）
  if (S.cam.scale < CLUSTER_SCALE && !S.night) {
    for (const g of clusters(V)) {
      const rad = g.n === 1 ? 6 : g.vil ? 8 + Math.min(6, Math.log2(g.n) * 1.4) : 9 + Math.min(10, Math.log2(g.n) * 2.2);
      ctx.fillStyle = g.color; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(g.x, g.y, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (g.n > 1) {
        ctx.fillStyle = g.done ? "#92400e" : "#fff"; ctx.font = `bold ${g.n > 99 ? 10 : 11}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(g.n > 999 ? "999+" : g.n, g.x, g.y + 0.5);
      }
    }
  }
  // 回報圓點：已改善 = 灰色半透明；改善後又有人回報 = 警車燈；有人通報 = 右上角氣泡
  if (S.cam.scale >= CLUSTER_SCALE && !S.night) sizeDots(visibleReports(), V);
  for (const r of S.cam.scale < CLUSTER_SCALE || S.night ? [] : visibleReports()) {
    const c = CAT[r.cat]; if (!c) continue;
    const s = sc(r.x, r.y);
    if (s.x < -30 || s.y < -30 || s.x > S.r.w + 30 || s.y > S.r.h + 30) continue;
    const rad = dotRadius(r);
    ctx.save();
    if (isAlarm(r)) {
      drawSiren(ctx, s.x, s.y, t);
    } else if (isResolved(r)) {
      ctx.fillStyle = "rgba(253,230,138,0.85)"; ctx.strokeStyle = "#eab308"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (S.cam.scale >= 0.7 && !r.noLabel) {
        ctx.font = `10px "Cubic11", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "top";
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.strokeText("已改善", s.x, s.y + rad + 2);
        ctx.fillStyle = "rgba(146,64,14,0.85)"; ctx.fillText("已改善", s.x, s.y + rad + 2);
      }
    } else {
      if (Date.now() - lastOf(r) < 86400000) {
        const ph = (t % 1.6) / 1.6;
        ctx.strokeStyle = c.color; ctx.globalAlpha = 1 - ph; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, rad + ph * 14, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (r.pending) ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 8);
      else if (isStale(r)) ctx.globalAlpha = 0.35;
      else if (isFaint(r)) ctx.globalAlpha = 0.55;
      ctx.fillStyle = c.color; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (+r.resolvedN > 0) {   // 已改善的人數：綠色進度環
        ctx.globalAlpha = 1; ctx.strokeStyle = "#16a34a"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(s.x, s.y, rad + 2.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, r.resolvedN / RESOLVE_N)); ctx.stroke();
      }
    }
    if (+r.called > 0 && !isResolved(r)) {
      const b = bubblePos(r, s);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#fff"; ctx.strokeStyle = "#2b2d42"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(b.x - 9, b.y - 7, 18, 14, 4); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.x - 5, b.y + 6.5); ctx.lineTo(b.x - 8, b.y + 11); ctx.lineTo(b.x - 1, b.y + 6.5); ctx.fill();
      ctx.fillStyle = "#2b2d42"; ctx.font = `10px "Cubic11", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("報", b.x, b.y + 0.5);
    }
    ctx.restore();
  }
  if (S.picking || (S.draft && S.draft.picked && !$("sheet").classList.contains("hidden"))) {
    const d = S.draft; const s = sc(d.x, d.y);
    ctx.fillStyle = CAT[d.cat]?.color || "#2b2d42";
    ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, Math.PI * 2); ctx.fill();
  }

  // 地上的花
  if (S.cam.scale >= 0.5) for (const f of S.flowers) {
    const q = sc(f.x, f.y);
    if (q.x < -20 || q.y < -20 || q.x > S.r.w + 20 || q.y > S.r.h + 20) continue;
    drawFlower(ctx, q.x, q.y, f.seed, Math.min(1.4, 0.7 + S.cam.scale * 0.35));
  }
  if (S.petals && now < S.petals.until) {   // 灑花的花瓣
    const e = 1 - (S.petals.until - now) / 1600, q = sc(S.player.x, S.player.y);
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + i, rr = 6 + e * (20 + (i % 4) * 6);
      ctx.globalAlpha = 1 - e;
      ctx.fillStyle = ["#f9a8d4", "#fde047", "#fda4af", "#fff"][i % 4];
      ctx.beginPath(); ctx.ellipse(q.x + Math.cos(ang) * rr, q.y - 20 * (1 - e) + Math.sin(ang) * rr * 0.6 + e * 10, 2.6, 1.6, ang, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 路上的貓狗（第一人稱時畫在 draw3D）
  if (!use3d() && S.cam.scale >= 0.5) for (const pet of S.pets) {
    const q = sc(pet.x, pet.y);
    if (q.x < -30 || q.y < -30 || q.x > S.r.w + 30 || q.y > S.r.h + 30) continue;
    drawPet(ctx, pet, q.x, q.y, 0.9, t);   // 對話框由下面共用的 S.bubble 畫（只畫一次）
  }
  if (S.dropFx && now < S.dropFx.until) {   // 小人落地的灰塵圈
    const e = 1 - (S.dropFx.until - now) / 700, q = sc(S.player.x, S.player.y);
    if (e > 0.45) {
      const f = (e - 0.45) / 0.55;
      ctx.save(); ctx.globalAlpha = 1 - f; ctx.strokeStyle = "#a8a29e"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(q.x, q.y, 8 + f * 22, 3 + f * 7, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
  }

  // 角色（依螢幕 y 排序）
  const actors = [...S.npcs.map((n) => ({ ...n, npc: n })), { ...S.player, head: roleOf().head, body: bodyColor(), me: true }]
    .map((a) => ({ a, s: sc(a.x, a.y) })).sort((p, q) => p.s.y - q.s.y);
  const lift = 1 / Math.max(0.5, Math.cos(th)); // 傾斜時角色看起來仍是站著的
  const in3d = use3d();
  for (const { a, s } of actors) {
    if (a.npc && S.cam.scale < 0.5) continue;   // 縮小看全區時不畫路人
    if (s.x < -30 || s.y < -40 || s.x > S.r.w + 30 || s.y > S.r.h + 40) continue;
    if (a.me && S.mode === "gps" && S.gpsAcc) {
      ctx.fillStyle = "rgba(37,99,235,0.12)";
      ctx.beginPath(); ctx.arc(s.x, s.y, Math.min(S.gpsAcc * S.cam.scale, 160), 0, Math.PI * 2); ctx.fill();
    }
    if (!in3d) {   // 第一人稱時角色改畫成立體方塊（draw3D）
      const drop = a.me && S.dropFx && now < S.dropFx.until ? Math.max(0, 1 - (1 - (S.dropFx.until - now) / 700) / 0.45) : 0;
      ctx.save(); ctx.translate(s.x, s.y - drop * drop * 70); ctx.scale(1, lift);
      drawSlime(ctx, 0, 0, { head: a.head, body: a.body, t: a.t, moving: a.moving, running: a.running, facing: a.facing,
        size: a.me ? 1.15 : 0.9, alpha: a.me ? 1 : 0.9, label: a.me ? S.profile?.name || "" : a.god ? "土地公" : "", deco: a.me ? wornOf(S.progress) : a.deco || null });
      if (a.npc && a.npc.god) drawHalo(ctx, 0, -36, t);
      if (a.npc && a.npc.gift && !a.npc.found) drawStar(ctx, 0, -34, 6, t);
      if (a.npc && a.npc.event) drawMark(ctx, 0, -32, t);
      ctx.restore();
    }
    if (a.me && S.fx && now < S.fx.until) {   // 升級特效
      const e = 1 - (S.fx.until - now) / 2200;
      ctx.save(); ctx.fillStyle = "#facc15";
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + e * 3, rr = 14 + e * 26;
        ctx.globalAlpha = 1 - e;
        ctx.fillRect(s.x + Math.cos(ang) * rr - 2, s.y - 14 * lift + Math.sin(ang) * rr - 2, 4, 4);
      }
      ctx.restore();
    }
  }
  if (S.bubble) {
    if (now > S.bubble.until) S.bubble = null;
    else if (!in3d) { const s = sc(S.bubble.npc.x, S.bubble.npc.y); drawBubble(ctx, s.x, s.y - (S.pets.includes(S.bubble.npc) ? 12 : 0), S.bubble.text); }
  }

  // 里長辦公處、派出所不在畫面內時，在邊緣標出方向
  S.edgePins = [];
  // 看得到的範圍（畫布座標）：工具列下方到按鈕上方
  const VH = innerHeight, VW = innerWidth;
  const top = unproject(VW / 2, 120).y, bot = unproject(VW / 2, VH - 100).y;
  const left = unproject(24, VH * 0.6).x, right = unproject(VW - 24, VH * 0.6).x;
  for (const poi of S.pins) {
    const s = sc(poi.x, poi.y);
    if (s.x > left && s.x < right && s.y > top && s.y < bot) continue;
    const cx = (left + right) / 2, cy = S.r.h * S.cam.anchorY, dx = s.x - cx, dy = s.y - cy;
    const f = Math.min(Math.abs((right - cx) / (dx || 1e-6)), Math.abs(((dy < 0 ? cy - top : bot - cy)) / (dy || 1e-6)));
    const ex = cx + dx * f, ey = cy + dy * f, ang = Math.atan2(dy, dx);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
    ctx.fillStyle = POI_STYLE[poi.k].color;
    ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(11, -6); ctx.lineTo(11, 6); ctx.fill();
    ctx.restore();
    drawPoiIcon(ctx, poi.k, ex, ey, 10);
    S.edgePins.push({ x: ex, y: ey, poi });
  }
  draw3D(t);
}

// ---------- 第一人稱：立體房屋 ----------
// 地面畫布用 CSS perspective + rotateX 傾斜；這裡用同一組參數把建物牆面、屋頂投影到上層畫布，高度才對得上。
const FLOOR_M = 3.2;
// 樓層：OSM 有 building:levels 就用；沒有就依占地面積估（汐止多為 4–5 樓公寓，大面積多為大樓）
function bldLevels(bd) {
  if (bd.lv3) return bd.lv3;
  let lv = bd.lv;
  if (!lv) {
    let a = 0;
    const p = bd.pts;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
    a = Math.abs(a / 2);
    const h = Math.abs(Math.sin(p[0][0] * 12.9898 + p[0][1] * 78.233) * 43758.5453) % 1;
    lv = a < 40 ? 1 + Math.floor(h * 2) : a < 150 ? 3 + Math.floor(h * 3) : a < 600 ? 4 + Math.floor(h * 4)
      : a < 2000 ? 7 + Math.floor(h * 8) : 12 + Math.floor(h * 12);
  }
  bd.lv3 = Math.min(lv, 40);
  return bd.lv3;
}
// 把多邊形切在 z <= zm（太靠近眼睛的部分不畫）
function clipZ(poly, zm) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ia = a[2] <= zm, ib = b[2] <= zm;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (zm - a[2]) / (b[2] - a[2]); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), zm]); }
  }
  return out;
}
const LIGHT = [-0.6, -0.8];   // 光從西北來（世界座標）
function draw3D(t) {
  const cv = S.c3d;
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const W = innerWidth, H = innerHeight, d = S.r.dpr;
  if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, W, H);
  S.tap3d = [];
  if (S.tiltDeg < 1 || S.cam.scale < 0.9) return;
  const { P, th, k, ox, oy, sx0, sy0 } = stageParams();
  const c = Math.cos(th), sn = Math.sin(th), zm = P * 0.82;
  const V = S.r.view(S.cam);
  const rw = S.r.w, rh = S.r.h;
  const p3 = (cx, cy, hpx) => { const X = k * (cx - ox), Y = k * (cy - oy), Hh = k * hpx; return [X, Y * c - Hh * sn, Y * sn + Hh * c]; };
  const scr = (q) => { const f = P / (P - q[2]); return [sx0 + q[0] * f, sy0 + q[1] * f]; };
  const pl = S.r.toScreenV(V, S.player.x, S.player.y);
  const zPlayer = k * (pl.y - oy) * sn;
  const list = [];
  for (const bd of S.r.map.buildings) {
    const b = bd.bb;
    if (b[2] < V.x0 || b[0] > V.x1 || b[3] < V.y0 || b[1] > V.y1) continue;
    let pts = bd.pts;
    if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1);
    if (pts.length < 3) continue;
    if (pointInPoly(S.player.x, S.player.y, pts)) continue;   // 角色所在的那棟（騎樓下、GPS 誤差）不畫
    const g = pts.map(([x, y]) => S.r.toScreenV(V, x, y));
    let mx = 0, my = 0;
    for (const q of g) { mx += q.x; my += q.y; }
    mx /= g.length; my /= g.length;
    if (mx < -40 || mx > rw + 40 || my < -10 || my > rh + 40) continue;
    const hpx = bldLevels(bd) * FLOOR_M * V.s;
    const G = g.map((q) => p3(q.x, q.y, 0)), T = g.map((q) => p3(q.x, q.y, hpx));
    // 角色身後（比角色更靠近鏡頭）的房子不畫，才看得到自己和前方街道
    let zn = Infinity;
    for (const q of G) zn = Math.min(zn, q[2]);
    if (zn > zPlayer - 2) continue;
    list.push({ pts, G, T, z: (G.reduce((a, q) => a + q[2], 0) / G.length), fog: Math.min(1, Math.max(0, my / (rh * 0.22))) });
  }
  // 角色（立體方塊）跟房子一起依遠近排序
  S.tapNpc3d = []; S.tapPet3d = [];
  if (use3d()) {
    const me = { ...S.player, head: roleOf().head, body: bodyColor(), me: true };
    for (const pet of S.pets) {
      const q = S.r.toScreenV(V, pet.x, pet.y);
      if (q.x < -rw || q.x > rw * 2 || q.y < -10 || q.y > rh * 2) continue;
      const z = p3(q.x, q.y, 0)[2];
      if (z > zm - 30) continue;   // 太靠近鏡頭（鏡頭後面）才不畫
      const b = scr(p3(q.x, q.y, 0));
      if (b[0] < -120 || b[0] > W + 120 || b[1] < -60 || b[1] > H + 200) continue;
      list.push({ pet, q, z, near: z > zPlayer + 2, fog: Math.min(1, Math.max(0, q.y / (rh * 0.22))) });
    }
    for (const a of [...S.npcs, me]) {
      if (!a.me && S.cam.scale < 0.5) continue;
      const q = S.r.toScreenV(V, a.x, a.y);
      if (q.x < -rw || q.x > rw * 2 || q.y < -10 || q.y > rh * 2) continue;
      const z = p3(q.x, q.y, 0)[2];
      if (z > zm - 30) continue;   // 太靠近鏡頭（鏡頭後面）才不畫
      const b = scr(p3(q.x, q.y, 0));
      if (b[0] < -120 || b[0] > W + 120 || b[1] < -60 || b[1] > H + 200) continue;
      const hx = a.hx ?? 0, hy = a.hy ?? 1;
      const q2 = S.r.toScreenV(V, a.x + hx, a.y + hy);
      let dx = q2.x - q.x, dy = q2.y - q.y; const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
      list.push({ actor: a, q, dir: { x: dx, y: dy }, z, near: !a.me && z > zPlayer + 2, fog: Math.min(1, Math.max(0, q.y / (rh * 0.22))) });
    }
  }
  list.sort((a, b) => a.z - b.z);
  const poly = (qs) => { ctx.beginPath(); qs.forEach((q, i) => { const s2 = scr(q); i ? ctx.lineTo(s2[0], s2[1]) : ctx.moveTo(s2[0], s2[1]); }); ctx.closePath(); };
  ctx.lineJoin = "round";
  const tops = [];
  for (const o of list) {
    ctx.globalAlpha = (0.25 + 0.75 * o.fog) * (o.near ? 0.45 : 1);   // 比自己更靠近鏡頭的：半透明，不擋視線
    if (o.pet) {
      const b = scr(p3(o.q.x, o.q.y, 0)), u = scr(p3(o.q.x, o.q.y, 20));
      const s3 = Math.max(0.25, (b[1] - u[1]) / 20) * 0.7;
      drawPet(ctx, o.pet, b[0], b[1], s3, t);
      S.tapPet3d.push({ x: b[0], y: b[1] - 10 * s3, r: 16 * s3 + 8, pet: o.pet });
      if (S.bubble && S.bubble.npc === o.pet) drawBubble(ctx, b[0], b[1] - 14 * s3, S.bubble.text);
      continue;
    }
    if (o.actor) {
      const a = o.actor;
      const top = drawActor3D(ctx, { q: o.q, dir: o.dir, p3, scr, head: a.head, body: a.body, t: a.t, moving: a.moving, running: a.running,
        size: a.me ? 1.4 : 1.15, gift: Boolean(a.gift && !a.found), deco: a.me ? wornOf(S.progress) : a.deco || null });
      tops.push({ a, top });
      if (a.me) S.meTop = top;
      if (!a.me) S.tapNpc3d.push({ x: top.x, y: top.y + 10, n: a });
      continue;
    }
    const n = o.G.length, walls = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ex = o.pts[j][0] - o.pts[i][0], ey = o.pts[j][1] - o.pts[i][1], L = Math.hypot(ex, ey) || 1;
      const lit = Math.abs((ey * LIGHT[0] - ex * LIGHT[1]) / L);   // 牆面法向與光的夾角
      walls.push({ q: [o.G[i], o.G[j], o.T[j], o.T[i]], z: (o.G[i][2] + o.G[j][2]) / 2, lit });
    }
    walls.sort((a, b) => a.z - b.z);
    for (const w of walls) {
      const q = clipZ(w.q, zm);
      if (q.length < 3) continue;
      const l = Math.round(150 + 45 * w.lit);
      ctx.fillStyle = `rgb(${l + 18},${l + 8},${l - 12})`;
      ctx.strokeStyle = "rgba(90,80,64,0.35)"; ctx.lineWidth = 0.6;
      poly(q); ctx.fill(); ctx.stroke();
    }
    const roof = clipZ(o.T, zm);
    if (roof.length >= 3) {
      ctx.fillStyle = "#ddd2bd"; ctx.strokeStyle = "#9c8f78"; ctx.lineWidth = 0.8;
      poly(roof); ctx.fill(); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  S.actors3d = tops.length;
  // 名字與對話框
  for (const { a, top } of tops) {
    if (a.me && S.profile?.name) {
      ctx.font = `11px "Cubic11", system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.strokeText(S.profile.name, top.x, top.y - 6);
      ctx.fillStyle = "#2b2d42"; ctx.fillText(S.profile.name, top.x, top.y - 6);
    }
    if (a.npc && a.npc.event) drawMark(ctx, top.x, top.y - 8, t);
    if (S.bubble && S.bubble.npc === a) drawBubble(ctx, top.x, top.y + (a.gift ? 14 : 26), S.bubble.text);
  }
  // 回報點：在房屋上層用立起來的標記顯示，不會被房子擋住
  for (const r of visibleReports()) {
    const cc = CAT[r.cat]; if (!cc) continue;
    const q = S.r.toScreenV(V, r.x, r.y);
    if (q.x < 0 || q.x > rw || q.y < 0 || q.y > rh) continue;
    // 有填樓層的回報，標記放在那一層的高度（地下樓層貼地）
    const fl = Number(r.floor) || 0;
    const hM = fl >= 1 ? Math.max(2, (fl - 0.5) * FLOOR_M) : 2;
    const a = scr(p3(q.x, q.y, 0)), b = scr(p3(q.x, q.y, hM * V.s));
    const res = isResolved(r), al = isAlarm(r);
    ctx.strokeStyle = "rgba(43,45,66,0.7)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    const rad = Math.max(5, Math.min(11, 9 * P / (P - p3(q.x, q.y, 0)[2]) * 0.8));
    ctx.fillStyle = al ? (Math.floor(t * 4) % 2 ? "#dc2626" : "#2563eb") : res ? RES_COLOR : cc.color;
    ctx.globalAlpha = res ? 0.4 : isFaint(r) ? (isStale(r) ? 0.4 : 0.6) : 1;
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b[0], b[1], rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
    if (fl) {
      const lab = fl < 0 ? `B${-fl}` : `${fl}樓`;
      ctx.font = `11px "Cubic11", sans-serif`; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.strokeText(lab, b[0] + rad + 3, b[1]);
      ctx.fillStyle = "#2b2d42"; ctx.fillText(lab, b[0] + rad + 3, b[1]);
    }
    S.tap3d.push({ x: b[0], y: b[1], r: rad, r0: r });
  }
}

// ---------- 任務 / 等級 ----------
function roleOf() { return ROLES.find((r) => r.id === S.profile?.role) || ROLES[0]; }
function track(event, opts) {
  if (!S.profile) return;
  const { finished, levelUp } = record(S.progress, S.profile.role, event, opts);
  addZeal(S.progress, event);
  showUnlocked(unlockDecos(S.progress));
  saveProgress(S.progress);
  for (const m of finished) toast(`任務完成：${m.text}（+${POINTS.mission}）`, "#16a34a");
  if (levelUp) showLevelUp(levelUp);
  updateWho();
  scheduleSync();
}
// 積極度、親近值到了拿到的裝飾
function showUnlocked(list) {
  for (const d of list || []) {
    const msg = `${d.icon} 拿到裝飾：${d.name}（${needText(d)}）`;
    toast(msg, "#db2777"); addNote(msg);
  }
}
// 最近的通知（只存在這支手機）
const NOTE_KEY = "cw_notes_v1";
const myNotes = () => { try { return JSON.parse(localStorage.getItem(NOTE_KEY) || "[]"); } catch { return []; } };
function addNote(text, type = "") {
  if (!api.isApp()) return;   // 網頁版不收通知
  localStorage.setItem(NOTE_KEY, JSON.stringify([{ at: new Date().toISOString(), text, type }, ...myNotes()].slice(0, 30)));
  inboxDot();
}

// ---------- 通知：悄悄話的回覆、證據審核通過、關注的事件改善、想參加的活動倒數 ----------
const INBOX_SEEN = "cw_inbox_seen_v1", WATCH_DONE = "cw_watch_done_v1", PERK_REMIND = "cw_perk_remind_v1";
const readObj = (k) => { try { return JSON.parse(localStorage.getItem(k) || "{}") || {}; } catch { return {}; } };
function inboxDot() {
  const el = $("inboxDot"); if (!el) return;
  const seen = localStorage.getItem(INBOX_SEEN) || "";
  el.classList.toggle("hidden", !myNotes().some((n) => n.at > seen));
}
// 想參加的活動：開始、結束時間
function perkSpan(p) {
  const [t0, t1] = String(p.time || "").split(/[–~-]/).map((x) => x.trim());
  const ok = (t) => /^\d{1,2}:\d{2}$/.test(t || "");
  const start = new Date(`${p.date}T${ok(t0) ? t0.padStart(5, "0") : "00:00"}`);
  const end = new Date(`${p.end || p.date}T${ok(t1) ? t1.padStart(5, "0") : "23:59"}`);
  return { start, end, t0: ok(t0) ? t0 : "" };
}
function perkCountdown(p, now = new Date()) {
  const { start, end, t0 } = perkSpan(p);
  if (isNaN(start) || now > end) return null;
  if (now >= start) return { text: "進行中", now: true };
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dd = Math.round((day(start) - day(now)) / 864e5);
  if (dd >= 2) return { text: `還有 ${dd} 天`, dd };
  if (dd === 1) return { text: `明天${t0 ? " " + t0 : ""}`, dd };
  const min = Math.max(1, Math.round((start - now) / 60000));
  return { text: t0 ? `今天 ${t0}・還有 ${min >= 60 ? `${Math.floor(min / 60)} 小時 ` : ""}${min % 60} 分` : "今天", dd };
}
const joinedPerks = () => { const acts = api.perkActs(); return (S.perks || []).filter((p) => acts[`${p.id}:join`]); };
// 活動前一天、當天各提醒一次
function checkPerkRemind(now = new Date()) {
  if (!api.isApp()) return;
  const done = readObj(PERK_REMIND);
  let changed = false;
  for (const p of joinedPerks()) {
    const c = perkCountdown(p, now);
    if (!c || c.now || c.dd > 1) continue;
    const stage = c.dd === 1 ? "tomorrow" : "today";
    if (done[p.id] === stage || (done[p.id] === "today" && stage === "tomorrow")) continue;
    done[p.id] = stage; changed = true;
    const t = perkSpan(p).t0;
    const msg = `⏰ ${stage === "today" ? "今天" : "明天"}${t ? " " + t : ""}：${p.title}`;
    addNote(msg, "perkRemind"); toast(msg, "#b45309");
  }
  if (changed) localStorage.setItem(PERK_REMIND, JSON.stringify(done));
}
// ---------- 資料確認 ----------
// 同一處有不同手機回報，地址或路燈編號不一樣 → 一天問一次附近（或同一里）的玩家
const CHECK_DAY = "cw_check_day";
const CHECK_NEAR_M = 300;
async function maybeAskCheck(force) {
  if (!S.profile || !S.geo || localStorage.getItem(CHECK_DAY) === today()) return;
  if (!$("sheet").classList.contains("hidden")) return;
  if (force || !S.checks || Date.now() - (S.checkAt || 0) > 20 * 60000) {
    S.checkAt = Date.now();
    try { S.checks = await api.fetchChecks(); } catch { S.checks = []; }
  }
  const best = (S.checks || []).map((c) => {
    const p = S.geo.toXY(+c.lat, +c.lon);
    return { c, d: Math.hypot(p.x - S.player.x, p.y - S.player.y) };
  }).filter((o) => o.d <= CHECK_NEAR_M || (o.c.village && o.c.village === S.curVil)).sort((a, b) => a.d - b.d)[0];
  if (!best || !$("sheet").classList.contains("hidden")) return;
  localStorage.setItem(CHECK_DAY, today());
  openCheck(best.c, best.d);
}
function openCheck(c, d) {
  const cat = CAT[c.cat]?.name || "回報", lamp = c.kind === "lamp";
  const opt = (v, t) => `<button class="btn wide ${v === "b" || v === "a" ? "" : "alt"}" data-ck="${v}">${t}</button>`;
  openSheet(`
    <h2>🔎 幫忙確認</h2>
    <p>${d < 1000 ? `離你約 ${Math.round(d / 10) * 10} 公尺` : "在你這一里"}，有兩個人回報了同一處的「${esc(cat)}」，${lamp ? "路燈編號" : "地址"}${c.a ? "不一樣" : "一個有填、一個沒填"}。</p>
    <p><b>${lamp ? "這裡的路燈編號是？" : "這裡的地址是？"}</b></p>
    ${c.a ? opt("a", esc(c.a)) : ""}
    ${opt("b", esc(c.b))}
    ${opt("diff", "這是兩件不同的事")}
    ${opt("unsure", "不清楚")}
    <button class="btn wide alt" id="ckSkip">略過</button>`);
  $("ckSkip").onclick = closeSheet;
  document.querySelectorAll("[data-ck]").forEach((b) => (b.onclick = async () => {
    const v = b.dataset.ck;
    document.querySelectorAll("[data-ck]").forEach((x) => (x.disabled = true));
    try { await api.answerCheck(c.cid, v); } catch (e) { toast(e.message); closeSheet(); return; }
    S.checks = (S.checks || []).filter((x) => x.cid !== c.cid);
    if (v === "unsure") toast("好的，謝謝");
    else { track("dataCheck"); toast(`🔎 謝謝！（+${POINTS.dataCheck}）`, "#16a34a"); }
    closeSheet();
    if (!api.isOnline()) refreshReports();
  }));
}

// 關注的事件改善了
function checkWatched() {
  if (!api.isApp()) return;
  const done = readObj(WATCH_DONE);
  let changed = false;
  for (const r of S.reports) {
    if (done[r.id] || !api.hasVoted(r.id, "watch") || !isResolved(r)) continue;
    done[r.id] = 1; changed = true;
    const msg = `✨ 你關注的${CAT[r.cat]?.name || "事件"}（${placeText(r.x, r.y, r)}）已改善`;
    addNote(msg, "watch"); toast(msg, "#16a34a");
  }
  if (changed) localStorage.setItem(WATCH_DONE, JSON.stringify(done));
}
function openInbox() {
  checkPerkRemind();
  const seen = localStorage.getItem(INBOX_SEEN) || "";
  const pk = joinedPerks().map((p) => ({ p, c: perkCountdown(p) })).filter((x) => x.c).sort((a, b) => perkSpan(a.p).start - perkSpan(b.p).start);
  const notes = myNotes();
  openSheet(`
    <h2>通知</h2>
    ${pk.length ? `<h3>我想參加的活動</h3>${pk.map(({ p, c }) => `<button class="inbox-pk" data-ipk="${esc(p.id)}"><span><b>${esc(p.title)}</b><br><small class="muted">${+p.date.slice(5, 7)}/${+p.date.slice(8, 10)}${p.time ? " " + esc(p.time) : ""}</small></span><span class="cd${c.now ? " now" : ""}">${esc(c.text)}</span></button>`).join("")}` : ""}
    <h3>最近通知</h3>
    ${notes.length ? notes.map((n) => `<div class="inbox-note${n.at > seen ? " new" : ""}"><p>${esc(n.text)}</p><small>${fmtTime(n.at)}</small></div>`).join("") : `<p class="muted">還沒有通知</p>`}
    <p class="muted inbox-sec">會通知你：悄悄話的回覆、上傳的照片審核通過、關注的事件改善、想參加的活動倒數。</p>
    <button class="btn wide alt" id="ibClose">關閉</button>`, true);
  localStorage.setItem(INBOX_SEEN, new Date().toISOString());
  inboxDot();
  $("ibClose").onclick = closeSheet;
  document.querySelectorAll("[data-ipk]").forEach((b) => (b.onclick = () => { const p = (S.perks || []).find((x) => x.id === b.dataset.ipk); if (p) openPerk(p); }));
}
function showLevelUp(L) {
  S.fx = { until: performance.now() + 2200 };
  const el = $("levelUp");
  el.innerHTML = `<small>升級</small>Lv${L.lv} ${esc(L.name)}`;
  el.classList.remove("hidden");
  el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
  clearTimeout(showLevelUp.t);
  showLevelUp.t = setTimeout(() => el.classList.add("hidden"), 2600);
  if (navigator.vibrate) navigator.vibrate([40, 40, 40]);
}
function updateWho() {
  drawDropIcon();
  const L = levelOf(S.progress?.points || 0, S.profile?.role);
  $("whoRole").textContent = S.profile ? `${S.profile.name || api.anonId()}・Lv${L.lv} ${L.name}・${roleOf().name}` : "";
  $("whoPts").textContent = S.profile ? `${S.progress.points} 經驗` : "";
}

// ---------- 底部面板 ----------
// tall：從下面拉到接近上方（任務、好康、選單這類內容多的）
function openSheet(html, tall = false) {
  $("sheetBody").innerHTML = html;
  $("sheet").classList.toggle("tall", tall);
  $("sheet").classList.remove("hidden"); $("sheetBack").classList.remove("hidden");
  $("sheet").scrollTop = 0;
}
function closeSheet() {
  if (!S.profile) return;  // 第一次必須先選角色
  $("sheet").classList.add("hidden"); $("sheetBack").classList.add("hidden");
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const bodyColor = () => S.profile?.body || roleOf().body;

// ---------- 我的居民：名稱、衣服顏色、角色、Google 帳戶（可不連結） ----------
function openProfile(first) {
  const cur = { role: "resident", name: "", body: "", ...(S.profile || {}) };
  let sel = cur.role, color = cur.body || (ROLES.find((r) => r.id === sel) || ROLES[0]).body;
  const link = api.getLink();
  const canLink = Boolean(GOOGLE_CLIENT_ID) || !api.isOnline();
  openSheet(`
    <h2>${first ? "建立你的居民" : "我的居民"}</h2>
    <div class="row"><canvas id="pPrev" width="56" height="62"></canvas>
      <label class="field">名稱<input type="text" id="pName" maxlength="12" placeholder="例：樟樹巷小美" value="${esc(cur.name)}"></label></div>
    <p class="muted">名稱只顯示在你的畫面，回報一律匿名・ID ${api.anonId()}</p>
    <h3>衣服顏色</h3>
    <div class="swatches" id="pColors">${BODY_COLORS.map((c) => `<button class="sw" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join("")}<label class="sw custom" title="自訂">＋<input type="color" id="pCustom" value="${color}"></label></div>
    <h3>角色（任務與稱號不同）</h3>
    <div class="role-pick" id="rolePick"></div>
    ${link ? `<h3>Google 帳戶</h3><p class="muted">已連結${link.at ? "・上次同步 " + fmtTime(link.at) : ""}</p>
      <div class="row"><button class="btn alt" id="gSync">立即同步</button><button class="btn alt" id="gUnlink">取消連結</button></div>`
    : canLink ? `<h3>Google 帳戶（可不連結）</h3><p class="muted">連結後換手機或清除資料，等級與外觀都找得回來。只記帳戶編號，不存 Email。</p>
      <div id="gBtn"></div>` : ""}
    <div class="err" id="pErr"></div>
    <button class="btn wide" id="pOk">${first ? "開始巡守" : "儲存"}</button>`);
  const preview = () => {
    const c = $("pPrev").getContext("2d");
    c.clearRect(0, 0, 56, 62);
    drawSlime(c, 28, 58, { head: "#f5d0a9", body: color, size: 1.7 });
    for (const b of $("pColors").querySelectorAll(".sw[data-c]")) b.classList.toggle("sel", b.dataset.c.toLowerCase() === color.toLowerCase());
  };
  $("pColors").onclick = (e) => { const b = e.target.closest("[data-c]"); if (!b) return; color = b.dataset.c; $("pCustom").value = color; preview(); };
  $("pCustom").oninput = () => { color = $("pCustom").value; preview(); };
  const box = $("rolePick");
  for (const r of ROLES) {
    const b = document.createElement("button");
    b.className = "opt" + (r.id === sel ? " sel" : "");
    b.appendChild(roleIcon(r));
    b.appendChild(document.createTextNode(r.name));
    b.onclick = () => { sel = r.id; [...box.children].forEach((x) => x.classList.remove("sel")); b.classList.add("sel"); };
    box.appendChild(b);
  }
  preview();
  const collect = () => {
    const name = $("pName").value.replace(/[<>"'`\\]/g, "").trim().slice(0, 12);
    return { role: sel, name, body: /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : "" };
  };
  const save = () => {
    const firstTime = !S.profile;
    S.profile = collect();
    localStorage.setItem("cw_profile", JSON.stringify(S.profile));
    updateWho();
    if (firstTime) track("login");
    scheduleSync();
  };
  $("pOk").onclick = () => { save(); closeSheet(); if (first) { startTutorial(); applyRef(); } };
  if ($("gSync")) $("gSync").onclick = async () => { save(); await doSync(); toast("已同步"); openProfile(false); };
  if ($("gUnlink")) $("gUnlink").onclick = async () => { await api.unlinkAccount().catch(() => {}); toast("已取消連結"); openProfile(false); };
  if ($("gBtn")) {
    const onToken = async (token) => {
      save();
      $("pErr").textContent = "";
      try {
        const d = await api.linkGoogle(token, S.profile, S.progress);
        if (!d.created) {   // 帳戶裡已有資料：還原
          if (d.profile && (d.profile.role || d.profile.name)) {
            S.profile = { role: d.profile.role || S.profile.role, name: d.profile.name || "", body: d.profile.body || "" };
            localStorage.setItem("cw_profile", JSON.stringify(S.profile));
          }
          adoptProgress(d.progress);
        }
        updateWho();
        toast(d.created ? "已連結 Google 帳戶" : "已連結，資料已還原", "#16a34a");
        openProfile(false);
      } catch (e) { $("pErr").textContent = e.message; }
    };
    if (GOOGLE_CLIENT_ID) {
      loadGsi().then(() => {
        google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => onToken(r.credential) });
        google.accounts.id.renderButton($("gBtn"), { theme: "outline", size: "large", text: "signin_with", locale: "zh-TW" });
      }).catch(() => { $("gBtn").innerHTML = `<p class="muted">無法載入 Google 登入（LINE 等 App 內請改用瀏覽器開啟）</p>`; });
    } else {
      $("gBtn").innerHTML = `<button class="btn alt wide" id="gTest">連結 Google（單機測試）</button>`;
      $("gTest").onclick = () => onToken("test");
    }
  }
}

function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((ok, bad) => {
    const sc = document.createElement("script");
    sc.src = "https://accounts.google.com/gsi/client"; sc.async = true;
    sc.onload = ok; sc.onerror = bad;
    document.head.appendChild(sc);
  });
}

// 帳戶的經驗比較多（例如另一支手機玩過）就用帳戶的進度
function adoptProgress(p) {
  if (!p || !((+p.points || 0) > (S.progress?.points || 0))) return;
  saveProgress(p);
  S.progress = loadProgress();
  updateWho();
}

// 同步：有變動 20 秒後送出；切到背景時立刻送
let syncTimer = null;
function scheduleSync() {
  if (!api.getLink()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => doSync(), 20000);
}
async function doSync(keepalive = false) {
  clearTimeout(syncTimer); syncTimer = null;
  if (!api.getLink() || !S.profile) return;
  try {
    const d = await api.syncAccount(S.profile, S.progress, keepalive);
    if (d) adoptProgress(d.progress);
  } catch (e) {
    if (e.relink) toast("Google 連結已失效，請到「我的居民」重新連結");
  }
}
function bindSync() {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && syncTimer) doSync(true); });
  if (api.getLink()) doSync();
}

const DECO_SLOT = (id) => DECOS.find((d) => d.id === id)?.slot || "";
function bagHtml() {
  const bag = bagOf(S.progress), bl = blessOf(S.progress, today()), lucky = isLucky(S.progress, today()) && bl?.id !== "wealth";
  return `${bl ? `<p class="lucky">🙏 土地公保佑：今天${bl.name}（${bl.desc}）</p>` : ""}${lucky ? '<p class="lucky">💰 今天幸運一整天：找到送禮的居民經驗加倍</p>' : ""}
    ${bag.length ? `<div class="bag">${bag.map((g) => `<span><b>${g.icon}</b>${esc(g.name)} ×${g.n}</span>`).join("")}</div>` : '<p class="muted">還是空的。地圖上頭頂有星星的居民會送你東西。</p>'}
    ${S.progress.items?.flower > 0 ? `<button class="btn wide" id="bFlower">🌼 在這裡灑花（+${POINTS.flower}）</button>
    <p class="muted">別人經過可能撿到，撿到的人和你都會加經驗。</p>` : ""}
    <p class="muted">食物和 100 元可以在路上的事件送人。今天還能收 ${giftsLeft(S.progress)}/${GIFT_DAILY} 份禮物</p>`;
}

function openMissions() {
  const ms = missionsFor(S.profile?.role, S.progress);
  const L = levelOf(S.progress.points, S.profile?.role);
  const LV = levelsFor(S.profile?.role);
  const row = (m) => `<div class="mission ${m.done ? "done" : ""}"><span style="flex:1">${m.done ? "✓ " : ""}${esc(m.text)}</span>
      <span class="bar"><i style="width:${(m.value / m.goal) * 100}%"></i></span>
      <span class="muted">${m.type === "walk" ? m.value + "/" + m.goal + "m" : m.value + "/" + m.goal}</span></div>`;
  const zeal = +S.progress.zeal || 0, warm = +S.progress.warm || 0;
  openSheet(`
    <div class="me-card">
      <div class="me-av"><canvas id="meAv" width="100" height="120"></canvas>
        <button class="me-bag" id="mBag" aria-label="背包">🎒</button></div>
      <div class="me-st">
        <div class="me-lv"><span class="lv">Lv${L.lv}</span><b>${esc(L.name)}</b></div>
        <div class="xp"><i style="width:${Math.round(L.ratio * 100)}%"></i></div>
        <span class="muted">${S.progress.points} 經驗${L.to ? `・再 ${L.to - S.progress.points} 升到 ${esc(LV[L.lv].name)}` : "・最高等級"}</span>
        <div class="stat" id="mZeal"><span>積極度</span><b>${zeal}</b><small>${esc(zealWord(zeal))}</small></div>
        <div class="stat" id="mWarm"><span>親近值</span><b>${warm}</b><small>${esc(warmWord(warm))}</small></div>
      </div>
    </div>
    <h3>每日任務</h3>
    ${ms.filter((m) => m.id.startsWith("d_")).map(row).join("")}
    <h3>${esc(roleOf().name)}任務</h3>
    ${ms.filter((m) => !m.id.startsWith("d_")).map(row).join("")}
    <p class="muted" style="margin-top:10px">登入 +${POINTS.login}・回報 +${POINTS.report}・平安 +${POINTS.safe}・關注或我也遇到 +${POINTS.confirm}・通報 +${POINTS.call}・改善 +${POINTS.resolve}・完成任務 +${POINTS.mission}</p>
    <p class="muted">積極度：回報、通報、改善、平安、關注，以及路上事件主動處理。親近值：路上幫助別人。</p>
    ${myNotes().length ? `<h3>最近</h3><div class="notes">${myNotes().slice(0, 3).map((n) => `<div><span>${esc(n.text)}</span><small>${fmtTime(n.at)}</small></div>`).join("")}</div>` : ""}
    <button class="btn wide" id="mInvite">邀請好友</button>
    <h3>${esc(roleOf().name)}等級</h3>
    <div class="levels">${LV.map((l, i) => `<span class="${i + 1 === L.lv ? "sel" : i + 1 < L.lv ? "past" : ""}">Lv${i + 1} ${l.name}</span>`).join("")}</div>
    <button class="btn wide alt" id="mClose">關閉</button>`, true);
  $("mClose").onclick = closeSheet;
  drawAvatar($("meAv"));
  $("mBag").onclick = openBag;
  $("mInvite").onclick = openInvite;
}

// 我的居民（戴著裝飾）
function drawAvatar(c) {
  if (!c) return;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  drawSlime(ctx, c.width * 0.44, c.height - 6, { head: roleOf().head, body: bodyColor(), size: 2.6, deco: wornOf(S.progress), t: 0.3 });
}
function openBag(tab) {
  tab = SLOTS.includes(tab) ? tab : S.bagTab || "head";
  S.bagTab = tab;
  const p = S.progress, worn = wornOf(p), owned = p.deco?.owned || [];
  openSheet(`
    <h2>背包</h2>
    <div class="bag-av"><canvas id="bagAv" width="100" height="120"></canvas></div>
    <h3>裝飾</h3>
    <div class="bag-tabs">${SLOTS.map((k) => `<button class="seg ${k === tab ? "sel" : ""}" data-btab="${k}">${worn[k] ? DECOS.find((d) => d.id === worn[k])?.icon + " " : ""}${SLOT_NAME[k]}</button>`).join("")}</div>
    <div class="deco-grid">${DECOS.filter((d) => d.slot === tab).map((d) => owned.includes(d.id)
      ? `<button class="deco ${worn[tab] === d.id ? "sel" : ""}" data-deco="${d.id}"><b>${d.icon}</b>${esc(d.name)}</button>`
      : `<span class="deco lock"><b>${d.need ? d.icon : "？"}</b>${d.need ? esc(needText(d)) : "還沒拿到"}</span>`).join("")}</div>
    <p class="muted">點一下穿上，再點一下脫下。頭上有星星的居民會送；積極度、親近值到了也會拿到。</p>
    <h3>物品</h3>
    ${bagHtml()}
    <button class="btn wide alt" id="bBack">回任務</button>`, true);
  drawAvatar($("bagAv"));
  document.querySelectorAll("[data-deco]").forEach((b) => (b.onclick = () => {
    toggleDeco(S.progress, b.dataset.deco);
    saveProgress(S.progress); scheduleSync();
    const w = wornOf(S.progress);
    document.querySelectorAll("[data-deco]").forEach((x) => x.classList.toggle("sel", Object.values(w).includes(x.dataset.deco)));
    openBag(tab);
  }));
  document.querySelectorAll("[data-btab]").forEach((b) => (b.onclick = () => openBag(b.dataset.btab)));
  $("bBack").onclick = openMissions;
  if ($("bFlower")) $("bFlower").onclick = scatterFlower;
}

// ---------- 灑花、邀請好友、通知 ----------
const REF_KEY = "cw_ref_v1";
const FLOWER_NEAR_M = 8, PICK_CHANCE = 0.6;
S.flowers = [];
const seedOf = (id) => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 1000; return h / 1000; };
async function refreshSocial() {
  try {
    const list = await api.listFlowers();
    const tried = new Set(S.flowers.filter((f) => f.tried).map((f) => f.id));
    S.flowers = list.map((f) => ({ ...f, ...S.geo.toXY(+f.lat, +f.lon), seed: seedOf(f.id), tried: tried.has(f.id) }));
  } catch { /* 花讀不到不影響地圖 */ }
  if (!S.profile || !api.isOnline() || !api.isApp()) return;   // 網頁版不收通知（留在後台，之後用手機看）
  try {
    for (const n of await api.fetchNotes()) {
      if (n.type === "picked") { track("picked"); toast(`🌸 ${n.text}（+${POINTS.picked}）`, "#db2777"); addNote(`🌸 ${n.text}`); }
      else if (n.type === "invite") { track("invite"); toast(`🎉 ${n.text}（+${POINTS.invite}）`, "#16a34a"); addNote(`🎉 ${n.text}`); }
      else if (["perk", "perkOk", "perkReport"].includes(n.type)) { track(n.type); toast(`🎉 ${n.text}（+${POINTS[n.type]}）`, "#16a34a"); addNote(`🎉 ${n.text}`); }
      else if (n.type === "whisperOk") { track("whisperOk"); toast(`💬 ${n.text}（+${POINTS.whisperOk}）`, "#16a34a"); addNote(`💬 ${n.text}（+${POINTS.whisperOk}）`); }
      else if (String(n.type).startsWith("perkMine:")) { api.addMyPerk(String(n.type).slice(9)); toast(`🎁 ${n.text}`, "#16a34a"); addNote(`🎁 ${n.text}`); loadPerks(); }
      else if (n.type === "reply") { toast("💬 管理者回覆了你的悄悄話，看「通知」", "#2563eb"); addNote(`💬 ${n.text}`, "reply"); }
      else if (n.type === "evidence") { toast(`✅ ${n.text}`, "#16a34a"); addNote(`✅ ${n.text}`, "evidence"); }
    }
  } catch { /* 下次再讀 */ }
}
// 走過別人留下的花：隨機撿到（每朵只試一次）
function updateFlowers(now) {
  if (!S.profile || S.tut || !S.flowers.length || (S.pickBusy && now < S.pickBusy)) return;
  const f = S.flowers.find((g) => !g.mine && !g.tried && Math.hypot(g.x - S.player.x, g.y - S.player.y) < FLOWER_NEAR_M);
  if (!f) return;
  f.tried = true;
  if (Math.random() > PICK_CHANCE || !api.isOnline()) return;
  S.pickBusy = now + 3000;
  api.pickFlower(f.id).then(() => {
    S.flowers = S.flowers.filter((g) => g !== f);
    track("pick");
    toast(`🌸 撿到別人留下的花，開心一整天（+${POINTS.pick}）`, "#db2777");
    addNote("🌸 撿到別人留下的花");
  }).catch(() => { S.flowers = S.flowers.filter((g) => g !== f); });
}
async function scatterFlower() {
  if (!(S.progress.items?.flower > 0)) return toast("背包沒有小花");
  const ll = S.geo.toLatLon(S.player.x, S.player.y);
  const btn = $("bFlower"); if (btn) btn.disabled = true;
  try {
    const id = await api.dropFlower(+ll.lat.toFixed(5), +ll.lon.toFixed(5));
    S.progress.items.flower--; if (!S.progress.items.flower) delete S.progress.items.flower;
    S.flowers.push({ id, x: S.player.x, y: S.player.y, mine: true, seed: seedOf(id) });
    S.petals = { until: performance.now() + 1600 };
    track("flower");
    toast(`🌸 在這裡灑了花（+${POINTS.flower}）`, "#db2777");
    closeSheet();
  } catch (e) {
    toast("灑花沒成功：" + e.message);
    if (btn) btn.disabled = false;
  }
}
const inviteUrl = (code) => `${location.origin}${location.pathname}?ref=${code}`;
async function openInvite() {
  openSheet(`
    <h2>邀請好友</h2>
    <p class="muted">我的好友碼</p>
    <div class="fcode" id="iCode">…</div>
    <button class="btn wide" id="iShare">分享邀請連結</button>
    ${S.progress.invitedBy ? `<p class="muted">你已經用過好友碼 ${esc(S.progress.invitedBy)}</p>` : `
    <h3>輸入朋友的好友碼</h3>
    <div class="row"><input type="text" id="iIn" maxlength="6" placeholder="6 個英文或數字" autocapitalize="characters" style="flex:1;min-width:0;text-transform:uppercase;letter-spacing:2px">
      <button class="btn" id="iUse">送出</button></div>`}
    <p class="muted">朋友用你的好友碼加入，你們各 +${POINTS.invite}。分享一次 +${POINTS.share}（每天一次）。</p>
    <button class="btn wide alt" id="iClose">關閉</button>`);
  $("iClose").onclick = closeSheet;
  let code = "";
  try { code = await api.friendCode(); if ($("iCode")) $("iCode").textContent = code; }
  catch (e) { if ($("iCode")) $("iCode").textContent = "—"; toast("好友碼讀取失敗：" + e.message); }
  $("iShare").onclick = async () => {
    if (!code) return;
    const url = inviteUrl(code), text = `一起來巡守汐止！好友碼 ${code}`;
    try {
      if (navigator.share) await navigator.share({ title: APP_TITLE, text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); toast("已複製邀請連結"); }
    } catch (e) { if (e && e.name === "AbortError") return; }
    const had = S.progress.counts.share;
    track("share");
    if (!had) toast(`分享好友碼（+${POINTS.share}）`, "#16a34a");
  };
  if ($("iUse")) $("iUse").onclick = () => useCode($("iIn").value);
}
async function useCode(raw) {
  const code = api.cleanCode(raw);
  try {
    await api.useFriendCode(code);
    S.progress.invitedBy = code;
    localStorage.removeItem(REF_KEY);
    track("invite");
    toast(`🎉 用了好友碼 ${code}（+${POINTS.invite}）`, "#16a34a");
    addNote(`🎉 用了好友碼 ${code}`);
    if (!$("sheet").classList.contains("hidden") && $("iIn")) openInvite();
    return true;
  } catch (e) { toast(e.message); return false; }
}
// 第一次建立角色：從朋友的邀請連結進來就自動用好友碼
function applyRef() {
  const ref = localStorage.getItem(REF_KEY);
  if (ref && api.isOnline() && !S.progress.invitedBy) useCode(ref);
}

// ---------- 路上的小事件 ----------
const EVENT_NEAR_M = 10;
const canAutoEvent = (now) => S.profile && !S.tut && $("sheet").classList.contains("hidden") && now > (S.evCool || 0) && eventsLeft(S.progress) > 0;
const ITEM_NAME = { snack: "寵物零食", cabbage: "大白菜", tomato: "番茄", potato: "地瓜", bamboo: "綠竹筍", luck: "100 元" };
function openEvent(n) {
  const ev = n.event;
  if (!ev || !S.profile) return;
  S.evCool = performance.now() + 30000;
  n.pause = 8;
  S.eventNpc = n;
  openSheet(`
    <h2>${esc(ev.title)}</h2>
    <div class="ev-line"><span id="evWho"></span><p>「${esc(ev.line)}」</p></div>
    <div class="ev-opts">${ev.options.map((o, i) => {
      const it = needItem(S.progress, o);
      const note = it === null ? `背包沒有${o.need === "luck" ? " 100 元" : "食物"}` : it ? `用掉${ITEM_NAME[it] || ""}` : "";
      return `<button class="btn wide ${o.warm || o.zeal ? "" : "alt"}" data-ev="${i}" ${it === null ? "disabled" : ""}>${esc(o.text)}${note ? `<small>（${note}）</small>` : ""}</button>`;
    }).join("")}</div>
    ${eventsLeft(S.progress) ? "" : `<p class="muted">今天的事件經驗已滿（${EVENT_DAILY} 次）</p>`}`);
  $("evWho").appendChild(roleIcon({ head: n.head, body: n.body }));
  document.querySelectorAll("[data-ev]").forEach((b) => (b.onclick = () => chooseEvent(n, ev, ev.options[+b.dataset.ev])));
}
function chooseEvent(n, ev, o) {
  const before = levelOf(S.progress.points, S.profile.role).lv;
  const r = choose(S.progress, ev, o);
  if (!r) return;
  n.event = null; n.evAt = performance.now() + 60000; n.pause = 1.5;
  saveProgress(S.progress);
  const L = levelOf(S.progress.points, S.profile.role);
  if (L.lv > before) showLevelUp(L);
  updateWho(); scheduleSync();
  const gains = [r.exp ? `+${r.exp} 經驗` : "", r.warm ? `親近 +${r.warm}` : "", r.zeal ? `積極 +${r.zeal}` : ""].filter(Boolean).join("・");
  showUnlocked(r.unlocked);
  if (r.gift) addNote("🌼 路上幫忙，對方送你一朵小花");
  openSheet(`
    <h2>${esc(ev.title)}</h2>
    <p>${esc(o.result)}</p>
    ${gains ? `<p class="ev-gain">${gains}</p>` : ""}
    ${r.gift ? `<p class="ev-gift" id="evGift">🌼 對方送你一朵小花，可以在背包裡拿去灑花</p>` : ""}
    ${r.unlocked.map((d) => `<p class="ev-gift">${d.icon} 拿到裝飾：${esc(d.name)}</p>`).join("")}
    ${o.report && CAT[o.report] ? `<button class="btn wide" id="evReport">在這裡回報${esc(CAT[o.report].name)}</button>` : ""}
    <button class="btn wide alt" id="evClose">好</button>`);
  $("evClose").onclick = closeSheet;
  if ($("evReport")) $("evReport").onclick = () => {
    const g = guessAddress(S.player.x, S.player.y);
    openReportForm({ cat: o.report, at: localInput(new Date()), freq: "once", x: S.player.x, y: S.player.y, picked: false,
      addr: { road: g.road, lane: g.lane, alley: g.alley, no: "", sub: "", floor: "" } });
  };
}

function openMenu() {
  openSheet(`
    <h2>選單</h2>
    <button class="menu-item" id="mNews">開發公告${newsNew() ? '<i class="dot-new"></i>' : ""}</button>
    <button class="menu-item" id="mFaq">常見問題（遇到狀況怎麼辦）</button>
    <button class="menu-item" id="mInviteM">邀請好友</button>
    <button class="menu-item" id="mChief">里長與派出所</button>
    <div class="menu-item setting"><span>移動鍵位置</span><span class="row"><button class="seg ${S.settings.joy === "left" ? "sel" : ""}" data-joy="left">左下</button><button class="seg ${S.settings.joy === "right" ? "sel" : ""}" data-joy="right">右下</button></span></div>
    <button class="menu-item" id="mRole">我的居民（名稱、衣服、帳戶）</button>
    <button class="menu-item" id="mFilter">篩選回報</button>
    <button class="menu-item" id="mTut">新手教學</button>
    <button class="menu-item" id="mIcons">圖示說明</button>
    <button class="menu-item" id="mPrivacy">隱私說明</button>
    <button class="menu-item" id="mAbout">資料來源</button>
    <div class="menu-item setting"><span>字的大小</span><span class="fz-pick">${[1, 2, 3].map((n) => `<button class="${(S.settings.fz || 1) === n ? "sel" : ""}" data-fz="${n}" aria-label="${["小", "中", "大"][n - 1]}">字</button>`).join("")}</span></div>
    ${SPONSOR_URL && !IS_APP ? `<button class="menu-item" id="mSponsor">贊助</button>` : ""}
    <button class="btn wide alt" id="mClose">關閉</button>
    <p class="menu-foot">Leafbyte 工作室 獨立開發</p>`, true);
  $("mFaq").onclick = () => openFaq();
  $("mNews").onclick = openNews;
  $("mInviteM").onclick = openInvite;
  if ($("mSponsor")) $("mSponsor").onclick = openSponsor;
  $("mChief").onclick = () => openContacts(S.curVil || HOME_VILLAGE);
  document.querySelectorAll("[data-joy]").forEach((b) => (b.onclick = () => {
    S.settings.joy = b.dataset.joy;
    localStorage.setItem(SET_KEY, JSON.stringify(S.settings));
    applySettings();
    document.querySelectorAll("[data-joy]").forEach((x) => x.classList.toggle("sel", x === b));
  }));
  document.querySelectorAll("[data-fz]").forEach((b) => (b.onclick = () => {
    S.settings.fz = +b.dataset.fz;
    localStorage.setItem(SET_KEY, JSON.stringify(S.settings));
    applySettings();
    document.querySelectorAll("[data-fz]").forEach((x) => x.classList.toggle("sel", x === b));
  }));
  $("mRole").onclick = () => openProfile(false);
  $("mFilter").onclick = openFilter;
  $("mTut").onclick = openTutMenu;
  $("mPrivacy").onclick = openPrivacy;
  $("mIcons").onclick = openIcons;
  $("mAbout").onclick = () => { openSheet(`<h2>資料來源</h2>
    <p>${esc(S.map.attribution)}</p>
    <p class="muted">${esc(S.vil?.source || "")}</p>
    <p class="muted">${api.isOnline() ? "回報資料儲存於社區共用試算表。" : "單機模式：回報只存在這支手機。"}</p>
    <p><a href="privacy.html" target="_blank" rel="noopener">隱私權政策</a></p>
    <button class="btn wide alt" id="aClose">關閉</button>`); $("aClose").onclick = closeSheet; };
  $("mClose").onclick = closeSheet;
}

// 營業時間：手動檔（data/hours_manual.json，以名稱為鍵）> OSM opening_hours > 派出所 24 小時
const CHAIN_24 = /7-?eleven|統一超商|全家|familymart|萊爾富|hi-?life|ok ?mart|ok超商/i;
function poiHours(poi) {
  const M = S.hoursManual || {};
  const raw = M[poi.n] || (poi.villages || []).map((v) => M[v + "辦公處"] || M[v]).find(Boolean) || poi.oh || (poi.k === "police" ? "24/7" : "");
  const h = parseHours(raw);
  if (h) return { text: hoursText(h), open: isOpenNow(h) };
  if (raw) return { text: raw, open: null };
  if (poi.k === "care" && CHAIN_24.test(poi.n)) return { text: "多為 24 小時", open: null };
  return { text: poi.k === "chief" ? "未提供（可先打電話）" : "未提供", open: null };
}
function hoursHtml(poi) {
  const h = poiHours(poi);
  const tag = h.open === true ? '<span class="tag done open">營業中</span>' : h.open === false ? '<span class="tag alarm">休息中</span>' : "";
  const label = poi.k === "police" || poi.k === "chief" ? "服務時間" : "營業時間";
  return `<p class="hours"><b>${label}</b> ${esc(h.text)} ${tag}${h.text.startsWith("未提供") ? fixBtn(poi, "hours", label) : ""}</p>`;
}
// 小喇叭：資料未提供時，玩家可以回報正確資訊（送到後台「悄悄話」的資料更正），第一次回報這一項加經驗
const FIX_KEY = "cw_infofix_v1", FIX_DAILY = 5;
S.fixList = [];
function fixBtn(poi, field, label) {
  S.fixList.push({ poi, field, label });
  if (S.fixList.length > 200) S.fixList.splice(0, 100);
  return `<button class="info-fix" data-fix="${S.fixList.length - 1}" aria-label="提供正確的${esc(label)}">📢</button>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-fix]");
  if (!b) return;
  const f = S.fixList[+b.dataset.fix];
  if (f) openInfoFix(f.poi, f.field, f.label);
});
const FIX_SRC = ["親自去過", "門口有公告", "打電話問過", "官方網站"];
function openInfoFix(poi, field, label, d = { val: "", src: "" }) {
  const name = poi.n || (poi.villages || []).join("、");
  openSheet(`
    <h2>📢 提供正確資訊</h2>
    <p><b>${esc(name)}</b>・${esc(label)}</p>
    <label class="fld">${esc(label)}<input id="fxVal" maxlength="100" value="${esc(d.val)}" placeholder="${field === "tel" ? "例：02-2641-1234" : "例：週一到週五 9:00–12:00、14:00–17:00"}"></label>
    <div class="fld">怎麼知道的<div class="row">${FIX_SRC.map((s) => `<button class="seg ${s === d.src ? "sel" : ""}" data-fxs="${s}">${s}</button>`).join("")}</div></div>
    <p class="muted">確認後會更新到地圖上。第一次提供這一項 +${POINTS.infoFix} 經驗。</p>
    <button class="btn wide" id="fxOk">送出</button>
    <button class="btn wide alt" id="fxBack">取消</button>`);
  const grab = () => { d.val = $("fxVal").value.trim(); };
  document.querySelectorAll("[data-fxs]").forEach((b) => (b.onclick = () => { grab(); d.src = b.dataset.fxs; openInfoFix(poi, field, label, d); }));
  $("fxBack").onclick = closeSheet;
  $("fxOk").onclick = async () => {
    grab();
    if (!d.val) { toast(`請填${label}`); return; }
    if (!d.src) { toast("請選怎麼知道的"); return; }
    const ll = S.geo.toLatLon(poi.x, poi.y);
    $("fxOk").disabled = true;
    try {
      await api.sendWhisper(`【資料更正】${name}｜${label}：${d.val}｜來源：${d.src}`, { lat: +ll.lat.toFixed(5), lon: +ll.lon.toFixed(5) }, "資料更正");
    } catch (e) { toast(e.message); $("fxOk").disabled = false; return; }
    let rec = {}; try { rec = JSON.parse(localStorage.getItem(FIX_KEY)) || {}; } catch { /* 沒有紀錄 */ }
    const k = `${name}:${field}`, day = today();
    rec.days = rec.days || {}; rec.done = rec.done || [];
    const first = !rec.done.includes(k) && (rec.days[day] || 0) < FIX_DAILY;
    if (first) { rec.done.push(k); rec.days = { [day]: (rec.days[day] || 0) + 1 }; track("infoFix"); }
    localStorage.setItem(FIX_KEY, JSON.stringify(rec));
    toast(first ? `📢 謝謝！已送出（+${POINTS.infoFix}）` : "📢 謝謝！已送出", "#16a34a");
    closeSheet();
  };
}
const normTel = (t) => String(t || "").split(/[;,/]/)[0].replace(/^\+886\s*/, "0").replace(/\D/g, "");

// 一般地標（診所、便利商店、學校…）：名稱、類別、營業時間、電話
function openPoi(poi) {
  const st = POI_STYLE[poi.k] || {};
  openSheet(`
    <h2><canvas id="pIcon" width="24" height="24"></canvas>${esc(poi.n)}</h2>
    <p class="muted">${esc(st.name || "")}・距離你約 ${Math.round(Math.hypot(poi.x - S.player.x, poi.y - S.player.y))} 公尺</p>
    ${hoursHtml(poi)}
    ${poi.ph ? telRow("電話", normTel(poi.ph)) : `<p class="hours"><b>電話</b> 未提供 ${fixBtn(poi, "tel", "電話")}</p>`}
    <div class="row" style="margin-top:10px">
      <button class="btn alt" id="pGo">在地圖上帶我去</button>
      <button class="btn alt" id="pClose">關閉</button>
    </div>`);
  drawPoiIcon($("pIcon").getContext("2d"), poi.k, 12, 12, 10);
  $("pGo").onclick = () => startRoute(poi.x, poi.y, poi.n);
  $("pClose").onclick = closeSheet;
}

function openSponsor() {
  openSheet(`
    <h2>贊助</h2>
    <p>支持汐止巡守地圖持續更新。</p>
    ${SPONSOR_LINKS.filter((l) => l.url).map((l) => `<a class="btn wide sp-go" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${l.amount ? `贊助 ${l.amount} 元` : "自己填金額"}</a>`).join("")}
    <p class="muted">由綠界處理付款</p>
    <button class="btn wide alt" id="spClose">關閉</button>`);
  $("spClose").onclick = closeSheet;
}

// ---------- 路上的貓狗 ----------
function spawnPet(now) {
  const P = S.player, roads = nearRoads(P.x, P.y, 160);
  if (!roads.length) return;
  for (let tries = 0; tries < 20; tries++) {
    const road = roads[Math.floor(Math.random() * roads.length)], L = polyLength(road.pts);
    const s = Math.random() * L, q = pointAlong(road.pts, s), d = Math.hypot(q.x - P.x, q.y - P.y);
    if (d < 25 || d > 130) continue;
    S.pets.push({ road, L, s, x: q.x, y: q.y, dir: Math.random() < 0.5 ? 1 : -1, speed: 0.6 + Math.random() * 0.5,
      skin: Math.floor(Math.random() * PET_KINDS.length), state: "sit", pause: 2 + Math.random() * 3, face: 1, anim: null,
      until: now + PET_LIFE_S * 1000 });
    return;
  }
}
function updatePets(dt, now) {
  const P = S.player;
  S.pets = S.pets.filter((p) => Math.hypot(p.x - P.x, p.y - P.y) < 350 && (now < p.until || p.anim));
  if (!S.petNext) S.petNext = now + 15000;
  if (now > S.petNext) { if (S.pets.length < PET_MAX) spawnPet(now); S.petNext = now + 45000 + Math.random() * 60000; }
  const c = Math.cos(S.cam.rot), sn = Math.sin(S.cam.rot);
  for (const p of S.pets) {
    if (p.anim) {
      if (now / 1000 - p.anim.t0 > p.anim.dur) { p.anim = null; p.state = "sit"; p.pause = 3; }
      else { if (p.anim.type === "feed" && now / 1000 - p.anim.t0 > p.anim.dur * 0.6) p.state = "happy"; continue; }
    }
    if (p.pause > 0) { p.pause -= dt; if (p.state === "walk") p.state = "sit"; continue; }
    p.state = "walk";
    p.s += p.dir * p.speed * dt;
    if (p.s < 2 || p.s > p.L - 2) { p.dir *= -1; p.s = Math.max(2, Math.min(p.L - 2, p.s)); p.pause = 2 + Math.random() * 4; }
    else if (Math.random() < dt * 0.12) p.pause = 3 + Math.random() * 6;   // 走走停停，常常坐下來
    const q = pointAlong(p.road.pts, p.s);
    p.x = q.x; p.y = q.y;
    const vx = q.dx * p.dir, vy = q.dy * p.dir;
    p.face = c * vx - sn * vy >= 0 ? 1 : -1;
  }
}
function openPet(pet) {
  const k = PET_KINDS[pet.skin], cat = k.kind === "cat", now = performance.now();
  const d = Math.hypot(pet.x - S.player.x, pet.y - S.player.y);
  const line = () => PET_LINES[k.kind][Math.floor(Math.random() * PET_LINES[k.kind].length)];
  if (d > PET_NEAR_M) {
    S.bubble = { npc: pet, text: line(), until: now + 2500 };
    return toast(`走近一點才摸得到（約 ${Math.round(d)} 公尺）`);
  }
  pet.pause = Math.max(pet.pause, 8); pet.state = "sit";
  pet.face = (S.player.x - pet.x) * Math.cos(S.cam.rot) - (S.player.y - pet.y) * Math.sin(S.cam.rot) >= 0 ? 1 : -1;
  const snack = S.progress.items?.snack || 0;
  openSheet(`
    <h2>${cat ? "🐱" : "🐶"} 一隻${esc(k.name)}</h2>
    <p class="ev-line">${cat ? "牠在路邊瞇著眼睛，看起來不怕人。" : "牠搖著尾巴走過來，好像在等你。"}</p>
    <div class="ev-opts">
      <button class="btn wide" id="ptPet">摸摸牠</button>
      <button class="btn wide" id="ptFeed" ${snack ? "" : "disabled"}>餵牠吃零食<small>（${snack ? `用掉寵物零食，還有 ${snack} 份` : "背包沒有寵物零食"}）</small></button>
      <button class="btn wide alt" id="ptBye">揮揮手</button>
    </div>
    ${petsLeft(S.progress) ? "" : `<p class="muted">今天摸貓狗的經驗已滿</p>`}`);
  $("ptPet").onclick = () => touchPet(pet, "pet");
  $("ptFeed").onclick = () => touchPet(pet, "feed");
  $("ptBye").onclick = () => { closeSheet(); S.bubble = { npc: pet, text: line(), until: performance.now() + 2200 }; };
}
function touchPet(pet, how) {
  const k = PET_KINDS[pet.skin], cat = k.kind === "cat";
  const before = levelOf(S.progress.points, S.profile?.role).lv;
  const r = petAnimal(S.progress, how);
  if (!r) return;
  closeSheet();
  const now = performance.now(), dur = how === "feed" ? 3.2 : 2.2;
  pet.anim = { type: how, t0: now / 1000, dur };
  pet.state = how === "feed" ? "eat" : "happy";
  pet.until = Math.max(pet.until, now + 60000);
  S.bubble = { npc: pet, text: how === "feed" ? (cat ? "（吃得好香）" : "（狼吞虎嚥）") : cat ? "呼嚕呼嚕～" : "汪！", until: now + dur * 1000 };
  saveProgress(S.progress); scheduleSync();
  setTimeout(() => {
    const gains = [r.exp ? `+${r.exp} 經驗` : "", r.warm ? `親近 +${r.warm}` : ""].filter(Boolean).join("・");
    toast(`${cat ? "🐱" : "🐶"} ${k.name}很開心${gains ? `（${gains}）` : ""}`, "#e11d48");
    const L = levelOf(S.progress.points, S.profile?.role);
    if (L.lv > before) showLevelUp(L);
    updateWho();
    showUnlocked(unlockDecos(S.progress));
  }, dur * 1000);
}

// ---------- 把小人拖到地圖上：角色直接出現在那裡 ----------
function blockedAt(x, y) {
  const g = bGrid(), cell = g.cells.get(Math.floor(x / 40) + "," + Math.floor(y / 40));
  if (!cell) return false;
  for (const b of cell) {
    if (x < b.bb[0] || x > b.bb[2] || y < b.bb[1] || y > b.bb[3] || !pointInPoly(x, y, b.pts)) continue;
    // 騎樓下可以走
    return !S.map.arcades.some((a) => a.bb && x >= a.bb[0] && x <= a.bb[2] && y >= a.bb[1] && y <= a.bb[3] && pointInPoly(x, y, a.pts));
  }
  return false;
}
function bGrid() {
  if (S.bGrid && S.bGrid.v === S.r.version) return S.bGrid;
  const cells = new Map();
  for (const b of S.map.buildings) {
    if (!b.bb) continue;
    for (let i = Math.floor(b.bb[0] / 40); i <= Math.floor(b.bb[2] / 40); i++) {
      for (let j = Math.floor(b.bb[1] / 40); j <= Math.floor(b.bb[3] / 40); j++) {
        const k = i + "," + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b);
      }
    }
  }
  return (S.bGrid = { v: S.r.version, cells });
}
// 房子裡面放不下：往外找最近的空地
function freeSpot(x, y) {
  if (!blockedAt(x, y)) return { x, y };
  for (let r = 2; r <= 60; r += 2) {
    for (let a = 0; a < 16; a++) {
      const q = { x: x + Math.cos((a / 16) * Math.PI * 2) * r, y: y + Math.sin((a / 16) * Math.PI * 2) * r };
      if (!blockedAt(q.x, q.y)) return q;
    }
  }
  return { x, y };
}
function dropPlayer(sx, sy) {
  const w = screenToWorld(sx, sy);
  const b = twXY();
  const q = freeSpot(Math.max(b.x0, Math.min(b.x1, w.x)), Math.max(b.y0, Math.min(b.y1, w.y)));
  if (S.mode === "gps") { setMode("walk"); toast("已切換為步行模式"); }
  S.player.x = q.x; S.player.y = q.y;
  S.moveTarget = null; S.follow = true;
  S.cam.x = q.x; S.cam.y = q.y;
  S.dropFx = { until: performance.now() + 700 };
  if (S.route) planRoute();
}
function bindDrop() {
  const btn = $("btnDrop"); if (!btn) return;
  drawDropIcon();
  let ghost = null, x0 = 0, y0 = 0;
  const end = (e, ok) => {
    if (!ghost) return;
    const moved = Math.hypot(e.clientX - x0, e.clientY - y0) > 24;
    ghost.remove(); ghost = null;
    const bar = $("bottombar").getBoundingClientRect();
    if (!ok) return;
    if (!moved) return toast("按住小人，拖到地圖上放開");
    if (e.clientY < bar.top + 6) dropPlayer(e.clientX, e.clientY);
  };
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try { btn.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
    x0 = e.clientX; y0 = e.clientY;
    ghost = document.createElement("canvas");
    ghost.width = 56; ghost.height = 64; ghost.id = "dropGhost";
    drawSlime(ghost.getContext("2d"), 28, 58, { head: roleOf().head, body: bodyColor(), size: 1.9, deco: wornOf(S.progress), t: 0.3 });
    document.body.appendChild(ghost);
    ghost.style.left = e.clientX + "px"; ghost.style.top = e.clientY + "px";
  });
  btn.addEventListener("pointermove", (e) => { if (ghost) { ghost.style.left = e.clientX + "px"; ghost.style.top = e.clientY + "px"; } });
  btn.addEventListener("pointerup", (e) => end(e, true));
  btn.addEventListener("pointercancel", (e) => end(e, false));
}
function drawDropIcon() {
  const c = $("dropAv"); if (!c) return;
  const ctx = c.getContext("2d"); ctx.clearRect(0, 0, c.width, c.height);
  drawSlime(ctx, c.width / 2, c.height - 4, { head: roleOf().head, body: bodyColor(), size: 1.25, deco: wornOf(S.progress), t: 0.3 });
}

// ---------- 路線指引：沿著道路走 ----------
// 先載入起點到目的地之間的地圖分塊，再用目前的道路建路網
async function planRoute() {
  const R = S.route; if (!R || R.planning) return;
  R.planning = true; R.at = performance.now();
  const P = S.player, m = 250;
  try { await S.r.loadArea(Math.min(P.x, R.x) - m, Math.min(P.y, R.y) - m, Math.max(P.x, R.x) + m, Math.max(P.y, R.y) + m, 0); } catch { /* 沒網路：用已載入的路 */ }
  R.planning = false;
  if (S.route !== R) return;
  if (!S.graph || S.graphV !== S.r.version) { S.graph = buildGraph(S.map.roads); S.graphV = S.r.version; }
  const p = findPath(S.graph, S.player.x, S.player.y, R.x, R.y);
  if (p) { R.pts = p.pts; R.road = true; }
  R.at = performance.now();
  showRouteBar();
}
function startRoute(x, y, name) {
  S.route = { x, y, name: name || "目的地", pts: [{ x: S.player.x, y: S.player.y }, { x, y }], road: false, at: 0 };
  S.follow = true; closeSheet(); showRouteBar();
  return planRoute();
}
function stopRoute(msg) {
  S.route = null;
  $("routeBar").classList.add("hidden"); document.body.classList.remove("routing");
  if (msg) toast(msg);
}
const fmtDist = (m) => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} 公尺` : `${(m / 1000).toFixed(1)} 公里`;
function showRouteBar() {
  const R = S.route; if (!R) return;
  $("routeName").textContent = `${R.name} 路線引導中`;
  $("routeDist").textContent = `約 ${fmtDist(pathLength(R.pts))}`;
  $("routeBar").classList.remove("hidden"); document.body.classList.add("routing");
}

// 這一里的里長與管區派出所
function openContacts(v) {
  const chief = chiefPoi(v);
  const c = S.vil.chiefs[v];
  const here = S.curVil || HOME_VILLAGE;
  const pol = v === here ? policeFor(v, S.player.x, S.player.y) : policeFor(v, chief?.x ?? S.player.x, chief?.y ?? S.player.y);
  const st = pol?.station;
  const dist = (p) => p ? `約 ${Math.round(Math.hypot(p.x - S.player.x, p.y - S.player.y))} 公尺` : "";
  const vils = S.r.villages.map((x) => x.name).sort((a, b) => a.localeCompare(b, "zh-Hant"));
  openSheet(`
    <h2>里長與派出所</h2>
    <select id="cVil" class="vil-pick" aria-label="選擇里">${vils.map((x) => `<option value="${esc(x)}" ${x === v ? "selected" : ""}>${esc(x)}${x === here ? "（目前位置）" : ""}</option>`).join("")}</select>
    <h3>里長 ${esc(c?.name || "")}</h3>
    ${c ? `<p class="muted">${esc(c.addr)}・${dist(chief)}</p>${chief ? hoursHtml(chief) : ""}${telRow("市話", c.tel)}${telRow("手機", c.mobile)}` : "<p class=\"muted\">查無資料</p>"}
    ${chief ? `<button class="btn alt" id="cChief">帶我去里辦公處</button>` : ""}
    <h3>管區：${esc(st?.n || "")}</h3>
    ${st ? `<p class="muted">${esc(st.addr)}・${dist(pol)}</p>${hoursHtml(pol)}${telRow(st.n, st.tel)}` : ""}
    ${telRow("緊急報案", "110")}
    ${pol ? `<button class="btn alt" id="cPolice">帶我去派出所</button>` : ""}
    <button class="btn wide alt" data-callguide>該打 110 還是派出所？</button>
    <button class="btn wide alt" id="cClose">關閉</button>`);
  $("cVil").onchange = (e) => openContacts(e.target.value);
  if ($("cChief")) $("cChief").onclick = () => startRoute(chief.x, chief.y, `${v}辦公處`);
  if ($("cPolice")) $("cPolice").onclick = () => startRoute(pol.x, pol.y, st?.n || "派出所");
  $("cClose").onclick = closeSheet;
}

// 里長辦公處 / 派出所
function openPlace(poi) {
  if (!poi) return;
  const ll = S.geo.toLatLon(poi.x, poi.y);
  let body = "";
  if (poi.k === "police") {
    const s = poi.station;
    body = `<p>${esc(s.addr)}</p>${hoursHtml(poi)}${telRow(s.n, s.tel)}${telRow("緊急報案", "110")}`;
  } else {
    body = poi.villages.map((v) => {
      const c = S.vil.chiefs[v];
      return `<h3>${esc(v)}・里長 ${esc(c.name)}</h3><p class="muted">${esc(c.addr)}</p>${telRow("市話", c.tel)}${telRow("手機", c.mobile)}`;
    }).join("") + hoursHtml(poi);
  }
  openSheet(`
    <h2><canvas id="pIcon" width="24" height="24"></canvas>${esc(poi.n)}</h2>
    ${body}
    <p class="muted">距離你約 ${Math.round(Math.hypot(poi.x - S.player.x, poi.y - S.player.y))} 公尺（${ll.lat.toFixed(5)}, ${ll.lon.toFixed(5)}）</p>
    <div class="row" style="margin-top:10px">
      <button class="btn alt" id="pGo">在地圖上帶我去</button>
      <button class="btn alt" id="pClose">關閉</button>
    </div>`);
  drawPoiIcon($("pIcon").getContext("2d"), poi.k, 12, 12, 10);
  $("pGo").onclick = () => startRoute(poi.x, poi.y, poi.n);
  $("pClose").onclick = closeSheet;
}

function openIcons() {
  openSheet(`
    <h2>圖示說明</h2>
    <h3>地標</h3><div id="iconList"></div>
    <h3>回報類別</h3>
    <div class="grid">${CATEGORIES.map((c) => `<div class="row"><span class="dot" style="background:${c.color}"></span>${c.name}</div>`).join("")}</div>
    <h3>處理狀態</h3>
    <div class="row" style="margin:6px 0"><canvas id="iBubble" width="28" height="24"></canvas>有人通報（點氣泡看通報管道）</div>
    <div class="row" style="margin:6px 0"><span class="dot" style="background:${RES_COLOR}"></span>已改善</div>
    <div class="row" style="margin:6px 0"><canvas id="iSiren" width="28" height="24"></canvas>改善後又有人回報（警報）</div>
    <button class="btn wide alt" id="iClose">關閉</button>`);
  const box = $("iconList");
  for (const [k, st] of Object.entries(POI_STYLE)) {
    if (st.minor) continue;
    const row = document.createElement("div");
    row.className = "row"; row.style.margin = "6px 0";
    const c = document.createElement("canvas");
    c.width = 24; c.height = 24;
    drawPoiIcon(c.getContext("2d"), k, 12, 12, 9);
    row.appendChild(c); row.appendChild(document.createTextNode(st.name + (st.always ? "（一直顯示）" : "")));
    box.appendChild(row);
  }
  drawSiren($("iSiren").getContext("2d"), 14, 13, 0.1);
  const b = $("iBubble").getContext("2d");
  b.fillStyle = "#fff"; b.strokeStyle = "#2b2d42"; b.lineWidth = 1.5;
  b.beginPath(); b.roundRect(5, 3, 18, 14, 4); b.fill(); b.stroke();
  b.fillStyle = "#2b2d42"; b.font = `10px "Cubic11", sans-serif`; b.textAlign = "center"; b.textBaseline = "middle"; b.fillText("報", 14, 10.5);
  $("iClose").onclick = closeSheet;
}

function openFilter() {
  openSheet(`
    <h2>篩選回報</h2>
    <h3>時間</h3>
    <div class="row" id="fDays">${[7, 30, 90, 365].map((d) => `<button class="seg ${S.filters.days === d ? "sel" : ""}" data-d="${d}">${d === 365 ? "一年" : d + " 天"}</button>`).join("")}</div>
    <h3>已改善的回報</h3>
    <div class="row" id="fRes"><button class="seg ${S.filters.showResolved ? "sel" : ""}" data-v="1">顯示</button><button class="seg ${!S.filters.showResolved ? "sel" : ""}" data-v="0">隱藏</button></div>
    <h3>很久沒人回應的<button class="qmark" id="fStaleQ" aria-label="說明">?</button></h3>
    <p class="muted hidden" id="fStaleTip">太久沒有新的回報或「我也遇到」：幾乎每天發生的 ${STALE_DAYS.daily} 天、每週幾次的 ${STALE_DAYS.weekly} 天、偶爾或只有一次的 ${STALE_DAYS.sometimes} 天。</p>
    <div class="row" id="fStale"><button class="seg ${S.filters.showStale ? "sel" : ""}" data-v="1">顯示</button><button class="seg ${!S.filters.showStale ? "sel" : ""}" data-v="0">隱藏</button></div>
    <button class="btn wide" id="fOk">完成</button>`);
  $("fDays").onclick = (e) => { const d = e.target.dataset.d; if (!d) return; S.filters.days = +d; [...$("fDays").children].forEach((b) => b.classList.toggle("sel", b === e.target)); };
  $("fStaleQ").onclick = () => $("fStaleTip").classList.toggle("hidden");
  $("fStale").onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; S.filters.showStale = v === "1"; S.visDirty = true; [...$("fStale").children].forEach((b) => b.classList.toggle("sel", b === e.target)); };
  $("fRes").onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; S.filters.showResolved = v === "1"; [...$("fRes").children].forEach((b) => b.classList.toggle("sel", b === e.target)); };
  const days0 = S.filters.days;
  $("fOk").onclick = () => { buildLegend(); closeSheet(); if (S.filters.days > days0 && api.isOnline()) refreshReports(); };
}

// ---------- 回報表單 ----------
// 回報只記錄：類別、地點（含門牌樓層）、發生時間與頻率。沒有文字欄位，也不帶任何身分資料。
const ROAD_RE = /^(.+?(?:路|街|大道)(?:[一二三四五六七八九十]段)?)(?:(\d+)巷)?(?:(\d+)弄)?$/;

function roadCandidates() {
  if (S._roads) return S._roads;
  S._roads = S.map.roads.filter((r) => r.n && ROAD_RE.test(r.n) && !["steps", "path", "cycleway"].includes(r.k));
  S._roadBases = [...new Set(S._roads.map((r) => r.n.match(ROAD_RE)[1]))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  return S._roads;
}

// 依位置推測地址：最近的路／巷／弄
function guessAddress(x, y) {
  let best = null, bd = Infinity;
  const near = new Map();
  for (const r of roadCandidates()) {
    const d = polylineDist(x, y, r.pts);
    const base = r.n.match(ROAD_RE)[1];
    if (!near.has(base) || near.get(base) > d) near.set(base, d);
    if (d < bd) { bd = d; best = r; }
  }
  const nearby = [...near.entries()].sort((a, b) => a[1] - b[1]).slice(0, 5).map((e) => e[0]);
  if (!best || bd > 80) return { road: "", lane: "", alley: "", nearby };
  const m = best.n.match(ROAD_RE);
  return { road: m[1], lane: m[2] || "", alley: m[3] || "", nearby };
}

export function formatAddr(a) {
  if (!a || !a.road) return "";
  const f = +a.floor;
  return `${a.road}${a.lane ? a.lane + "巷" : ""}${a.alley ? a.alley + "弄" : ""}${a.no ? a.no + "號" : ""}${a.sub ? "之" + a.sub : ""}` +
    (f ? (f < 0 ? ` 地下${-f}樓` : ` ${f}樓`) : "");
}

function placeText(x, y, a) {
  const v = villageAt(x, y);
  const tag = v ? `（${v}）` : "";
  const s = formatAddr(a);
  if (s) return s + (a.no ? "" : "附近") + tag;
  return nearRoad(x, y);
}

function nearRoad(x, y) {
  const g = guessAddress(x, y);
  const v = villageAt(x, y);
  if (!g.road) return v || (inTownBox(x, y) ? "汐止區" : "汐止區外");
  return formatAddr(g) + "附近" + (v ? `（${v}）` : "");
}

function localInput(d) {  // Date → datetime-local 字串
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

export function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${z(d.getHours())}:${z(d.getMinutes())}`;
}

const digits = (v, max = 4) => String(v || "").replace(/\D/g, "").replace(/^0+/, "").slice(0, max);

function openReportForm(draft) {
  if (!S.tut && api.webReportsLeft() <= 0) { toast(api.WEB_LIMIT_MSG); return; }
  if (!draft) {
    const g = guessAddress(S.player.x, S.player.y);
    draft = { cat: null, at: localInput(new Date()), freq: "once", x: S.player.x, y: S.player.y, picked: false,
      addr: { road: g.road, lane: g.lane, alley: g.alley, no: "", sub: "", floor: "" } };
  }
  S.draft = draft;
  const d = S.draft, a = d.addr;
  roadCandidates();
  const g = guessAddress(d.x, d.y);
  const opts = (list) => list.map((r) => `<option value="${esc(r)}" ${r === a.road ? "selected" : ""}>${esc(r)}</option>`).join("");
  const floors = ["", -2, -1, ...Array.from({ length: 30 }, (_, i) => i + 1)];
  openSheet(`
    <h2>回報</h2>
    ${GOOGLE_CLIENT_ID && api.isOnline() && !api.getLink() ? `<p class="muted" id="rGuest">未連結 Google 每天可回報 3 筆，並標「未驗證」。<button class="linkbtn" id="rLink">連結</button></p>` : ""}
    <button class="btn wide safe" id="rSafe">✓ 這裡平安，沒有問題</button>
    <h3>或選擇問題類別</h3>
    <div class="grid" id="rCats">${CATEGORIES.map((c) => `<button class="opt ${d.cat === c.id ? "sel" : ""}" data-c="${c.id}"><span class="dot" style="background:${c.color}"></span>${c.name}</button>`).join("")}</div>
    <div id="rLampBox" class="${d.cat === "light" ? "" : "hidden"}">
      <h3>路燈編號</h3>
      <input id="rLamp" maxlength="20" autocapitalize="characters" placeholder="燈桿上的編號牌（6 碼）" value="${esc(d.lamp || "")}">
    </div>
    <div id="rNoiseBox" class="${d.cat === "noise" ? "" : "hidden"}">${defineHtml(CATEGORIES.find((c) => c.id === "noise"), true)}</div>
    <div id="rPlateBox" class="${d.cat === "parking" ? "" : "hidden"}">
      <h3>車牌（選填）</h3>
      <input id="rPlate" maxlength="9" autocapitalize="characters" placeholder="例：ABC-1234" value="${esc(d.plate || "")}">
      <p class="muted">地圖上只顯示部分號碼，完整車牌只在陳情時提供。</p>
    </div>
    <h3>位置</h3>
    <div class="row"><button class="seg ${d.picked ? "" : "sel"}" id="rHere">我現在的位置</button><button class="seg ${d.picked ? "sel" : ""}" id="rPick">在地圖上選</button></div>
    <h3>地址（可修改）</h3>
    <select id="aRoad">
      <option value="">不確定路名</option>
      <optgroup label="附近">${opts(g.nearby)}</optgroup>
      <optgroup label="全部">${opts(S._roadBases.filter((r) => !g.nearby.includes(r)))}</optgroup>
    </select>
    <div class="addr">
      <label><input id="aLane" inputmode="numeric" value="${esc(a.lane)}">巷</label>
      <label><input id="aAlley" inputmode="numeric" value="${esc(a.alley)}">弄</label>
      <label><input id="aNo" inputmode="numeric" value="${esc(a.no)}">號</label>
      <label>之<input id="aSub" inputmode="numeric" value="${esc(a.sub)}"></label>
      <label><select id="aFloor">${floors.map((f) => `<option value="${f}" ${String(f) === String(a.floor) ? "selected" : ""}>${f === "" ? "樓層" : f < 0 ? "地下" + -f + "樓" : f + "樓"}</option>`).join("")}</select></label>
    </div>
    <p class="muted" id="rWhere">${esc(placeText(d.x, d.y, a))}</p>
    <h3>發生時間</h3>
    <div class="row"><input type="datetime-local" id="rAt" value="${esc(d.at)}" max="${localInput(new Date())}"><button class="seg" id="rNow">現在</button></div>
    <h3>頻率</h3>
    <div class="row" id="rFreq">${FREQ_OPTIONS.map((w) => `<button class="seg ${d.freq === w.id ? "sel" : ""}" data-f="${w.id}">${w.name}</button>`).join("")}</div>
    ${!S.tut && !api.isApp() ? `<p class="muted">網頁版今天還能回報 ${api.webReportsLeft()} 筆</p>` : ""}
    <div class="err" id="rErr"></div>
    <button class="btn wide" id="rSend" ${d.cat ? "" : "disabled"}>送出</button>`);
  const syncAddr = () => {
    a.road = $("aRoad").value;
    for (const [k, id] of [["lane", "aLane"], ["alley", "aAlley"], ["no", "aNo"], ["sub", "aSub"]]) {
      const v = digits($(id).value);
      if ($(id).value !== v) $(id).value = v;
      a[k] = v;
    }
    a.floor = $("aFloor").value;
    $("rWhere").textContent = placeText(d.x, d.y, a);
  };
  for (const id of ["aRoad", "aLane", "aAlley", "aNo", "aSub", "aFloor"]) $(id).oninput = $(id).onchange = syncAddr;
  if ($("rLink")) $("rLink").onclick = () => openProfile(false);
  $("rCats").onclick = (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    d.cat = b.dataset.c;
    [...$("rCats").children].forEach((x) => x.classList.toggle("sel", x === b));
    $("rLampBox").classList.toggle("hidden", d.cat !== "light");
    $("rPlateBox").classList.toggle("hidden", d.cat !== "parking");
    $("rNoiseBox").classList.toggle("hidden", d.cat !== "noise");
    $("rSend").disabled = false;
  };
  $("rPlate").oninput = () => {
    const v = cleanPlateInput($("rPlate").value);
    if ($("rPlate").value !== v) $("rPlate").value = v;
    d.plate = v;
  };
  $("rLamp").oninput = () => {
    const v = $("rLamp").value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if ($("rLamp").value !== v) $("rLamp").value = v;
    d.lamp = v;
  };
  $("rFreq").onclick = (e) => { const f = e.target.dataset.f; if (!f) return; d.freq = f; [...$("rFreq").children].forEach((x) => x.classList.toggle("sel", x === e.target)); };
  $("rAt").onchange = () => { d.at = $("rAt").value; };
  $("rNow").onclick = () => { d.at = localInput(new Date()); $("rAt").value = d.at; };
  $("rHere").onclick = () => {
    d.x = S.player.x; d.y = S.player.y; d.picked = false;
    const n = guessAddress(d.x, d.y);
    Object.assign(a, { road: n.road, lane: n.lane, alley: n.alley });
    openReportForm(d);
  };
  $("rPick").onclick = () => {
    $("sheet").classList.add("hidden"); $("sheetBack").classList.add("hidden");
    S.picking = true; $("pickHint").classList.remove("hidden");
  };
  $("rSafe").onclick = async () => {
    syncAddr();
    const ll = S.geo.toLatLon(d.x, d.y);
    S.draft = null;
    closeSheet();
    track("safe");
    toast(`平安回報（+${POINTS.safe}）`, "#16a34a");
    S.safeSpots.push({ x: d.x, y: d.y, n: 1, at: Date.now() });
    safeLampHint();
    api.reportSafe({ lat: +ll.lat.toFixed(5), lon: +ll.lon.toFixed(5), road: a.road, village: villageAt(d.x, d.y) })
      .catch((e) => toast("平安回報沒送出：" + e.message));
  };
  $("rSend").onclick = async () => {
    syncAddr();
    const at = new Date(d.at);
    if (isNaN(at)) { $("rErr").textContent = "請選擇發生時間"; return; }
    if (at.getTime() > Date.now() + 5 * 60000) { $("rErr").textContent = "發生時間不能在未來"; return; }
    if (at.getTime() < Date.now() - 365 * 86400000) { $("rErr").textContent = "只能回報一年內的事"; return; }
    const ll = S.geo.toLatLon(d.x, d.y);
    if (S.tut) {   // 新手教學：練習回報只放在這支手機的地圖上，不送出
      const now = new Date().toISOString();
      upsertReport({ cat: d.cat, at: at.toISOString(), freq: d.freq, lat: +ll.lat.toFixed(6), lon: +ll.lon.toFixed(6), road: a.road, lane: a.lane, alley: a.alley,
        no: a.no, sub: a.sub, floor: a.floor, village: villageAt(d.x, d.y), id: "practice", practice: true, created: now, lastAt: now,
        metoo: 0, watch: 0, called: 0, merged: 0, channels: [] });
      S.draft = null;
      closeSheet();
      toast("練習回報（不會送出）", CAT[d.cat].color);
      return;
    }
    if (d.cat === "light" && (d.lamp || "").length < 4) { $("rErr").textContent = "請填路燈編號（燈桿上的編號牌）"; return; }
    const body = { cat: d.cat, at: at.toISOString(), freq: d.freq, lat: +ll.lat.toFixed(6), lon: +ll.lon.toFixed(6),
      road: a.road, lane: a.lane, alley: a.alley, no: a.no, sub: a.sub, floor: a.floor, village: villageAt(d.x, d.y),
      lamp: d.cat === "light" ? d.lamp || "" : "", plate: d.cat === "parking" ? d.plate || "" : "" };
    if (body.plate && !PLATE_RE.test(body.plate)) { $("rErr").textContent = "車牌格式不正確（例：ABC-1234）"; return; }
    // 先關面板、先在地圖上放一個點，後台回覆後再換成正式資料
    const tmpId = "tmp" + Date.now();
    const now = new Date().toISOString();
    upsertReport({ ...body, id: tmpId, created: now, lastAt: now, metoo: 0, watch: 0, called: 0, merged: 0, channels: [], pending: true });
    const draft = d;
    S.draft = null;
    closeSheet();
    toast(api.isOnline() ? "回報送出中…" : `已回報：${CAT[d.cat].name}`, CAT[d.cat].color);
    try {
      const res = await api.addReport(body);
      removeReport(tmpId);
      upsertReport(res.report);
      track("report", { cat: draft.cat });
      if (res.merged) toast(`附近已有同類回報，已合併（共 ${people(res.report)} 人次）`, CAT[draft.cat].color);
      else if (api.isOnline()) toast(`已回報：${CAT[draft.cat].name}（+${POINTS.report}）`, CAT[draft.cat].color);
    } catch (e) {
      removeReport(tmpId);
      toast("回報沒送出：" + e.message);
      openReportForm(draft);
      $("rErr").textContent = e.message;
    }
  };
}

// ---------- 回報詳情 + 解決方法 ----------
function ago(iso) {
  const m = (Date.now() - new Date(iso).getTime()) / 60000;
  if (m < 1) return "剛剛";
  if (m < 60) return `${Math.floor(m)} 分鐘前`;
  if (m < 1440) return `${Math.floor(m / 60)} 小時前`;
  return `${Math.floor(m / 1440)} 天前`;
}

function telRow(label, tel) {
  if (!tel) return "";
  return `<a class="tel" href="tel:${esc(tel)}">${esc(label)}<b>${formatTel(tel)}</b></a>`;
}

// 車牌：輸入時只留英數與 -；格式同 Code.gs
const PLATE_RE = /^(?=.*\d)[A-Z0-9]{2,4}-?[A-Z0-9]{2,4}$/;
const cleanPlateInput = (s) => String(s).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 9);

// 違停：同一地點的車牌紀錄（遮蔽後），可往下捲；可以再記一台
function platesHtml(r) {
  if (r.cat !== "parking") return "";
  const list = r.plates || [];
  const rows = list.map((x) => `<li><span>${esc(fmtTime(x.t))}</span><b>${esc(x.p)}</b></li>`).join("");
  const add = !r.pending && !String(r.id).startsWith("tmp")
    ? `<div class="row plate-add"><input id="pPlate" maxlength="9" autocapitalize="characters" placeholder="車牌 ABC-1234">
       <input type="datetime-local" id="pAt" value="${esc(localInput(new Date()))}" max="${esc(localInput(new Date()))}">
       <button class="btn alt" id="pAdd">記一台</button></div>` : "";
  return `<div class="box"><b>車牌紀錄${list.length ? `（${list.length}）` : ""}</b>
    ${list.length ? `<ul class="plates">${rows}</ul>` : `<p class="muted">還沒有車牌紀錄</p>`}
    ${add}<p class="muted">只顯示部分號碼，完整車牌只在陳情時提供。</p></div>`;
}

// 這一類可以怎麼通報：電話、線上
function waysText(c) {
  const tel = c.actions.some((a) => a.tel || a.local), web = c.actions.some((a) => a.url);
  return tel && web ? "可打電話，也可線上陳情" : web ? "可線上陳情" : "只能打電話通報";
}

// 回報前先看：例如什麼算噪音
function defineHtml(c, open) {
  if (!c || !c.define) return "";
  return `<details class="more define" ${open ? "open" : ""}><summary>什麼算${esc(c.name)}？</summary>
    <ul class="steps">${c.define.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details>`;
}

function smokerHtml(c) {
  if (!c.smoker) return "";
  return `<details class="more"><summary>如果你是吸菸的人，你是優秀的吸菸人嗎？</summary>
    <ul class="steps">${c.smoker.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    ${(c.smokerActions || []).map((a) => telRow(a.label, a.tel)).join("")}</details>`;
}

const EV_NAME = { photo: "照片", audio: "錄音", video: "影片" };
const evKind = (type) => /^image\//.test(type) ? "photo" : /^audio\//.test(type) ? "audio" : /^video\//.test(type) ? "video" : "";

// 證據：教怎麼留證據、審核通過的照片錄音影片、上傳按鈕
function evidenceHtml(c, r) {
  const list = r.ev || [];
  const guide = c.evidence ? `<details class="more"><summary>怎麼留證據</summary>
    <ul class="steps">${EVIDENCE_GUIDE.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details>` : "";
  const priv = +r.evp ? `<p class="muted">另有 ${+r.evp} 件陳情用證據（含人臉或車牌，不公開）</p>` : "";
  const shown = list.length ? `<div class="evlist">${list.map((e) => e.t === "photo"
    ? `<a href="https://drive.google.com/file/d/${encodeURIComponent(e.f)}/view" target="_blank" rel="noopener"><img src="https://drive.google.com/thumbnail?id=${encodeURIComponent(e.f)}&sz=w400" alt="照片" loading="lazy"></a>`
    : `<a class="evfile" href="https://drive.google.com/file/d/${encodeURIComponent(e.f)}/view" target="_blank" rel="noopener">${e.t === "audio" ? "▶ 錄音" : "▶ 影片"}</a>`).join("")}</div>` : "";
  const up = api.isOnline() && !r.pending && !r.practice && !String(r.id).startsWith("tmp")
    ? `<button class="btn alt wide" id="dEvAdd">上傳照片／錄音／影片</button>
       <label class="check"><input type="checkbox" id="dEvFace">含人臉或車牌（只在陳情時提供，不公開）</label>
       <input type="file" id="dEvFile" class="hidden" accept="image/*,audio/*,video/*">
       <p class="muted">審核通過後才會公開。照片 ${EVIDENCE_MB.photo} MB、錄音 ${EVIDENCE_MB.audio} MB、影片 ${EVIDENCE_MB.video} MB 以內。</p>` : "";
  if (!guide && !shown && !priv && !up) return "";
  const n = list.length + (+r.evp || 0);
  return `<h3>證據${n ? `（${n}）` : ""}</h3>${guide}${shown}${priv}${up}`;
}

// 陳情資料：要先讓機關知道（陳情或報案拿到案件編號），我們才主動打電話給受理機關提供資料（寫進試算表，不寄信）
const PETITION_ROLES = ["回報的居民", "里長", "里幹事", "機關承辦人"];
// 具名陳情（選填）：放在處理方式上面，收起來
function cosignHtml(r, c) {
  if (String(r.id).startsWith("tmp") || r.practice) return "";
  const info = api.cosignInfo(), me = info.me || {}, done = Boolean(info.ids[r.id]);
  return `<details class="more cosign" id="dCosign"><summary>願意一起具名陳情嗎？（選填）${done ? "　✓ 已具名" : ""}</summary>
    <p class="cs-note">本資料僅供本次「${esc(c.name)}」事件向相關單位陳情統計使用，絕不作其他用途或公開個資。</p>
    <p class="muted">具名的人越多，越能讓機關知道這是真實、影響很多人的問題。</p>
    <label>姓名<input id="csName" maxlength="20" autocomplete="name" placeholder="真實姓名（不公開）" value="${esc(me.name || "")}"></label>
    <label>居住路段或範圍<input id="csArea" maxlength="40" placeholder="例：樟樹一路119巷、○○社區（不用完整門牌）" value="${esc(me.area || "")}"></label>
    <label>電話或 Email<input id="csContact" maxlength="60" placeholder="只用來確認身分" value="${esc(me.contact || "")}"></label>
    <p class="err" id="csErr"></p>
    <button class="btn wide" id="csOk">${done ? "更新我的資料" : "我願意具名"}</button>
    <p class="muted">想刪除自己的資料，用「悄悄話」告訴我們。</p>
  </details>`;
}
function petitionHtml(r) {
  if (String(r.id).startsWith("tmp") || r.practice || isOutside(r)) return "";   // 汐止區外暫不提供
  return `<details class="more"><summary>提供陳情資料給機關</summary>
    <p>完整紀錄（時間、頻率、人次、通報紀錄）與證據原檔，<b>只提供給受理這件事的機關</b>。要先讓機關知道，我們才會主動聯絡機關。</p>
    <ol class="steps">
      <li>先向機關陳情、檢舉或報案：打 1999、寫市長信箱、到派出所，或請里長向機關反映。</li>
      <li>留下書面證明：派出所報案拿「受(處)理案件證明單」（以前叫三聯單）；1999、市長信箱記下回覆的案件編號；里長或機關發文記下公文文號。</li>
      <li>在下面填受理機關和案件編號，可附證明照片。</li>
      <li>我們打電話給受理機關確認有這件案子，確認後直接在電話裡提供給承辦人。</li>
    </ol>
    <p class="muted">沒有案件編號，或是機關以外（媒體、律師、公司、個人）的申請，一律不提供。</p>
    <p class="beta">目前是 Beta 測試版，流程跟提供資料的方式還在調整中，有些資料可能無法及時提供，無法滿足陳情實際情況。遇到困難或有建議，歡迎告訴我們。
      <button class="linkbtn" id="ptFeedback">用悄悄話告訴我們</button></p>
    <div class="petition">
      <select id="ptRole">${PETITION_ROLES.map((x) => `<option>${x}</option>`).join("")}</select>
      <input id="ptOrg" maxlength="30" placeholder="受理機關（例：汐止分局社后派出所、新北市環保局）">
      <input id="ptCase" maxlength="40" placeholder="案件編號、證明單編號或公文文號">
      <input id="ptName" maxlength="20" placeholder="你的姓名">
      <input id="ptTel" maxlength="20" inputmode="tel" placeholder="聯絡電話">
      <input id="ptUse" maxlength="100" placeholder="想陳情、檢舉或澄清什麼">
      <label class="btn alt file">附證明照片（選填）<input type="file" id="ptFile" accept="image/*"></label>
      <img id="ptPrev" class="hidden" alt="">
      <p class="muted">姓名、電話只用來向機關確認和聯絡你，不公開，處理完成一年內刪除。</p>
      <button class="btn alt wide" id="ptSend">送出申請</button>
    </div>
    <p class="muted">回報編號 ${esc(r.id)}</p></details>`;
}

const readDataUrl = (f) => new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => bad(new Error("讀取檔案失敗")); fr.readAsDataURL(f); });

async function uploadEvidence(r, f) {
  const kind = evKind(f.type);
  if (!kind) return toast("只接受照片、錄音或影片");
  if (kind !== "photo" && f.size > EVIDENCE_MB[kind] * 1024 * 1024) return toast(`${EV_NAME[kind]}最大 ${EVIDENCE_MB[kind]} MB`);
  $("dEvAdd").disabled = true; $("dEvAdd").textContent = "上傳中…";
  try {
    let data = kind === "photo" ? await shrinkPhoto(f) : await readDataUrl(f);
    // 有些手機的錄音檔沒有標準格式名稱，依副檔名補上
    if (kind === "audio" && /^data:audio\/(x-)?m4a/.test(data)) data = data.replace(/^data:audio\/(x-)?m4a/, "data:audio/mp4");
    const face = Boolean($("dEvFace")?.checked);
    const res = await api.uploadEvidence(r.id, data, face);
    const st = res && res.status;
    if (st === "通過") { toast(`✅ ${EV_NAME[kind]}已通過，放在地圖上`, "#16a34a"); refreshReports(); }
    else if (st === "僅陳情") toast(`${EV_NAME[kind]}已收到，有人臉或車牌，只在陳情時提供`);
    else if (st === "退回") toast(`${EV_NAME[kind]}沒有通過${res.reason ? "：" + res.reason : ""}`);
    else toast(face ? `${EV_NAME[kind]}已送出，只在陳情時提供` : `${EV_NAME[kind]}已送出，審核通過後會顯示`);
  } catch (e) { toast("上傳失敗：" + e.message); }
  if ($("dEvAdd")) { $("dEvAdd").disabled = false; $("dEvAdd").textContent = "上傳照片／錄音／影片"; }
}

const stepsHtml = (c) => (c.steps ? `<ol class="steps">${c.steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>` : `<p>${esc(c.tips)}</p>`)
  + (["parking", "gang", "noise", "clutter"].includes(c.id) ? `<button class="linkbtn" data-callguide>該打 110 還是派出所？</button>` : "");

// 處理方式：里長、派出所依回報位置帶入
function contactRows(c, r) {
  if (isOutside(r)) return outsideRows();
  const v = reportVillage(r);
  return c.actions.map((a) => {
    if (a.local === "chief") {
      const ch = S.vil?.chiefs[v];
      if (!ch) return "";
      return telRow(`${v}長 ${ch.name}`, ch.tel || ch.mobile) + (ch.tel && ch.mobile ? telRow(`${v}長 手機`, ch.mobile) : "");
    }
    if (a.local === "police") {
      const p = policeFor(v, r.x, r.y);
      return p ? telRow(p.station.n, p.station.tel) : "";
    }
    const item = a.local ? LOCAL_CONTACTS[a.local] : a;
    if (item?.url) return `<a class="tel" href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.label)}<b>開啟網站</b></a>`;
    return item ? telRow(item.label, item.tel) : "";
  }).join("");
}

export function formatTel(t) {
  t = String(t || "");
  const [num, ext] = t.split(",");
  let s = num;
  if (/^0800\d{6}$/.test(num)) s = num.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1-$2-$3");
  else if (/^02\d{8}$/.test(num)) s = num.replace(/^(\d{2})(\d{4})(\d{4})$/, "$1-$2-$3");
  else if (/^09\d{8}$/.test(num)) s = num.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1-$2-$3");
  return ext ? `${s}#${ext}` : s;
}

function nearbySame(r) {
  return S.reports.filter((o) => o.cat === r.cat && Math.hypot(o.x - r.x, o.y - r.y) < 50
    && Date.now() - lastOf(o) < 30 * 86400000);
}

function complaintText(r) {
  const c = CAT[r.cat];
  const list = nearbySame(r);
  const n = list.reduce((s, o) => s + people(o), 0);
  const hours = {};
  for (const o of list) { const h = new Date(o.at || o.created).getHours(); if (!isNaN(h)) hours[h] = (hours[h] || 0) + 1; }
  const top = Object.entries(hours).sort((a, b) => b[1] - a[1])[0];
  const freqN = (id) => list.filter((o) => o.freq === id).length;
  const freqText = [["daily", "幾乎每天"], ["weekly", "每週數次"]].map(([id, name]) => freqN(id) ? `${freqN(id)} 筆表示${name}` : "").filter(Boolean).join("、");
  return `新北市汐止區${reportVillage(r)} ${formatAddr(r) || nearRoad(r.x, r.y)}（約 ${(+r.lat).toFixed(5)}, ${(+r.lon).toFixed(5)}）` +
    (r.lamp ? `路燈編號 ${r.lamp}，` : "") +
    ((r.ev || []).length + (+r.evp || 0) ? `（另有照片或錄音 ${(r.ev || []).length + (+r.evp || 0)} 件可提供）` : "") +
    `近 30 天社區居民回報「${c.name}」共 ${n} 人次` +
    (r.at ? `，最近一次發生於 ${fmtTime(r.at)}` : "") +
    (top && list.length > 1 ? `，多在 ${top[0]} 時前後發生` : "") +
    (freqText ? `，其中 ${freqText}` : "") +
    (isAlarm(r) ? `。此處 ${fmtTime(r.resolvedAt)} 曾標記改善，之後仍有人回報` : "") + "。請協助查處，謝謝。";
}

const channelText = (r) => {
  const n = {};
  for (const ch of r.channels || []) n[ch] = (n[ch] || 0) + 1;
  return Object.entries(n).map(([k, v]) => `${k === "里長" ? (reportVillage(r) || "") + "長" : k}${v > 1 ? " ×" + v : ""}`).join("、");
};

function statusTag(r) {
  if (r.practice) return '<span class="tag">練習</span>';
  const u = (isUnverified(r) ? '<span class="tag unv">未驗證</span>' : "") +
    (isReview(r) ? '<span class="tag unv" title="同一人短時間在附近回報多件，等其他人確認">待確認</span>' : "") +
    (isStale(r) ? '<span class="tag done">很久沒人回應</span>' : "");
  if (isAlarm(r)) return '<span class="tag alarm">改善後又出現</span>' + u;
  if (isResolved(r)) return '<span class="tag done">已改善</span>' + u;
  if (+r.called > 0) return '<span class="tag">已通報</span>' + u;
  return u;
}

function resolveText(r) {
  if (!r.resolvedAt) return "";
  return `<div class="box"><b>改善紀錄</b>・${esc(fmtTime(r.resolvedAt))}<br>${esc(r.method)}${r.person ? `・負責人：${esc(r.personRole)} ${esc(r.person)}` : ""}${r.hasProof ? "・附照片（管理者收存）" : ""}</div>`;
}

const pendingVotes = new Set();
function isMineOwn(r) { return api.myReports().some((m) => m.id === r.id && m.kind === "own"); }

function openDetail(r) {
  S.detailId = r.id;
  const c = CAT[r.cat];
  const freq = FREQ_OPTIONS.find((w) => w.id === r.freq)?.name || "";
  const v = reportVillage(r);
  const mine = api.myEntry(r.id);
  const voted = (k) => api.hasVoted(r.id, k) || pendingVotes.has(r.id + k);
  const vbtn = (k, label, n) => `<button data-v="${k}" class="${voted(k) ? "done" : ""}"><span>${n}</span>${label}</button>`;
  const resolveBtn = `<button data-v="resolved" class="res${isResolved(r) || voted("resolved") ? " done" : ""}"><span>${+r.resolvedN || 0}</span>已改善</button>`;
  openSheet(`
    <h2><span class="dot" style="background:${isResolved(r) ? RES_COLOR : c.color}"></span>${c.name}${statusTag(r)}</h2>
    <p>${esc(placeText(r.x, r.y, r))}</p>
    ${r.lamp ? `<p>路燈編號 <b>${esc(r.lamp)}</b></p>` : ""}
    <p class="muted">${[esc(v), r.at ? "最近發生 " + fmtTime(r.at) : "", freq, people(r) + " 人次", ago(r.lastAt || r.created) + "回報"].filter(Boolean).join("・")}</p>
    <div class="stats" id="dVotes">${vbtn("metoo", "我也遇到", +r.metoo || 0)}${vbtn("watch", "我已關注", +r.watch || 0)}${vbtn("called", "我已通報", +r.called || 0)}${resolveBtn}</div>
    ${platesHtml(r)}
    ${+r.called > 0 ? `<div class="box" id="dCalls"><b>通報紀錄</b>・${esc(channelText(r))}</div>` : ""}
    ${resolveText(r)}
    ${cosignHtml(r, c)}
    <h3>處理方式</h3>
    ${isOutside(r) ? "" : `<p class="muted">${waysText(c)}</p>${stepsHtml(c)}`}
    ${contactRows(c, r)}
    ${defineHtml(c)}
    ${smokerHtml(c)}
    ${evidenceHtml(c, r)}
    <div class="row" style="margin-top:10px">
      <button class="btn alt" id="dCopy">複製陳情內容</button>
      <button class="btn alt" id="dGo">在地圖上帶我去</button>
      <button class="btn alt" id="dWhisper">悄悄話</button>
    </div>
    ${petitionHtml(r)}
    ${mine ? `<button class="btn wide danger" id="dCancel">${mine.kind === "own" ? "取消我的回報" : "撤回我的回報"}</button>
      <p class="muted">回報後 ${CANCEL_HOURS} 小時內可以取消</p>` : ""}
    <p class="muted" style="margin-top:8px">附近 50 公尺內 30 天有 ${nearbySame(r).length} 件同類回報</p>`);
  $("dVotes").onclick = async (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    const k = b.dataset.v;
    if (k === "called") return voted(k) ? openCallLog(r) : openCall(r);
    if (k === "resolved") return isResolved(r) ? toast("已經標記改善") : openResolve(r);
    if (voted(k)) return;
    if (isMineOwn(r)) return toast("這是你自己的回報");
    // 畫面先更新，後台在背景送出；失敗再還原
    const before = { [k]: r[k], lastAt: r.lastAt };
    r[k] = (+r[k] || 0) + 1;
    if (k === "metoo") r.lastAt = new Date().toISOString();
    upsertReport(r);
    track("confirm", { cat: r.cat, watch: k === "watch" });
    toast(k === "watch" ? `已關注（+${POINTS.confirm}）` : `我也遇到（+${POINTS.confirm}）`, c.color);
    pendingVotes.add(r.id + k);
    openDetail(r);
    try {
      const upd = await api.vote(r.id, k);
      if (upd) Object.assign(r, upsertReport(upd));
    } catch (err) {
      Object.assign(r, before); upsertReport(r);
      toast("沒送出：" + err.message);
    } finally {
      pendingVotes.delete(r.id + k);
      if (!$("sheet").classList.contains("hidden") && $("dVotes")) openDetail(r);
    }
  };
  $("dCopy").onclick = async () => {
    const text = complaintText(r);
    try { await navigator.clipboard.writeText(text); toast("已複製，可貼到 1999 線上陳情"); }
    catch { prompt("複製以下內容", text); }
  };
  $("dWhisper").onclick = () => openWhisper(r);
  if ($("csOk")) $("csOk").onclick = async () => {
    $("csOk").disabled = true; $("csErr").textContent = "";
    try {
      const n = await api.cosign(r.id, { name: $("csName").value, area: $("csArea").value, contact: $("csContact").value });
      if (n) r.cosignN = n;
      toast("已具名，謝謝你", "#16a34a");
      openDetail(r);
    } catch (e) { $("csErr").textContent = e.message; $("csOk").disabled = false; }
  };
  if ($("pAdd")) {
    $("pPlate").oninput = () => { const v = cleanPlateInput($("pPlate").value); if ($("pPlate").value !== v) $("pPlate").value = v; };
    $("pAdd").onclick = async () => {
      const plate = $("pPlate").value, at = new Date($("pAt").value);
      if (!PLATE_RE.test(plate)) return toast("車牌格式不正確（例：ABC-1234）");
      if (isNaN(at) || at.getTime() > Date.now() + 5 * 60000) return toast("請選擇時間");
      $("pAdd").disabled = true; $("pAdd").textContent = "送出中…";
      try {
        const upd = await api.addPlate(r.id, plate, at.toISOString());
        if (upd) Object.assign(r, upsertReport(upd));
        toast(`已記錄車牌 ${api.maskPlate(plate)}`, c.color);
        openDetail(r);
      } catch (e) { toast("沒送出：" + e.message); $("pAdd").disabled = false; $("pAdd").textContent = "記一台"; }
    };
  }
  if ($("ptFeedback")) $("ptFeedback").onclick = () => openWhisper(r, "問題回報");
  let ptPhoto = "";
  if ($("ptFile")) $("ptFile").onchange = async () => {
    const f = $("ptFile").files[0]; if (!f) return;
    try { ptPhoto = await shrinkPhoto(f); $("ptPrev").src = ptPhoto; $("ptPrev").classList.remove("hidden"); }
    catch { toast("照片讀取失敗"); }
  };
  if ($("ptSend")) $("ptSend").onclick = async () => {
    const v = (k) => $(k).value.trim();
    const info = { role: v("ptRole"), org: v("ptOrg"), caseNo: v("ptCase"), name: v("ptName"), tel: v("ptTel"), use: v("ptUse"), photo: ptPhoto };
    if (!info.org || !info.name) return toast("請填受理機關與姓名");
    if (info.caseNo.length < 4) return toast("請先向機關陳情或報案，再填案件編號");
    if (!/^[0-9()#+\- ]{6,20}$/.test(info.tel)) return toast("請填聯絡電話");
    $("ptSend").disabled = true; $("ptSend").textContent = "送出中…";
    try {
      await api.requestPetition(r.id, info);
      toast("已送出。我們確認機關有這件案子後，會打電話提供給機關", c.color);
      $("ptSend").textContent = "已送出";
    } catch (e) { toast("沒送出：" + e.message); $("ptSend").disabled = false; $("ptSend").textContent = "送出申請"; }
  };
  if ($("dEvFile")) {
    $("dEvAdd").onclick = () => $("dEvFile").click();
    $("dEvFile").onchange = () => { const f = $("dEvFile").files[0]; if (f) uploadEvidence(r, f); };
  }
  $("dGo").onclick = () => startRoute(r.x, r.y, `${CAT[r.cat]?.name || "回報"}地點`);
  if ($("dCalls")) $("dCalls").onclick = () => openCallLog(r);
  let armed = false;
  if (mine) $("dCancel").onclick = async () => {
    // 按兩次才取消（有些 App 內建瀏覽器會擋 confirm 視窗）
    if (!armed) {
      armed = true; $("dCancel").textContent = "再按一次確定";
      setTimeout(() => { armed = false; if ($("dCancel")) $("dCancel").textContent = mine.kind === "own" ? "取消我的回報" : "撤回我的回報"; }, 4000);
      return;
    }
    $("dCancel").disabled = true; $("dCancel").textContent = "處理中…";
    try {
      const res = await api.cancel(r.id);
      toast(res.removed ? "已取消回報" : "已撤回你的回報");
      closeSheet();
      if (res.removed) removeReport(r.id); else upsertReport(res.report);
    } catch (err) { toast(err.message); $("dCancel").disabled = false; $("dCancel").textContent = "取消我的回報"; }
  };
}

// 我已通報：選通報管道
function openCall(r) {
  const c = CAT[r.cat], v = reportVillage(r);
  const label = (ch) => (ch === "里長" ? `${v || ""}長` : { 路燈專線: "0800 路燈專線", 路燈QR碼: "掃燈桿 QR code", 路燈系統: "路燈管理系統" }[ch] || ch);
  openSheet(`
    <h2><span class="dot" style="background:${c.color}"></span>我已通報</h2>
    <p class="muted">${esc(placeText(r.x, r.y, r))}</p>
    <h3>透過哪個管道？</h3>
    <div class="row" id="cCh">${(isOutside(r) ? OUTSIDE_CHANNELS : r.cat === "light" ? LIGHT_CHANNELS : CALL_CHANNELS).map((ch) => `<button class="seg" data-ch="${esc(ch)}">${esc(label(ch))}</button>`).join("")}</div>
    <h3>案件編號（選填）</h3>
    <input id="cCase" maxlength="40" placeholder="${r.cat === "light" ? "報修單號" : "1999、市長信箱的案件編號或報案證明單編號"}">
    <p class="muted">不會公開。之後機關來查這件事時，用來對上是哪一件。</p>
    <h3>還沒通報的話</h3>
    ${isOutside(r) ? "" : stepsHtml(c)}
    ${contactRows(c, r)}
    <div class="err" id="cErr"></div>
    <button class="btn wide" id="cOk" disabled>送出</button>
    <button class="btn wide alt" id="cBack">返回</button>`);
  let sel = "";
  $("cCh").onclick = (e) => {
    const b = e.target.closest("[data-ch]"); if (!b) return;
    sel = b.dataset.ch;
    [...$("cCh").children].forEach((x) => x.classList.toggle("sel", x === b));
    $("cOk").disabled = false;
  };
  $("cBack").onclick = () => openDetail(r);
  $("cOk").onclick = async () => {
    const caseNo = $("cCase").value.trim().slice(0, 40);
    const before = { called: r.called, channels: r.channels };
    r.called = (+r.called || 0) + 1; r.channels = [...(r.channels || []), sel];
    upsertReport(r);
    track("call");
    toast(`已記錄通報：${label(sel)}${caseNo ? "（含案件編號）" : ""}（+${POINTS.call}）`, c.color);
    pendingVotes.add(r.id + "called");
    openDetail(r);
    try {
      const upd = await api.vote(r.id, "called", sel, caseNo);
      if (upd) Object.assign(r, upsertReport(upd));
    } catch (err) {
      Object.assign(r, before); upsertReport(r);
      toast("通報紀錄沒送出：" + err.message);
    } finally { pendingVotes.delete(r.id + "called"); }
  };
}

// 點右上角氣泡：通報管道與聯絡方式
function openCallLog(r) {
  const c = CAT[r.cat];
  openSheet(`
    <h2><span class="dot" style="background:${c.color}"></span>${c.name}・通報紀錄${statusTag(r)}</h2>
    <p class="muted">${esc(placeText(r.x, r.y, r))}</p>
    <div class="box"><b>已通報 ${+r.called || 0} 次</b><br>${esc(channelText(r)) || "—"}</div>
    ${resolveText(r)}
    <h3>通報方式</h3>
    ${contactRows(c, r)}
    <button class="btn wide" id="lDetail">查看回報</button>`);
  $("lDetail").onclick = () => openDetail(r);
}

// 照片縮成最長邊 1280 的 JPEG
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, 1280 / Math.max(img.width, img.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.75);
  } finally { URL.revokeObjectURL(url); }
}

// 已改善：照片證明／正式文件附照片；口頭宣導填負責人
function openResolve(r) {
  const c = CAT[r.cat];
  openSheet(`
    <h2><span class="dot" style="background:${c.color}"></span>標記已改善</h2>
    <p class="muted">${esc(placeText(r.x, r.y, r))}</p>
    <p class="muted">${RESOLVE_N} 個人標記才算解決，目前 ${+r.resolvedN || 0} 人。</p>
    <h3>改善方式</h3>
    <div class="row" id="vM">${RESOLVE_METHODS.map((m) => `<button class="seg" data-m="${m.id}">${m.name}</button>`).join("")}</div>
    <div id="vPhoto" class="hidden">
      <h3>照片（改善後現場或公文）</h3>
      <label class="btn alt file">選擇或拍攝照片<input type="file" id="vFile" accept="image/*" capture="environment"></label>
      <img id="vPrev" class="hidden" alt="">
    </div>
    <div id="vPerson" class="hidden">
      <h3>負責人</h3>
      <div class="row"><select id="vRole">${PERSON_ROLES.map((p) => `<option>${p}</option>`).join("")}</select>
      <input type="text" id="vName" maxlength="20" placeholder="姓名或稱呼" style="flex:1;width:auto"></div>
    </div>
    <div class="err" id="vErr"></div>
    <button class="btn wide" id="vOk" disabled>送出</button>
    <button class="btn wide alt" id="vBack">返回</button>`);
  let method = "", photo = "";
  const check = () => {
    const m = RESOLVE_METHODS.find((x) => x.id === method);
    $("vOk").disabled = !m || (m.photo && !photo) || (m.person && !$("vName").value.trim());
  };
  $("vM").onclick = (e) => {
    const b = e.target.closest("[data-m]"); if (!b) return;
    method = b.dataset.m;
    [...$("vM").children].forEach((x) => x.classList.toggle("sel", x === b));
    const m = RESOLVE_METHODS.find((x) => x.id === method);
    $("vPhoto").classList.toggle("hidden", !m.photo);
    $("vPerson").classList.toggle("hidden", !m.person);
    check();
  };
  $("vName").oninput = check;
  $("vFile").onchange = async () => {
    const f = $("vFile").files[0]; if (!f) return;
    try { photo = await shrinkPhoto(f); $("vPrev").src = photo; $("vPrev").classList.remove("hidden"); }
    catch { $("vErr").textContent = "照片讀取失敗"; }
    check();
  };
  $("vBack").onclick = () => openDetail(r);
  $("vOk").onclick = async () => {
    const m = RESOLVE_METHODS.find((x) => x.id === method);
    $("vOk").disabled = true; $("vOk").textContent = "送出中…";
    try {
      const upd = await api.resolve(r.id, { method, photo: m.photo ? photo : "",
        person: m.person ? $("vName").value.trim() : "", personRole: m.person ? $("vRole").value : "" });
      if (upd) Object.assign(r, upsertReport(upd));
      track("resolve");
      closeSheet();
      celebrate(isResolved(r), +r.resolvedN || 0);
      reopenTimer = setTimeout(() => { if ($("sheet").classList.contains("hidden") && !S.tut) openDetail(r); }, 1600);
    } catch (err) { $("vErr").textContent = err.message; $("vOk").disabled = false; $("vOk").textContent = "送出"; }
  };
}

// 標記已改善的慶祝畫面（滿 RESOLVE_N 人 = 解決，更大的慶祝）
function celebrate(done, n) {
  const el = document.createElement("div");
  el.className = "wee" + (done ? " big" : "");
  const bits = Array.from({ length: done ? 36 : 18 }, (_, i) => {
    const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * (done ? 160 : 100);
    const col = ["#f59e0b", "#16a34a", "#2563eb", "#db2777", "#facc15"][i % 5];
    return `<i style="--dx:${Math.round(Math.cos(a) * d)}px;--dy:${Math.round(Math.sin(a) * d)}px;background:${col};animation-delay:${Math.round(Math.random() * 120)}ms"></i>`;
  }).join("");
  el.innerHTML = `<div class="wee-box"><b>Wee～</b><span>${done ? "大家都說改善了，這件解決了！" : `已改善 ${n}/${RESOLVE_N}`}</span><small>+${POINTS.resolve} 經驗</small></div>${bits}`;
  document.body.appendChild(el);
  el.onclick = () => el.remove();
  setTimeout(() => el.remove(), 1600);
}

// ---------- 新手教學：一步一步帶著做一次練習回報（不送出，結束就刪掉）----------
// tap：要點亮起來的地方才會往下；next：按提示框的按鈕往下；done：條件成立就往下
const TUT_REPORT = [
  { text: "我們一起做一次回報練習。<br>這次是練習，不會送出，結束後就會刪掉。", next: "開始" },
  { target: () => $("btnReport"), text: "看到問題時，按「＋ 回報」。", tap: true },
  { target: () => $("rCats")?.querySelector('[data-c="smoke"]'), text: "先選問題類別，這次選「二手菸」。", done: () => S.draft?.cat === "smoke" },
  { target: () => $("rHere")?.parentElement, text: "位置：預設是你現在的位置，也可以按「在地圖上選」。", next: "下一步" },
  { target: () => $("rAt")?.parentElement, text: "發生時間：預設是現在，可以改成你遇到的時間。", next: "下一步" },
  { target: () => $("rFreq"), text: "頻率：多久發生一次？選一個。", tap: true },
  { target: () => $("rSend"), text: "最後按「送出」。", done: () => S.reports.some((o) => o.practice) },
  { id: "practiceDot", target: () => practiceRect(), text: "地圖上多了一個圓點，點它看看。", done: () => S.detailId === "practice" && !$("sheet").classList.contains("hidden"),
    enter: () => { const r = S.reports.find((o) => o.practice); if (r) { S.follow = false; zoomTo(r.x, r.y, Math.max(S.cam.scale, CLUSTER_SCALE * 1.5)); } } },
  { target: () => $("dVotes"), text: "其他人遇到同樣的事，可以按「我也遇到」或「我已關注」。<br>打過 1999 或找過里長，按「我已通報」。<br>處理好了按「已改善」，5 個人按了就算解決。", next: "下一步" },
  { text: "練習完成！練習回報已經刪掉了。<br>真的遇到問題時，就照這樣回報。", next: "下一步", enter: () => { removeReport("practice"); closeSheet(); } },
];
const tutEl = (id) => () => {
  const e = $(id);
  if (!e || e.classList.contains("hidden")) return null;
  const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
  return b.width > 0 && b.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" ? e : null;
};
function playerRect() {
  const s = S.r.toScreenV(S.r.view(S.cam), S.player.x, S.player.y), w = 26;
  return { left: s.x - w, top: s.y - w * 1.6, width: w * 2, height: w * 2.2, round: true };
}
// 新手教學分成幾段，選單裡可以挑一段看，也可以全部看一次
const TUT_TOPICS = [
  { id: "map", name: "地圖怎麼用", steps: [
    { target: playerRect, text: "這是汐止的地圖。<br>中間這個方塊小人<b>就是你</b>。", next: "下一步" },
    { target: tutEl("btnCenter"), text: "按「◎」打開定位，小人就會跟著你在汐止走。<br>手機問能不能用位置時，請按「允許」。<br>看別的地方以後，再按「◎」就會回到你身邊。", next: "下一步" },
    { id: "joy", target: tutEl("joystick"), text: "沒開定位時，用這個圓形移動鍵移動小人：<br>往哪邊推，小人就往哪邊走。<br>沒按的時候會藏起來，手指放回這裡就會出現。", next: "下一步" },
    { text: "<b>放大、縮小地圖</b><br>・兩根手指放在地圖上，<b>張開</b>是放大，<b>捏起來</b>是縮小。<br>・用電腦的話，轉滑鼠滾輪。<br>・一根手指按住地圖拖曳，可以看別的地方。", next: "下一步" },
    { target: tutEl("btnView"), text: "這個按鈕換看地圖的方式：<br>從上面看、跟著手機方向轉、立體街景。", next: "下一步" },
    { target: tutEl("btnDrop"), text: "按住這個小人，拖到地圖上任何地方放開，<br>就能直接跳過去看看。", next: "下一步" },
  ] },
  { id: "legend", name: "左上的回報種類", steps: [
    { target: tutEl("legend"), text: "左上這一排是<b>回報的種類</b>，<br>像二手菸、噪音、違規停車，每一種有自己的顏色。<br>上下滑可以看更多種類。", next: "下一步" },
    { text: "地圖上的<b>彩色圓點</b>就是大家的回報，顏色對照左上的種類。<br>・圓點越大，代表越多人遇到。<br>・變成灰色，代表已經改善了。<br>・點圓點可以看詳細、按「我也遇到」。", next: "下一步" },
    { target: () => $("legend")?.querySelector(".chip"), text: "點一下種類，可以<b>隱藏或顯示</b>這一種回報。<br>後面的數字是最近的件數。", next: "下一步" },
  ] },
  { id: "top", name: "右上的好康、任務、選單", steps: [
    { skip: () => !api.isApp(), target: tutEl("btnInbox"), text: "<b>通知</b>：悄悄話的回覆、照片審核通過、關注的事件改善、想參加的活動倒數，都在這裡。<br>有紅點就是有新通知。", next: "下一步" },
    { target: tutEl("btnPerks"), text: "<b>好康</b>：各里的活動、市集、校慶、優惠消息。<br>可以按愛心、按「我想參加」，也可以自己發布活動。<br>有小紅點就是有新消息。", next: "下一步" },
    { target: tutEl("btnMissions"), text: "<b>任務</b>：每天的小任務。<br>完成會拿經驗值、升等級，也能看你的居民和背包。", next: "下一步" },
    { target: tutEl("btnMenu"), text: "<b>選單</b>：常見問題（像是該打 110 還是派出所）、<br>里長電話、邀請好友、再看一次教學，都在這裡。", next: "下一步" },
  ] },
  { id: "report", name: "怎麼回報（練習一次）", steps: TUT_REPORT },
  { id: "sponsor", name: "支持我們", steps: [
    { text: "這個遊戲是 <b>Leafbyte 工作室</b>獨立開發的，<br>沒有公司或政府的經費。", next: "下一步" },
    { target: SPONSOR_URL ? () => $("btnMenu") : undefined,
      text: SPONSOR_URL ? "地圖、伺服器、內容審查，每個月都要花錢。<br>如果覺得好用，<b>非常需要你的贊助</b>，讓它可以一直開下去。<br>贊助在右上「選單」→「贊助」。"
        : "地圖、伺服器、內容審查，每個月都要花錢。<br>贊助管道正在準備中，開好後會放在「選單」裡，<br>到時候<b>非常需要你的支持</b>！", next: "下一步" },
  ] },
];
const TUT_KEY = "cw_tutorial_done";
function practiceRect() {
  const r = S.reports.find((o) => o.practice); if (!r) return null;
  const s = S.r.toScreenV(S.r.view(S.cam), r.x, r.y), rad = 22;
  return { left: s.x - rad, top: s.y - rad, width: rad * 2, height: rad * 2, round: true };
}
let reopenTimer = 0;
function startTutorial(ids) {
  clearTimeout(reopenTimer);
  endTutorial(false);
  const topics = TUT_TOPICS.filter((t) => !ids || ids.includes(t.id));
  const steps = [];
  if (!ids) steps.push({ text: "歡迎來巡守！<br>我們花幾分鐘，一步一步認識這個地圖。<br>隨時可以按左下的「略過教學」。", next: "開始" });
  topics.forEach((t) => t.steps.filter((st) => !st.skip?.()).forEach((st, k) => steps.push({ ...st, topic: k ? "" : t.name })));
  steps.push({ text: "教學結束！<br>想再看哪一段，到右上「選單」→「新手教學」。<br>有問題可以看「選單」→「常見問題」。", next: "完成" });
  removeReport("practice");
  S.filters.cats.add("smoke"); S.visDirty = true;
  if (S.view !== "north") setView("north");
  if (S.cam.scale < CLUSTER_SCALE * 1.5) setScale(1.4);
  S.follow = true;
  const el = document.createElement("div");
  el.id = "tut";
  el.innerHTML = `<div class="tut-hole"></div>${'<div class="tut-b"></div>'.repeat(4)}
    <div class="tut-tip"><p id="tutText"></p><div class="row"><small id="tutN" class="muted"></small><span class="tut-btns"><button class="tut-prev" id="tutPrev">上一步</button><button class="btn" id="tutNext"></button></span></div></div>
    <button class="tut-skip" id="tutSkip">略過教學</button>`;
  document.body.appendChild(el);
  S.tut = { i: -1, el, steps };
  $("tutSkip").onclick = () => endTutorial(true);
  $("tutNext").onclick = () => tutGo(S.tut.i + 1);
  $("tutPrev").onclick = () => tutBack();
  // 點到亮起來的地方：讓原本的按鈕先動作，再往下一步
  S.tut.onTap = (e) => {
    const st = S.tut?.steps[S.tut.i]; if (!st?.tap) return;
    const t = st.target(); if (t instanceof Element && t.contains(e.target)) setTimeout(() => S.tut && tutGo(S.tut.i + 1), 0);
  };
  document.addEventListener("click", S.tut.onTap, true);
  tutGo(0);
  const tick = () => { if (!S.tut) return; tutLayout(); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function tutGo(i) {
  if (!S.tut) return;
  if (i >= S.tut.steps.length) return endTutorial(true);
  S.tut.i = i;
  const st = S.tut.steps[i];
  $("joystick").classList.toggle("tutshow", st.id === "joy");
  st.enter?.();
  $("tutText").innerHTML = (st.topic ? `<b class="tut-topic">${esc(st.topic)}</b>` : "") + st.text;
  $("tutNext").textContent = st.next || "";
  $("tutNext").classList.toggle("hidden", !st.next);
  $("tutN").textContent = `${i + 1} / ${S.tut.steps.length}`;
  $("tutPrev").classList.toggle("hidden", !S.tut.steps.slice(0, i).some((x) => x.next));
  S.tut.scrolled = false;
  S.tut.at = performance.now(); S.tut.rescue = false;
}
// 上一步：回到前一個「按下一步」的步驟（要點、要完成的步驟跳過，免得一回去又自己往下）
function tutBack() {
  const steps = S.tut.steps;
  const ok = (st) => { if (!st.next) return false; if (!st.target) return true; const t = st.target(); return Boolean(t); };
  let j = S.tut.i - 1;
  while (j >= 0 && !ok(steps[j])) j--;   // 例如面板已經換掉、要指的東西不在了 → 再往前
  if (j < 0) return;
  const dot = steps.findIndex((x) => x.id === "practiceDot");
  if (dot >= 0 && j < dot) { removeReport("practice"); S.detailId = null; }
  const t = steps[j].target?.();
  if (!$("sheet").classList.contains("hidden") && !(t instanceof Element && $("sheet").contains(t))) { closeSheet(); S.draft = null; }
  tutGo(j);
}
function tutLayout() {
  const st = S.tut.steps[S.tut.i], el = S.tut.el;
  if (st.done && st.done()) return tutGo(S.tut.i + 1);
  let t = st.target ? st.target() : null;
  if (t instanceof Element) {
    if (!S.tut.scrolled) { t.scrollIntoView?.({ block: "center" }); S.tut.scrolled = true; }
    const b = t.getBoundingClientRect(); t = b.width ? { left: b.left, top: b.top, width: b.width, height: b.height } : null;
  }
  const waited = performance.now() - (S.tut.at || 0);
  if (!st.next && !S.tut.rescue && ((st.target && !t && waited > 1500) || waited > 20000)) {
    S.tut.rescue = true;
    $("tutNext").textContent = "下一步"; $("tutNext").classList.remove("hidden");
  }
  const W = innerWidth, H = innerHeight, pad = 6;
  const hole = t ? { x: t.left - pad, y: t.top - pad, w: t.width + pad * 2, h: t.height + pad * 2 } : { x: W / 2, y: H / 2, w: 0, h: 0 };
  const hs = el.querySelector(".tut-hole").style;
  Object.assign(hs, { left: hole.x + "px", top: hole.y + "px", width: hole.w + "px", height: hole.h + "px", borderRadius: t?.round ? "50%" : "10px" });
  // 四塊擋板圍住亮起來的地方；只有要點的步驟留洞給手指點
  const open = t && (st.tap || st.done);
  const bs = el.querySelectorAll(".tut-b");
  const rects = open
    ? [[0, 0, W, hole.y], [0, hole.y + hole.h, W, H], [0, hole.y, hole.x, hole.h], [hole.x + hole.w, hole.y, W, hole.h]]
    : [[0, 0, W, H], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  rects.forEach(([x, y, w, h], k) => Object.assign(bs[k].style, { left: x + "px", top: y + "px", width: Math.max(0, w) + "px", height: Math.max(0, h) + "px" }));
  // 提示框放在亮處的另一邊
  const tip = el.querySelector(".tut-tip");
  const below = !t || hole.y + hole.h / 2 < H / 2;
  tip.style.top = t ? (below ? Math.min(H - tip.offsetHeight - 70, hole.y + hole.h + 12) : Math.max(10, hole.y - tip.offsetHeight - 12)) + "px" : (H - tip.offsetHeight) / 2 + "px";
}
function openTutMenu() {
  openSheet(`
    <h2>新手教學</h2>
    <p class="muted">一步一步帶你看，隨時可以略過。</p>
    <button class="btn wide" id="tmAll">全部看一次</button>
    ${TUT_TOPICS.map((t, k) => `<button class="menu-item big" data-tm="${t.id}">${k + 1}. ${esc(t.name)}</button>`).join("")}
    <button class="btn wide alt" id="tmClose">關閉</button>`, true);
  $("tmAll").onclick = () => { closeSheet(); startTutorial(); };
  document.querySelectorAll("[data-tm]").forEach((b) => (b.onclick = () => { closeSheet(); startTutorial([b.dataset.tm]); }));
  $("tmClose").onclick = closeSheet;
}
function endTutorial(finished) {
  if (!S.tut) return;
  document.removeEventListener("click", S.tut.onTap, true);
  $("joystick").classList.remove("tutshow");
  S.tut.el.remove();
  S.tut = null;
  removeReport("practice");
  if (S.draft) S.draft = null;
  if (finished) { localStorage.setItem(TUT_KEY, "1"); closeSheet(); }
}

// ---------- 好康：各里活動、市集、校慶（data/perks.json） ----------
const PERK_KINDS = ["活動", "市集", "校慶", "優惠"];
const PERK_SEEN = "cw_perks_seen_v1";
const PERK_REPORT_N = 5;   // 要和 backend/Code.gs 一樣
const perkWho = (p) => { const w = [].concat(p.who || "全部"); return w.length ? w : ["全部"]; };
const perkFor = (p, vil) => !vil || perkWho(p).some((w) => w === "全部" || w === vil);
const perkSeen = () => { try { return JSON.parse(localStorage.getItem(PERK_SEEN)) || []; } catch { return []; } };
async function loadPerks() {
  const t = today();
  let fixed = [], user = [];
  try { const r = await fetch("data/perks.json", { cache: "no-cache" }); fixed = r.ok ? await r.json() : []; } catch { /* 沒有固定資料 */ }
  try { user = await api.listPerks() || []; } catch { user = (S.perks || []).filter((p) => p.user); }
  const gone = api.perkActs();
  S.perks = [...fixed, ...user].filter((p) => p && p.title && (p.end || p.date || "9999") >= t && !gone[`${p.id}:report`])
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  S.perksAt = Date.now();
  perkDot();
  checkPerkRemind();
}
function perkDot() {
  const seen = perkSeen(), mine = api.myPerks();
  const n = (S.perks || []).filter((p) => perkFor(p, S.curVil) && !mine.includes(p.id) && !seen.includes(p.id || p.title)).length;
  $("perkDot")?.classList.toggle("hidden", !n);
}
function perkDate(p) {
  const md = (d) => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : "";
  const d = p.end && p.end !== p.date ? `${md(p.date)}–${md(p.end)}` : md(p.date);
  return [d, p.time].filter(Boolean).join(" ");
}
const perkPhoto = (p, w = 600) => !p.photo ? "" : String(p.photo).startsWith("data:") ? p.photo
  : `https://drive.google.com/thumbnail?id=${encodeURIComponent(p.photo)}&sz=w${w}`;
function openPerks(f) {
  if (!S.perks) { loadPerks().then(() => openPerks(f)); return; }
  if (Date.now() - (S.perksAt || 0) > 120000) loadPerks();   // 背景更新，下次打開就是新的
  f = f || S.perkF || { vil: "", kind: "" };
  S.perkF = f;
  const seen = perkSeen(), mine = api.myPerks();
  const list = S.perks.filter((p) => perkFor(p, f.vil) && (!f.kind || p.kind === f.kind));
  const vils = S.r.villages.map((v) => v.name).sort((a, b) => a.localeCompare(b, "zh-Hant"));
  openSheet(`
    <h2>好康</h2>
    <button class="btn wide" id="pkNew">＋ 好康逗相報</button>
    <div class="perk-filter">
      <select id="pkVil" aria-label="里">
        <option value="">全部的里</option>
        ${vils.map((v) => `<option value="${esc(v)}" ${v === f.vil ? "selected" : ""}>${esc(v)}${v === S.curVil ? "（目前）" : ""}</option>`).join("")}
      </select>
      ${["", ...PERK_KINDS].map((k) => `<button class="seg ${k === f.kind ? "sel" : ""}" data-pk="${k}">${k || "全部"}</button>`).join("")}
    </div>
    ${list.length ? list.map((p) => `<button class="perk-row ${seen.includes(p.id || p.title) || mine.includes(p.id) ? "" : "new"}" data-pi="${S.perks.indexOf(p)}">
        <span class="perk-who">${esc(perkWho(p).join("、"))}</span>
        <span class="perk-main"><b>${esc(p.title)}</b><small>${esc(perkDate(p))}${p.place ? "・" + esc(p.place) : ""}</small></span>
        <span class="perk-side">${p.kind ? `<span class="perk-kind">${esc(p.kind)}</span>` : ""}${p.user ? `<small>♥ ${+p.likes || 0}${+p.joins ? `・🙋 ${+p.joins}` : ""}</small>` : ""}</span>
      </button>`).join("") : `<p class="muted">目前沒有好康</p>`}
    <button class="btn wide alt" id="pkClose">關閉</button>`, true);
  $("pkNew").onclick = () => openPerkForm();
  $("pkVil").onchange = (e) => openPerks({ ...f, vil: e.target.value });
  document.querySelectorAll("[data-pk]").forEach((b) => (b.onclick = () => openPerks({ ...f, kind: b.dataset.pk })));
  document.querySelectorAll("[data-pi]").forEach((b) => (b.onclick = () => openPerk(S.perks[+b.dataset.pi])));
  $("pkClose").onclick = closeSheet;
}
// ---------- 好康批次上傳：Excel 範本（欄位同表單），每一則都經 AI 審查、檢查重複 ----------
const PERK_BATCH_MAX = 20;
const PERK_COLS = { 標題: "title", 類型: "kind", 參與里: "who", 開始日: "date", 結束日: "end", 開始時間: "t0", 結束時間: "t1", 地點: "place", 內容: "body" };
const PERK_EXAMPLE = "忠孝里冬至湯圓會";
// 表格 → 好康清單；每一列附上錯誤（空白 = 可以送出）
export function perkRows(rows, X, today = new Date()) {
  const head = (rows[0] || []).map((h) => PERK_COLS[String(h || "").trim()] || "");
  if (!head.includes("title")) return { error: "找不到「標題」欄，請用範本" };
  const vils = new Set(S.r.villages.map((v) => v.name)), seen = new Set(), out = [];
  const tday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const nt = (t) => String(t || "").replace(/[\s\u3000，。、！？!?,.()（）「」『』【】~～\-—_]/g, "").toLowerCase();
  rows.slice(1).forEach((row, i) => {
    const it = { line: i + 2 };
    head.forEach((k, c) => { if (k) it[k] = String(row[c] ?? "").trim(); });
    if (!Object.values(it).some((v, j) => j && v)) return;   // 空白列
    if (it.title === PERK_EXAMPLE) return;                    // 範本的範例列
    it.date = X.excelDate(it.date || ""); it.end = X.excelDate(it.end || "") || it.date;
    it.t0 = X.excelTime(it.t0 || ""); it.t1 = X.excelTime(it.t1 || "");
    const who = String(it.who || "").split(/[、,，\s]+/).filter(Boolean).map((v) => (v === "全部" || /里$/.test(v) ? v : v + "里"));
    it.who = !who.length || who.includes("全部") ? ["全部"] : who;
    const bad = it.who.filter((v) => v !== "全部" && !vils.has(v));
    const d = /^\d{4}-\d{2}-\d{2}$/, t = /^(\d{2}:\d{2})?$/;
    const key = nt(it.title) + "|" + it.date;
    it.err = !it.title ? "沒有標題" : !PERK_KINDS.includes(it.kind) ? "類型要是活動、市集、校慶、優惠" : !d.test(it.date) ? "開始日要寫成 2027-01-10"
      : !d.test(it.end) ? "結束日要寫成 2027-01-10" : it.end < it.date ? "結束日在開始日之前" : it.end < tday ? "活動已經結束"
      : !t.test(it.t0) || !t.test(it.t1) ? "時間要寫成 10:00" : !it.body ? "沒有內容" : bad.length ? `找不到「${bad[0]}」` : seen.has(key) ? "跟上面重複" : "";
    seen.add(key);
    out.push(it);
  });
  return { list: out };
}
async function openPerkBatch() {
  openSheet(`
    <h2>Excel 批次上傳好康</h2>
    <p class="muted">用範本填好再上傳，一次最多 ${PERK_BATCH_MAX} 則。每一則都會經過 AI 審查，跟已上架的活動重複不會上架。不能附照片。</p>
    <a class="btn wide alt" href="data/perk_template.xlsx" download="好康批次上傳範本.xlsx">下載範本（Excel）</a>
    <label class="btn wide" for="pbFile">選擇填好的檔案</label>
    <input type="file" id="pbFile" accept=".xlsx,.csv" hidden>
    <div id="pbList"></div>
    <button class="btn wide hidden" id="pbSend"></button>
    <button class="btn wide alt" id="pbBack">返回</button>`, true);
  $("pbBack").onclick = () => openPerkForm();
  let list = [];
  $("pbFile").onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const X = await import("./xlsx.js");
      const res = perkRows(await X.readSheetFile(file), X);
      if (res.error) throw new Error(res.error);
      list = res.list;
    } catch (err) { list = []; $("pbList").innerHTML = `<p class="err">${esc(err.message || "讀不到這個檔案")}</p>`; $("pbSend").classList.add("hidden"); return; }
    showBatch(list);
  };
  const showBatch = (items) => {
    const ok = items.filter((it) => !it.err && !it.done);
    $("pbList").innerHTML = items.length ? items.map((it) => `<div class="pb-row ${it.err ? "bad" : it.done ? "done" : ""}">
      <small>第 ${it.line} 列</small><b>${esc(it.title || "（沒有標題）")}</b><span>${esc(it.date || "")}${it.place ? "・" + esc(it.place) : ""}</span>
      <em>${esc(it.err || it.result || "可以送出")}</em></div>`).join("") : `<p class="muted">檔案裡沒有資料</p>`;
    const n = Math.min(ok.length, PERK_BATCH_MAX);
    $("pbSend").classList.toggle("hidden", !n);
    $("pbSend").disabled = false;
    $("pbSend").textContent = `送出 ${n} 則${ok.length > PERK_BATCH_MAX ? `（超過 ${PERK_BATCH_MAX} 則，其餘下次再傳）` : ""}`;
  };
  $("pbSend").onclick = async () => {
    $("pbSend").disabled = true;
    const todo = list.filter((it) => !it.err && !it.done).slice(0, PERK_BATCH_MAX);
    let up = 0;
    for (const [i, it] of todo.entries()) {
      $("pbSend").textContent = `審查中 ${i + 1} / ${todo.length}…`;
      try {
        const r = await api.postPerk({ title: it.title, kind: it.kind, who: it.who, date: it.date, end: it.end, t0: it.t0, t1: it.t1, place: it.place || "", body: it.body, batch: true });
        it.done = true;
        it.result = r.status === "已發布" ? "✓ 已上架" : r.status === "待審" ? "已送出，確認後上架" : "沒通過：" + (r.reason || "內容不適合公開");
        if (r.status === "已發布") up++;
      } catch (err) { it.err = err.message; if (/每天最多|上限|Google/.test(err.message)) { showBatch(list); break; } }
      showBatch(list);
    }
    toast(`批次上傳完成：${up} 則上架`, "#16a34a");
    if (up) loadPerks();
    $("pbSend").classList.add("hidden");
  };
}
function openPerk(p) {
  const seen = perkSeen(), id = p.id || p.title;
  if (!seen.includes(id)) { seen.push(id); localStorage.setItem(PERK_SEEN, JSON.stringify(seen.slice(-200))); perkDot(); }
  const has = Number.isFinite(+p.lat) && Number.isFinite(+p.lon) && p.lat !== "" && p.lon !== "";
  const mine = api.myPerks().includes(p.id), acts = api.perkActs(), liked = acts[`${p.id}:like`], joined = acts[`${p.id}:join`];
  openSheet(`
    <div class="perk-detail"><h2>${esc(p.title)}</h2>
    <p>${p.kind ? `<span class="perk-kind">${esc(p.kind)}</span> ` : ""}<span class="muted">參與：${esc(perkWho(p).join("、"))}</span>${mine ? ` <span class="muted">・你發布的</span>` : ""}</p>
    ${p.photo ? `<img class="perk-photo" src="${esc(perkPhoto(p))}" alt="活動照片" loading="lazy">` : ""}
    ${perkDate(p) ? `<p>🗓 ${esc(perkDate(p))}</p>` : ""}
    ${p.place ? `<p>📍 ${esc(p.place)}</p>` : ""}
    ${p.body ? `<p style="white-space:pre-line">${esc(p.body)}</p>` : ""}</div>
    ${p.url ? `<a class="btn alt" href="${esc(p.url)}" target="_blank" rel="noopener">詳細資訊</a>` : ""}
    ${has ? `<button class="btn alt" id="pkGo">在地圖上帶我去</button>` : ""}
    ${p.user ? `<div class="row perk-acts">
      <button class="btn alt ${liked ? "on" : ""}" id="pkLike" ${liked || mine ? "disabled" : ""}>♥ ${+p.likes || 0}</button>
      <button class="btn alt ${joined ? "on" : ""}" id="pkJoin" ${joined || mine ? "disabled" : ""}>🙋 我想參加 ${+p.joins || 0}</button></div>
      ${mine ? `<button class="btn wide alt" id="pkEdit">✏️ 編輯</button><p class="muted small">改完會重新審查</p>`
        : `<button class="linkbtn perk-report" id="pkReport">檢舉這則</button>`}` : ""}
    <button class="btn wide alt" id="pkBack">回到好康</button>`, true);
  if ($("pkGo")) $("pkGo").onclick = () => { const q = S.geo.toXY(+p.lat, +p.lon); closeSheet(); startRoute(q.x, q.y, p.place || p.title); };
  if ($("pkLike")) $("pkLike").onclick = async () => {
    $("pkLike").disabled = true;
    try { const r = await api.perkAct(p.id, "like"); if (!r.again) p.likes = (+p.likes || 0) + 1; openPerk(p); }
    catch (e) { toast(e.message); $("pkLike").disabled = false; }
  };
  if ($("pkJoin")) $("pkJoin").onclick = async () => {
    $("pkJoin").disabled = true;
    try { const r = await api.perkAct(p.id, "join"); if (!r.again) p.joins = (+p.joins || 0) + 1; toast("已記下，活動前記得看時間"); openPerk(p); }
    catch (e) { toast(e.message); $("pkJoin").disabled = false; }
  };
  if ($("pkEdit")) $("pkEdit").onclick = () => openPerkForm(perkToForm(p));
  if ($("pkReport")) $("pkReport").onclick = () => openPerkReport(p);
  $("pkBack").onclick = () => openPerks();
}
function openPerkReport(p) {
  openSheet(`
    <h2>檢舉「${esc(p.title)}」</h2>
    <p class="muted">檢舉後這則會先從你的手機下架；${PERK_REPORT_N} 人檢舉就全部下架，等管理者確認。</p>
    ${api.PERK_REPORT_REASONS.map((r) => `<button class="menu-item" data-rr="${esc(r)}">${esc(r)}</button>`).join("")}
    <button class="btn wide alt" id="prBack">取消</button>`, true);
  document.querySelectorAll("[data-rr]").forEach((b) => (b.onclick = async () => {
    try {
      await api.perkAct(p.id, "report", b.dataset.rr);
      S.perks = S.perks.filter((x) => x.id !== p.id);
      toast("已檢舉，這則已從你的手機下架");
      openPerks();
    } catch (e) { toast(e.message); }
  }));
  $("prBack").onclick = () => openPerk(p);
}
// 已發布的好康 → 表單資料（編輯用）
function perkToForm(p) {
  const [t0 = "", t1 = ""] = String(p.time || "").split("–");
  return { id: p.id, kind: p.kind || "活動", who: perkWho(p), multi: !!(p.end && p.end !== p.date), date: p.date || today(), end: p.end || "",
    t0, t1, title: p.title || "", place: p.place || "", body: p.body || "", here: false,
    keepLL: p.lat !== "" && p.lat != null ? { lat: p.lat, lon: p.lon } : null, photo: p.photo ? "keep" : "", oldPhoto: p.photo || "" };
}
// 好康逗相報：發布表單（d.id 有值 = 編輯）
function openPerkForm(d) {
  d = d || { kind: "活動", who: S.curVil ? [S.curVil] : ["全部"], multi: false, date: today(), end: "", t0: "", t1: "", title: "", place: "", body: "", here: false, photo: "" };
  const vils = S.r.villages.map((v) => v.name).sort((a, b) => a.localeCompare(b, "zh-Hant"));
  openSheet(`
    ${d.id ? "<h2>編輯好康</h2>" : `<h2 class="perk-head">好康逗相報<button class="linkbtn" id="pkBatch">📄 Excel 批次上傳</button></h2>`}
    <label class="fld">標題<input id="pfTitle" maxlength="40" value="${esc(d.title)}" placeholder="例：樟樹灣假日市集"></label>
    <div class="fld">類型<div class="row">${PERK_KINDS.map((k) => `<button class="seg ${k === d.kind ? "sel" : ""}" data-pfk="${k}">${k}</button>`).join("")}</div></div>
    <div class="fld">參與的里
      <div class="row perk-whos">${d.who.map((w) => `<span class="perk-chip">${esc(w)}${d.who.length > 1 || w !== "全部" ? `<button data-pfx="${esc(w)}" aria-label="移除">✕</button>` : ""}</span>`).join("")}</div>
      <select id="pfWho"><option value="">＋ 加入</option><option value="全部">全部（汐止全區）</option>${vils.filter((v) => !d.who.includes(v)).map((v) => `<option>${esc(v)}</option>`).join("")}</select>
    </div>
    <div class="fld">活動時間
      <div class="row"><button class="seg ${d.multi ? "" : "sel"}" data-pfm="0">單日</button><button class="seg ${d.multi ? "sel" : ""}" data-pfm="1">連續幾天</button></div>
      <div class="row"><input type="date" id="pfD0" value="${esc(d.date)}" min="${today()}">${d.multi ? `<span>到</span><input type="date" id="pfD1" value="${esc(d.end)}" min="${today()}">` : ""}</div>
      <div class="row"><input type="time" id="pfT0" value="${esc(d.t0)}"><span>到</span><input type="time" id="pfT1" value="${esc(d.t1)}"><small class="muted">時段可不填</small></div>
    </div>
    <label class="fld">地點<input id="pfPlace" maxlength="60" value="${esc(d.place)}" placeholder="例：忠孝里辦公處前"></label>
    <label class="chk"><input type="checkbox" id="pfHere" ${d.here ? "checked" : ""}> ${d.keepLL ? "改標在我現在的位置" : "標在我現在的位置（可以帶路）"}</label>
    <label class="fld">活動內容<textarea id="pfBody" maxlength="600" rows="5" placeholder="有什麼活動、要不要報名、費用…">${esc(d.body)}</textarea></label>
    <div class="fld">照片（選填）
      ${d.photo ? `<img class="perk-photo" src="${esc(d.photo === "keep" ? perkPhoto({ photo: d.oldPhoto }) : d.photo)}" alt="照片預覽"><button class="linkbtn" id="pfNoPhoto">移除照片</button>` : `<label class="btn alt file">選擇照片<input type="file" id="pfFile" accept="image/*"></label>`}
    </div>
    <p class="muted">${d.id ? "改完會重新審查，通過後再上架。" : "送出後經審查才上架，會記錄你的玩家 ID。"}</p>
    <button class="btn wide" id="pfOk">${d.id ? "送出修改" : "發布"}</button>
    <button class="btn wide alt" id="pfBack">取消</button>`, true);
  const grab = () => Object.assign(d, { title: $("pfTitle").value.trim(), date: $("pfD0").value, end: $("pfD1")?.value || "", t0: $("pfT0").value, t1: $("pfT1").value,
    place: $("pfPlace").value.trim(), body: $("pfBody").value.trim(), here: $("pfHere").checked });
  document.querySelectorAll("[data-pfk]").forEach((b) => (b.onclick = () => { grab(); d.kind = b.dataset.pfk; openPerkForm(d); }));
  document.querySelectorAll("[data-pfm]").forEach((b) => (b.onclick = () => { grab(); d.multi = b.dataset.pfm === "1"; openPerkForm(d); }));
  document.querySelectorAll("[data-pfx]").forEach((b) => (b.onclick = () => { grab(); d.who = d.who.filter((w) => w !== b.dataset.pfx); if (!d.who.length) d.who = ["全部"]; openPerkForm(d); }));
  $("pfWho").onchange = (e) => { grab(); const v = e.target.value; if (!v) return; d.who = v === "全部" ? ["全部"] : [...d.who.filter((w) => w !== "全部"), v]; openPerkForm(d); };
  if ($("pfFile")) $("pfFile").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; grab(); try { d.photo = await shrinkPhoto(f); } catch { toast("照片讀不到"); } openPerkForm(d); };
  if ($("pfNoPhoto")) $("pfNoPhoto").onclick = () => { grab(); d.photo = ""; openPerkForm(d); };
  $("pfBack").onclick = () => { const p = d.id && (S.perks || []).find((x) => x.id === d.id); p ? openPerk(p) : openPerks(); };
  if ($("pkBatch")) $("pkBatch").onclick = () => openPerkBatch();
  $("pfOk").onclick = async () => {
    grab();
    const err = !d.title ? "請填標題" : !d.date ? "請填活動日期" : d.multi && (!d.end || d.end < d.date) ? "請填結束日（在開始日之後）" : !d.body ? "請填活動內容" : "";
    if (err) { toast(err); return; }
    const here = d.here ? S.geo.toLatLon(S.player.x, S.player.y) : null;
    const ll = here ? { lat: +here.lat.toFixed(5), lon: +here.lon.toFixed(5) } : d.keepLL || { lat: "", lon: "" };
    $("pfOk").disabled = true; $("pfOk").textContent = "審查中…";
    try {
      const body = { title: d.title, kind: d.kind, who: d.who, date: d.date, end: d.multi ? d.end : d.date, t0: d.t0, t1: d.t1,
        place: d.place, body: d.body, photo: d.photo, lat: ll.lat, lon: ll.lon };
      const wasEdit = !!d.id;
      const r = wasEdit ? await api.editPerk(d.id, body) : await api.postPerk(body);
      if (!r.ok && r.error) throw new Error(r.error);
      if (r.id) d.id = r.id;   // 沒過審查時，再改就是編輯同一則
      if (d.photo && d.photo !== "keep" && wasEdit) d.oldPhoto = "";
      if (r.status === "已發布" && wasEdit) { toast("✏️ 修改已上架", "#16a34a"); await loadPerks(); const p = S.perks.find((x) => x.id === d.id); p ? openPerk(p) : openPerks(); }
      else if (r.status === "已發布") {
        if (!api.isOnline()) { track("perk"); toast(`🎉 已上架（+${POINTS.perk}）`, "#16a34a"); } else toast("🎉 已上架", "#16a34a");
        addNote(`🎉 發布好康「${d.title}」`);
        await loadPerks(); openPerks({ vil: "", kind: "" });
      } else if (r.status === "待審") { toast("已送出，確認後上架"); openPerks(); }
      else openPerkRejected(d, r.reason);
    } catch (e) { toast(e.message); $("pfOk").disabled = false; $("pfOk").textContent = d.id ? "送出修改" : "發布"; }
  };
}
function openPerkRejected(d, reason) {
  openSheet(`
    <h2>沒有通過審查</h2>
    <p>${esc(reason || "內容不適合公開")}</p>
    <button class="btn wide" id="prEdit">修改後再發布</button>
    <button class="btn wide alt" id="prClose">關閉</button>`, true);
  $("prEdit").onclick = () => openPerkForm(d);
  $("prClose").onclick = closeSheet;
}

// ---------- 開發公告：置頂工作室與論壇、IG、FB；開發進度；更新公告 ----------
const SOCIAL_ICON = {
  fb: `<svg viewBox="0 0 40 40" aria-label="Facebook"><circle cx="20" cy="20" r="20" fill="#4267B2"/><path fill="#fff" d="M22.2 40V25.6h4.6l.7-5.4h-5.3v-3.4c0-1.6.4-2.6 2.7-2.6h2.8V9.4a38 38 0 0 0-4.1-.2c-4.1 0-6.9 2.5-6.9 7.1v3.9h-4.6v5.4h4.6V40z"/></svg>`,
  ig: `<svg viewBox="0 0 40 40" aria-label="Instagram"><defs><radialGradient id="igg" cx="0.3" cy="1.07" r="1.2"><stop offset="0" stop-color="#fdf497"/><stop offset="0.1" stop-color="#fdf497"/><stop offset="0.5" stop-color="#fd5949"/><stop offset="0.68" stop-color="#d6249f"/><stop offset="1" stop-color="#285AEB"/></radialGradient></defs><rect width="40" height="40" rx="10" fill="url(#igg)"/><rect x="8" y="8" width="24" height="24" rx="7" fill="none" stroke="#fff" stroke-width="3"/><circle cx="20" cy="20" r="5.6" fill="none" stroke="#fff" stroke-width="3"/><circle cx="27.4" cy="12.6" r="1.8" fill="#fff"/></svg>`,
};
const NEWS_SEEN = "cw_news_seen_v1";
const newsNew = () => NEWS_UPDATES.length && localStorage.getItem(NEWS_SEEN) !== NEWS_UPDATES[0].id;
function newsDot() { $("menuDot")?.classList.toggle("hidden", !newsNew()); }
// 更新公告依月份分組（新的月份在上面）
function newsMonths() {
  const m = new Map();
  for (const n of NEWS_UPDATES) { const k = n.date.slice(0, 7); if (!m.has(k)) m.set(k, []); m.get(k).push(n); }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
}
function openNews() {
  if (NEWS_UPDATES.length) localStorage.setItem(NEWS_SEEN, NEWS_UPDATES[0].id);
  newsDot();
  openSheet(`
    <h2>開發公告</h2>
    <div class="news-pin"><b>📌 ${esc(NEWS_PINNED.title)}</b><p>${esc(NEWS_PINNED.text)}</p>
      <p class="news-slow">${esc(NEWS_PINNED.slow)}${SPONSOR_URL && !IS_APP ? "" : "（贊助準備中）"}</p>
      <div class="row">${NEWS_PINNED.links.filter((l) => !l.icon).map((l) => `<a class="btn alt" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join("")}${SPONSOR_URL && !IS_APP ? `<button class="btn" id="nwSponsor">贊助催更</button>` : ""}</div>
      ${NEWS_PINNED.links.filter((l) => l.icon).map((l) => `<a class="social" href="${esc(l.url)}" target="_blank" rel="noopener">${SOCIAL_ICON[l.icon] || ""}<span>${esc(l.label)}</span></a>`).join("")}</div>
    <button class="btn wide road-btn" id="nwRoad">🏁 開發進度・投票決定先做什麼</button>
    <h3>更新公告</h3>
    ${newsMonths().map(([ym, list]) => {
      const g = new Map();   // 同一個月同標題的合在一起
      for (const n of list) { if (!g.has(n.title)) g.set(n.title, []); for (const t of n.items) if (!g.get(n.title).includes(t)) g.get(n.title).push(t); }
      return `<details class="news-month"><summary><b>${+ym.slice(0, 4)} 年 ${+ym.slice(5, 7)} 月</b></summary>
      ${[...g].map(([title, items]) => `<div class="news-item"><b>${esc(title)}</b><ul>${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`).join("")}</details>`;
    }).join("")}
    <button class="btn wide alt" id="nwClose">關閉</button>`, true);
  $("nwClose").onclick = closeSheet;
  if ($("nwSponsor")) $("nwSponsor").onclick = openSponsor;
  $("nwRoad").onclick = () => openRoadmap();
}

// ---------- 開發進度：還沒開始做的系統，一人一票，票數到終點就開始做 ----------
function nextSettle(now = new Date()) {
  const y = now.getFullYear(), md = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const d = ROAD_SETTLE.find((x) => x >= md);
  return d ? `${y}/${+d.slice(0, 2)}/${+d.slice(3)}` : `${y + 1}/${+ROAD_SETTLE[0].slice(0, 2)}/${+ROAD_SETTLE[0].slice(3)}`;
}
async function openRoadmap(counts) {
  if (!counts) {
    openSheet(`<h2>開發進度</h2><p class="muted">讀取票數中<span class="dots"><i>.</i><i>.</i><i>.</i></span></p>`, true);
    try { counts = await api.roadCounts(); } catch { counts = {}; }
    if ($("sheet").classList.contains("hidden")) return;
  }
  const mine = api.myRoadVote();
  const list = ROADMAP.map((r) => ({ ...r, n: Math.max(0, +counts[r.id] || 0) })).sort((a, b) => b.n / b.goal - a.n / a.goal);
  openSheet(`
    <h2>開發進度</h2>
    ${NEWS_PROGRESS.length ? `<h3>正在做</h3>${NEWS_PROGRESS.map((n) => `<div class="news-item"><b>${esc(n.title)}</b><span class="news-state">${esc(n.state)}</span><div class="muted" style="font-size:calc(14px * var(--fz))">${esc(n.text)}</div></div>`).join("")}` : ""}
    <h3>投票中</h3>
    <p class="muted road-rule">還沒開始做的系統。票數跑到終點就開始做；沒跑到的每半年結算一次，票最多的先做。一人一票，可以改投。<br>下次結算：${nextSettle()}</p>
    ${list.map((r) => {
      const pct = Math.min(100, (r.n / r.goal) * 100), me = mine === r.id;
      return `<div class="road-item">
        <div class="road-head"><b>${esc(r.title)}</b><span class="road-n">${r.n} / ${r.goal} 票</span></div>
        <div class="muted" style="font-size:calc(14px * var(--fz))">${esc(r.text)}</div>
        <div class="race"><span class="race-start">起點</span><div class="race-lane"><i class="race-runner${me ? " me" : ""}" data-pct="${pct}"></i></div><span class="race-end">🏁</span></div>
        <button class="btn ${me ? "alt" : ""}" data-road="${esc(r.id)}" ${me ? "disabled" : ""}>${me ? "✓ 已投這項" : mine ? "改投這項" : "投一票"}</button>
      </div>`;
    }).join("")}
    <button class="btn wide alt" id="rdBack">返回開發公告</button>`, true);
  $("rdBack").onclick = openNews;
  // 跑者從起點跑到目前的位置
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll(".race-runner").forEach((el) => (el.style.left = el.dataset.pct + "%"))));
  document.querySelectorAll("[data-road]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try {
      const was = api.myRoadVote(), c = await api.roadVote(b.dataset.road);
      toast(was ? "已改投" : "已投票，謝謝你", "#16a34a");
      openRoadmap(c);
    } catch (e) { b.disabled = false; toast("投票失敗：" + e.message); }
  }));
}

// ---------- 常見問題：可以搜尋；有的直接打開對應的說明 ----------
function faqItems() {
  return [
    { q: "該打 110、派出所，還是上網檢舉？", go: openCallGuide },
    ...CATEGORIES.map((c) => ({ q: `遇到${c.name}怎麼辦？`, go: () => openGuide(c), k: c.tips || "" })),
    { q: "怎麼放大、縮小地圖？", a: "兩根手指放在地圖上，張開是放大，捏起來是縮小。電腦轉滑鼠滾輪。一根手指拖曳可以看別的地方，按「◎」回到自己身邊。" },
    { q: "地圖上的圓點是什麼？", a: `彩色圓點是大家的回報，顏色對照左上的種類。圓點越大代表越多人遇到；${RESOLVE_N} 個人按「已改善」就算解決，會變成灰色。` },
    { q: "怎麼移動小人？", a: "按「◎」打開定位，小人會跟著你走。沒開定位就用移動鍵（沒按時會藏起來，手指放回原處就出現），或把右下的小人拖到地圖上。" },
    { q: "回報了可以取消嗎？", a: `可以。自己的回報 ${CANCEL_HOURS} 小時內，點那個圓點按「取消我的回報」。` },
    { q: "別人看得到我是誰嗎？", a: "看不到。地圖上只有種類、地點和時間，不會顯示你的名字或電話。", go: openPrivacy, btn: "看隱私說明" },
    { q: "好康是什麼？", a: "各里的活動、市集、校慶、優惠消息。右上「好康」可以依里和類型篩選。" },
    { q: "怎麼發布好康？", a: "右上「好康」→「＋ 好康逗相報」，填標題、時間、內容，可以加照片。送出後會先審查，通過就上架。每天最多 3 則。" },
    { q: "發布的好康可以修改嗎？", a: "可以。打開自己發布的那一則，按「編輯」。改完會再審查一次，通過後再上架。" },
    { q: "好康為什麼沒有通過？", a: "廣告推銷、內容不清楚、和別人重複，或不像真的活動，都可能被退回。照提示修改後可以再送出。" },
    { q: "好康的消息不實怎麼辦？", a: "在那一則按「檢舉這則」。檢舉後先從你的手機下架；5 個人檢舉就全部下架，由管理者確認。確認不實，發布的人不能再發布，檢舉的人加經驗。" },
    { q: "「我想參加」是什麼？", a: "讓發布的人知道大概有多少人想來。這不是報名，要報名請看活動內容。" },
    { q: "經驗值和等級怎麼拿？", a: "完成右上「任務」裡的每日任務、回報、幫忙確認別人的回報，都會加經驗值，累積就會升級。" },
    { q: "親近值是什麼？", a: "幫助路上的居民、送小花給別人，會加親近值。不理他們不會扣分。" },
    { q: "圖示代表什麼？", go: openIcons, btn: "看圖示說明" },
    { q: "誰做的？要怎麼支持？", a: "這是 Leafbyte 工作室獨立開發的，沒有公司或政府經費。" + (SPONSOR_URL ? "選單裡的「贊助」可以支持我們。" : "贊助管道準備中，開好後會放在選單裡。") },
  ];
}
function openFaq(q = "") {
  const all = faqItems(), k = q.trim();
  const list = k ? all.filter((f) => (f.q + (f.a || "") + (f.k || "")).includes(k)) : all;
  openSheet(`
    <h2>常見問題</h2>
    <input id="faqQ" class="faq-q" type="search" value="${esc(q)}" placeholder="搜尋，例如：二手菸、好康、取消">
    <div id="faqList">${list.map((f) => f.a
      ? `<details class="faq"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p>${f.go ? `<button class="btn alt" data-fq="${all.indexOf(f)}">${esc(f.btn)}</button>` : ""}</details>`
      : `<button class="menu-item faq-go" data-fq="${all.indexOf(f)}">${esc(f.q)}<span>›</span></button>`).join("") || `<p class="muted">找不到，換個字試試</p>`}</div>
    <button class="btn wide alt" id="faqClose">關閉</button>`, true);
  const inp = $("faqQ");
  inp.oninput = () => { clearTimeout(S.faqT); S.faqT = setTimeout(() => { openFaq(inp.value); const n = $("faqQ"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  document.querySelectorAll("[data-fq]").forEach((b) => (b.onclick = () => all[+b.dataset.fq].go()));
  $("faqClose").onclick = closeSheet;
}

// ---------- 該打哪裡：110、派出所、上網檢舉、1999 ----------
function openCallGuide() {
  const v = S.curVil || HOME_VILLAGE, st = policeFor(v, S.player.x, S.player.y)?.station;
  const row = (r) => r.local === "police" ? (st ? telRow(st.n, st.tel) : "")
    : r.tel ? telRow(r.label, r.tel)
    : r.sms ? `<a class="tel" href="sms:${esc(r.sms)}">${esc(r.label)}<b>${formatTel(r.sms)}</b></a>`
    : r.fax ? `<div class="tel">${esc(r.label)}<b>${esc(r.fax)}</b></div>`
    : r.url ? `<a class="btn alt" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.label)}</a>`
    : r.text ? `<p class="muted">${esc(r.text)}</p>` : "";
  const ul = (a) => a?.length ? `<ul class="steps">${a.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
  openSheet(`
    <h2>該打哪裡？</h2>
    <p class="muted">緊急、正在發生的事，先打 110。</p>
    ${CALL_GUIDE.map((g) => `<h3>${esc(g.title)}</h3>${ul(g.when)}${g.prep ? `<p class="cg-prep">要知道</p>${ul(g.prep)}` : ""}${g.rows.map(row).join("")}`).join("")}
    <button class="btn wide alt" id="cgClose">關閉</button>`, true);
  $("cgClose").onclick = closeSheet;
}
document.addEventListener("click", (e) => { if (e.target.closest?.("[data-callguide]")) openCallGuide(); });

// ---------- 隱私說明：誰看得到什麼 ----------
function openPrivacy() {
  openSheet(`
    <h2>隱私說明</h2>
    <p>回報是匿名的：只用手機隨機產生的玩家 ID，不需要姓名、電話或 Email。</p>
    <h3>地圖上大家看得到</h3>
    <ul class="steps">
      <li>回報的類別、地點、時間、頻率、人次</li>
      <li>通報管道（例如 1999、派出所）、改善方式</li>
      <li>審核通過、不含人臉車牌的照片錄音影片</li>
      <li>遮住大部分號碼的車牌（例：A**-**34）</li>
      <li>灑在路上的花（只有位置，不顯示是誰灑的）</li>
      <li>好康的內容、照片、愛心數（不顯示是誰發布的）</li>
    </ul>
    <h3>只有管理者看得到</h3>
    <ul class="steps">
      <li>玩家 ID、悄悄話、改善照片</li>
      <li>完整車牌、含人臉或車牌的證據</li>
      <li>你填的案件編號</li>
      <li>好友碼是誰的、誰撿到誰的花</li>
      <li>好康是誰發布、誰按愛心、誰檢舉</li>
      <li>陳情資料申請的姓名、電話</li>
    </ul>
    <h3>只給受理的機關</h3>
    <ul class="steps">
      <li>要先有人向機關陳情或報案，並提供案件編號。</li>
      <li>我們打給機關確認有這件案子後，才在電話裡提供完整紀錄與證據，不附玩家 ID。</li>
      <li>不提供給機關以外的人（媒體、律師、公司、個人）。</li>
    </ul>
    <h3>保存與刪除</h3>
    <ul class="steps">
      <li>自己的回報 24 小時內可以取消。</li>
      <li>結案滿一年：證據、車牌、陳情申請刪除，回報只留統計。悄悄話保存一年。</li>
      <li>要查詢、更正或刪除你的資料：用悄悄話告訴我們，附上畫面上方的玩家 ID。</li>
    </ul>
    <p class="beta">目前是 Beta 測試版，規則可能還會調整，有變動會更新在這裡。</p>
    <p><a href="privacy.html" target="_blank" rel="noopener">完整隱私權政策</a></p>
    <button class="btn wide alt" id="pvWhisper">用悄悄話聯絡我們</button>`);
  $("pvWhisper").onclick = () => openWhisper(null, "其他");
}

// ---------- 跑馬燈：最新消息在前，接著輪播各類問題怎麼處理 ----------
// 跑馬燈：公告先播，之後「回報教學 → 好康 → 使用小秘訣」輪流（沒有好康就跳過）
export function tickerItems() {
  const news = TICKER_NEWS.filter((n) => n && n.text).map((n) => ({ text: "📢 " + n.text, url: n.url || "" }));
  const guide = CATEGORIES.filter((c) => c.id !== "other").map((c) => ({ text: `發現${c.name}怎麼辦？${c.tips}`, cat: c.id }));
  const t = today();
  const perks = (S.perks || []).filter((p) => (p.end || p.date || "9999") >= t).slice(0, 12).map((p) => ({
    text: `🎁 好康：${p.title}（${p.date ? `${+p.date.slice(5, 7)}/${+p.date.slice(8, 10)}` : ""}${p.date && p.end && p.end !== p.date ? ` – ${+p.end.slice(5, 7)}/${+p.end.slice(8, 10)}` : ""}${p.place ? "・" + p.place : ""}）`, perk: p.id }));
  const tips = TICKER_TIPS.map((x) => ({ text: "💡 小秘訣：" + x }));
  const out = [...news], n = Math.max(guide.length, tips.length);
  for (let i = 0; i < n; i++) {
    out.push(guide[i % guide.length]);
    if (perks.length) out.push(perks[i % perks.length]);
    out.push(tips[i % tips.length]);
  }
  return out;
}
function startTicker() {
  const box = $("ticker"), el = $("tickerText");
  if (!box || !el) return;
  if (!tickerItems().length) { box.classList.add("hidden"); return; }
  let i = 0;
  const show = () => {
    const items = tickerItems();   // 每次重算：好康讀到之後就會出現
    const it = items[i % items.length];
    S.tickerItem = it;
    el.textContent = it.text;
    el.style.animation = "none";
    void el.offsetWidth;   // 重新開始動畫
    const dist = box.clientWidth + el.scrollWidth;
    el.style.setProperty("--from", box.clientWidth + "px");
    el.style.setProperty("--to", -el.scrollWidth + "px");
    el.style.animation = `tick ${Math.max(6, dist / 55)}s linear 1`;
    i++;
  };
  el.onanimationend = show;
  box.onclick = () => {
    const it = S.tickerItem; if (!it) return;
    if (it.url) window.open(it.url, "_blank", "noopener");
    else if (it.cat) openGuide(CAT[it.cat]);
    else if (it.perk) { const p = (S.perks || []).find((x) => x.id === it.perk); if (p) openPerk(p); }
  };
  show();
}
// 某一類問題的處理方式（從跑馬燈點進來，聯絡人依你現在的位置）
function openGuide(c) {
  const here = { x: S.player.x, y: S.player.y };
  openSheet(`
    <h2><span class="dot" style="background:${c.color}"></span>發現${esc(c.name)}怎麼辦？</h2>
    ${defineHtml(c, true)}
    ${isOutside(here) ? "" : `<h3>處理步驟</h3>${stepsHtml(c)}`}
    <h3>聯絡方式（依你現在的位置）</h3>${contactRows(c, here)}
    ${smokerHtml(c)}
    <button class="btn wide" id="gReport">在這裡回報${esc(c.name)}</button>`);
  $("gReport").onclick = () => {
    const g = guessAddress(S.player.x, S.player.y);
    openReportForm({ cat: c.id, at: localInput(new Date()), freq: "once", x: S.player.x, y: S.player.y, picked: false,
      addr: { road: g.road, lane: g.lane, alley: g.alley, no: "", sub: "", floor: "" } });
  };
}

// ---------- 悄悄話（只有管理者看得到）----------
function openWhisper(about = null, kind = "") {
  const sent = api.myWhispers().slice().reverse();
  const where = about ? `${CAT[about.cat]?.name || ""}・${placeText(about.x, about.y, about)}` : "";
  openSheet(`
    <h2>悄悄話</h2>
    <p class="muted">只有管理者看得到・你的 ID：<b>${api.anonId()}</b><br>我們看過會回覆，回覆會出現在右上「通知」。</p>
    ${about ? `<p class="muted">關於：${esc(where)}</p>` : ""}
    <select id="wKind">${api.WHISPER_KINDS.map((k) => `<option ${k === kind ? "selected" : ""}>${k}</option>`).join("")}</select>
    <textarea id="wText" maxlength="${api.WHISPER_MAX}" placeholder="想跟管理者說的話"></textarea>
    <div class="row" style="justify-content:space-between"><span class="err" id="wErr"></span><span class="muted" id="wCount">0/${api.WHISPER_MAX}</span></div>
    <button class="btn wide" id="wSend">送出</button>
    ${sent.length ? `<h3>送過的悄悄話</h3>${sent.slice(0, 10).map((w) => `<div class="mission" style="display:block"><p style="margin:0">${esc(w.text)}</p><span class="muted">${ago(w.time)}</span></div>`).join("")}` : ""}
    <button class="btn wide alt" id="wClose">關閉</button>`);
  $("wText").oninput = () => { $("wCount").textContent = `${$("wText").value.length}/${api.WHISPER_MAX}`; };
  $("wClose").onclick = closeSheet;
  $("wSend").onclick = async () => {
    $("wSend").disabled = true; $("wSend").textContent = "送出中…";
    try {
      await api.sendWhisper($("wText").value, about, $("wKind").value);
      toast("悄悄話已送出");
      openWhisper(about);
    } catch (e) {
      $("wErr").textContent = e.message;
      $("wSend").disabled = false; $("wSend").textContent = "送出";
    }
  };
}

// ---------- 提示 ----------
function toast(msg, color) {
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = (color ? `<span class="dot" style="background:${color}"></span>` : "") + esc(msg);
  $("toasts").appendChild(el);
  setTimeout(() => el.remove(), 3200);
  while ($("toasts").children.length > 3) $("toasts").firstChild.remove();
}

// 測試用：網址加 #demo（只在單機模式有效）會放入示範回報；#demo,arcade 會把角色放進騎樓。
async function devHooks() {
  const h = location.hash.slice(1).split(",");
  if (!h.includes("demo") || api.isOnline()) return;
  if (!S.profile) { S.profile = { role: "patrol" }; localStorage.setItem("cw_profile", JSON.stringify(S.profile)); }
  if (!localStorage.getItem("cw_reports_v1")) {
    const now = Date.now();
    const sample = CATEGORIES.map((c, i) => {
      const a = (i / CATEGORIES.length) * Math.PI * 2;
      const ll = S.geo.toLatLon(S.player.x + Math.cos(a) * (40 + i * 12), S.player.y + Math.sin(a) * (40 + i * 12));
      const xy = S.geo.toXY(ll.lat, ll.lon), g = guessAddress(xy.x, xy.y);
      const created = new Date(now - i * 7200000).toISOString();
      return { id: "D" + i, created, lastAt: i === 2 ? new Date(now - 600000).toISOString() : created,
        at: new Date(now - i * 7200000 - 1800000).toISOString(),
        freq: FREQ_OPTIONS[i % FREQ_OPTIONS.length].id, cat: c.id, lat: ll.lat, lon: ll.lon, village: villageAt(xy.x, xy.y),
        road: g.road, lane: g.lane, alley: g.alley, no: i % 3 ? String(10 + i) : "", sub: i % 2 ? "2" : "", floor: i % 3 ? String(i) : "",
        metoo: i % 4, watch: i % 3, merged: i % 2, called: i % 2, channels: i % 2 ? ["1999"] : [],
        resolvedAt: i === 6 || i === 2 ? new Date(now - i * 7200000 + 3600000).toISOString() : "",
        method: i === 6 ? "口頭宣導" : i === 2 ? "照片證明" : "", person: i === 6 ? "王先生" : "", personRole: i === 6 ? "管委會" : "", hasProof: i === 2 };
    });
    localStorage.setItem("cw_reports_v1", JSON.stringify(sample));
  }
  if (h.includes("arcade")) {
    const mid = (x) => pointAlong(x.pts, polyLength(x.pts) / 2);
    const home = S.vilPolys.find((v) => v.name === HOME_VILLAGE);
    await S.r.loadArea(home.bb[0], home.bb[1], home.bb[2], home.bb[3], 0);
    const a = S.map.arcades.filter((x) => x.src === "auto" && home.rings.some((ring) => pointInPoly(mid(x).x, mid(x).y, ring)))
      .sort((p, q) => polyLength(q.pts) - polyLength(p.pts))[0];
    const p = pointAlong(a.pts, polyLength(a.pts) / 2);
    S.player.x = S.cam.x = p.x; S.player.y = S.cam.y = p.y;
  }
}

window.__cw = S; // 方便除錯 / 測試
window.__cwt = { applySettings, fixNpcs, nearSpan, openMenu, closeSheet, openFilter, maybeAskCheck, lampTone, LAMP_TONES, openPerks, openPerk, openPerkForm, openPerkReport, loadPerks, perkFor, openCallGuide, openPet, touchPet, spawnPet, updatePets, dropPlayer, blockedAt, freeSpot, startRoute, stopRoute, planRoute, placeNpc, spawnNpcs, myNotes, addNote, openInvite, useCode, scatterFlower, refreshSocial, updateFlowers, openMissions, openBag, openEvent, chooseEvent, drawAvatar, unproject, screenToWorld, formatTel, openWhisper, formatAddr, guessAddress, fmtTime, openIcons, openReportForm, openDetail,
  visibleReports, villageAt, isOutside, openPerkBatch, perkRows, twXY, OUTSIDE_CHANNELS, setView, layoutStage, openCall, openResolve, openCallLog, openMissions, openPlace, isAlarm, isResolved, track, stageParams,
  policeFor, chiefPoi, updateVillage, openProfile, openContacts, openMenu, openPoi, openSponsor, setScale, contactRows, complaintText, placeText, render, buildLegend, closeSheet, onTap, tickerItems, openGuide, openPrivacy, openNews, openRoadmap, setLegendMin, setNight, setLamp, loadSafeSpots, lampPower, lampR, safeLampHint, safeFade, clusters, updateScaleBar, openInbox, perkCountdown, checkPerkRemind, checkWatched, inboxDot, addNote, nextSettle, openInfoFix, spawnGod, giveBless, updateGod, startTutorial, endTutorial, openTutMenu, openFaq, faqItems, dotWant, DOT_MIN, DOT_MAX, sizeDots, zoomTo };
init();
