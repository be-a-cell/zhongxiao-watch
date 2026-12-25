// 經緯度 ↔ 地圖公尺座標，與幾何小工具。
export function makeGeo(map) {
  const g = map.geo;
  return {
    toXY(lat, lon) { return { x: (lon - g.west) * g.mx, y: (g.north - lat) * g.my }; },
    toLatLon(x, y) { return { lat: g.north - y / g.my, lon: g.west + x / g.mx }; },
  };
}

export function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  const t = L === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}

export function polylineDist(px, py, pts) {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(px, py, pts[i], pts[i + 1]));
  return d;
}

export function pointInPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) c = !c;
  }
  return c;
}

export function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}

// 找出離某點最近的騎樓段；回傳 { arcade, dist }
export function nearestArcade(arcades, x, y) {
  let best = null, bestD = Infinity;
  for (const a of arcades) {
    const [x0, y0, x1, y1] = a.bb;
    if (x < x0 - 15 || x > x1 + 15 || y < y0 - 15 || y > y1 + 15) continue;
    const d = polylineDist(x, y, a.pts);
    if (d < bestD) { bestD = d; best = a; }
  }
  return { arcade: best, dist: bestD };
}

// 把點吸附到最近的道路（手動移動時讓角色沿著路走比較自然；這裡只用於 NPC）
export function pointAlong(pts, t) {
  // t: 0..total length
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (t <= L) {
      const k = L ? t / L : 0;
      return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, dx: b[0] - a[0], dy: b[1] - a[1] };
    }
    t -= L;
  }
  const a = pts[pts.length - 2], b = pts[pts.length - 1];
  return { x: b[0], y: b[1], dx: b[0] - a[0], dy: b[1] - a[1] };
}

export function polyLength(pts) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return s;
}
