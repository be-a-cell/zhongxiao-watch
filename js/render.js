// 地圖繪製：俯視為主；tilt > 0 時建物長出牆面、騎樓出現柱子（配合 CSS 透視傾斜）。
import { bbox, polyLength, pointAlong } from "./geo.js";

const AREA_COLOR = {
  residential: "#e6e0d2", commercial: "#ecdcd2", industrial: "#ddd9e4", grass: "#c8e2b4", park: "#bfe0ad",
  pitch: "#b3d9a3", water: "#9cc8ec", parking: "#dcdcdc", school: "#f2e6b8", cemetery: "#d0dac6",
  railway: "#ddd2d2", plaza: "#e7e7d8", market: "#f0d2b4",
};
const ROAD_COLOR = { motorway: "#f6c26b", motorway_link: "#f6c26b", primary: "#fde8a8", primary_link: "#fde8a8" };
const POI_ICON = {
  school: "校", community: "里", temple: "廟", market: "市", store: "店", clinic: "醫", public: "郵",
  bank: "銀", toilet: "廁", police: "警", bike: "車", food: "食",
};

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

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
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

  // cam: {x, y, scale(px/m), anchorY(0..1)}
  view(cam) {
    const s = cam.scale;
    const ox = this.w / 2 - cam.x * s, oy = this.h * cam.anchorY - cam.y * s;
    return { s, ox, oy, x0: -ox / s - 20, y0: -oy / s - 60, x1: (this.w - ox) / s + 20, y1: (this.h - oy) / s + 20 };
  }

  toScreen(cam, x, y) {
    const v = this.view(cam);
    return { x: x * v.s + v.ox, y: y * v.s + v.oy };
  }

  toWorld(cam, sx, sy) {
    const v = this.view(cam);
    return { x: (sx - v.ox) / v.s, y: (sy - v.oy) / v.s };
  }

  draw(cam, state) {
    const { ctx } = this;
    const v = this.view(cam);
    const vis = (o) => !(o.bb[2] < v.x0 || o.bb[0] > v.x1 || o.bb[3] < v.y0 || o.bb[1] > v.y1);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#efece3";
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.setTransform(this.dpr * v.s, 0, 0, this.dpr * v.s, this.dpr * v.ox, this.dpr * v.oy);
    const px = 1 / v.s;  // 1 螢幕像素 = px 公尺

    const path = (pts, close) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (close) ctx.closePath();
    };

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

    // 建物（tilt 時長出牆面）
    const tilt = state.tilt;
    for (const bd of this.map.buildings) {
      if (!vis(bd)) continue;
      const hM = Math.min(bd.lv || 4, 8) * 3;      // 公尺
      const lift = hM * 0.45 * tilt;                // 往螢幕上方位移
      if (lift > 0.3) {
        ctx.fillStyle = "#a89c88";
        const p = bd.pts;
        for (let i = 0; i < p.length - 1; i++) {
          ctx.beginPath();
          ctx.moveTo(p[i][0], p[i][1]); ctx.lineTo(p[i + 1][0], p[i + 1][1]);
          ctx.lineTo(p[i + 1][0], p[i + 1][1] - lift); ctx.lineTo(p[i][0], p[i][1] - lift);
          ctx.closePath(); ctx.fill();
        }
        ctx.save(); ctx.translate(0, -lift);
      }
      ctx.fillStyle = "#cdbfa8"; ctx.strokeStyle = "#a3957f"; ctx.lineWidth = px;
      path(bd.pts, true); ctx.fill(); ctx.stroke();
      if (lift > 0.3) ctx.restore();
    }

    // 騎樓柱子（tilt 時）
    if (tilt > 0.05) {
      ctx.fillStyle = `rgba(120,96,70,${0.8 * tilt})`;
      for (const a of this.map.arcades) {
        if (!vis(a)) continue;
        const L = polyLength(a.pts);
        for (let t = 0; t < L; t += 5) {
          const p = pointAlong(a.pts, t);
          ctx.fillRect(p.x - 0.35, p.y - 3.2 * tilt, 0.7, 3.2 * tilt);
        }
      }
    }

    // 文字（固定螢幕大小）
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (v.s >= 1.2) {
      ctx.font = `12px "Cubic11", system-ui, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const l of this.labels) {
        if (!l.main && v.s < 2) continue;
        const sx = l.x * v.s + v.ox, sy = l.y * v.s + v.oy;
        if (sx < -80 || sx > this.w + 80 || sy < -20 || sy > this.h + 20) continue;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(l.ang);
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.strokeText(l.n, 0, 0);
        ctx.fillStyle = "#5b5345"; ctx.fillText(l.n, 0, 0);
        ctx.restore();
      }
    }
    if (v.s >= 2.4) {
      ctx.font = `11px "Cubic11", system-ui, sans-serif`;
      for (const p of this.map.pois) {
        const sx = p.x * v.s + v.ox, sy = p.y * v.s + v.oy;
        if (sx < -20 || sx > this.w + 20 || sy < -20 || sy > this.h + 20) continue;
        if (p.k === "food" && v.s < 3.5) continue;
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillRect(sx - 7, sy - 7, 14, 14);
        ctx.fillStyle = "#6b5b45"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(POI_ICON[p.k] || "•", sx, sy + 1);
        if (v.s >= 3.5 && p.k !== "food") {
          ctx.textAlign = "left"; ctx.fillStyle = "#6b5b45"; ctx.fillText(p.n, sx + 10, sy + 1);
        }
      }
    }
    return v;
  }
}
