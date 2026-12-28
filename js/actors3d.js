// 第一人稱的立體角色：身體、頭各是一個方塊（跟 2D 一樣的雙色方塊，會一跳一跳）
// p3(cx, cy, h)：地面畫布座標 + 高度 → 3D；scr(q)：3D → 螢幕。由 app.js 的 draw3D 提供，跟立體房屋同一組投影。

import { drawDecos } from "./characters.js";

const LIGHT = [-0.6, -0.8];

function rgb(hex) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const shade = (c, f) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * f)))).join(",")})`;

// 一個方塊：中心 (cx, cy)，前方 f、右方 r（單位向量），半寬 hw，高度 z0..z1
function boxFaces(p3, cx, cy, f, r, hw, z0, z1) {
  const corner = (a, b) => [cx + (f.x * a + r.x * b) * hw, cy + (f.y * a + r.y * b) * hw];
  const base = [corner(1, -1), corner(1, 1), corner(-1, 1), corner(-1, -1)];   // 前左、前右、後右、後左
  const G = base.map(([x, y]) => p3(x, y, z0)), T = base.map(([x, y]) => p3(x, y, z1));
  const sides = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const n = [{ x: f.x, y: f.y }, r, { x: -f.x, y: -f.y }, { x: -r.x, y: -r.y }][i];
    sides.push({ q: [G[i], G[j], T[j], T[i]], z: (G[i][2] + G[j][2] + T[i][2] + T[j][2]) / 4, n, front: i === 0 });
  }
  return { sides, top: T, G };
}

function poly(ctx, scr, qs) {
  ctx.beginPath();
  qs.forEach((q, i) => { const s = scr(q); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
  ctx.closePath();
}

// 畫一個角色；回傳頭頂的螢幕位置（放名字、對話框、點擊判定用）
export function drawActor3D(ctx, { q, dir, p3, scr, head, body, t = 0, moving = false, running = false, size = 1, gift = false, deco = null }) {
  const run = running && moving;
  const hopRate = run ? 6.5 : 3.5, hopH = (run ? 3.5 : 5) * size;
  let h = 0, sq;
  if (moving) { const ph = (t * hopRate) % 1; h = Math.sin(ph * Math.PI) * hopH; sq = Math.cos(ph * Math.PI * 2) * 0.15; }
  else sq = Math.sin(t * Math.PI * 2) * 0.045;
  const bw = 14 * size, hw = 11 * size;
  const f = dir, r = { x: -dir.y, y: dir.x };
  // 影子
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  const ss = 1 - h / (hopH * 3);
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const s = scr(p3(q.x + Math.cos(a) * 8 * size * ss, q.y + Math.sin(a) * 8 * size * ss * 0.9, 0));
    i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]);
  }
  ctx.fill();
  if (run) {   // 跑步揚起的灰塵：在腳後方的地上，越遠越淡越大
    for (let i = 0; i < 4; i++) {
      const ph = (t * 4 + i / 4) % 1, side = (i % 2 ? 1 : -1) * 4 * size;
      const back = (7 + ph * 16) * size, rise = ph * 6 * size;
      const gx = q.x - dir.x * back + r.x * side, gy = q.y - dir.y * back + r.y * side;
      const c = scr(p3(gx, gy, rise)), e = scr(p3(gx + r.x * (2 + ph * 4) * size, gy + r.y * (2 + ph * 4) * size, rise));
      const rad = Math.max(1, Math.hypot(e[0] - c[0], e[1] - c[1]));
      ctx.fillStyle = `rgba(160,150,135,${0.5 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(c[0], c[1], rad, 0, Math.PI * 2); ctx.fill();
    }
  }
  const bh = bw * (1 - sq), bhw = (bw / 2) * (1 + sq), hh = hw * (1 - sq), hhw = (hw / 2) * (1 + sq);
  const parts = [
    { c: rgb(body), box: boxFaces(p3, q.x, q.y, f, r, bhw, h, h + bh) },
    { c: rgb(head), box: boxFaces(p3, q.x, q.y, f, r, hhw, h + bh, h + bh + hh), head: true },
  ];
  ctx.lineJoin = "round"; ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,0.55)";
  for (const p of parts) {
    const sides = p.box.sides.slice().sort((a, b) => a.z - b.z);
    for (const sd of sides) {
      const lit = Math.abs(sd.n.x * LIGHT[0] + sd.n.y * LIGHT[1]);
      ctx.fillStyle = shade(p.c, 0.72 + 0.28 * lit);
      poly(ctx, scr, sd.q); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = shade(p.c, 1.06);
    poly(ctx, scr, p.box.top); ctx.fill(); ctx.stroke();
    if (p.head) {
      // 眼睛畫在前面那一面；前面朝鏡頭時才看得到
      const fr = p.box.sides.find((s) => s.front);
      const back = p.box.sides[2];
      if (fr.z > back.z) {
        const [a, b, , d] = fr.q;   // a 左下、b 右下、d 左上
        const at = (u, v) => [a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v, a[2] + (b[2] - a[2]) * u + (d[2] - a[2]) * v];
        ctx.fillStyle = "#1b1b1b";
        for (const u of [0.3, 0.62]) {
          const e = [at(u, 0.42), at(u + 0.13, 0.42), at(u + 0.13, 0.62), at(u, 0.62)];
          poly(ctx, scr, e); ctx.fill();
        }
      }
    }
  }
  const top = scr(p3(q.x, q.y, h + bh + hh));
  if (deco && (deco.head || deco.face || deco.hand)) {   // 裝飾：照 2D 的畫法，縮放到立體角色的高度
    const foot = scr(p3(q.x, q.y, h)), k = Math.max(0.05, (foot[1] - top[1]) / (bh + hh));
    const fr = parts[1].box.sides.find((s) => s.front), bk = parts[1].box.sides[2];
    ctx.save(); ctx.translate(foot[0], foot[1]); ctx.scale(k, k);
    drawDecos(ctx, deco, fr.z > bk.z ? "down" : "up", size, t);
    ctx.restore();
  }
  if (gift) {   // 送禮的居民：頭上轉動的星星
    const s = scr(p3(q.x, q.y, h + bh + hh + 10 * size)), R = 6 * size * (0.85 + 0.15 * Math.sin(t * 4));
    const w = Math.abs(Math.cos(t * 2.5));
    ctx.save(); ctx.translate(s[0], s[1]); ctx.scale(Math.max(0.2, w), 1);
    ctx.fillStyle = "#facc15"; ctx.strokeStyle = "#a16207"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? R * 0.45 : R; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    return { x: top[0], y: top[1], gx: s[0], gy: s[1] };
  }
  return { x: top[0], y: top[1] };
}
