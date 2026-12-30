// 讀 Excel（.xlsx）第一個工作表或 CSV，回傳二維陣列（每格都是字串）。
// 不用外部套件：xlsx 是 zip，用瀏覽器內建的 DecompressionStream 解壓。

async function inflate(bytes) {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

// zip：從中央目錄找檔案
async function unzip(buf, want) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder();
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("不是 Excel 檔");
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    if (want(name)) {
      const ln = dv.getUint16(off + 26, true), lx = dv.getUint16(off + 28, true);
      const data = u8.subarray(off + 30 + ln + lx, off + 30 + ln + lx + csize);
      files[name] = td.decode(method === 8 ? await inflate(data) : data);
    }
    p += 46 + nl + xl + cl;
  }
  return files;
}

const colIdx = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

// Excel 把日期、時間存成數字：開始日、時間欄位遇到數字就轉回文字
export function excelDate(v) {
  const n = Number(v);
  if (!isFinite(n) || n < 20000) return v;
  const d = new Date(Math.round((n - 25569) * 86400000));
  return d.toISOString().slice(0, 10);
}
export function excelTime(v) {
  const n = Number(v);
  if (!isFinite(n) || n <= 0 || n >= 1) return v;
  const m = Math.round(n * 1440);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export async function readXlsx(buf) {
  const f = await unzip(buf, (n) => /^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/sheet\d+\.xml)$/.test(n));
  const xml = (s) => new DOMParser().parseFromString(s || "<x/>", "application/xml");
  const shared = [...xml(f["xl/sharedStrings.xml"]).getElementsByTagName("si")].map((si) => [...si.getElementsByTagName("t")].map((t) => t.textContent).join(""));
  // 第一個工作表的檔名
  let path = "xl/worksheets/sheet1.xml";
  const first = xml(f["xl/workbook.xml"]).getElementsByTagName("sheet")[0];
  const rid = first?.getAttribute("r:id") || first?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  if (rid) {
    const rel = [...xml(f["xl/_rels/workbook.xml.rels"]).getElementsByTagName("Relationship")].find((r) => r.getAttribute("Id") === rid);
    if (rel) path = "xl/" + rel.getAttribute("Target").replace(/^\/?xl\//, "");
  }
  const rows = [];
  for (const row of xml(f[path]).getElementsByTagName("row")) {
    const out = [];
    for (const c of row.getElementsByTagName("c")) {
      const t = c.getAttribute("t"), v = c.getElementsByTagName("v")[0]?.textContent ?? "";
      const val = t === "s" ? shared[+v] ?? "" : t === "inlineStr" ? [...c.getElementsByTagName("t")].map((x) => x.textContent).join("") : v;
      out[colIdx(c.getAttribute("r") || "A")] = String(val).trim();
    }
    rows[+row.getAttribute("r") - 1] = Array.from(out, (x) => x ?? "");
  }
  return Array.from(rows, (r) => r ?? []);
}

export function readCsv(text) {
  const rows = [[]];
  let cur = "", q = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { rows[rows.length - 1].push(cur.trim()); cur = ""; }
    else if (ch === "\n") { rows[rows.length - 1].push(cur.trim()); cur = ""; rows.push([]); }
    else if (ch !== "\r") cur += ch;
  }
  rows[rows.length - 1].push(cur.trim());
  return rows;
}

export async function readSheetFile(file) {
  if (/\.csv$/i.test(file.name)) return readCsv(await file.text());
  return readXlsx(await file.arrayBuffer());
}
