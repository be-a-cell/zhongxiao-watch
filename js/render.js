// 地圖繪製：俯視為主；tilt > 0 時建物長出牆面、騎樓出現柱子（配合 CSS 透視傾斜）。
// 汐止區分塊地圖：只下載畫面附近的分塊（data/chunks），離太遠的分塊會釋放，手機記憶體不會一直變大。
// 縮小看全區時只畫電子地圖圖磚與里界。
import { bbox, polyLength, pointAlong } from "./geo.js";

const AREA_COLOR = {
  residential: "#e6e0d2", commercial: "#ecdcd2", industrial: "#ddd9e4", grass: "#c8e2b4", park: "#bfe0ad",
  pitch: "#b3d9a3", water: "#9cc8ec", parking: "#dcdcdc", school: "#f2e6b8", cemetery: "#d0dac6",
  railway: "#ddd2d2", plaza: "#e7e7d8", market: "#f0d2b4",
};
const ROAD_COLOR = { motorway: "#f6c26b", motorway_link: "#f6c26b", trunk: "#f6c26b", trunk_link: "#f6c26b", primary: "#fde8a8", primary_link: "#fde8a8" };
const MINOR_ROAD = new Set(["footway", "path", "steps", "cycleway", "track", "service"]);
const LAYERS = ["roads", "buildings", "areas", "rails", "streams", "arcades", "pois", "labels"];
// 同一個圖徵在不同分塊裡共用一個 id（地標、標籤只在一個分塊）
const fid = (l, k, o) => (o.i != null ? `${l}:${o.i}` : `${l}:${k}:${o.x},${o.y}`);
export const VEC_SCALE = 0.55;     // 比這個大才畫街道圖（px/公尺）
const MAX_CHUNKS = 160;            // 最多留幾個分塊在記憶體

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
  if (st.always) return s >= 0.22 || p.pin;
  return st.key ? s >= 1.1 : st.minor ? s >= 4 : s >= 2.6;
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
  // map: data/map.json；opt.villages: [{name, rings, bb, lx, ly}]、opt.town: [ring]（地圖座標）
  constructor(canvas, map, opt = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.map = map;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.villages = opt.villages || [];
    this.town = opt.town || [];
    this.highlight = "";
    this.chunkSet = new Set(map.chunks || []);
    this.loaded = new Map();    // key → { data, used }
    this.pending = new Map();
    this.feats = new Map();     // `${layer}:${i}` → { o, refs }
    this.statics = Object.fromEntries(LAYERS.map((l) => [l, []]));
    this.version = 0;
    this.onLoad = null;
    for (const l of LAYERS) map[l] = [];
    this.resize();
  }

  // 固定資料（里長辦公處、派出所、手動騎樓）：不會被釋放
  addStatic(layer, items) {
    for (const o of items) { if (o.pts) o.bb = o.bb || bbox(o.pts); this.statics[layer].push(o); }
    this.rebuild();
  }

  rebuild() {
    const out = Object.fromEntries(LAYERS.map((l) => [l, [...this.statics[l]]]));
    for (const [k, f] of this.feats) out[k.slice(0, k.indexOf(":"))].push(f.o);
    for (const l of LAYERS) this.map[l] = out[l];
    this.version++;
    this._depthKey = null;
  }

  chunkKeysFor(x0, y0, x1, y1, margin = 1) {
    const C = this.map.chunk, keys = [];
    for (let cx = Math.floor(x0 / C) - margin; cx <= Math.floor(x1 / C) + margin; cx++) {
      for (let cy = Math.floor(y0 / C) - margin; cy <= Math.floor(y1 / C) + margin; cy++) {
        const k = `${cx}_${cy}`;
        if (this.chunkSet.has(k)) keys.push(k);
      }
    }
    return keys;
  }

  // 載入某範圍的分塊；回傳 Promise（全部載完）
  async loadArea(x0, y0, x1, y1, margin = 1) {
    await Promise.all(this.chunkKeysFor(x0, y0, x1, y1, margin).map((k) => this.loadChunk(k)));
  }

  loadChunk(k) {
    if (this.loaded.has(k)) { this.loaded.get(k).used = performance.now(); return Promise.resolve(); }
    if (this.pending.has(k)) return this.pending.get(k);
    const job = (async () => {
      try {
        const res = await fetch(`data/chunks/${k}.json`);
        const data = await res.json();
        for (const l of LAYERS) {
          for (const o of data[l] || []) {
            if (o.pts) o.bb = bbox(o.pts);
            const id = fid(l, k, o);
            const f = this.feats.get(id);
            if (f) f.refs++; else this.feats.set(id, { o, refs: 1 });
          }
        }
        this.loaded.set(k, { data, used: performance.now() });
        this.evict();
        this.rebuild();
        if (this.onLoad) this.onLoad(k);
      } catch { /* 網路不穩：下次畫面需要時再試 */ }
      finally { this.pending.delete(k); }
    })();
    this.pending.set(k, job);
    return job;
  }

  evict() {
    if (this.loaded.size <= MAX_CHUNKS) return;
    const old = [...this.loaded.entries()].sort((a, b) => a[1].used - b[1].used).slice(0, this.loaded.size - MAX_CHUNKS);
    for (const [k, { data }] of old) {
      for (const l of LAYERS) {
        for (const o of data[l] || []) {
          const id = fid(l, k, o);
          const f = this.feats.get(id);
          if (f && --f.refs <= 0) this.feats.delete(id);
        }
      }
      this.loaded.delete(k);
    }
  }

  // 底圖：臺灣通用電子地圖圖磚（z12–z15），依縮放選層級
  setBasemap(info, toXY) {
    const lon = (x, n) => (x / n) * 360 - 180;
    const lat = (y, n) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    this.tiles = {};
    for (const [z, r] of Object.entries(info.zooms)) {
      const n = 2 ** z, list = [];
      for (let x = r.x0; x <= r.x1; x++) {
        for (let y = r.y0; y <= r.y1; y++) {
          const a = toXY(lat(y, n), lon(x, n)), b = toXY(lat(y + 1, n), lon(x + 1, n));
          list.push({ url: `tiles/emap/${z}/${x}/${y}.jpg`, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, img: null });
        }
      }
      this.tiles[z] = { list, ppm: 256 / list[0].w };   // 圖磚每公尺幾像素
    }
    this.zooms = Object.keys(this.tiles).map(Number).sort((a, b) => a - b);
  }

  resize() {
    // offsetWidth：不受 CSS 透視變形影響
    this.w = this.canvas.offsetWidth; this.h = this.canvas.offsetHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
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

  drawTiles(v, vector) {
    if (!this.tiles) return;
    const { ctx } = this;
    const need = v.s * this.dpr * 0.6;
    let z = this.zooms.find((q) => this.tiles[q].ppm >= need) ?? this.zooms[this.zooms.length - 1];
    const drawZ = (zz, onlyLoaded) => {
      let missing = false;
      for (const t of this.tiles[zz].list) {
        if (t.x + t.w < v.x0 || t.x > v.x1 || t.y + t.h < v.y0 || t.y > v.y1) continue;
        if (!t.img && !onlyLoaded) { t.img = new Image(); t.img.src = t.url; }
        if (t.img && t.img.complete && t.img.naturalWidth) ctx.drawImage(t.img, t.x, t.y, t.w + 0.5, t.h + 0.5);
        else missing = true;
      }
      return missing;
    };
    // 還沒下載完的地方先用低一層的圖磚補
    const lower = this.zooms.filter((q) => q < z);
    if (lower.length) drawZ(lower[lower.length - 1], true);
    drawZ(z, false);
    if (vector) {
      ctx.fillStyle = "rgba(239,236,227,0.6)";
      ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
    }
  }

  draw(cam, state = {}) {
    const { ctx } = this;
    const v = this.view(cam);
    const vector = v.s >= VEC_SCALE;
    if (vector) {
      const keys = this.chunkKeysFor(v.x0, v.y0, v.x1, v.y1, 0);
      const now = performance.now();
      for (const k of keys) { const c = this.loaded.get(k); if (c) c.used = now; else this.loadChunk(k); }
    }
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
    const ringsPath = (rings) => { for (const r of rings) { ctx.moveTo(r[0][0], r[0][1]); for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]); ctx.closePath(); } };

    this.drawTiles(v, vector);

    const deg = state.tiltDeg || 0;
    if (vector) {
      // 面
      for (const a of this.map.areas) {
        if (!vis(a)) continue;
        ctx.fillStyle = AREA_COLOR[a.k] || "#e0e0e0";
        path(a.pts, true); ctx.fill();
      }
      ctx.strokeStyle = "#8cc0ea"; ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const w of this.map.streams) { if (!vis(w)) continue; ctx.lineWidth = 3; path(w.pts); ctx.stroke(); }

      // 道路：先描邊再填色；縮小時小路不畫
      const roads = this.map.roads.filter((r) => vis(r) && !r.ug && (v.s >= 1.5 || !MINOR_ROAD.has(r.k)))
        .sort((a, b) => (a.br || 0) - (b.br || 0) || a.w - b.w);
      for (const r of roads) {
        if (r.w < 3) continue;
        ctx.strokeStyle = "#c9c0ae"; ctx.lineWidth = Math.max(r.w + 1.2, px * 2.5); path(r.pts); ctx.stroke();
      }
      for (const r of roads) {
        if (r.w < 3) {
          ctx.strokeStyle = "#cbbfa6"; ctx.lineWidth = Math.max(r.w * 0.6, px * 1.5);
          ctx.setLineDash(r.k === "steps" ? [0.6, 0.6] : []);
        } else {
          ctx.strokeStyle = ROAD_COLOR[r.k] || "#ffffff"; ctx.lineWidth = Math.max(r.w, px * 1.5); ctx.setLineDash([]);
        }
        path(r.pts); ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const r of this.map.rails) {
        if (!vis(r)) continue;
        ctx.strokeStyle = r.k === "construction" ? "#b9a3a3" : "#6b7280";
        ctx.lineWidth = r.k === "platform" ? 4 : Math.max(1.6, px * 1.5);
        ctx.setLineDash(r.k === "rail" ? [4, 3] : []);
        path(r.pts); ctx.stroke();
      }
      ctx.setLineDash([]);

      // 騎樓 / 室內人行道
      if (v.s >= 1.2) {
        for (const a of this.map.arcades) {
          if (!vis(a)) continue;
          ctx.strokeStyle = a === state.arcade ? "rgba(234,88,12,0.55)" : "rgba(180,120,70,0.28)";
          ctx.lineWidth = 3.2; path(a.pts); ctx.stroke();
        }
      }
    }

    // 汐止區外調暗；里界細線，所在的里用藍色虛線
    if (this.town.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(v.x0 - 50, v.y0 - 50, v.x1 - v.x0 + 100, v.y1 - v.y0 + 100);
      ringsPath(this.town);
      ctx.fillStyle = "rgba(60,60,70,0.22)";
      ctx.fill("evenodd");
      ctx.restore();
      ctx.strokeStyle = "#475569"; ctx.lineWidth = px * 2.5; ctx.beginPath(); ringsPath(this.town); ctx.stroke();
    }
    let hl = null;
    ctx.strokeStyle = "rgba(30,41,59,0.6)"; ctx.lineWidth = px * 1.6; ctx.setLineDash([px * 7, px * 4]);
    for (const vg of this.villages) {
      if (vg.name === this.highlight) { hl = vg; continue; }
      if (!vis(vg)) continue;
      ctx.beginPath(); ringsPath(vg.rings); ctx.stroke();
    }
    if (hl) {
      ctx.strokeStyle = "#2563eb"; ctx.lineWidth = px * 3; ctx.setLineDash([px * 10, px * 6]);
      ctx.beginPath(); ringsPath(hl.rings); ctx.stroke();
    }
    ctx.setLineDash([]);

    // 建物（傾斜時長出牆面，牆面朝螢幕上方長）
    const k = deg > 0.5 ? 0.6 * Math.tan((deg * Math.PI) / 180) : 0;
    if (vector && v.s >= 0.9) {
      const ux = -v.sin, uy = -v.cos;                 // 螢幕「上」在世界座標的方向
      let blds = this.map.buildings.filter(vis);
      if (k) {
        // 依螢幕深度排序（遠的先畫）；地圖角度與資料沒變就沿用上次的順序
        const key = Math.round(Math.atan2(v.sin, v.cos) * 50) + ":" + this.version + ":" + Math.round(v.x0 / 50) + "," + Math.round(v.y0 / 50);
        if (this._depthKey !== key) {
          const depth = (o) => { let m = -Infinity; for (const [x, y] of o.pts) m = Math.max(m, v.sin * x + v.cos * y); return m; };
          this._depthSorted = blds.map((o) => [depth(o), o]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
          this._depthKey = key;
        }
        blds = this._depthSorted;
      }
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
    }

    // 文字（固定螢幕大小）
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (vector && v.s >= 1.2) {
      ctx.font = `12px "Cubic11", system-ui, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const drawn = [];
      for (const l of this.map.labels) {
        if (!l.m && v.s < 2) continue;
        const { x: sx, y: sy } = this.toScreenV(v, l.x, l.y);
        if (sx < -80 || sx > this.w + 80 || sy < -20 || sy > this.h + 20) continue;
        if (drawn.some((d) => d.n === l.n ? Math.hypot(d.x - sx, d.y - sy) < 220 : Math.hypot(d.x - sx, d.y - sy) < 40)) continue;
        drawn.push({ n: l.n, x: sx, y: sy });
        let ang = l.a + (cam.rot || 0);
        while (ang > Math.PI / 2) ang -= Math.PI;
        while (ang < -Math.PI / 2) ang += Math.PI;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.strokeText(l.n, 0, 0);
        ctx.fillStyle = "#5b5345"; ctx.fillText(l.n, 0, 0);
        ctx.restore();
      }
    }
    // 縮小時顯示里名
    if (v.s < 1.2) {
      ctx.font = `${v.s < 0.15 ? 11 : 13}px "Cubic11", system-ui, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const vg of this.villages) {
        const { x: sx, y: sy } = this.toScreenV(v, vg.lx, vg.ly);
        if (sx < -40 || sx > this.w + 40 || sy < -20 || sy > this.h + 20) continue;
        if (v.s < 0.08 && vg.name !== this.highlight) continue;
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.strokeText(vg.name, sx, sy);
        ctx.fillStyle = vg.name === this.highlight ? "#1d4ed8" : "#334155"; ctx.fillText(vg.name, sx, sy);
      }
    }
    // 地標圖示：一般地標先畫，重要地標畫在上面，里長辦公處與派出所最上面
    const rank = (p) => (POI_STYLE[p.k]?.always ? 2 : POI_STYLE[p.k]?.key ? 1 : 0);
    const pois = this.map.pois.filter((p) => poiShown(p, v.s)).sort((a, b) => rank(a) - rank(b));
    ctx.font = `11px "Cubic11", system-ui, sans-serif`;
    for (const p of pois) {
      const { x: sx, y: sy } = this.toScreenV(v, p.x, p.y);
      if (sx < -20 || sx > this.w + 20 || sy < -20 || sy > this.h + 20) continue;
      const st = POI_STYLE[p.k], key = st?.key;
      drawPoiIcon(ctx, p.k, sx, sy, st?.always ? (v.s < 0.6 ? 8 : 11) : key ? 9 : 7);
      if ((st?.always && (v.s >= 0.6 || p.pin)) || (key && v.s >= 2.6) || v.s >= 5) {
        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.strokeText(p.n, sx + 12, sy);
        ctx.fillStyle = "#3f3a30"; ctx.fillText(p.n, sx + 12, sy);
      }
    }
    return v;
  }
}
