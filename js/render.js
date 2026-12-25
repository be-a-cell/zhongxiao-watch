// 地圖繪製：俯視為主；tilt > 0 時建物長出牆面、騎樓出現柱子（配合 CSS 透視傾斜）。
import { bbox, polyLength, pointAlong } from "./geo.js";

const AREA_COLOR = {
  residential: "#e6e0d2", commercial: "#ecdcd2", industrial: "#ddd9e4", grass: "#c8e2b4", park: "#bfe0ad",
  pitch: "#b3d9a3", water: "#9cc8ec", parking: "#dcdcdc", school: "#f2e6b8", cemetery: "#d0dac6",
  railway: "#ddd2d2", plaza: "#e7e7d8", market: "#f0d2b4",
};
const ROAD_COLOR = { motorway: "#f6c26b", motorway_link: "#f6c26b", primary: "#fde8a8", primary_link: "#fde8a8" };
// 地標圖示：重要地標（學校、醫療、愛心商店、警察、里辦）縮小地圖時也顯示
export const POI_STYLE = {
  school: { color: "#2563eb", name: "學校", key: true },
  clinic: { color: "#dc2626", name: "醫療（醫院、診所、藥局）", key: true },
  care: { color: "#ec4899", name: "愛心商店（便利商店）", key: true },
  police: { color: "#1e3a8a", name: "派出所", key: true, always: true },
  chief: { color: "#0f766e", name: "里長辦公處", key: true, always: true, ch: "里" },
  community: { color: "#16a34a", name: "活動中心", key: true },
  temple: { color: "#b45309", name: "廟宇", ch: "廟" },
  market: { color: "#ea580c", name: "市場", ch: "市" },
  store: { color: "#64748b", name: "超市", ch: "超" },
  toilet: { color: "#0891b2", name: "廁所", ch: "廁" },
  public: { color: "#64748b", name: "郵局", ch: "郵" },
  bank: { color: "#94a3b8", name: "銀行", ch: "銀", minor: true },
  bike: { color: "#94a3b8", name: "YouBike", ch: "車", minor: true },
  food: { color: "#94a3b8", name: "餐飲", ch: "食", minor: true },
};

export function poiShown(p, s) {
  const st = POI_STYLE[p.k];
  if (!st) return false;
  return st.always || (st.key ? s >= 1.1 : st.minor ? s >= 4 : s >= 2.6);
}

export function drawPoiIcon(ctx, k, x, y, r = 9) {
  const st = POI_STYLE[k] || { color: "#94a3b8", ch: "•" };
  ctx.save();
  ctx.fillStyle = st.color; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "#fff";
  const u = r / 9;
  if (k === "clinic") {                     // 十字
    ctx.fillRect(x - 1.6 * u, y - 5 * u, 3.2 * u, 10 * u);
    ctx.fillRect(x - 5 * u, y - 1.6 * u, 10 * u, 3.2 * u);
  } else if (k === "care") {                // 愛心
    ctx.beginPath();
    ctx.moveTo(x, y + 4.5 * u);
    ctx.bezierCurveTo(x - 7 * u, y - 1 * u, x - 3.5 * u, y - 6.5 * u, x, y - 2.5 * u);
    ctx.bezierCurveTo(x + 3.5 * u, y - 6.5 * u, x + 7 * u, y - 1 * u, x, y + 4.5 * u);
    ctx.fill();
  } else if (k === "school" || k === "community") {  // 房子（學校加旗子）
    ctx.beginPath(); ctx.moveTo(x - 5.5 * u, y - 0.5 * u); ctx.lineTo(x, y - 5 * u); ctx.lineTo(x + 5.5 * u, y - 0.5 * u); ctx.fill();
    ctx.fillRect(x - 4 * u, y - 0.5 * u, 8 * u, 5 * u);
    ctx.fillStyle = st.color; ctx.fillRect(x - 1.2 * u, y + 1.5 * u, 2.4 * u, 3 * u);
    if (k === "school") {
      ctx.fillStyle = "#fff"; ctx.fillRect(x + 3 * u, y - 7.5 * u, 0.9 * u, 4 * u);
      ctx.beginPath(); ctx.moveTo(x + 3.9 * u, y - 7.5 * u); ctx.lineTo(x + 6.5 * u, y - 6.5 * u); ctx.lineTo(x + 3.9 * u, y - 5.5 * u); ctx.fill();
    }
  } else if (k === "police") {              // 星
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = (i % 2 ? 2.4 : 5.5) * u;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
  } else {
    ctx.font = `${Math.round(11 * u)}px "Cubic11", system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(st.ch || "•", x, y + 0.5);
  }
  ctx.restore();
}

export class MapRenderer {
  constructor(canvas, map) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.map = map;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const list of [map.areas, map.buildings, map.roads, map.rails, map.streams, map.arcades]) {
      for (const o of list) o.bb = bbox(o.pts);
    }
    map.buildings.sort((a, b) => a.bb[3] - b.bb[3]);
    this.labels = this.buildLabels();
    this.resize();
  }

  // 外圍底圖：臺灣通用電子地圖圖磚（只在街道圖範圍外顯示，看得到才下載）
  setBasemap(info, toXY) {
    const n = 2 ** info.z, lon = (x) => (x / n) * 360 - 180;
    const lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    this.tiles = [];
    for (let x = info.x0; x <= info.x1; x++) {
      for (let y = info.y0; y <= info.y1; y++) {
        const a = toXY(lat(y), lon(x)), b = toXY(lat(y + 1), lon(x + 1));
        this.tiles.push({ url: `tiles/emap/${info.z}/${x}/${y}.jpg`, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, img: null });
      }
    }
  }

  resize() {
    // offsetWidth：不受 CSS 透視變形影響
    this.w = this.canvas.offsetWidth; this.h = this.canvas.offsetHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  buildLabels() {
    const best = new Map();
    for (const r of this.map.roads) {
      if (!r.n || ["footway", "service", "steps", "path"].includes(r.k)) continue;
      const L = polyLength(r.pts);
      if (!best.has(r.n) || best.get(r.n).L < L) best.set(r.n, { L, r });
    }
    return [...best.values()].filter((v) => v.L > 40).map(({ L, r }) => {
      const p = pointAlong(r.pts, L / 2);
      let ang = Math.atan2(p.dy, p.dx);
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
      return { x: p.x, y: p.y, ang, n: r.n, main: ["primary", "tertiary", "motorway"].includes(r.k) };
    });
  }

  // cam: {x, y, scale(px/m), anchorY(0..1), rot(弧度，地圖旋轉；0 = 上方指北)}
  // 螢幕 = R(rot)·(世界 − 相機)·scale + (寬/2, 高·anchorY)
  view(cam) {
    const s = cam.scale, rot = cam.rot || 0, cos = Math.cos(rot), sin = Math.sin(rot);
    const cx = this.w / 2, cy = this.h * cam.anchorY;
    const v = { s, cos, sin, cam, cx, cy };
    const corners = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(([a, b]) => this.toWorldV(v, a, b));
    const m = 30 + 40 / Math.max(s, 0.5);
    v.x0 = Math.min(...corners.map((p) => p.x)) - m; v.x1 = Math.max(...corners.map((p) => p.x)) + m;
    v.y0 = Math.min(...corners.map((p) => p.y)) - m; v.y1 = Math.max(...corners.map((p) => p.y)) + m;
    return v;
  }

  toScreenV(v, x, y) {
    const dx = x - v.cam.x, dy = y - v.cam.y;
    return { x: v.s * (v.cos * dx - v.sin * dy) + v.cx, y: v.s * (v.sin * dx + v.cos * dy) + v.cy };
  }

  toWorldV(v, sx, sy) {
    const ux = (sx - v.cx) / v.s, uy = (sy - v.cy) / v.s;
    return { x: v.cam.x + v.cos * ux + v.sin * uy, y: v.cam.y - v.sin * ux + v.cos * uy };
  }

  toScreen(cam, x, y) { return this.toScreenV(this.view(cam), x, y); }
  toWorld(cam, sx, sy) { return this.toWorldV(this.view(cam), sx, sy); }

  draw(cam, state = {}) {
    const { ctx } = this;
    const v = this.view(cam);
    const vis = (o) => !(o.bb[2] < v.x0 || o.bb[0] > v.x1 || o.bb[3] < v.y0 || o.bb[1] > v.y1);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#efece3";
    ctx.fillRect(0, 0, this.w, this.h);
    {
      const d = this.dpr, a = v.s * v.cos, b = v.s * v.sin, o = this.toScreenV(v, 0, 0);
      ctx.setTransform(d * a, d * b, -d * b, d * a, d * o.x, d * o.y);
    }
    const px = 1 / v.s;  // 1 螢幕像素 = px 公尺

    const path = (pts, close) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (close) ctx.closePath();
    };

    // 街道圖範圍外：電子地圖
    if (this.tiles) {
      const [W, H] = this.map.size;
      ctx.save();
      ctx.beginPath();
      ctx.rect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      ctx.rect(0, 0, W, H);
      ctx.clip("evenodd");
      for (const t of this.tiles) {
        if (t.x + t.w < v.x0 || t.x > v.x1 || t.y + t.h < v.y0 || t.y > v.y1) continue;
        if (!t.img) { t.img = new Image(); t.img.src = t.url; }
        if (t.img.complete && t.img.naturalWidth) ctx.drawImage(t.img, t.x, t.y, t.w + 0.5, t.h + 0.5);
      }
      ctx.fillStyle = "rgba(239,236,227,0.25)";
      ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      ctx.restore();
    }

    // 面
    for (const a of this.map.areas) {
      if (!vis(a)) continue;
      ctx.fillStyle = AREA_COLOR[a.k] || "#e0e0e0";
      path(a.pts, true); ctx.fill();
    }
    ctx.strokeStyle = "#8cc0ea"; ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const w of this.map.streams) { if (!vis(w)) continue; ctx.lineWidth = 3; path(w.pts); ctx.stroke(); }

    // 道路：先描邊再填色
    const roads = this.map.roads.filter(vis).sort((a, b) => (a.br || 0) - (b.br || 0) || a.w - b.w);
    for (const r of roads) {
      if (r.ug) continue;
      ctx.strokeStyle = r.w < 3 ? "rgba(0,0,0,0)" : "#c9c0ae";
      ctx.lineWidth = r.w + 1.2; path(r.pts); ctx.stroke();
    }
    for (const r of roads) {
      if (r.ug) continue;
      if (r.w < 3) {
        ctx.strokeStyle = "#cbbfa6"; ctx.lineWidth = Math.max(r.w * 0.6, px * 1.5);
        ctx.setLineDash(r.k === "steps" ? [0.6, 0.6] : []);
      } else {
        ctx.strokeStyle = ROAD_COLOR[r.k] || "#ffffff"; ctx.lineWidth = r.w; ctx.setLineDash([]);
      }
      path(r.pts); ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const r of this.map.rails) {
      if (!vis(r)) continue;
      ctx.strokeStyle = r.k === "construction" ? "#b9a3a3" : "#6b7280";
      ctx.lineWidth = r.k === "platform" ? 4 : 1.6;
      ctx.setLineDash(r.k === "rail" ? [4, 3] : []);
      path(r.pts); ctx.stroke();
    }
    ctx.setLineDash([]);

    // 騎樓 / 室內人行道
    const activeArcade = state.arcade;
    for (const a of this.map.arcades) {
      if (!vis(a)) continue;
      const on = a === activeArcade;
      ctx.strokeStyle = on ? "rgba(234,88,12,0.55)" : "rgba(180,120,70,0.28)";
      ctx.lineWidth = 3.2; path(a.pts); ctx.stroke();
    }

    // 里界：外面調暗
    const b = this.map.boundary;
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.x0 - 50, v.y0 - 50, v.x1 - v.x0 + 100, v.y1 - v.y0 + 100);
    path(b, true);
    ctx.fillStyle = "rgba(60,60,70,0.16)";
    ctx.fill("evenodd");
    ctx.restore();
    ctx.strokeStyle = "#2563eb"; ctx.lineWidth = px * 3; ctx.setLineDash([px * 10, px * 6]);
    path(b, true); ctx.stroke(); ctx.setLineDash([]);

    // 建物（傾斜時長出牆面，牆面朝螢幕上方長）
    const deg = state.tiltDeg || 0;
    const k = deg > 0.5 ? 0.6 * Math.tan((deg * Math.PI) / 180) : 0;
    const ux = -v.sin, uy = -v.cos;                 // 螢幕「上」在世界座標的方向
    let blds = this.map.buildings;
    if (k) {
      // 依螢幕深度排序（遠的先畫）；地圖角度沒變就沿用上次的順序
      const key = Math.round(Math.atan2(v.sin, v.cos) * 50);
      if (this._depthKey !== key) {
        const depth = (o) => { let m = -Infinity; for (const [x, y] of o.pts) m = Math.max(m, v.sin * x + v.cos * y); return m; };
        this._depthSorted = blds.map((o) => [depth(o), o]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
        this._depthKey = key;
      }
      blds = this._depthSorted;
    }
    blds = blds.filter(vis);
    for (const bd of blds) {
      const hM = Math.min(bd.lv || 4, 8) * 3;      // 公尺
      const lift = hM * k;
      if (lift > 0.3) {
        const lx = ux * lift, ly = uy * lift;
        ctx.fillStyle = "#a89c88";
        const p = bd.pts;
        for (let i = 0; i < p.length - 1; i++) {
          ctx.beginPath();
          ctx.moveTo(p[i][0], p[i][1]); ctx.lineTo(p[i + 1][0], p[i + 1][1]);
          ctx.lineTo(p[i + 1][0] + lx, p[i + 1][1] + ly); ctx.lineTo(p[i][0] + lx, p[i][1] + ly);
          ctx.closePath(); ctx.fill();
        }
        ctx.save(); ctx.translate(lx, ly);
      }
      ctx.fillStyle = "#cdbfa8"; ctx.strokeStyle = "#a3957f"; ctx.lineWidth = px;
      path(bd.pts, true); ctx.fill(); ctx.stroke();
      if (lift > 0.3) ctx.restore();
    }

    // 騎樓柱子（傾斜時）
    if (k > 0.03) {
      const ph = 3.2 * k / 0.44;
      ctx.strokeStyle = `rgba(120,96,70,${Math.min(0.8, k * 1.8)})`; ctx.lineWidth = 0.7; ctx.lineCap = "butt";
      for (const a of this.map.arcades) {
        if (!vis(a)) continue;
        const L = polyLength(a.pts);
        ctx.beginPath();
        for (let t = 0; t < L; t += 5) {
          const p = pointAlong(a.pts, t);
          ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + ux * ph, p.y + uy * ph);
        }
        ctx.stroke();
      }
    }

    // 文字（固定螢幕大小）
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (v.s >= 1.2) {
      ctx.font = `12px "Cubic11", system-ui, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const l of this.labels) {
        if (!l.main && v.s < 2) continue;
        const { x: sx, y: sy } = this.toScreenV(v, l.x, l.y);
        if (sx < -80 || sx > this.w + 80 || sy < -20 || sy > this.h + 20) continue;
        let ang = l.ang + (cam.rot || 0);
        while (ang > Math.PI / 2) ang -= Math.PI;
        while (ang < -Math.PI / 2) ang += Math.PI;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.strokeText(l.n, 0, 0);
        ctx.fillStyle = "#5b5345"; ctx.fillText(l.n, 0, 0);
        ctx.restore();
      }
    }
    // 地標圖示：一般地標先畫，重要地標畫在上面，里長辦公處與派出所最上面
    const rank = (p) => (POI_STYLE[p.k]?.always ? 2 : POI_STYLE[p.k]?.key ? 1 : 0);
    const pois = this.map.pois.filter((p) => poiShown(p, v.s))
      .sort((a, b) => rank(a) - rank(b));
    ctx.font = `11px "Cubic11", system-ui, sans-serif`;
    for (const p of pois) {
      const { x: sx, y: sy } = this.toScreenV(v, p.x, p.y);
      if (sx < -20 || sx > this.w + 20 || sy < -20 || sy > this.h + 20) continue;
      const st = POI_STYLE[p.k], key = st?.key;
      drawPoiIcon(ctx, p.k, sx, sy, st?.always ? 11 : key ? 9 : 7);
      if (st?.always || (key && v.s >= 2.6) || v.s >= 5) {
        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.strokeText(p.n, sx + 12, sy);
        ctx.fillStyle = "#3f3a30"; ctx.fillText(p.n, sx + 12, sy);
      }
    }
    return v;
  }
}
