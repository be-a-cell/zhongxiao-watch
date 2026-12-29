// 沿著道路找路線（像地圖 App 的步行導航）：道路折線 → 路網，最短路徑用 Dijkstra
const NO_WALK = new Set(["motorway", "motorway_link"]);   // 國道不能走；省道（大同路等）有人行道
const CELL = 60;   // 找最近路口用的格子（公尺）

const key = (x, y) => Math.round(x) + "," + Math.round(y);

export function buildGraph(roads) {
  const nodes = [], idx = new Map(), adj = [], grid = new Map();
  const node = (x, y) => {
    const k = key(x, y);
    let i = idx.get(k);
    if (i === undefined) {
      i = nodes.length; idx.set(k, i); nodes.push({ x, y }); adj.push([]);
      const g = Math.floor(x / CELL) + "," + Math.floor(y / CELL);
      if (!grid.has(g)) grid.set(g, []);
      grid.get(g).push(i);
    }
    return i;
  };
  for (const r of roads) {
    if (NO_WALK.has(r.k) || !r.pts || r.pts.length < 2) continue;
    let prev = node(r.pts[0][0], r.pts[0][1]);
    for (let j = 1; j < r.pts.length; j++) {
      const cur = node(r.pts[j][0], r.pts[j][1]);
      if (cur !== prev) {
        const d = Math.hypot(nodes[cur].x - nodes[prev].x, nodes[cur].y - nodes[prev].y);
        adj[prev].push(cur, d); adj[cur].push(prev, d);
      }
      prev = cur;
    }
  }
  joinEnds(nodes, adj, node);
  return { nodes, adj, grid };
}

// T 字路口：巷子的端點落在另一條路的中段（資料簡化後沒有共用的點）→ 接到最近的那一段
const JOIN_M = 5;
function joinEnds(nodes, adj, node) {
  const edges = [], eg = new Map();
  for (let a = 0; a < adj.length; a++) {
    for (let k = 0; k < adj[a].length; k += 2) {
      const b = adj[a][k]; if (b < a) continue;
      const e = edges.length; edges.push([a, b]);
      const A = nodes[a], B = nodes[b];
      for (let i = Math.floor(Math.min(A.x, B.x) / CELL); i <= Math.floor(Math.max(A.x, B.x) / CELL); i++) {
        for (let j = Math.floor(Math.min(A.y, B.y) / CELL); j <= Math.floor(Math.max(A.y, B.y) / CELL); j++) {
          const g = i + "," + j; if (!eg.has(g)) eg.set(g, []); eg.get(g).push(e);
        }
      }
    }
  }
  const ends = [];
  for (let v = 0; v < adj.length; v++) if (adj[v].length === 2) ends.push(v);   // 只連一條邊 = 端點
  for (const v of ends) {
    const P = nodes[v], seen = new Set();
    let best = null, bd = JOIN_M;
    for (const g of [Math.floor(P.x / CELL) + "," + Math.floor(P.y / CELL)]) {
      for (const e of eg.get(g) || []) {
        if (seen.has(e)) continue; seen.add(e);
        const [a, b] = edges[e];
        if (a === v || b === v || adj[v][0] === a || adj[v][0] === b) continue;
        const A = nodes[a], B = nodes[b], dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1;
        const u = Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / L2));
        const d = Math.hypot(A.x + dx * u - P.x, A.y + dy * u - P.y);
        if (d < bd) { bd = d; best = { a, b, u, x: A.x + dx * u, y: A.y + dy * u }; }
      }
    }
    if (!best) continue;
    const m = node(best.x, best.y);
    const link = (i, j) => { if (i === j) return; const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y); adj[i].push(j, d); adj[j].push(i, d); };
    link(v, m); link(m, best.a); link(m, best.b);
  }
}

// 最近的路網節點（找不到就回傳 -1）
export function nearestNode(G, x, y, maxR = 300) {
  let best = -1, bd = Infinity;
  for (let r = 0; r * CELL <= maxR; r++) {
    const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
    for (let i = gx - r; i <= gx + r; i++) {
      for (let j = gy - r; j <= gy + r; j++) {
        if (r && Math.abs(i - gx) !== r && Math.abs(j - gy) !== r) continue;   // 只看這一圈
        for (const n of G.grid.get(i + "," + j) || []) {
          const d = Math.hypot(G.nodes[n].x - x, G.nodes[n].y - y);
          if (d < bd) { bd = d; best = n; }
        }
      }
    }
    if (best >= 0 && bd <= r * CELL) break;   // 再外圈不會更近
  }
  return bd <= maxR ? best : -1;
}

// 從 (ax, ay) 到 (bx, by) 沿路走的點列；走不到就回傳 null
export function findPath(G, ax, ay, bx, by) {
  const s = nearestNode(G, ax, ay), t = nearestNode(G, bx, by);
  if (s < 0 || t < 0) return null;
  const n = G.nodes.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
  const heap = [];   // [距離, 節點]
  const push = (d, v) => {
    heap.push([d, v]);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  dist[s] = 0; push(0, s);
  while (heap.length) {
    const [d, v] = pop();
    if (v === t) break;
    if (d > dist[v]) continue;
    const a = G.adj[v];
    for (let k = 0; k < a.length; k += 2) {
      const w = a[k], nd = d + a[k + 1];
      if (nd < dist[w]) { dist[w] = nd; prev[w] = v; push(nd, w); }
    }
  }
  if (dist[t] === Infinity) return null;
  const pts = [];
  for (let v = t; v >= 0; v = prev[v]) pts.push({ x: G.nodes[v].x, y: G.nodes[v].y });
  pts.reverse();
  pts.unshift({ x: ax, y: ay });
  pts.push({ x: bx, y: by });
  return { pts, len: pathLength(pts) };
}

export function pathLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

// 走過的部分剪掉：回傳角色離路線多遠（公尺）
export function trimPath(pts, x, y) {
  let bi = 0, bd = Infinity;
  const look = Math.min(pts.length - 1, 30);
  for (let i = 0; i < look; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2));
    const d = Math.hypot(a.x + dx * u - x, a.y + dy * u - y);
    if (d < bd) { bd = d; bi = i; }
  }
  pts.splice(0, bi);
  pts[0] = { x, y };
  return bd;
}
