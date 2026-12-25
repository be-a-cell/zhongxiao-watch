// 資料存取：有 API_URL 就連 Google Apps Script；沒有就存在本機 (localStorage)。
import { API_URL as CONFIG_URL } from "./config.js";

// 網址加 ?test 時用單機模式（試玩不會寫進試算表）
const API_URL = new URLSearchParams(location.search).has("test") ? "" : CONFIG_URL;

const LOCAL_KEY = "cw_reports_v1";
const VOTE_KEY = "cw_votes_v1";

// 每支手機一個固定的隨機 ID（例：ZX-7K3Q9P）。回報、確認、悄悄話都用它記錄。
const ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉易混淆的 0/O/1/I
export function anonId() {
  let id = localStorage.getItem("cw_pid");
  if (!id || !/^ZX-[A-Z0-9]{6}$/.test(id)) {
    const r = new Uint32Array(6);
    crypto.getRandomValues(r);
    id = "ZX-" + [...r].map((v) => ID_CHARS[v % ID_CHARS.length]).join("");
    localStorage.setItem("cw_pid", id);
  }
  return id;
}

export const isOnline = () => Boolean(API_URL);

function readLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]"); } catch { return []; }
}
function writeLocal(list) { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); }

export function myVotes() {
  try { return JSON.parse(localStorage.getItem(VOTE_KEY) || "{}"); } catch { return {}; }
}
function saveVote(id, action) {
  const v = myVotes();
  v[`${id}:${action}`] = 1;
  localStorage.setItem(VOTE_KEY, JSON.stringify(v));
}
export const hasVoted = (id, action) => Boolean(myVotes()[`${id}:${action}`]);

async function post(body) {
  // text/plain 避免 CORS 預檢，Apps Script 可直接讀 e.postData.contents
  const res = await fetch(API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "送出失敗");
  return data;
}

export async function listReports() {
  if (!API_URL) return readLocal();
  const res = await fetch(`${API_URL}?action=list&t=${Date.now()}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "讀取失敗");
  return data.reports;
}

export async function addReport(r) {
  const fields = ["cat", "at", "freq", "lat", "lon", "road", "lane", "alley", "no", "sub", "floor"];
  const clean = Object.fromEntries(fields.map((k) => [k, r[k] ?? ""]));
  const body = { action: "report", anon: anonId(), ...clean };
  if (!API_URL) {
    const list = readLocal();
    const item = { id: "L" + Date.now().toString(36), created: new Date().toISOString(), metoo: 0, resolved: 0, called: 0, ...clean };
    list.push(item);
    writeLocal(list);
    return item;
  }
  const data = await post(body);
  return data.report;
}

// action: metoo | resolved | called
export async function vote(id, action) {
  if (hasVoted(id, action)) return null;
  if (!API_URL) {
    const list = readLocal();
    const item = list.find((x) => x.id === id);
    if (item) { item[action] = (item[action] || 0) + 1; writeLocal(list); }
    saveVote(id, action);
    return item;
  }
  const data = await post({ action: "vote", id, kind: action, anon: anonId() });
  saveVote(id, action);
  return data.report;
}

// ---------- 悄悄話：只送給管理者 ----------
const WHISPER_KEY = "cw_whispers_v1";
export const WHISPER_MAX = 300;

export function myWhispers() {
  try { return JSON.parse(localStorage.getItem(WHISPER_KEY) || "[]"); } catch { return []; }
}

export async function sendWhisper(text, about = null) {
  text = String(text || "").trim();
  if (!text) throw new Error("請輸入內容");
  if (text.length > WHISPER_MAX) throw new Error(`最多 ${WHISPER_MAX} 字`);
  const body = { action: "whisper", anon: anonId(), text, report: about?.id || "", lat: about?.lat ?? "", lon: about?.lon ?? "" };
  if (API_URL) await post(body);
  const list = myWhispers();
  list.push({ time: new Date().toISOString(), text, report: body.report });
  localStorage.setItem(WHISPER_KEY, JSON.stringify(list.slice(-50)));
  return list;
}
