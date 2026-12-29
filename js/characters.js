// 雙色方塊角色（頭 + 身體），走路時像史萊姆一跳一跳。沿用 YourCitizen 的外觀。
export function drawSlime(ctx, x, y, o) {
  const { head, body, t = 0, moving = false, running = false, facing = "down", size = 1, label = "", alpha = 1, deco = null } = o;
  const hopRate = running && moving ? 6.5 : 3.5, hopH = (running && moving ? 3.5 : 5) * size, squashAmt = 0.15;
  let h = 0, sq;
  if (moving) {
    const ph = (t * hopRate) % 1;
    h = Math.sin(ph * Math.PI) * hopH;
    sq = Math.cos(ph * Math.PI * 2) * squashAmt;
  } else {
    sq = Math.sin(t * Math.PI * 2) * squashAmt * 0.3;
  }
  const bw = 14 * size, hw = 11 * size;
  ctx.save();
  ctx.globalAlpha = alpha;
  // 影子
  const ss = 1 - h / (hopH * 3);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath(); ctx.ellipse(x, y, 8 * size * ss, 3 * size * ss, 0, 0, Math.PI * 2); ctx.fill();
  if (running && moving) {   // 跑步揚起的小灰塵
    const back = facing === "left" ? 1 : facing === "right" ? -1 : 0;
    for (let i = 0; i < 3; i++) {
      const ph = (t * 4 + i / 3) % 1;
      ctx.fillStyle = `rgba(160,150,135,${0.45 * (1 - ph)})`;
      ctx.beginPath();
      ctx.arc(x + back * (6 + ph * 10) * size + (back ? 0 : (i - 1) * 5 * size), y - 1 - ph * 4 * size + (back ? 0 : (facing === "up" ? -ph : ph) * 6 * size), (1.5 + ph * 2.5) * size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.translate(x, y - Math.round(h));
  ctx.scale(1 + sq, 1 - sq);
  // 身體
  ctx.fillStyle = body; ctx.strokeStyle = "rgba(0,0,0,0.55)"; ctx.lineWidth = 1;
  ctx.fillRect(-bw / 2, -bw, bw, bw); ctx.strokeRect(-bw / 2 + 0.5, -bw + 0.5, bw - 1, bw - 1);
  // 頭
  ctx.fillStyle = head;
  ctx.fillRect(-hw / 2, -bw - hw, hw, hw); ctx.strokeRect(-hw / 2 + 0.5, -bw - hw + 0.5, hw - 1, hw - 1);
  // 眼睛
  if (facing !== "up") {
    ctx.fillStyle = "#1b1b1b";
    const ey = -bw - hw * 0.5;
    const e = 1.6 * size;
    const xs = facing === "left" ? [-3.5, -1] : facing === "right" ? [0, 2.5] : [-2.5, 1.2];
    for (const ex of xs) ctx.fillRect(ex * size, ey, e, e * 1.2);
  }
  if (deco) drawDecos(ctx, deco, facing, size, t);
  ctx.restore();
  if (label) {
    ctx.save();
    ctx.font = `11px "Cubic11", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.strokeText(label, x, y - (bw + hw) - 6 - h);
    ctx.fillStyle = "#2b2d42"; ctx.fillText(label, x, y - (bw + hw) - 6 - h);
    ctx.restore();
  }
}

// 裝飾：畫在角色身上（原點 = 腳底，跟 drawSlime 同一組座標）。worn = { head, face, hand }
export function drawDecos(ctx, worn, facing = "down", size = 1, t = 0) {
  const bw = 14 * size, hw = 11 * size, top = -bw - hw, s = size;
  ctx.save();
  ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,0.55)";
  const side = facing === "left" ? -1 : 1;   // 手在哪一邊
  // 褲子、衣服、鞋子畫在身體上（身體 = x：-bw/2～bw/2，y：-bw～0）
  const L = -bw / 2, ink = "rgba(0,0,0,0.45)";
  const box = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); ctx.strokeStyle = ink; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); };
  if (worn.pants === "jeans") { box(L, -bw * 0.36, bw, bw * 0.36, "#2563eb"); ctx.fillStyle = "#1e3a8a"; ctx.fillRect(-0.5 * s, -bw * 0.2, 1 * s, bw * 0.2); }
  else if (worn.pants === "shorts") box(L, -bw * 0.36, bw, bw * 0.2, "#b45309");
  else if (worn.pants === "track") { box(L, -bw * 0.36, bw, bw * 0.36, "#1f2937"); ctx.fillStyle = "#f8fafc"; ctx.fillRect(L + 1, -bw * 0.34, 1.2 * s, bw * 0.34); ctx.fillRect(-L - 1 - 1.2 * s, -bw * 0.34, 1.2 * s, bw * 0.34); }
  if (worn.top === "vest") {
    box(L, -bw, bw, bw * 0.64, "#f97316");
    ctx.fillStyle = "#e5e7eb"; ctx.fillRect(L + 0.5, -bw * 0.74, bw - 1, 1.6 * s); ctx.fillRect(L + 0.5, -bw * 0.54, bw - 1, 1.6 * s);
  } else if (worn.top === "stripe") {
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    for (let k = 0; k < 3; k++) ctx.fillRect(L + 0.5, -bw + (2 + k * 3.2) * s, bw - 1, 1.4 * s);
  } else if (worn.top === "jacket") {
    box(L, -bw, bw, bw * 0.66, "#15803d");
    ctx.fillStyle = "#14532d"; ctx.fillRect(-0.6 * s, -bw, 1.2 * s, bw * 0.66);
    ctx.fillStyle = "#bbf7d0"; ctx.beginPath(); ctx.moveTo(-3 * s, -bw); ctx.lineTo(0, -bw + 3 * s); ctx.lineTo(3 * s, -bw); ctx.fill();
  }
  if (worn.shoes) {
    const c = { sneaker: "#f8fafc", boots: "#facc15", slipper: "#3b82f6" }[worn.shoes], h = { sneaker: 2.6, boots: 4, slipper: 1.4 }[worn.shoes] * s, w = bw * 0.42;
    if (c) { box(L - 0.5 * s, -h, w, h, c); box(-L + 0.5 * s - w, -h, w, h, c); }
  }
  // 土地公：官帽、白鬍子（只有土地公戴）
  if (worn.face === "beard" && facing !== "up") {
    ctx.fillStyle = "#f8fafc"; ctx.strokeStyle = ink;
    ctx.beginPath(); ctx.moveTo(-hw * 0.42, -bw - hw * 0.22); ctx.lineTo(hw * 0.42, -bw - hw * 0.22); ctx.lineTo(0, -bw + 4 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (worn.head === "guanmao") {
    ctx.fillStyle = "#111827";
    ctx.beginPath(); ctx.roundRect(-hw * 0.5, top - 5 * s, hw, 5.5 * s, [2.5 * s, 2.5 * s, 0, 0]); ctx.fill();
    ctx.fillRect(-hw * 0.5 - 5 * s, top - 3 * s, 5 * s, 1.4 * s); ctx.fillRect(hw * 0.5, top - 3 * s, 5 * s, 1.4 * s);
    ctx.fillStyle = "#facc15"; ctx.fillRect(-1 * s, top - 3.5 * s, 2 * s, 2 * s);
  }
  if (worn.hand) {
    const hx = side * (bw / 2 + 2 * s), hy = -bw * 0.45;
    if (worn.hand === "flower") {
      ctx.strokeStyle = "#16a34a"; ctx.lineWidth = 1.5 * s;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + side * 2 * s, hy - 9 * s); ctx.stroke();
      ctx.fillStyle = "#facc15";
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; ctx.beginPath(); ctx.arc(hx + side * 2 * s + Math.cos(a) * 2.4 * s, hy - 10 * s + Math.sin(a) * 2.4 * s, 1.8 * s, 0, 7); ctx.fill(); }
      ctx.fillStyle = "#ea580c"; ctx.beginPath(); ctx.arc(hx + side * 2 * s, hy - 10 * s, 1.4 * s, 0, 7); ctx.fill();
    } else if (worn.hand === "balloon") {
      const bx = hx + side * 4 * s + Math.sin(t * 2) * 1.5 * s, by = top - 8 * s;
      ctx.strokeStyle = "#64748b"; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(hx + side * 3 * s, (hy + by) / 2, bx, by + 5 * s); ctx.stroke();
      ctx.fillStyle = "#ef4444"; ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath(); ctx.ellipse(bx, by, 4.5 * s, 5.5 * s, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.fillRect(bx - 2 * s, by - 3 * s, 1.5 * s, 2 * s);
    } else if (worn.hand === "flag") {
      ctx.strokeStyle = "#78350f"; ctx.lineWidth = 1.5 * s;
      ctx.beginPath(); ctx.moveTo(hx, hy + 2 * s); ctx.lineTo(hx, hy - 16 * s); ctx.stroke();
      ctx.fillStyle = "#f97316"; ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = 1;
      const wave = Math.sin(t * 5) * 1.2 * s;
      ctx.beginPath(); ctx.moveTo(hx, hy - 16 * s); ctx.lineTo(hx + side * 9 * s, hy - 13 * s + wave); ctx.lineTo(hx, hy - 10 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (worn.hand === "torch") {
      ctx.fillStyle = "rgba(253,224,71,0.35)";
      ctx.beginPath(); ctx.moveTo(hx + side * 5 * s, hy - 1 * s); ctx.lineTo(hx + side * 22 * s, hy - 7 * s); ctx.lineTo(hx + side * 22 * s, hy + 5 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#475569"; ctx.fillRect(Math.min(hx, hx + side * 6 * s), hy - 1.6 * s, 6 * s, 3.2 * s);
      ctx.fillStyle = "#fde047"; ctx.fillRect(hx + side * 6 * s - (side < 0 ? 1.2 * s : 0), hy - 1.8 * s, 1.2 * s, 3.6 * s);
    } else if (worn.hand === "mega") {
      ctx.fillStyle = "#f97316"; ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath(); ctx.moveTo(hx, hy - 1.5 * s); ctx.lineTo(hx + side * 8 * s, hy - 4.5 * s); ctx.lineTo(hx + side * 8 * s, hy + 3.5 * s); ctx.lineTo(hx, hy + 1.5 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.fillRect(hx + side * 7.2 * s - 0.6 * s, hy - 4 * s, 1.2 * s, 7 * s);
    }
  }
  if (worn.face === "shades" && facing !== "up") {
    const ey = -bw - hw * 0.55, xs = facing === "left" ? -4.2 : facing === "right" ? -0.5 : -3.6, w = facing === "down" ? 7.4 : 5;
    ctx.fillStyle = "#111827"; ctx.fillRect(xs * s, ey - 0.5 * s, w * s, 2.6 * s);
  }
  if (worn.head === "heart") {
    const x = hw * 0.28, y = top + 1.5 * s, r = 1.8 * s;
    ctx.fillStyle = "#ec4899";
    ctx.beginPath(); ctx.arc(x - r * 0.7, y, r, 0, 7); ctx.arc(x + r * 0.7, y, r, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - r * 1.6, y + 0.5 * s); ctx.lineTo(x + r * 1.6, y + 0.5 * s); ctx.lineTo(x, y + r * 2.2); ctx.closePath(); ctx.fill();
  } else if (worn.head === "wreath") {
    const cols = ["#f472b6", "#facc15", "#fb7185", "#ffffff"];
    for (let k = 0; k < 7; k++) {
      const a = Math.PI + (k / 6) * Math.PI;
      ctx.fillStyle = "#16a34a"; ctx.beginPath(); ctx.arc(Math.cos(a) * hw * 0.55, top + 1 + Math.sin(a) * 2 * s, 1.6 * s, 0, 7); ctx.fill();
      ctx.fillStyle = cols[k % 4]; ctx.beginPath(); ctx.arc(Math.cos(a) * hw * 0.55, top + Math.sin(a) * 2 * s, 1.5 * s, 0, 7); ctx.fill();
    }
  }
  if (worn.head === "cowboy") {
    ctx.fillStyle = "#92400e";
    ctx.beginPath(); ctx.ellipse(0, top + 0.5 * s, hw * 0.95, 2.2 * s, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-hw * 0.42, top - 6 * s, hw * 0.84, 6.5 * s, [3 * s, 3 * s, 0, 0]); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#451a03"; ctx.fillRect(-hw * 0.42, top - 1.6 * s, hw * 0.84, 1.3 * s);
  } else if (worn.head === "straw") {
    ctx.fillStyle = "#fde68a";
    ctx.beginPath(); ctx.ellipse(0, top + 0.5 * s, hw * 1.05, 2.4 * s, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, top - 1.5 * s, hw * 0.45, 3.4 * s, 0, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#dc2626"; ctx.fillRect(-hw * 0.45, top - 1 * s, hw * 0.9, 1.3 * s);
  } else if (worn.head === "patrol") {
    ctx.fillStyle = "#ea580c";
    ctx.beginPath(); ctx.roundRect(-hw * 0.55, top - 4 * s, hw * 1.1, 5 * s, [3 * s, 3 * s, 0, 0]); ctx.fill(); ctx.stroke();
    const vis = facing === "left" ? -1 : facing === "right" ? 1 : 0;
    ctx.fillStyle = "#c2410c";
    if (vis) ctx.fillRect(vis > 0 ? hw * 0.5 : -hw * 0.5 - 5 * s, top, 5 * s, 1.6 * s);
    else if (facing !== "up") ctx.fillRect(-hw * 0.55, top, hw * 1.1, 1.8 * s);
    ctx.fillStyle = "#fff"; ctx.fillRect(-1.5 * s, top - 3 * s, 3 * s, 2 * s);
  }
  ctx.restore();
}

export function drawBubble(ctx, x, y, text) {
  ctx.save();
  ctx.font = `12px "Cubic11", system-ui, sans-serif`;
  const w = Math.min(ctx.measureText(text).width + 16, 220);
  const bx = x - w / 2, by = y - 62;
  ctx.fillStyle = "#fffdf7"; ctx.strokeStyle = "#2b2d42"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(bx, by, w, 24, 6); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 5, by + 24); ctx.lineTo(x, by + 31); ctx.lineTo(x + 5, by + 24); ctx.fill();
  ctx.fillStyle = "#2b2d42"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, x, by + 12.5, w - 10);
  ctx.restore();
}

// 選角色畫面用的小圖
export function roleIcon(role, deco = null, size = 1.3) {
  const c = document.createElement("canvas");
  c.width = 40; c.height = 44;
  const ctx = c.getContext("2d");
  drawSlime(ctx, 20, 40, { head: role.head, body: role.body, size, deco });
  return c;
}
