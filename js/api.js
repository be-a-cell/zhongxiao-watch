// 資料存取：有 API_URL 就連 Google Apps Script；沒有就存在本機 (localStorage)。
// 單機模式的規則與後台相同：5 公尺內同類別整併、本人 24 小時內可取消。
import { API_URL as CONFIG_URL, MERGE_M, CANCEL_HOURS, RESOLVE_N } from "./config.js";

// 網址加 ?test 時用單機模式（試玩不會寫進試算表）
const API_URL = new URLSearchParams(location.search).has("test") ? "" : CONFIG_URL;

const LOCAL_KEY = "cw_reports_v1";
const VOTE_KEY = "cw_votes_v1";
const MINE_KEY = "cw_mine_v1";
const CANCEL_MS = CANCEL_HOURS * 3600000;

// 每支手機一個固定的隨機 ID（例：ZX-7K3Q9P）。回報、確認、悄悄話都用它記錄。
// 連結 Google 帳戶後，換手機登入同一帳戶會拿回同一個 ID。
const ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉易混淆的 0/O/1/I
// ID 同時存在 localStorage 與 cookie：只清掉其中一個時可以找回（無痕模式、換瀏覽器仍會是新 ID）。
const ID_RE = /^ZX-[A-Z0-9]{6}$/;
const cookieId = () => (document.cookie.match(/(?:^|; )cw_pid=(ZX-[A-Z0-9]{6})/) || [])[1] || "";
export function setAnonId(id) {
  localStorage.setItem("cw_pid", id);
  document.cookie = `cw_pid=${id}; max-age=${5 * 365 * 86400}; path=/; SameSite=Lax; Secure`;
}
export function anonId() {
  let id = localStorage.getItem("cw_pid");
  if (!id || !ID_RE.test(id)) id = cookieId();
  if (!id) {
    const r = new Uint32Array(6);
    crypto.getRandomValues(r);
    id = "ZX-" + [...r].map((v) => ID_CHARS[v % ID_CHARS.length]).join("");
  }
  if (localStorage.getItem("cw_pid") !== id || cookieId() !== id) setAnonId(id);
  return id;
}

export const isOnline = () => Boolean(API_URL);

// App 版（Google Play）或網頁版：網頁版（電腦、手機瀏覽器都算）每天只能回報 WEB_DAILY 筆、不收通知。
// App 開啟的網址帶 ?src=twa（android/app/src/main/res/values/strings.xml 的 launch_url），或來源是 App。
// 記在 sessionStorage：只有這個 App 視窗算，不會帶到同一支手機的瀏覽器。網址加 ?web 可強制當網頁版（測試用）。
export const WEB_DAILY = 3;
const APP_PKG = "com.abclab.xizhiwatch";
try {
  const q0 = new URLSearchParams(location.search);
  if (q0.get("src") === "twa" || document.referrer.startsWith(`android-app://${APP_PKG}`)) sessionStorage.setItem("cw_app", "1");
} catch { /* 沒有 sessionStorage */ }
export function isApp() {
  if (new URLSearchParams(location.search).has("web")) return false;
  try { return sessionStorage.getItem("cw_app") === "1"; } catch { return false; }
}
const WEB_COUNT = "cw_web_reports_v1";
const dayKey = () => new Date().toLocaleDateString("sv");
export function webReportsLeft() {
  if (isApp()) return Infinity;
  const c = readJson(WEB_COUNT, {});
  return Math.max(0, WEB_DAILY - (c.d === dayKey() ? c.n || 0 : 0));
}
function countWebReport() {
  if (isApp()) return;
  const c = readJson(WEB_COUNT, {}), d = dayKey();
  localStorage.setItem(WEB_COUNT, JSON.stringify({ d, n: (c.d === d ? c.n || 0 : 0) + 1 }));
}
export const WEB_LIMIT_MSG = `網頁版每天最多回報 ${WEB_DAILY} 筆，Google Play 的 App 可以回報更多`;

const readJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch { return d; } };
const readLocal = () => readJson(LOCAL_KEY, []);
const writeLocal = (list) => localStorage.setItem(LOCAL_KEY, JSON.stringify(list));

export const myVotes = () => readJson(VOTE_KEY, {});
function saveVote(id, action) {
  const v = myVotes();
  v[`${id}:${action}`] = 1;
  localStorage.setItem(VOTE_KEY, JSON.stringify(v));
}
export const hasVoted = (id, action) => Boolean(myVotes()[`${id}:${action}`]);

// 我的回報（含被整併進別人回報的那一份），用來判斷能不能取消
export const myReports = () => readJson(MINE_KEY, []);
function saveMine(id, kind) {
  const list = myReports().filter((m) => Date.now() - new Date(m.time).getTime() < 7 * 86400000);
  list.push({ id, kind, time: new Date().toISOString() });
  localStorage.setItem(MINE_KEY, JSON.stringify(list));
}
function dropMine(id) { localStorage.setItem(MINE_KEY, JSON.stringify(myReports().filter((m) => m.id !== id))); }
// 雜湊：sha256(玩家ID:回報id) 前 12 碼，與後台 ownerHash_ 相同
export async function ownerHash(id) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${anonId()}:${id}`));
  return [...new Uint8Array(buf).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 換手機以外的情況（例如更新前回報的、清過暫存），用後台給的雜湊認回自己的回報
export async function adoptMine(r) {
  if (!r || myEntry(r.id) || !crypto.subtle) return;
  const h = await ownerHash(r.id);
  let kind = null, time = null;
  if (r.owner && r.owner === h) { kind = "own"; time = r.created; }
  else { const m = (r.mergers || []).filter((x) => x.h === h).pop(); if (m) { kind = "merge"; time = m.t; } }
  if (!kind || Date.now() - new Date(time).getTime() >= CANCEL_MS) return;
  const list = myReports().filter((m) => m.id !== r.id);
  list.push({ id: r.id, kind, time });
  localStorage.setItem(MINE_KEY, JSON.stringify(list));
}

export function myEntry(id) {
  const m = myReports().filter((x) => x.id === id).pop();
  return m && Date.now() - new Date(m.time).getTime() < CANCEL_MS ? m : null;
}

async function post(body, retry = 1) {
  // text/plain 避免 CORS 預檢，Apps Script 可直接讀 e.postData.contents
  const res = await fetch(API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
  const data = await res.json();
  // 很多人同時送出、後台排隊太久：等一下自動再送一次
  if (!data.ok && data.busy && retry > 0) { await new Promise((r) => setTimeout(r, 1500 + Math.random() * 1500)); return post(body, retry - 1); }
  if (!data.ok) throw new Error(data.error || "送出失敗");
  return data;
}

// days：手機要看幾天內的回報（後台分 30 / 90 / 365 天三種清單，越短越省流量）
export async function listReports(days = 30) {
  if (!API_URL) return readLocal().filter((r) => !r.cancelled);
  const res = await fetch(`${API_URL}?action=list&days=${days}&t=${Date.now()}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "讀取失敗");
  return data.reports;
}

const distM = (a, b) => Math.hypot((a.lat - b.lat) * 110574, (a.lon - b.lon) * 100838);

// 回傳 { report, merged }
export async function addReport(r) {
  const fields = ["cat", "at", "freq", "lat", "lon", "road", "lane", "alley", "no", "sub", "floor", "village", "lamp", "plate"];
  const clean = Object.fromEntries(fields.map((k) => [k, r[k] ?? ""]));
  if (webReportsLeft() <= 0) throw new Error(WEB_LIMIT_MSG);
  if (!API_URL) {
    const list = readLocal();
    const now = new Date().toISOString();
    let best = null, bd = MERGE_M;
    for (const o of list) {
      if (o.cat !== clean.cat || o.cancelled) continue;
      const d = distM(o, clean);
      if (d <= bd) { bd = d; best = o; }
    }
    if (best) {
      if (myEntry(best.id)) throw new Error("這裡你 24 小時內已回報過");
      best.merged = (best.merged || 0) + 1;
      best.lastAt = now; best.resolvedN = 0;
      if (clean.plate) best.plates = [{ p: maskPlate(clean.plate), t: clean.at }, ...(best.plates || [])];
      noteConflictLocal(best, clean);
      if (clean.lamp && !best.lamp) best.lamp = clean.lamp;
      if (new Date(clean.at) > new Date(best.at || 0)) { best.at = clean.at; best.freq = clean.freq; }
      writeLocal(list);
      saveMine(best.id, "merge");
      countWebReport();
      return { report: best, merged: true };
    }
    const item = { id: "L" + Date.now().toString(36), created: now, lastAt: now, metoo: 0, called: 0, watch: 0, merged: 0,
      channels: [], resolvedAt: "", method: "", person: "", personRole: "", hasProof: false, ...clean,
      plates: clean.plate ? [{ p: maskPlate(clean.plate), t: clean.at }] : [] };
    delete item.plate;
    list.push(item);
    writeLocal(list);
    saveMine(item.id, "own");
    countWebReport();
    return { report: item, merged: false };
  }
  const data = await post({ action: "report", anon: anonId(), dev: isApp() ? "app" : "web", ...clean });
  countWebReport();
  saveMine(data.report.id, data.merged ? "merge" : "own");
  return { report: data.report, merged: data.merged };
}

// ---------- 資料確認：同一處不同手機填的地址或路燈編號不一樣 ----------
// 線上由後台記錄與統計；單機（測試）存在本機，回答一次就採用
const CHECK_LOCAL = "cw_checks_local_v1";
export const addrOnly = (o) => {
  let s = String(o.road || "");
  if (!s) return "";
  if (o.lane) s += o.lane + "巷";
  if (o.alley) s += o.alley + "弄";
  if (o.no) s += o.no + "號";
  if (o.sub) s += "之" + o.sub;
  return s;
};
function noteConflictLocal(base, mine) {
  const a = addrOnly(base), b = addrOnly(mine), out = [];
  if (b && a !== b) out.push(["addr", a, b]);
  if (mine.lamp && base.lamp && mine.lamp !== base.lamp) out.push(["lamp", base.lamp, mine.lamp]);
  if (!out.length) return;
  const list = readJson(CHECK_LOCAL, []);
  for (const [kind, x, y] of out) {
    list.push({ cid: "k" + Math.random().toString(16).slice(2, 11).padEnd(9, "0"), id: base.id, kind, a: x, b: y, data: { ...mine }, result: "" });
  }
  localStorage.setItem(CHECK_LOCAL, JSON.stringify(list));
}
export async function fetchChecks() {
  if (API_URL) return (await post({ action: "checks", anon: anonId() })).checks || [];
  const reps = readLocal();
  return readJson(CHECK_LOCAL, []).filter((c) => !c.result).map((c) => {
    const r = reps.find((o) => o.id === c.id && !o.cancelled);
    return r ? { cid: c.cid, id: c.id, kind: c.kind, a: c.a, b: c.b, cat: r.cat, lat: r.lat, lon: r.lon, village: r.village || "" } : null;
  }).filter(Boolean);
}
// v：a 原本的對 | b 另一個對 | diff 不是同一件 | unsure 不清楚
export async function answerCheck(cid, v) {
  if (API_URL) return post({ action: "checkVote", anon: anonId(), cid, v });
  const list = readJson(CHECK_LOCAL, []), c = list.find((x) => x.cid === cid);
  if (!c || c.result) return { ok: true, settled: "" };
  if (v === "unsure") return { ok: true, settled: "" };
  const reps = readLocal(), r = reps.find((o) => o.id === c.id);
  if (r && v === "b") {
    if (c.kind === "lamp") r.lamp = c.b;
    else for (const k of ["road", "lane", "alley", "no", "sub"]) r[k] = c.data[k] ?? "";
  }
  if (r && v === "diff") {
    r.merged = Math.max(0, (r.merged || 0) - 1);
    const now = new Date().toISOString();
    reps.push({ id: "L" + Date.now().toString(36), created: now, lastAt: now, metoo: 0, called: 0, watch: 0, merged: 0,
      channels: [], resolvedAt: "", method: "", person: "", personRole: "", hasProof: false, plates: [], ...c.data, plate: undefined });
    for (const o of list) if (o.id === c.id && JSON.stringify(o.data) === JSON.stringify(c.data)) o.result = "已分開";
  }
  writeLocal(reps);
  c.result = v;
  localStorage.setItem(CHECK_LOCAL, JSON.stringify(list));
  return { ok: true, settled: v };
}

// action: metoo | watch | called（called 要帶通報管道）
export async function vote(id, action, channel = "", caseNo = "") {
  if (hasVoted(id, action)) return null;
  if (!API_URL) {
    const list = readLocal();
    const item = list.find((x) => x.id === id);
    if (item) {
      if (action !== "called" && myReports().some((m) => m.id === id && m.kind === "own")) throw new Error("不能確認自己的回報");
      item[action] = (item[action] || 0) + 1;
      if (action === "metoo") { item.lastAt = new Date().toISOString(); item.resolvedN = 0; }
      if (action === "called") { item.channels = [...(item.channels || []), channel]; if (caseNo) item.cases = (+item.cases || 0) + 1; }
      writeLocal(list);
    }
    saveVote(id, action);
    return item;
  }
  const data = await post({ action: "vote", id, kind: action, channel, caseNo, anon: anonId() });
  saveVote(id, action);
  return data.report;
}

// 已改善：method = seen | photo | doc | talk；photo 為 dataURL（已縮圖）
export async function resolve(id, { method, person = "", personRole = "", photo = "" }) {
  if (!API_URL) {
    const list = readLocal();
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error("找不到這筆回報");
    // 單機模式：同一支手機可重複標記（方便測試）；滿 RESOLVE_N 次才算解決
    const names = { seen: "現場看到已改善", photo: "照片證明", doc: "正式文件", talk: "口頭宣導" };
    const n = (+item.resolvedN || 0) + 1;
    item.resolvedN = n; item.hasProof = item.hasProof || Boolean(photo);
    if (method !== "seen" || !item.method) Object.assign(item, { method: names[method], person, personRole });   // 保留有負責人或照片的紀錄
    if (n >= RESOLVE_N) item.resolvedAt = new Date().toISOString();
    writeLocal(list);
    return item;
  }
  const data = await post({ action: "resolve", id, method, person, personRole, photo, anon: anonId() });
  return data.report;
}

// 遮蔽車牌（與 Code.gs 相同）：ABC-1234 → A**-**34
export function maskPlate(p) {
  const ch = [...String(p)], idx = ch.map((c, i) => (c === "-" ? -1 : i)).filter((i) => i >= 0);
  const keep = [idx[0], idx[idx.length - 2], idx[idx.length - 1]];
  return ch.map((c, i) => (c === "-" || keep.includes(i) ? c : "*")).join("");
}

// 違停：同一件再記一台車
export async function addPlate(id, plate, at) {
  if (!API_URL) {
    const list = readLocal();
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error("找不到這筆回報");
    item.plates = [{ p: maskPlate(plate), t: at }, ...(item.plates || [])];
    item.lastAt = new Date().toISOString();
    writeLocal(list);
    return item;
  }
  const data = await post({ action: "plate", id, plate, at, anon: anonId() });
  return data.report;
}

// 上傳證據（照片、錄音、影片）：dataURL；審核通過後才會公開
export async function uploadEvidence(id, data, face = false) {
  if (!API_URL) throw new Error("單機模式不能上傳");
  return post({ action: "evidence", id, data, face: Boolean(face), anon: anonId() });
}

// 具名陳情（選填）：只存在後台「陳情連署」，畫面只看得到人數
const COSIGN_KEY = "cw_cosign_v1";
export const cosignInfo = () => readJson(COSIGN_KEY, { me: null, ids: {} });
export async function cosign(id, info) {
  const name = String(info.name || "").trim(), area = String(info.area || "").trim(), contact = String(info.contact || "").trim();
  if (name.length < 2) throw new Error("請填真實姓名");
  if (area.length < 2) throw new Error("請填居住路段或範圍");
  if (!/^[0-9()#+\- ]{6,20}$/.test(contact) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) throw new Error("請填電話或 Email");
  let n;
  if (API_URL) n = (await post({ action: "cosign", id, name, area, contact, anon: anonId() })).n;
  const c = cosignInfo();
  if (!API_URL) n = 1;
  c.me = { name, area, contact };                      // 下次自動帶入（只存在這台手機）
  c.ids[id] = true;
  localStorage.setItem(COSIGN_KEY, JSON.stringify(c));
  return n;
}

// 里長或查核單位申請陳情資料（寫進試算表「陳情資料申請」）
export async function requestPetition(id, info) {
  if (!API_URL) throw new Error("單機模式不能送出");
  return post({ action: "petition", id, ...info, anon: anonId() });
}

// 取消自己的回報（24 小時內）。回傳 { removed, report }
export async function cancel(id) {
  const mine = myEntry(id);
  if (!mine) throw new Error("只能取消自己 24 小時內的回報");
  if (!API_URL) {
    const list = readLocal();
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error("找不到這筆回報");
    if (mine.kind === "own") {
      if ((item.merged || 0) + (+item.metoo || 0) + (+item.watch || 0) > 0) throw new Error("已有其他人回報或確認，不能取消");
      item.cancelled = new Date().toISOString();
    } else item.merged = Math.max(0, (item.merged || 0) - 1);
    writeLocal(list);
    dropMine(id);
    return { removed: mine.kind === "own", report: item };
  }
  const data = await post({ action: "cancel", id, anon: anonId() });
  dropMine(id);
  return data;
}

// 平安回報：這裡沒問題
const SAFE_LOCAL = "cw_safe_local_v1";
export async function reportSafe(p) {
  if (API_URL) await post({ action: "safe", anon: anonId(), lat: p.lat, lon: p.lon, road: p.road || "", village: p.village || "" });
  else localStorage.setItem(SAFE_LOCAL, JSON.stringify([...readJson(SAFE_LOCAL, []), [p.lat, p.lon, 1, Date.now()]].slice(-200)));
  return true;
}
// 近 30 天平安回報的地方：[緯度, 經度, 次數, 最後一次是幾天前]（約 100 公尺一格，沒有 ID）
export async function listSafe() {
  if (!API_URL) return readJson(SAFE_LOCAL, []).map(([la, lo, n, t]) => [la, lo, n, t ? (Date.now() - t) / 86400000 : 0]).filter((q) => q[3] < 30);
  const res = await fetch(`${API_URL}?action=safe&t=${Math.floor(Date.now() / 600000)}`);
  const d = await res.json();
  if (!d.ok) throw new Error(d.error || "讀取失敗");
  return d.spots || [];
}

// ---------- Google 帳戶（可不連結）：備份玩家 ID、外觀與等級 ----------
const LINK_KEY = "cw_link_v1";
export const getLink = () => readJson(LINK_KEY, null);
const setLink = (token) => localStorage.setItem(LINK_KEY, JSON.stringify({ token, at: new Date().toISOString() }));

// idToken：Google 登入回傳的憑證。回傳 { created, anon, profile, progress }
export async function linkGoogle(idToken, profile, progress) {
  let d;
  if (!API_URL) {   // 單機測試：模擬連結
    d = { ok: true, created: true, anon: anonId(), profile, progress, token: "local" };
  } else {
    d = await post({ action: "link", idToken, anon: anonId(), profile, progress });
  }
  // 帳戶已有 ID：這支手機改用同一個 ID（之後的回報、取消都接得上）
  if (ID_RE.test(d.anon || "")) setAnonId(d.anon);
  setLink(d.token);
  return d;
}

export async function syncAccount(profile, progress, keepalive = false) {
  const link = getLink();
  if (!link) return null;
  if (!API_URL) { setLink(link.token); return null; }
  const res = await fetch(API_URL, { method: "POST", keepalive, headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "sync", token: link.token, anon: anonId(), profile, progress }) });
  const d = await res.json();
  if (!d.ok) {
    if (d.relink) localStorage.removeItem(LINK_KEY);
    const e = new Error(d.error || "同步失敗"); e.relink = Boolean(d.relink); throw e;
  }
  setLink(link.token);
  return d;
}

export async function unlinkAccount() {
  const link = getLink();
  localStorage.removeItem(LINK_KEY);
  if (link && API_URL) await post({ action: "unlink", token: link.token, anon: anonId() });
}

// ---------- 悄悄話：只送給管理者 ----------
const WHISPER_KEY = "cw_whispers_v1";
export const WHISPER_MAX = 300;

export const myWhispers = () => readJson(WHISPER_KEY, []);

export const WHISPER_KINDS = ["意見", "問題回報", "資料更正", "里長或機關聯絡", "其他"];

export async function sendWhisper(text, about = null, kind = "意見") {
  text = String(text || "").trim();
  if (!text) throw new Error("請輸入內容");
  if (text.length > WHISPER_MAX) throw new Error(`最多 ${WHISPER_MAX} 字`);
  const body = { action: "whisper", anon: anonId(), text, kind, report: about?.id || "", lat: about?.lat ?? "", lon: about?.lon ?? "" };
  if (API_URL) await post(body);
  const list = myWhispers();
  list.push({ time: new Date().toISOString(), text, report: body.report });
  localStorage.setItem(WHISPER_KEY, JSON.stringify(list.slice(-50)));
  return list;
}

// ---------- 邀請好友、灑花、通知 ----------
const FCODE_KEY = "cw_fcode_v1";
const MYFLOWER_KEY = "cw_myflowers_v1";
const LOCAL_FLOWER_KEY = "cw_localflowers_v1";
export const CODE_RE = /^[A-Z2-9]{6}$/;
export const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

// 我的好友碼（後台發的；單機模式在本機產生，只能給別人看）
export async function friendCode() {
  const saved = readJson(FCODE_KEY, null);
  if (saved && saved.anon === anonId()) return saved.code;
  let code;
  if (API_URL) code = (await post({ action: "friendCode", anon: anonId() })).code;
  else code = Array.from({ length: 6 }, () => ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)]).join("");
  localStorage.setItem(FCODE_KEY, JSON.stringify({ anon: anonId(), code }));
  return code;
}
export async function useFriendCode(code) {
  code = cleanCode(code);
  if (!CODE_RE.test(code)) throw new Error("好友碼是 6 個英文或數字");
  if (!API_URL) throw new Error("單機模式不能使用好友碼");
  return post({ action: "useCode", anon: anonId(), code });
}

export const myFlowers = () => readJson(MYFLOWER_KEY, []);
export async function dropFlower(lat, lon) {
  let id;
  if (API_URL) id = (await post({ action: "flower", anon: anonId(), lat, lon })).id;
  else {
    id = "FL" + Math.random().toString(36).slice(2, 10).toUpperCase();
    localStorage.setItem(LOCAL_FLOWER_KEY, JSON.stringify([...readJson(LOCAL_FLOWER_KEY, []), { id, lat, lon, at: new Date().toISOString() }].slice(-50)));
  }
  localStorage.setItem(MYFLOWER_KEY, JSON.stringify([...myFlowers(), id].slice(-60)));
  return id;
}
// 地上的花：[{ id, lat, lon, mine }]
export async function listFlowers() {
  const mine = new Set(myFlowers());
  let list;
  if (API_URL) {
    const res = await fetch(`${API_URL}?action=flowers&t=${Date.now()}`);
    const d = await res.json();
    if (!d.ok) throw new Error(d.error || "讀取失敗");
    list = d.flowers;
  } else {
    const since = Date.now() - 3 * 86400000;
    list = readJson(LOCAL_FLOWER_KEY, []).filter((f) => new Date(f.at).getTime() > since);
  }
  return list.map((f) => ({ ...f, mine: mine.has(f.id) }));
}
export async function pickFlower(id) {
  if (!API_URL) throw new Error("單機模式沒有別人的花");
  return post({ action: "pick", anon: anonId(), id });
}
export async function fetchNotes() {
  if (!API_URL) return [];
  return (await post({ action: "notes", anon: anonId() })).notes || [];
}

// ---------- 好康逗相報 ----------
// 線上：後台 AI 審查後上架；單機：直接存在本機（測試用）
const PERK_LOCAL = "cw_perks_local_v1";
const PERK_MINE = "cw_perks_mine_v1";
const PERK_ACTS = "cw_perks_acts_v1";   // { "id:like": 1, "id:report": 1 }
export const myPerks = () => readJson(PERK_MINE, []);
// 表單登記、之後匯入的好康：後台通知後記成自己的（才能編輯）
export function addMyPerk(id) {
  if (!/^P[A-Z0-9]{8}$/.test(String(id)) || myPerks().includes(id)) return;
  localStorage.setItem(PERK_MINE, JSON.stringify([...myPerks(), id].slice(-100)));
}
export const perkActs = () => readJson(PERK_ACTS, {});
export const PERK_REPORT_REASONS = ["不實", "重複", "廣告推銷", "不當內容", "其他"];
// ---------- 開發投票：一人一票，可以改投 ----------
const ROAD_MINE = "cw_road_vote_v1", ROAD_LOCAL = "cw_road_local_v1";
export const myRoadVote = () => localStorage.getItem(ROAD_MINE) || "";
export async function roadCounts() {
  if (!API_URL) return readJson(ROAD_LOCAL, {});
  const res = await fetch(`${API_URL}?action=roadmap&t=${Date.now()}`);
  const d = await res.json();
  if (!d.ok) throw new Error(d.error || "讀取失敗");
  return d.counts || {};
}
export async function roadVote(id) {
  let counts;
  if (API_URL) counts = (await post({ action: "roadVote", anon: anonId(), id })).counts || {};
  else {
    counts = readJson(ROAD_LOCAL, {});
    const was = myRoadVote();
    if (was && counts[was]) counts[was]--;
    counts[id] = (counts[id] || 0) + 1;
    localStorage.setItem(ROAD_LOCAL, JSON.stringify(counts));
  }
  localStorage.setItem(ROAD_MINE, id);
  return counts;
}

export async function listPerks() {
  if (!API_URL) return readJson(PERK_LOCAL, []);
  const res = await fetch(`${API_URL}?action=perks&t=${Date.now()}`);
  const d = await res.json();
  if (!d.ok) throw new Error(d.error || "讀取失敗");
  return Array.isArray(d.perks) ? d.perks : [];   // 後台還沒更新時沒有 perks
}
export async function postPerk(p) {
  let out;
  if (API_URL) out = await post({ action: "perk", anon: anonId(), ...p });
  else {
    const list = readJson(PERK_LOCAL, []);
    const nt = (s) => String(s || "").replace(/[\s\u3000，。、！？!?,.()（）「」『』【】~～\-—_]/g, "").toLowerCase();
    if (list.some((x) => nt(x.title) === nt(p.title) && x.date <= (p.end || p.date) && p.date <= (x.end || x.date))) throw new Error("已經有人發布過同樣的活動");
    const id = "P" + Math.random().toString(36).slice(2, 10).toUpperCase();
    list.push({ id, title: p.title, kind: p.kind, who: p.who, date: p.date, end: p.end || p.date, time: [p.t0, p.t1].filter(Boolean).join("–"),
      place: p.place, lat: p.lat ?? "", lon: p.lon ?? "", body: p.body, photo: p.photo || "", likes: 0, joins: 0, user: true, at: new Date().toISOString() });
    localStorage.setItem(PERK_LOCAL, JSON.stringify(list.slice(-100)));
    out = { ok: true, id, status: "已發布" };
  }
  localStorage.setItem(PERK_MINE, JSON.stringify([...myPerks(), out.id].slice(-100)));
  return out;
}
// 編輯自己的好康：線上會重新 AI 審查。photo："keep" 沿用、"" 拿掉、data URL 換新
export async function editPerk(id, p) {
  if (API_URL) return post({ action: "perkEdit", anon: anonId(), id, ...p });
  const list = readJson(PERK_LOCAL, []), x = list.find((y) => y.id === id);
  if (!x) throw new Error("找不到這則好康");
  Object.assign(x, { title: p.title, kind: p.kind, who: p.who, date: p.date, end: p.end || p.date, time: [p.t0, p.t1].filter(Boolean).join("–"),
    place: p.place, lat: p.lat ?? "", lon: p.lon ?? "", body: p.body, photo: p.photo === "keep" ? x.photo : p.photo || "", edited: true });
  localStorage.setItem(PERK_LOCAL, JSON.stringify(list));
  return { ok: true, id, status: "已發布" };
}
export async function perkAct(id, act, reason = "") {
  const k = `${id}:${act}`, acts = perkActs();
  if (acts[k]) return { ok: true, again: true };
  if (API_URL) await post({ action: "perkAct", anon: anonId(), id, act, reason });
  else if (act === "like" || act === "join") {
    const list = readJson(PERK_LOCAL, []), p = list.find((x) => x.id === id), f = act === "like" ? "likes" : "joins";
    if (p) { p[f] = (p[f] || 0) + 1; localStorage.setItem(PERK_LOCAL, JSON.stringify(list)); }
  }
  acts[k] = 1;
  localStorage.setItem(PERK_ACTS, JSON.stringify(acts));
  return { ok: true };
}
