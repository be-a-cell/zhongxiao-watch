// 雙色方塊角色（頭 + 身體），走路時像史萊姆一跳一跳。沿用 YourCitizen 的外觀。
export function drawSlime(ctx, x, y, o) {
  const { head, body, t = 0, moving = false, running = false, facing = "down", size = 1, label = "", alpha = 1 } = o;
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
export function roleIcon(role) {
  const c = document.createElement("canvas");
  c.width = 40; c.height = 44;
  const ctx = c.getContext("2d");
  drawSlime(ctx, 20, 40, { head: role.head, body: role.body, size: 1.3 });
  return c;
}
