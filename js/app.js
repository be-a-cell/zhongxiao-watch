import { APP_TITLE, CATEGORIES, FREQ_OPTIONS, ROLES, LOCAL_CONTACTS, NEAR_ALERT_M, ARCADE_ENTER_M, RESOLVE_VOTES } from "./config.js";
import { MapRenderer, POI_STYLE, poiShown, drawPoiIcon } from "./render.js";
import { makeGeo, nearestArcade, polylineDist, pointInPoly, bbox, pointAlong, polyLength } from "./geo.js";
import { drawSlime, drawBubble, roleIcon } from "./characters.js";
import * as api from "./api.js";
import { loadProgress, saveProgress, missionsFor, record, titleFor, POINTS } from "./missions.js";

const $ = (id) => document.getElementById(id);
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const WALK_SPEED = 5;            // 步行模式 m/s（遊戲用，比真實快）
const TILT_DEG = 36, PERSP = 700;

const S = {
  map: null, geo: null, r: null,
  profile: null, progress: null,
  player: { x: 0, y: 0, moving: false, facing: "down", t: 0 },
  mode: "walk", gpsWatch: null, gpsTarget: null, gpsAcc: 0,
  cam: { x: 0, y: 0, scale: 2.4, anchorY: 0.5 }, follow: true,
  tilt: 0, arcade: null, arcadesVisited: new Set(),
  reports: [], filters: { cats: new Set(CATEGORIES.map((c) => c.id)), days: 30, showResolved: true },
  pick: null, picking: false, moveTarget: null, route: null,
  joy: { x: 0, y: 0 }, keys: new Set(),
  npcs: [], bubble: null, alerted: new Set(), walkAcc: 0,
};

// ---------- 啟動 ----------
async function init() {
  $("appTitle").textContent = APP_TITLE;
  document.title = APP_TITLE;
  $("modeBadge").textContent = api.isOnline() ? "連線" : "單機";
  const res = await fetch("data/map.json");
  S.map = await res.json();
  try {
    const manual = await (await fetch("data/arcades_manual.json")).json();
    for (const a of manual) S.map.arcades.push({ n: a.n || "騎樓", pts: a.pts || a.latlon.map(([lat, lon]) => toXYArr(lat, lon)), src: "manual" });
  } catch { /* 沒有手動檔就略過 */ }
  try {
    const extra = await (await fetch("data/pois_manual.json")).json();
    for (const p of extra) { const q = toXYArr(p.lat, p.lon); S.map.pois.push({ n: p.n, k: p.k, x: q[0], y: q[1] }); }
  } catch { /* 沒有手動地標就略過 */ }
  S.geo = makeGeo(S.map);
  S.r = new MapRenderer($("map"), S.map);
  for (const a of S.map.arcades) a.bb = a.bb || bbox(a.pts);

  // 起點：里界中心附近的道路
  const [x0, y0, x1, y1] = bbox(S.map.boundary);
  S.player.x = S.cam.x = (x0 + x1) / 2 - 150;
  S.player.y = S.cam.y = (y0 + y1) / 2 - 40;
  snapStart();

  S.profile = JSON.parse(localStorage.getItem("cw_profile") || "null");
  S.progress = loadProgress();
  devHooks();
  buildLegend();
  bindInput();
  spawnNpcs();
  updateWho();
  setMode("walk");
  window.addEventListener("resize", () => S.r.resize());
  if (!S.profile) openRolePicker(true);
  await refreshReports();
  const h = location.hash.slice(1).split(",");
  if (h.includes("demo") && !api.isOnline()) {
    if (h.includes("detail") && S.reports[0]) openDetail(S.reports[0]);
    if (h.includes("report")) openReportForm();
    if (h.includes("missions")) openMissions();
  }
  setInterval(() => { if (api.isOnline()) refreshReports(); }, 60000);
  requestAnimationFrame(loop);
}

function toXYArr(lat, lon) { const p = S.geo.toXY(lat, lon); return [p.x, p.y]; }

function snapStart() {
  // 找最接近目前起點的一條有名字的街道
  let best = null, bd = Infinity;
  for (const r of S.map.roads) {
    if (!r.n || !["tertiary", "residential", "unclassified"].includes(r.k)) continue;
    const d = polylineDist(S.player.x, S.player.y, r.pts);
    if (d < bd) { bd = d; best = r; }
  }
  if (best) {
    const p = pointAlong(best.pts, polyLength(best.pts) / 2);
    S.player.x = S.cam.x = p.x; S.player.y = S.cam.y = p.y;
  }
}

// ---------- 回報資料 ----------
async function refreshReports() {
  try {
    const list = await api.listReports();
    S.reports = list.map((r) => ({ ...r, ...S.geo.toXY(+r.lat, +r.lon) }));
    buildLegend();
  } catch (e) {
    toast("讀取回報失敗：" + e.message);
  }
}

function visibleReports() {
  const since = Date.now() - S.filters.days * 86400000;
  return S.reports.filter((r) => S.filters.cats.has(r.cat) && new Date(r.created).getTime() >= since
    && (S.filters.showResolved || !isResolved(r)));
}
const isResolved = (r) => (+r.resolved || 0) >= RESOLVE_VOTES;

function buildLegend() {
  const el = $("legend");
  el.innerHTML = "";
  const since = Date.now() - S.filters.days * 86400000;
  for (const c of CATEGORIES) {
    const n = S.reports.filter((r) => r.cat === c.id && new Date(r.created).getTime() >= since).length;
    const b = document.createElement("button");
    b.className = "chip" + (S.filters.cats.has(c.id) ? "" : " off");
    b.innerHTML = `<span class="dot" style="background:${c.color}"></span>${c.name}<span class="n">${n}</span>`;
    b.onclick = () => { S.filters.cats.has(c.id) ? S.filters.cats.delete(c.id) : S.filters.cats.add(c.id); buildLegend(); };
    el.appendChild(b);
  }
}

// ---------- 模式：GPS / 步行 ----------
function setMode(mode) {
  S.mode = mode;
  $("btnGps").classList.toggle("on", mode === "gps");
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
    const [w, h] = S.map.size;
    if (p.x < -200 || p.y < -200 || p.x > w + 200 || p.y > h + 200) {
      if (first) { toast("目前不在忠孝里附近，先用步行模式逛逛"); setMode("walk"); }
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

// ---------- 輸入 ----------
function stageParams() {
  const t = S.tilt, w = S.r.w, h = S.r.h;
  return { P: PERSP, th: (TILT_DEG * t * Math.PI) / 180, k: 1 + 0.35 * t, ox: w / 2, oy: h * S.cam.anchorY };
}
// 螢幕座標 → 畫布(未傾斜)座標：CSS perspective + rotateX + scale 的反運算
function unproject(sx, sy) {
  const { P, th, k, ox, oy } = stageParams();
  if (th === 0) return { x: ox + (sx - ox) / k, y: oy + (sy - oy) / k };
  const Ys = sy - oy;
  const Y1 = (Ys * P) / (P * Math.cos(th) + Ys * Math.sin(th));
  const f = P / (P - Y1 * Math.sin(th));
  return { x: ox + (sx - ox) / f / k, y: oy + Y1 / k };
}
function screenToWorld(sx, sy) { const p = unproject(sx, sy); return S.r.toWorld(S.cam, p.x, p.y); }

function bindInput() {
  const cv = $("map");
  const ptrs = new Map();
  let moved = false, pinch0 = null;
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    moved = false;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), s: S.cam.scale };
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
    }
  });
  const up = (e) => {
    const p = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch0 = null;
    if (p && !moved && ptrs.size === 0) onTap(e.clientX, e.clientY);
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", (e) => { ptrs.delete(e.pointerId); pinch0 = null; });
  cv.addEventListener("wheel", (e) => { e.preventDefault(); setScale(S.cam.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, { passive: false });

  // 搖桿
  const joy = $("joystick"), stick = $("stick");
  let joyId = null;
  const joyMove = (e) => {
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const m = Math.hypot(dx, dy), max = r.width / 2 - 10;
    if (m > max) { dx *= max / m; dy *= max / m; }
    stick.style.transform = `translate(${dx}px, ${dy}px)`;
    S.joy = { x: dx / max, y: dy / max };
    S.moveTarget = null;
  };
  joy.addEventListener("pointerdown", (e) => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joyMove(e); });
  joy.addEventListener("pointermove", (e) => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = (e) => { if (e.pointerId !== joyId) return; joyId = null; S.joy = { x: 0, y: 0 }; stick.style.transform = ""; };
  joy.addEventListener("pointerup", joyEnd); joy.addEventListener("pointercancel", joyEnd);

  addEventListener("keydown", (e) => { if (e.target.tagName !== "TEXTAREA" && e.target.tagName !== "INPUT") S.keys.add(e.key.toLowerCase()); });
  addEventListener("keyup", (e) => S.keys.delete(e.key.toLowerCase()));

  $("btnGps").onclick = () => (S.mode === "gps" ? (setMode("walk"), toast("已切換為步行模式")) : startGps());
  $("btnCenter").onclick = () => { S.follow = true; };
  $("btnReport").onclick = () => openReportForm();
  $("btnMissions").onclick = openMissions;
  $("btnMenu").onclick = openMenu;
  $("pickCancel").onclick = () => { S.picking = false; $("pickHint").classList.add("hidden"); openReportForm(S.draft); };
  $("sheetBack").onclick = closeSheet;
}

function setScale(s) { S.cam.scale = Math.max(0.5, Math.min(8, s)); }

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
  // 點到回報圓點？（以未傾斜畫布座標比較）
  const p = unproject(sx, sy);
  let hit = null, hd = 22;
  for (const r of visibleReports()) {
    const s = S.r.toScreen(S.cam, r.x, r.y);
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < hd) { hd = d; hit = r; }
  }
  if (hit) return openDetail(hit);
  let poi = null, pd = 14;
  for (const q of S.map.pois) {
    if (!poiShown(q, S.cam.scale)) continue;
    const s = S.r.toScreen(S.cam, q.x, q.y);
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < pd) { pd = d; poi = q; }
  }
  if (poi) return toast(`${poi.n}・${POI_STYLE[poi.k]?.name || ""}`, POI_STYLE[poi.k]?.color);
  for (const n of S.npcs) {
    const s = S.r.toScreen(S.cam, n.x, n.y);
    if (Math.hypot(s.x - p.x, s.y - (p.y + 12)) < 20) { S.bubble = { npc: n, text: n.line(), until: performance.now() + 3200 }; return; }
  }
  if (S.mode === "walk") { S.moveTarget = w; S.follow = true; }
}

// ---------- NPC 居民 ----------
const NPC_LINES = [
  "早安！", "騎樓的機車又擋住了", "這段晚上有點暗", "樓下的狗一直叫", "看到菸蒂記得回報",
  "巡守隊辛苦了", "今天市場好多人", "孩子上學走這條比較安全", "我也按了「我也遇到」", "有事打 1999",
];
function spawnNpcs() {
  const roads = S.map.roads.filter((r) => r.n && ["residential", "tertiary", "unclassified", "living_street"].includes(r.k)
    && polyLength(r.pts) > 50 && pointInPoly(r.pts[0][0], r.pts[0][1], S.map.boundary));
  for (let i = 0; i < Math.min(9, roads.length); i++) {
    const road = roads[(i * 7) % roads.length];
    const role = ROLES[i % ROLES.length];
    const L = polyLength(road.pts);
    S.npcs.push({
      road, L, s: Math.random() * L, dir: Math.random() < 0.5 ? 1 : -1, speed: 1 + Math.random() * 0.6,
      pause: 0, x: 0, y: 0, t: Math.random() * 3, head: role.head, body: role.body, facing: "down", moving: true,
      line: () => NPC_LINES[Math.floor(Math.random() * NPC_LINES.length)],
    });
  }
}
function updateNpcs(dt) {
  for (const n of S.npcs) {
    n.t += dt;
    if (n.pause > 0) { n.pause -= dt; n.moving = false; }
    else {
      n.moving = true;
      n.s += n.dir * n.speed * dt;
      if (n.s < 0 || n.s > n.L) { n.dir *= -1; n.s = Math.max(0, Math.min(n.L, n.s)); n.pause = 1 + Math.random() * 3; }
    }
    const p = pointAlong(n.road.pts, n.s);
    n.x = p.x; n.y = p.y;
    const dx = p.dx * n.dir, dy = p.dy * n.dir;
    n.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
  }
}

// ---------- 主迴圈 ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render(now);
  requestAnimationFrame(loop);
}

function update(dt) {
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
    if (kx || ky) { S.moveTarget = null; const m = Math.hypot(kx, ky); vx = kx / m; vy = ky / m; }
    else if (S.joy.x || S.joy.y) { vx = S.joy.x; vy = S.joy.y; }
    else if (S.moveTarget) {
      const dx = S.moveTarget.x - pl.x, dy = S.moveTarget.y - pl.y, d = Math.hypot(dx, dy);
      if (d < 1) S.moveTarget = null; else { vx = dx / d; vy = dy / d; }
    }
    pl.x += vx * WALK_SPEED * dt; pl.y += vy * WALK_SPEED * dt;
    const [w, h] = S.map.size;
    pl.x = Math.max(0, Math.min(w, pl.x)); pl.y = Math.max(0, Math.min(h, pl.y));
  }
  const step = Math.hypot(pl.x - ox, pl.y - oy);
  pl.moving = step > 0.02;
  if (pl.moving) pl.facing = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? "right" : "left") : (vy > 0 ? "down" : "up");
  if (step < 30) S.walkAcc += step;
  if (S.walkAcc >= 10) { track("walk", { meters: S.walkAcc }); S.walkAcc = 0; }

  // 騎樓偵測 → 微透視
  const na = nearestArcade(S.map.arcades, pl.x, pl.y);
  const inArcade = na.arcade && na.dist <= ARCADE_ENTER_M ? na.arcade : null;
  if (inArcade !== S.arcade) {
    S.arcade = inArcade;
    const b = $("arcadeBanner");
    if (inArcade) {
      b.textContent = `進入 ${inArcade.n}`;
      b.classList.remove("hidden");
      const key = inArcade.n + inArcade.pts[0].join(",");
      if (!S.arcadesVisited.has(key)) { S.arcadesVisited.add(key); track("arcade"); }
    } else b.classList.add("hidden");
  }
  const tt = S.arcade ? 1 : 0;
  S.tilt += (tt - S.tilt) * Math.min(1, dt * 4);
  if (Math.abs(S.tilt - tt) < 0.002) S.tilt = tt;
  S.cam.anchorY = 0.5 + 0.12 * S.tilt;

  // 任務：到某地點
  for (const m of missionsFor(S.profile?.role, S.progress)) {
    if (m.type !== "visit" || m.done) continue;
    const poi = S.map.pois.find((p) => p.n === m.target);
    if (poi && Math.hypot(poi.x - pl.x, poi.y - pl.y) < 60) track("visit", { target: m.target });
  }

  // 靠近回報點提醒
  for (const r of visibleReports()) {
    if (isResolved(r)) continue;
    const d = Math.hypot(r.x - pl.x, r.y - pl.y);
    if (d < NEAR_ALERT_M && !S.alerted.has(r.id)) {
      S.alerted.add(r.id);
      toast(`前方約 ${Math.round(d)} 公尺：${CAT[r.cat]?.name || "回報"}`, CAT[r.cat]?.color);
      if (S.mode === "gps" && navigator.vibrate) navigator.vibrate(80);
    } else if (d > NEAR_ALERT_M * 2) S.alerted.delete(r.id);
  }
  if (S.route && Math.hypot(S.route.x - pl.x, S.route.y - pl.y) < 10) { toast("已抵達"); S.route = null; }

  updateNpcs(dt);
  if (S.follow) { S.cam.x += (pl.x - S.cam.x) * Math.min(1, dt * 5); S.cam.y += (pl.y - S.cam.y) * Math.min(1, dt * 5); }
}

function render(now) {
  const { P, th, k, ox, oy } = stageParams();
  const st = $("stage");
  st.style.transformOrigin = `${ox}px ${oy}px`;
  st.style.transform = th ? `perspective(${P}px) rotateX(${(th * 180) / Math.PI}deg) scale(${k})` : "";

  S.r.draw(S.cam, { tilt: S.tilt, arcade: S.arcade });
  const ctx = S.r.ctx;
  const sc = (x, y) => S.r.toScreen(S.cam, x, y);
  const t = now / 1000;

  // 導引線
  if (S.route) {
    const a = sc(S.player.x, S.player.y), b = sc(S.route.x, S.route.y);
    ctx.save(); ctx.setLineDash([6, 6]); ctx.lineDashOffset = -t * 20;
    ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
  }
  if (S.moveTarget) {
    const m = sc(S.moveTarget.x, S.moveTarget.y);
    ctx.strokeStyle = "rgba(43,45,66,0.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(m.x, m.y, 6 + Math.sin(t * 6) * 2, 0, Math.PI * 2); ctx.stroke();
  }

  // 回報圓點
  for (const r of visibleReports()) {
    const c = CAT[r.cat]; if (!c) continue;
    const s = sc(r.x, r.y);
    if (s.x < -30 || s.y < -30 || s.x > S.r.w + 30 || s.y > S.r.h + 30) continue;
    const res = isResolved(r);
    const rad = 6 + Math.min(+r.metoo || 0, 6) * 1.3;
    const fresh = Date.now() - new Date(r.created).getTime() < 86400000;
    ctx.save();
    ctx.globalAlpha = res ? 0.4 : 1;
    if (fresh && !res) {
      const ph = (t % 1.6) / 1.6;
      ctx.strokeStyle = c.color; ctx.globalAlpha = 1 - ph; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad + ph * 14, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = c.color; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (res) { ctx.fillStyle = "#fff"; ctx.font = "bold 10px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("✓", s.x, s.y + 0.5); }
    ctx.restore();
  }
  if (S.picking || (S.draft && S.draft.picked && !$("sheet").classList.contains("hidden"))) {
    const d = S.draft; const s = sc(d.x, d.y);
    ctx.fillStyle = CAT[d.cat]?.color || "#2b2d42";
    ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, Math.PI * 2); ctx.fill();
  }

  // 角色（依 y 排序）
  const actors = [...S.npcs.map((n) => ({ ...n, npc: n })), { ...S.player, head: roleOf().head, body: roleOf().body, me: true }]
    .sort((a, b) => a.y - b.y);
  const lift = 1 / Math.max(0.6, Math.cos(th)); // 傾斜時角色看起來仍是站著的
  for (const a of actors) {
    const s = sc(a.x, a.y);
    if (s.x < -30 || s.y < -40 || s.x > S.r.w + 30 || s.y > S.r.h + 40) continue;
    if (a.me && S.mode === "gps" && S.gpsAcc) {
      ctx.fillStyle = "rgba(37,99,235,0.12)";
      ctx.beginPath(); ctx.arc(s.x, s.y, Math.min(S.gpsAcc * S.cam.scale, 160), 0, Math.PI * 2); ctx.fill();
    }
    ctx.save(); ctx.translate(s.x, s.y); ctx.scale(1, lift);
    drawSlime(ctx, 0, 0, { head: a.head, body: a.body, t: a.t, moving: a.moving, facing: a.facing,
      size: a.me ? 1.15 : 0.9, alpha: a.me ? 1 : 0.9 });
    ctx.restore();
  }
  if (S.bubble) {
    if (now > S.bubble.until) S.bubble = null;
    else { const s = sc(S.bubble.npc.x, S.bubble.npc.y); drawBubble(ctx, s.x, s.y, S.bubble.text); }
  }
}

// ---------- 任務 / 貢獻 ----------
function roleOf() { return ROLES.find((r) => r.id === S.profile?.role) || ROLES[0]; }
function track(event, opts) {
  if (!S.profile) return;
  const done = record(S.progress, S.profile.role, event, opts);
  saveProgress(S.progress);
  for (const m of done) toast(`任務完成：${m.text}（+${POINTS.mission}）`, "#16a34a");
  updateWho();
}
function updateWho() {
  $("whoRole").textContent = S.profile ? `${api.anonId()}・${roleOf().name}・${titleFor(S.progress.points)}` : "";
  $("whoPts").textContent = S.profile ? `${S.progress.points} 分` : "";
}

// ---------- 底部面板 ----------
function openSheet(html) {
  $("sheetBody").innerHTML = html;
  $("sheet").classList.remove("hidden"); $("sheetBack").classList.remove("hidden");
  $("sheet").scrollTop = 0;
}
function closeSheet() {
  if (!S.profile) return;  // 第一次必須先選角色
  $("sheet").classList.add("hidden"); $("sheetBack").classList.add("hidden");
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function openRolePicker(first) {
  const cur = S.profile || { role: "resident" };
  openSheet(`
    <h2>${first ? "選一位居民來扮演" : "更換角色"}</h2>
    <div class="role-pick" id="rolePick"></div>
    <button class="btn wide" id="roleOk">開始巡守</button>`);
  let sel = cur.role;
  const box = $("rolePick");
  for (const r of ROLES) {
    const b = document.createElement("button");
    b.className = "opt" + (r.id === sel ? " sel" : "");
    b.appendChild(roleIcon(r));
    b.appendChild(document.createTextNode(r.name));
    b.onclick = () => { sel = r.id; [...box.children].forEach((x) => x.classList.remove("sel")); b.classList.add("sel"); };
    box.appendChild(b);
  }
  $("roleOk").onclick = () => {
    S.profile = { role: sel };
    localStorage.setItem("cw_profile", JSON.stringify(S.profile));
    updateWho(); closeSheet();
    if (first) openHelp();
  };
}

function openMissions() {
  const ms = missionsFor(S.profile?.role, S.progress);
  openSheet(`
    <h2>今日任務・${roleOf().name}</h2>
    ${ms.map((m) => `<div class="mission ${m.done ? "done" : ""}"><span style="flex:1">${m.done ? "✓ " : ""}${esc(m.text)}</span>
      <span class="bar"><i style="width:${(m.value / m.goal) * 100}%"></i></span>
      <span class="muted">${m.value}/${m.goal}</span></div>`).join("")}
    <h3>貢獻值</h3>
    <p>${S.progress.points} 分・${titleFor(S.progress.points)}</p>
    <p class="muted">回報 +${POINTS.report}・確認 +${POINTS.confirm}・完成任務 +${POINTS.mission}</p>
    <button class="btn wide alt" id="mClose">關閉</button>`);
  $("mClose").onclick = closeSheet;
}

function openMenu() {
  openSheet(`
    <h2>選單</h2>
    <button class="menu-item" id="mWhisper">悄悄話</button>
    <button class="menu-item" id="mRole">更換角色</button>
    <button class="menu-item" id="mFilter">篩選回報</button>
    <button class="menu-item" id="mHelp">怎麼玩</button>
    <button class="menu-item" id="mIcons">圖示說明</button>
    <button class="menu-item" id="mAbout">資料來源</button>
    <button class="btn wide alt" id="mClose">關閉</button>`);
  $("mWhisper").onclick = () => openWhisper();
  $("mRole").onclick = () => openRolePicker(false);
  $("mFilter").onclick = openFilter;
  $("mHelp").onclick = openHelp;
  $("mIcons").onclick = openIcons;
  $("mAbout").onclick = () => openSheet(`<h2>資料來源</h2>
    <p>${esc(S.map.attribution)}</p>
    <p class="muted">騎樓範圍為依道路與建物推算，可能與現場不同。</p>
    <p class="muted">${api.isOnline() ? "回報資料儲存於社區共用試算表。" : "單機模式：回報只存在這支手機。"}</p>
    <button class="btn wide alt" onclick="document.getElementById('sheetBack').click()">關閉</button>`);
  $("mClose").onclick = closeSheet;
}

function openIcons() {
  openSheet(`
    <h2>圖示說明</h2>
    <h3>地標</h3><div id="iconList"></div>
    <h3>回報類別</h3>
    <div class="grid">${CATEGORIES.map((c) => `<div class="row"><span class="dot" style="background:${c.color}"></span>${c.name}</div>`).join("")}</div>
    <button class="btn wide alt" id="iClose">關閉</button>`);
  const box = $("iconList");
  for (const [k, st] of Object.entries(POI_STYLE)) {
    if (st.minor) continue;
    const row = document.createElement("div");
    row.className = "row"; row.style.margin = "6px 0";
    const c = document.createElement("canvas");
    c.width = 24; c.height = 24;
    drawPoiIcon(c.getContext("2d"), k, 12, 12, 9);
    row.appendChild(c); row.appendChild(document.createTextNode(st.name));
    box.appendChild(row);
  }
  $("iClose").onclick = closeSheet;
}

function openFilter() {
  openSheet(`
    <h2>篩選回報</h2>
    <h3>時間</h3>
    <div class="row" id="fDays">${[7, 30, 90, 365].map((d) => `<button class="seg ${S.filters.days === d ? "sel" : ""}" data-d="${d}">${d === 365 ? "一年" : d + " 天"}</button>`).join("")}</div>
    <h3>已改善的回報</h3>
    <div class="row" id="fRes"><button class="seg ${S.filters.showResolved ? "sel" : ""}" data-v="1">顯示</button><button class="seg ${!S.filters.showResolved ? "sel" : ""}" data-v="0">隱藏</button></div>
    <button class="btn wide" id="fOk">完成</button>`);
  $("fDays").onclick = (e) => { const d = e.target.dataset.d; if (!d) return; S.filters.days = +d; [...$("fDays").children].forEach((b) => b.classList.toggle("sel", b === e.target)); };
  $("fRes").onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; S.filters.showResolved = v === "1"; [...$("fRes").children].forEach((b) => b.classList.toggle("sel", b === e.target)); };
  $("fOk").onclick = () => { buildLegend(); closeSheet(); };
}

function openHelp() {
  openSheet(`
    <h2>怎麼玩</h2>
    <p>・開 <b>GPS</b>，角色會跟著你在忠孝里走；沒開就用左下搖桿或點地圖移動。</p>
    <p>・走進騎樓或室內人行道，畫面會轉成立體視角。</p>
    <p>・看到二手菸、狗吠、路燈昏暗、人行道雜物等，按「＋ 回報」。</p>
    <p>・點地圖上的圓點：按「我也遇到」累積證據，或照「處理方式」直接撥電話。</p>
    <p>・靠近有回報的地點時會提醒你。</p>
    <button class="btn wide" id="hOk">知道了</button>`);
  $("hOk").onclick = closeSheet;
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
  const inside = pointInPoly(x, y, S.map.boundary) ? "" : "（里界外）";
  const s = formatAddr(a);
  if (s) return s + (a.no ? "" : "附近") + inside;
  return nearRoad(x, y);
}

function nearRoad(x, y) {
  const g = guessAddress(x, y);
  const inside = pointInPoly(x, y, S.map.boundary) ? "" : "（里界外）";
  return (g.road ? formatAddr(g) + "附近" : "忠孝里") + inside;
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
    <h2>回報社區問題</h2>
    <div class="grid" id="rCats">${CATEGORIES.map((c) => `<button class="opt ${d.cat === c.id ? "sel" : ""}" data-c="${c.id}"><span class="dot" style="background:${c.color}"></span>${c.name}</button>`).join("")}</div>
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
  $("rCats").onclick = (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    d.cat = b.dataset.c;
    [...$("rCats").children].forEach((x) => x.classList.toggle("sel", x === b));
    $("rSend").disabled = false;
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
  $("rSend").onclick = async () => {
    syncAddr();
    const at = new Date(d.at);
    if (isNaN(at)) { $("rErr").textContent = "請選擇發生時間"; return; }
    if (at.getTime() > Date.now() + 5 * 60000) { $("rErr").textContent = "發生時間不能在未來"; return; }
    if (at.getTime() < Date.now() - 365 * 86400000) { $("rErr").textContent = "只能回報一年內的事"; return; }
    const ll = S.geo.toLatLon(d.x, d.y);
    $("rSend").disabled = true; $("rSend").textContent = "送出中…";
    try {
      await api.addReport({ cat: d.cat, at: at.toISOString(), freq: d.freq, lat: +ll.lat.toFixed(6), lon: +ll.lon.toFixed(6),
        road: a.road, lane: a.lane, alley: a.alley, no: a.no, sub: a.sub, floor: a.floor });
      track("report", { cat: d.cat });
      S.draft = null;
      closeSheet();
      toast(`已回報：${CAT[d.cat].name}（+${POINTS.report}）`, CAT[d.cat].color);
      await refreshReports();
    } catch (e) {
      $("rErr").textContent = e.message;
      $("rSend").disabled = false; $("rSend").textContent = "送出";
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

function contactRows(c) {
  return c.actions.map((a) => {
    const item = a.local ? LOCAL_CONTACTS[a.local] : a;
    if (item?.url) return `<a class="tel" href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.label)}<b>開啟網站</b></a>`;
    if (!item || !item.tel) return "";
    const shown = formatTel(item.tel);
    return `<a class="tel" href="tel:${item.tel}">${esc(item.label)}<b>${shown}</b></a>`;
  }).join("");
}

export function formatTel(t) {
  if (/^0800\d{6}$/.test(t)) return t.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1-$2-$3");
  if (/^02\d{8}$/.test(t)) return t.replace(/^(\d{2})(\d{4})(\d{4})$/, "$1-$2-$3");
  if (/^09\d{8}$/.test(t)) return t.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1-$2-$3");
  return t;
}

function nearbySame(r) {
  return S.reports.filter((o) => o.cat === r.cat && Math.hypot(o.x - r.x, o.y - r.y) < 50
    && Date.now() - new Date(o.created).getTime() < 30 * 86400000);
}

function complaintText(r) {
  const c = CAT[r.cat];
  const list = nearbySame(r);
  const n = list.length + list.reduce((s, o) => s + (+o.metoo || 0), 0);
  const hours = {};
  for (const o of list) { const h = new Date(o.at || o.created).getHours(); if (!isNaN(h)) hours[h] = (hours[h] || 0) + 1; }
  const top = Object.entries(hours).sort((a, b) => b[1] - a[1])[0];
  const freqN = (id) => list.filter((o) => o.freq === id).length;
  const freqText = [["daily", "幾乎每天"], ["weekly", "每週數次"]].map(([id, name]) => freqN(id) ? `${freqN(id)} 筆表示${name}` : "").filter(Boolean).join("、");
  return `新北市汐止區忠孝里 ${placeText(r.x, r.y, r)}（約 ${(+r.lat).toFixed(5)}, ${(+r.lon).toFixed(5)}）` +
    `近 30 天社區居民回報「${c.name}」共 ${n} 人次` +
    (r.at ? `，最近一次發生於 ${fmtTime(r.at)}` : "") +
    (top && list.length > 1 ? `，多在 ${top[0]} 時前後發生` : "") +
    (freqText ? `，其中 ${freqText}` : "") + "。請協助查處，謝謝。";
}

function openDetail(r) {
  const c = CAT[r.cat];
  const freq = FREQ_OPTIONS.find((w) => w.id === r.freq)?.name || "";
  const vbtn = (k, label) => `<button data-v="${k}" class="${api.hasVoted(r.id, k) ? "done" : ""}"><span>${+r[k] || 0}</span>${label}</button>`;
  openSheet(`
    <h2><span class="dot" style="background:${c.color}"></span>${c.name}${isResolved(r) ? '<span class="muted">・已改善</span>' : ""}</h2>
    <p>${esc(placeText(r.x, r.y, r))}</p>
    <p class="muted">${r.at ? "發生於 " + fmtTime(r.at) : ""}${freq ? "・" + freq : ""}・${ago(r.created)}回報</p>
    <div class="stats" id="dVotes">${vbtn("metoo", "我也遇到")}${vbtn("called", "我已通報")}${vbtn("resolved", "已改善")}</div>
    <h3>處理方式</h3>
    <p>${esc(c.tips)}</p>
    ${contactRows(c)}
    <div class="row" style="margin-top:10px">
      <button class="btn alt" id="dCopy">複製陳情內容</button>
      <button class="btn alt" id="dGo">在地圖上帶我去</button>
      <button class="btn alt" id="dWhisper">悄悄話</button>
    </div>
    <p class="muted" style="margin-top:8px">附近 50 公尺內 30 天有 ${nearbySame(r).length} 筆同類回報</p>`);
  $("dVotes").onclick = async (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    const k = b.dataset.v;
    if (api.hasVoted(r.id, k)) return;
    try {
      const upd = await api.vote(r.id, k);
      r[k] = upd ? upd[k] : (+r[k] || 0) + 1;
      if (k !== "called") track("confirm", { cat: r.cat });
      openDetail(r);
      refreshReports();
    } catch (err) { toast(err.message); }
  };
  $("dCopy").onclick = async () => {
    const text = complaintText(r);
    try { await navigator.clipboard.writeText(text); toast("已複製，可貼到 1999 線上陳情"); }
    catch { prompt("複製以下內容", text); }
  };
  $("dWhisper").onclick = () => openWhisper(r);
  $("dGo").onclick = () => { S.route = { x: r.x, y: r.y }; S.follow = true; closeSheet(); };
}

// ---------- 悄悄話（只有管理者看得到）----------
function openWhisper(about = null) {
  const sent = api.myWhispers().slice().reverse();
  const where = about ? `${CAT[about.cat]?.name || ""}・${placeText(about.x, about.y, about)}` : "";
  openSheet(`
    <h2>悄悄話</h2>
    <p class="muted">只有管理者看得到・你的 ID：<b>${api.anonId()}</b></p>
    ${about ? `<p class="muted">關於：${esc(where)}</p>` : ""}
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
      await api.sendWhisper($("wText").value, about);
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
function devHooks() {
  const h = location.hash.slice(1).split(",");
  if (!h.includes("demo") || api.isOnline()) return;
  if (!S.profile) { S.profile = { role: "patrol" }; localStorage.setItem("cw_profile", JSON.stringify(S.profile)); }
  if (!localStorage.getItem("cw_reports_v1")) {
    const now = Date.now();
    const sample = CATEGORIES.map((c, i) => {
      const a = (i / CATEGORIES.length) * Math.PI * 2;
      const ll = S.geo.toLatLon(S.player.x + Math.cos(a) * (40 + i * 12), S.player.y + Math.sin(a) * (40 + i * 12));
      const xy = S.geo.toXY(ll.lat, ll.lon), g = guessAddress(xy.x, xy.y);
      return { id: "D" + i, created: new Date(now - i * 7200000).toISOString(), at: new Date(now - i * 7200000 - 1800000).toISOString(),
        freq: FREQ_OPTIONS[i % FREQ_OPTIONS.length].id, cat: c.id, lat: ll.lat, lon: ll.lon,
        road: g.road, lane: g.lane, alley: g.alley, no: i % 3 ? String(10 + i) : "", sub: i % 2 ? "2" : "", floor: i % 3 ? String(i) : "",
        metoo: i % 4, called: i % 2, resolved: i === 6 ? 2 : 0 };
    });
    localStorage.setItem("cw_reports_v1", JSON.stringify(sample));
  }
  if (h.includes("arcade")) {
    const mid = (x) => pointAlong(x.pts, polyLength(x.pts) / 2);
    const a = S.map.arcades.filter((x) => x.src === "auto" && pointInPoly(mid(x).x, mid(x).y, S.map.boundary))
      .sort((p, q) => polyLength(q.pts) - polyLength(p.pts))[0];
    const p = pointAlong(a.pts, polyLength(a.pts) / 2);
    S.player.x = S.cam.x = p.x; S.player.y = S.cam.y = p.y;
  }
}

window.__cw = S; // 方便除錯 / 測試
window.__cwt = { unproject, screenToWorld, formatTel, openWhisper, formatAddr, guessAddress, fmtTime, openIcons, openReportForm, openDetail, visibleReports };
init();
