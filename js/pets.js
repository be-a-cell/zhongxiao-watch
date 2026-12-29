// 路上的貓狗：偶爾出現，走近可以摸摸或餵零食（有小動畫）。
export const PET_DAILY = 6;          // 每天有經驗的次數
export const PET_NEAR_M = 14;        // 要走到幾公尺內才摸得到
export const PET_MAX = 2;            // 同時最多幾隻
export const PET_LIFE_S = 180;       // 沒人理會幾秒後離開

export const PET_KINDS = [
  { kind: "cat", name: "橘貓", fur: "#f59e0b", dark: "#b45309", stripe: true },
  { kind: "cat", name: "黑貓", fur: "#27272a", dark: "#09090b" },
  { kind: "cat", name: "白貓", fur: "#f8fafc", dark: "#94a3b8" },
  { kind: "cat", name: "三花貓", fur: "#f8fafc", dark: "#78716c", patch: ["#f59e0b", "#292524"] },
  { kind: "dog", name: "米克斯", fur: "#d6a46b", dark: "#8a5a2b" },
  { kind: "dog", name: "黑狗", fur: "#2b2b2e", dark: "#0c0c0e" },
  { kind: "dog", name: "白狗", fur: "#f5f5f4", dark: "#a8a29e" },
  { kind: "dog", name: "柴犬", fur: "#e8a25a", dark: "#9a5b22", belly: "#fff7ed" },
];
export const PET_LINES = { cat: ["喵～", "喵？", "（伸懶腰）", "（尾巴搖一搖）"], dog: ["汪！", "汪汪", "（搖尾巴）", "（聞聞你的鞋子）"] };

export const petsLeft = (p) => Math.max(0, PET_DAILY - ((p.counts && p.counts.pet) || 0));

// 摸摸 / 餵零食：回傳 { exp, warm, used } 或 null（要餵但沒有零食）
export function petAnimal(p, how) {
  p.counts = p.counts || {}; p.items = p.items || {};
  if (how === "feed") {
    if (!p.items.snack) return null;
    p.items.snack--; if (!p.items.snack) delete p.items.snack;
  }
  const capped = (p.counts.pet || 0) >= PET_DAILY;
  p.counts.pet = (p.counts.pet || 0) + 1;
  const exp = capped ? 0 : how === "feed" ? 3 : 2;
  const warm = capped ? 0 : how === "feed" ? 2 : 1;
  p.points = (+p.points || 0) + exp;
  p.warm = (p.warm || 0) + warm;
  p.total = p.total || {};
  p.total.pet = (p.total.pet || 0) + 1;
  return { exp, warm, used: how === "feed" ? "snack" : "" };
}

// 畫一隻貓或狗（側面，腳底在 (x, y)）；s = 縮放；face = 1 朝右、-1 朝左
// pet.state：walk / sit / happy / eat
export function drawPet(ctx, pet, x, y, s, t) {
  const k = PET_KINDS[pet.skin] || PET_KINDS[0], cat = k.kind === "cat";
  const st = pet.state, face = pet.face || 1;
  const happy = st === "happy" || st === "eat";
  ctx.save();
  ctx.translate(x, y); ctx.scale(s * face, s);
  ctx.lineWidth = 1.1; ctx.lineJoin = "round"; ctx.lineCap = "round";
  // 影子
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath(); ctx.ellipse(0, 0, 11, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  const bob = st === "walk" ? Math.abs(Math.sin(t * 9)) * 0.8 : st === "happy" ? Math.abs(Math.sin(t * 6)) * 1.6 : 0;
  const sit = st === "sit" || st === "eat";
  ctx.translate(0, -bob);
  // 腳
  ctx.strokeStyle = k.dark; ctx.lineWidth = 2.2;
  const leg = (lx, ph) => {
    const sw = st === "walk" ? Math.sin(t * 9 + ph) * 2 : 0;
    ctx.beginPath(); ctx.moveTo(lx, -4); ctx.lineTo(lx + sw, 0); ctx.stroke();
  };
  if (!sit) { leg(-6, 0); leg(-3, Math.PI); leg(4, Math.PI); leg(7, 0); }
  else { leg(5, 0); leg(7.5, 0); }
  // 尾巴
  const wag = Math.sin(t * (happy ? (cat ? 5 : 16) : cat ? 2 : 4)) * (happy ? 0.6 : 0.3);
  ctx.save(); ctx.translate(-9, sit ? -3 : -7); ctx.rotate(wag);
  ctx.strokeStyle = k.fur === "#f8fafc" || k.fur === "#f5f5f4" ? k.dark : k.fur; ctx.lineWidth = cat ? 2.2 : 2.6;
  ctx.beginPath();
  if (cat) { ctx.moveTo(0, 0); ctx.quadraticCurveTo(-6, -2, -5, -10); }
  else { ctx.moveTo(0, 0); ctx.quadraticCurveTo(-4, -4, -3, -8); }
  ctx.stroke(); ctx.restore();
  // 身體
  ctx.fillStyle = k.fur; ctx.strokeStyle = k.dark; ctx.lineWidth = 1.1;
  ctx.beginPath();
  if (sit) ctx.ellipse(-1, -6, 8.5, 6, -0.35, 0, Math.PI * 2);
  else ctx.ellipse(0, -7.5, cat ? 10 : 11, cat ? 4.6 : 5.2, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  if (k.stripe) { ctx.strokeStyle = k.dark; ctx.lineWidth = 1; for (const sx of [-4, -1, 2]) { ctx.beginPath(); ctx.moveTo(sx, sit ? -11 : -12); ctx.lineTo(sx + 1, sit ? -7 : -9); ctx.stroke(); } }
  if (k.patch) { ctx.fillStyle = k.patch[0]; ctx.beginPath(); ctx.arc(-4, sit ? -8 : -9, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = k.patch[1]; ctx.beginPath(); ctx.arc(2, sit ? -9 : -10, 2.2, 0, Math.PI * 2); ctx.fill(); }
  if (k.belly) { ctx.fillStyle = k.belly; ctx.beginPath(); ctx.ellipse(2, sit ? -4 : -5, 5, 2, 0, 0, Math.PI * 2); ctx.fill(); }
  // 頭（吃東西時低頭）
  const eat = st === "eat" ? 3 + Math.abs(Math.sin(t * 10)) * 1.5 : 0;
  const hx = sit ? 7 : 10, hy = (sit ? -13 : -11) + eat;
  ctx.fillStyle = k.fur; ctx.strokeStyle = k.dark;
  if (cat) {
    ctx.beginPath(); ctx.moveTo(hx - 4, hy - 3); ctx.lineTo(hx - 3.5, hy - 8.5); ctx.lineTo(hx - 0.5, hy - 4.5); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + 1, hy - 4.5); ctx.lineTo(hx + 3.8, hy - 8.5); ctx.lineTo(hx + 4.5, hy - 3); ctx.fill(); ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(hx, hy, cat ? 4.8 : 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (!cat) {   // 狗：口鼻和下垂的耳朵
    ctx.beginPath(); ctx.ellipse(hx + 4.5, hy + 1.5, 3, 2.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#1c1917"; ctx.beginPath(); ctx.arc(hx + 7.2, hy + 1, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k.dark; ctx.beginPath(); ctx.ellipse(hx - 2.5, hy - 1, 1.8, 3.6, 0.35 + (happy ? Math.sin(t * 12) * 0.2 : 0), 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = "#f9a8d4"; ctx.beginPath(); ctx.arc(hx + 4.2, hy + 0.8, 0.9, 0, Math.PI * 2); ctx.fill();
  }
  // 眼睛：開心時瞇成 ^^
  ctx.strokeStyle = "#1c1917"; ctx.fillStyle = "#1c1917"; ctx.lineWidth = 1;
  if (happy) { ctx.beginPath(); ctx.moveTo(hx + 0.4, hy - 0.6); ctx.lineTo(hx + 1.5, hy - 1.8); ctx.lineTo(hx + 2.6, hy - 0.6); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(hx + 1.6, hy - 0.8, 0.95, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  // 動畫：飯碗、愛心（不跟著左右翻轉）
  if (pet.anim) {
    const e = Math.min(1, (t - pet.anim.t0) / pet.anim.dur);
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    if (pet.anim.type === "feed" && e < 0.85) {
      const bx = (sit ? 12 : 15) * face;
      ctx.fillStyle = "#3b82f6"; ctx.strokeStyle = "#1e3a8a"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(bx - 5, -3.5); ctx.lineTo(bx + 5, -3.5); ctx.lineTo(bx + 3.5, 0); ctx.lineTo(bx - 3.5, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      const left = 1 - e / 0.85;
      ctx.fillStyle = "#a16207";
      for (let i = 0; i < 5; i++) if (i / 5 < left) { ctx.beginPath(); ctx.arc(bx - 3 + i * 1.5, -4.3 - (i % 2), 1, 0, Math.PI * 2); ctx.fill(); }
    }
    if (pet.anim.type === "pet" && e < 0.6) {   // 摸頭的手
      const hand = Math.sin(e * 30) * 1.5;
      ctx.fillStyle = "#fcd9b6"; ctx.strokeStyle = "#b45309"; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse((sit ? 7 : 10) * face + hand, (sit ? -20 : -18), 4, 2.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    const start = pet.anim.type === "feed" ? 0.55 : 0.15;
    if (e > start) {
      const h = (e - start) / (1 - start);
      for (let i = 0; i < 3; i++) {
        const hh = Math.min(1, Math.max(0, h * 1.4 - i * 0.2));
        if (hh <= 0 || hh >= 1) continue;
        ctx.globalAlpha = 1 - hh;
        heart(ctx, (i - 1) * 6 + Math.sin(hh * 6 + i) * 2, -20 - hh * 18, 3.2);
      }
    }
    ctx.restore();
  }
}

function heart(ctx, x, y, r) {
  ctx.fillStyle = "#f43f5e";
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.7, y - r * 1.5, x, y - r * 0.5);
  ctx.bezierCurveTo(x + r * 0.7, y - r * 1.5, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
  ctx.fill();
}
