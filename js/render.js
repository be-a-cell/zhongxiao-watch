// 地圖繪製：俯視平面圖。第一人稱時整張畫布用 CSS 透視傾斜，立體房屋另外畫。
// 汐止區分塊地圖：只下載畫面附近的分塊（data/chunks），離太遠的分塊會釋放，手機記憶體不會一直變大。
// 縮小看全區時只畫電子地圖圖磚與里界。
import { bbox } from "./geo.js";

// 只有綠地與水面上色，其他土地使用不填色（畫面比較乾淨）；學校另外框範圍
const AREA_COLOR = { grass: "#cfe5bd", park: "#c4e2b2", pitch: "#b9dca8", water: "#a9cfee" };
const SCHOOL_FILL = "rgba(147,112,219,0.10)", SCHOOL_LINE = "rgba(126,87,194,0.55)";
const ROAD_COLOR = { motorway: "#f6c26b", motorway_link: "#f6c26b", trunk: "#f6c26b", trunk_link: "#f6c26b", primary: "#fde8a8", primary_link: "#fde8a8" };
const MINOR_ROAD = new Set(["footway", "path", "steps", "cycleway", "track", "service"]);
const LAYERS = ["roads", "buildings", "areas", "rails", "streams", "arcades", "pois", "labels"];
// 同一個圖徵在不同分塊裡共用一個 id（地標、標籤只在一個分塊）
const fid = (l, k, o) => (o.i != null ? `${l}:${o.i}` : `${l}:${k}:${o.x},${o.y}`);
export const VEC_SCALE = 0.55;     // 比這個大才畫街道圖（px/公尺）
const OTHER_VIL_FILL = "rgba(248,250,252,0.55)";
// 夜景（燈泡按鈕）：暗色的衛星雲圖風格
const NIGHT_AREA = { grass: "#13261c", park: "#132a1c", pitch: "#16301f", water: "#0f2440" };   // 其他里的淺色覆蓋
const MAX_CHUNKS = 160;            // 最多留幾個分塊在記憶體

// 地標圖示：重要地標（學校、醫療、愛心商店、警察、里辦）縮小地圖時也顯示
export const POI_STYLE = {
  school: { color: "#2563eb", name: "學校", ch: "文", key: true },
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
  const u = r / 9;
  ctx.fillStyle = st.color; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "#fff";
  if (k === "clinic") {                     // 十字
    ctx.fillRect(x - 1.6 * u, y - 5 * u, 3.2 * u, 10 * u);
    ctx.fillRect(x - 5 * u, y - 1.6 * u, 10 * u, 3.2 * u);
  } else if (k === "care") {                // 愛心
    ctx.beginPath();
    ctx.moveTo(x, y + 4.5 * u);
    ctx.bezierCurveTo(x - 7 * u, y - 1 * u, x - 3.5 * u, y - 6.5 * u, x, y - 2.5 * u);
    ctx.bezierCurveTo(x + 3.5 * u, y - 6.5 * u, x + 7 * u, y - 1 * u, x, y + 4.5 * u);
    ctx.fill();
  } else if (k === "community") {          // 房子
    ctx.beginPath(); ctx.moveTo(x - 5.5 * u, y - 0.5 * u); ctx.lineTo(x, y - 5 * u); ctx.lineTo(x + 5.5 * u, y - 0.5 * u); ctx.fill();
    ctx.fillRect(x - 4 * u, y - 0.5 * u, 8 * u, 5 * u);
    ctx.fillStyle = st.color; ctx.fillRect(x - 1.2 * u, y + 1.5 * u, 2.4 * u, 3 * u);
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
  setBasemap(info, toXY, toLatLon) {
    const lon = (x, n) => (x / n) * 360 - 180;
    const lat = (y, n) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    this.toXY = toXY; this.toLatLon = toLatLon;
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
    // 本機圖磚涵蓋的經緯度範圍：範圍外改用國土測繪中心的線上電子地圖
    const zm = this.zooms[this.zooms.length - 1], r = info.zooms[zm], n = 2 ** zm;
    this.localLL = { w: lon(r.x0, n), e: lon(r.x1 + 1, n), n: lat(r.y0, n), s: lat(r.y1 + 1, n) };
    this.online = new Map();
  }

  // 汐止區外：國土測繪中心 WMTS 臺灣通用電子地圖（政府資料開放授權），只抓畫面上需要的圖磚
  drawOnline(v) {
    if (!this.toLatLon || !this.localLL) return;
    const { ctx } = this, L = this.localLL;
    const c = [[v.x0, v.y0], [v.x1, v.y0], [v.x0, v.y1], [v.x1, v.y1]].map(([x, y]) => this.toLatLon(x, y));
    const w = Math.min(...c.map((p) => p.lon)), e = Math.max(...c.map((p) => p.lon));
    const n = Math.max(...c.map((p) => p.lat)), s = Math.min(...c.map((p) => p.lat));
    if (w >= L.w && e <= L.e && s >= L.s && n <= L.n) return;   // 畫面都在本機圖磚裡
    const tx = (lo, z) => Math.floor(((lo + 180) / 360) * 2 ** z);
    const ty = (la, z) => { const r = (la * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
    const lonOf = (x, z) => (x / 2 ** z) * 360 - 180;
    const latOf = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
    const need = v.s * this.dpr * 0.6, mPerTile0 = 40075016.7 * Math.cos(((n + s) / 2) * Math.PI / 180);
    let z = Math.max(7, Math.min(18, Math.round(Math.log2((need * mPerTile0) / 256))));
    while (z > 7 && (tx(e, z) - tx(w, z) + 1) * (ty(s, z) - ty(n, z) + 1) > 60) z--;
    for (let x = tx(w, z); x <= tx(e, z); x++) {
      for (let y = ty(n, z); y <= ty(s, z); y++) {
        const k = `${z}/${x}/${y}`;
        let t = this.online.get(k);
        if (!t) {
          const tw = lonOf(x, z), te = lonOf(x + 1, z), tn = latOf(y, z), ts = latOf(y + 1, z);
          const inside = tw >= L.w && te <= L.e && ts >= L.s && tn <= L.n;
          const a = this.toXY(tn, tw), b = this.toXY(ts, te);
          t = { inside, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, img: null };
          if (!inside) {
            t.img = new Image(); t.img.crossOrigin = "anonymous";
            t.img.src = `https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/${z}/${y}/${x}`;
          }
          this.online.set(k, t);
          if (this.online.size > 500) this.online.delete(this.online.keys().next().value);
        }
        if (!t.inside && t.img.complete && t.img.naturalWidth) ctx.drawImage(t.img, t.x, t.y, t.w + 0.5, t.h + 0.5);
      }
    }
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

  // 燈泡第三段「光線模式」：沒有底圖和地標，整個汐止的路都是細細的淡黃線，交叉的地方疊加變亮
  setRoadLines(data) {
    const mk = (list) => list.map((f) => {
      const p = new Path2D();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < f.length; i += 2) {
        i ? p.lineTo(f[i], f[i + 1]) : p.moveTo(f[i], f[i + 1]);
        x0 = Math.min(x0, f[i]); x1 = Math.max(x1, f[i]); y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]);
      }
      return { p, bb: [x0, y0, x1, y1] };
    });
    this.roadLines = { major: mk(data.major || []), minor: mk(data.minor || []) };
    this._linesKey = "";
  }
  drawLines(v) {
    const { ctx } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#04060d";
    ctx.fillRect(0, 0, this.w, this.h);
    if (!this.roadLines) return v;
    // 路網畫在另一張畫布；鏡頭沒動就直接貼上
    const W = Math.round(this.w * this.dpr), H = Math.round(this.h * this.dpr);
    const key = [v.cam.x, v.cam.y, v.s, v.cos, W, H].map((n) => n.toFixed(3)).join(",");
    if (key !== this._linesKey) {
      this._linesKey = key;
      const c = this._linesCv ||= document.createElement("canvas");
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const g = c.getContext("2d");
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
      const d = this.dpr, a = v.s * v.cos, b = v.s * v.sin, o = this.toScreenV(v, 0, 0);
      g.setTransform(d * a, d * b, -d * b, d * a, d * o.x, d * o.y);
      g.globalCompositeOperation = "lighter"; g.lineCap = "round"; g.lineJoin = "round";
      const px = 1 / v.s, vis = (r) => !(r.bb[2] < v.x0 || r.bb[0] > v.x1 || r.bb[3] < v.y0 || r.bb[1] > v.y1);
      const layer = (list, alpha, width) => {
        g.strokeStyle = `rgba(255,214,128,${alpha})`; g.lineWidth = px * width;
        for (const r of list) if (vis(r)) g.stroke(r.p);
      };
      if (v.s >= 0.25) layer(this.roadLines.minor, v.s >= 1 ? 0.16 : 0.1, 0.8);
      layer(this.roadLines.major, v.s >= 0.5 ? 0.34 : 0.26, v.s >= 1 ? 1.3 : 1);
      if (this.town.length) {
        g.globalCompositeOperation = "source-over";
        g.strokeStyle = "rgba(255,214,128,0.12)"; g.lineWidth = px * 1.5; g.beginPath();
        for (const r of this.town) { g.moveTo(r[0][0], r[0][1]); for (let i = 1; i < r.length; i++) g.lineTo(r[i][0], r[i][1]); g.closePath(); }
        g.stroke();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this._linesCv, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return v;
  }

  drawTiles(v, vector) {
    if (!this.tiles) return;
    const { ctx } = this;
    const need = v.s * this.dpr * 0.6;
    let z = this.zooms.find((q) => this.tiles[q].ppm >= need) ?? this.zooms[this.zooms.length - 1];
    this.drawOnline(v);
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
    if (vector) ctx.filter = "grayscale(1)";
    if (lower.length) drawZ(lower[lower.length - 1], true);
    ctx.filter = "none";
    if (vector) ctx.filter = "grayscale(1)";
    drawZ(z, false);
    ctx.filter = "none";
    if (this.night) {   // 反相後染成深藍：亮的底變暗、文字變亮
      ctx.save();
      ctx.globalCompositeOperation = "difference"; ctx.fillStyle = "#fff";
      ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = "#4b5c94";
      ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
      ctx.restore();
    }
    if (vector) {   // 街道圖底下的圖磚淡化（只在汐止區內，區外沒有街道圖，保留原本的電子地圖）
      ctx.fillStyle = this.night ? "rgba(8,13,30,0.72)" : "rgba(239,236,227,0.72)";
      if (this.town.length) {
        ctx.beginPath();
        for (const r of this.town) { ctx.moveTo(r[0][0], r[0][1]); for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]); ctx.closePath(); }
        ctx.fill();
      } else ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
    }
  }

  draw(cam, state = {}) {
    const { ctx } = this;
    const v = this.view(cam);
    const vector = v.s >= VEC_SCALE;
    const N = this.night = Boolean(state.night);
    if (state.lines) return this.drawLines(v);
    if (vector) {
      const keys = this.chunkKeysFor(v.x0, v.y0, v.x1, v.y1, 0);
      const now = performance.now();
      for (const k of keys) { const c = this.loaded.get(k); if (c) c.used = now; else this.loadChunk(k); }
    }
    const vis = (o) => !(o.bb[2] < v.x0 || o.bb[0] > v.x1 || o.bb[3] < v.y0 || o.bb[1] > v.y1);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = N ? "#0b1226" : "#efece3";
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

    if (vector) {
      // 面
      for (const a of this.map.areas) {
        const c = (N ? NIGHT_AREA : AREA_COLOR)[a.k];
        if (!c || !vis(a)) continue;
        ctx.fillStyle = c;
        path(a.pts, true); ctx.fill();
      }
      ctx.strokeStyle = N ? "#1d3557" : "#8cc0ea"; ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const w of this.map.streams) { if (!vis(w)) continue; ctx.lineWidth = 3; path(w.pts); ctx.stroke(); }

      // 道路：先描邊再填色；縮小時小路不畫
      const roads = this.map.roads.filter((r) => vis(r) && !r.ug && (v.s >= 1.5 || !MINOR_ROAD.has(r.k)))
        .sort((a, b) => (a.br || 0) - (b.br || 0) || a.w - b.w);
      for (const r of roads) {
        if (r.w < 3) continue;
        ctx.strokeStyle = N ? "#0d1224" : "#c9c0ae"; ctx.lineWidth = Math.max(r.w + 1.2, px * 2.5); path(r.pts); ctx.stroke();
      }
      for (const r of roads) {
        if (r.w < 3) {
          ctx.strokeStyle = N ? "rgba(245,190,100,0.35)" : "#cbbfa6"; ctx.lineWidth = Math.max(r.w * 0.6, px * 1.5);
          ctx.setLineDash(r.k === "steps" ? [0.6, 0.6] : []);
        } else {
          ctx.strokeStyle = N ? (ROAD_COLOR[r.k] ? "#f2a93b" : "rgba(245,190,100,0.6)") : ROAD_COLOR[r.k] || "#ffffff"; ctx.lineWidth = Math.max(r.w, px * 1.5); ctx.setLineDash([]);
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
    }

    // 汐止區外調暗；里界黑色虛線，所在的里用藍色虛線
    if (this.town.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(v.x0 - 50, v.y0 - 50, v.x1 - v.x0 + 100, v.y1 - v.y0 + 100);
      ringsPath(this.town);
      ctx.fillStyle = N ? "rgba(0,0,12,0.35)" : "rgba(60,60,70,0.1)";
      ctx.fill("evenodd");
      ctx.restore();
      ctx.strokeStyle = N ? "#8aa0e6" : "#475569"; ctx.lineWidth = px * 2.5; ctx.beginPath(); ringsPath(this.town); ctx.stroke();
    }
    let hl = null;
    ctx.strokeStyle = N ? "rgba(170,190,255,0.45)" : "rgba(0,0,0,0.75)"; ctx.lineWidth = px * 1.8; ctx.setLineDash([px * 7, px * 4]);
    for (const vg of this.villages) {
      if (vg.name === this.highlight) { hl = vg; continue; }
      if (!vis(vg)) continue;
      ctx.beginPath(); ringsPath(vg.rings); ctx.stroke();
    }
    ctx.setLineDash([]);

    // 建物（平面；第一人稱的立體房屋由 app.js 另外畫在上層）
    if (vector && v.s >= 0.9) {
      ctx.fillStyle = N ? "#161c30" : "#cdbfa8"; ctx.strokeStyle = N ? "rgba(255,190,90,0.3)" : "#a3957f"; ctx.lineWidth = px;
      for (const bd of this.map.buildings) {
        if (!vis(bd)) continue;
        path(bd.pts, true); ctx.fill(); ctx.stroke();
      }
    }
    // 學校範圍：淡紫色透明框，蓋在建物上面
    if (vector) {
      ctx.fillStyle = SCHOOL_FILL; ctx.strokeStyle = SCHOOL_LINE; ctx.lineWidth = px * 2;
      ctx.setLineDash([px * 6, px * 3]);
      for (const a of this.map.areas) {
        if (a.k !== "school" || !vis(a)) continue;
        path(a.pts, true); ctx.fill(); ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // 所在的里以外：蓋一層淺色（在地標、回報底下，不會擋到）
    if (hl) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(v.x0 - 50, v.y0 - 50, v.x1 - v.x0 + 100, v.y1 - v.y0 + 100);
      ringsPath(hl.rings);
      ctx.fillStyle = N ? "rgba(4,8,20,0.35)" : OTHER_VIL_FILL;
      ctx.fill("evenodd");
      ctx.restore();
      ctx.strokeStyle = N ? "#60a5fa" : "#2563eb"; ctx.lineWidth = px * 3; ctx.setLineDash([px * 10, px * 6]);
      ctx.beginPath(); ringsPath(hl.rings); ctx.stroke(); ctx.setLineDash([]);
    }

    // 文字（固定螢幕大小）
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (vector && v.s >= 1.2) {
      ctx.font = `12px "Cubic11", system-ui, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const drawn = [];
      for (const l of this.map.labels) {
        if (!l.m && v.s < 1.6) continue;
        const { x: sx, y: sy } = this.toScreenV(v, l.x, l.y);
        if (sx < -80 || sx > this.w + 80 || sy < -20 || sy > this.h + 20) continue;
        if (drawn.some((d) => d.n === l.n ? Math.hypot(d.x - sx, d.y - sy) < 170 : Math.hypot(d.x - sx, d.y - sy) < 36)) continue;
        drawn.push({ n: l.n, x: sx, y: sy });
        let ang = l.a + (cam.rot || 0);
        while (ang > Math.PI / 2) ang -= Math.PI;
        while (ang < -Math.PI / 2) ang += Math.PI;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
        ctx.lineWidth = 3; ctx.strokeStyle = N ? "rgba(5,10,25,0.85)" : "rgba(255,255,255,0.9)"; ctx.strokeText(l.n, 0, 0);
        ctx.fillStyle = N ? "#d6d3cb" : "#5b5345"; ctx.fillText(l.n, 0, 0);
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
        ctx.lineWidth = 3; ctx.strokeStyle = N ? "rgba(5,10,25,0.85)" : "rgba(255,255,255,0.9)"; ctx.strokeText(vg.name, sx, sy);
        ctx.fillStyle = vg.name === this.highlight ? (N ? "#93c5fd" : "#1d4ed8") : N ? "#cbd5e1" : "#334155"; ctx.fillText(vg.name, sx, sy);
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
        ctx.lineWidth = 3; ctx.strokeStyle = N ? "rgba(5,10,25,0.85)" : "rgba(255,255,255,0.9)"; ctx.strokeText(p.n, sx + 12, sy);
        ctx.fillStyle = N ? "#e5e7eb" : "#3f3a30"; ctx.fillText(p.n, sx + 12, sy);
      }
    }
    return v;
  }
}
