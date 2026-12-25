// 社區巡守地圖：可調整的設定都在這裡。
// 部署 Google Apps Script 後，把網址貼到 API_URL；留空 = 單機模式（資料只存在本機）。
export const API_URL = "https://script.google.com/macros/s/AKfycby2SSUa87Pj5Trgnbkj7k0mtwwq6JMxzQkVGWO1yKGjyZ9tdo0As5ofDfL3L5jrCs8H/exec";

export const APP_TITLE = "忠孝里巡守地圖";

// 管委會：填了才會出現在處理方式裡。
// 里長與派出所依回報位置自動帶入（資料在 data/villages.json，由 tools/build_villages.py 產生）。
export const LOCAL_CONTACTS = {
  committee: { label: "社區管委會", tel: "" },
};

// 分類：顏色圓點（暫定）。tips 為一句話的處理重點；actions 會變成可直接撥打的按鈕。
export const CATEGORIES = [
  {
    id: "smoke", name: "二手菸", color: "#8b5cf6",
    tips: "記下時段與位置，同一地點累積多筆後一併陳情。",
    actions: [
      { label: "新北市民專線（衛生局）", tel: "1999" },
      { label: "國健署菸害申訴專線", tel: "0800531531" },
      { label: "戒菸專線（想戒菸的人）", tel: "0800636363" },
      { local: "committee" }, { local: "chief" },
    ],
  },
  {
    id: "dog", name: "狗吠", color: "#f97316",
    tips: "先與飼主或管委會溝通；疑似棄養或虐待可請動保處查看。",
    actions: [
      { label: "新北市民專線（動保處）", tel: "1999" },
      { local: "committee" }, { local: "chief" },
    ],
  },
  {
    id: "noise", name: "噪音", color: "#ef4444",
    tips: "環保局 24 小時受理；夜間喧嘩可報警。",
    actions: [
      { label: "新北市民專線（環保局）", tel: "1999" },
      { label: "環境部公害陳情專線", tel: "0800066666" },
      { label: "夜間喧嘩報案", tel: "110" },
      { local: "police" }, { local: "committee" },
    ],
  },
  {
    id: "light", name: "路燈昏暗", color: "#eab308",
    tips: "撥 1999 時告知燈桿上的編號，報修最快。",
    actions: [
      { label: "新北市民專線（路燈報修）", tel: "1999" },
      { local: "chief" },
    ],
  },
  {
    id: "clutter", name: "人行道雜物", color: "#0ea5e9",
    tips: "騎樓、人行道堆物占用可陳情；擋住車道或有危險請報警。",
    actions: [
      { label: "新北市民專線", tel: "1999" },
      { label: "妨礙交通報案", tel: "110" },
      { local: "chief" }, { local: "police" },
    ],
  },
  {
    id: "gang", name: "治安疑慮", color: "#1f2937",
    tips: "不要靠近或拍攝當事人；有立即危險直接撥 110。",
    actions: [
      { label: "緊急報案", tel: "110" },
      { label: "汐止分局", tel: "0226412610" },
      { label: "新北市警察局報案專線", tel: "0280725454" },
      { local: "police" }, { local: "chief" },
    ],
  },
  {
    id: "parking", name: "違停", color: "#db2777",
    tips: "拍照後 7 天內可上網檢舉；擋住出入口、消防通道或有危險請報警。",
    actions: [
      { label: "交通違規檢舉系統", url: "https://tvrs.ntpd.gov.tw/" },
      { label: "妨礙通行報案", tel: "110" },
      { label: "新北市民專線", tel: "1999" },
      { local: "police" },
    ],
  },
  {
    id: "building", name: "違建", color: "#92400e",
    tips: "施工中的新違建可優先查報；記下門牌與樓層。",
    actions: [
      { label: "新北市民專線（違建查報）", tel: "1999" },
      { local: "chief" },
    ],
  },
  {
    id: "other", name: "其他", color: "#94a3b8",
    tips: "坑洞、積水、號誌故障等都可回報。",
    actions: [
      { label: "新北市民專線", tel: "1999" },
      { local: "chief" },
    ],
  },
];

// 頻率：搭配確切的發生時間
export const FREQ_OPTIONS = [
  { id: "once", name: "只有這次" },
  { id: "sometimes", name: "偶爾" },
  { id: "weekly", name: "每週數次" },
  { id: "daily", name: "幾乎每天" },
];

// 通報管道（按「我已通報」時選）
export const CALL_CHANNELS = ["里長", "1999", "110", "派出所", "線上檢舉", "其他"];

// 改善方式：照片證明、正式文件要附照片；口頭宣導要有負責人
export const RESOLVE_METHODS = [
  { id: "photo", name: "照片證明", photo: true },
  { id: "doc", name: "正式文件", photo: true },
  { id: "talk", name: "口頭宣導", person: true },
];
export const PERSON_ROLES = ["里長", "里幹事", "管委會", "警察", "店家", "居民", "其他"];

// 角色（扮演居民）。每個角色有外觀與每日任務。
export const ROLES = [
  {
    id: "resident", name: "居民", head: "#f5d0a9", body: "#1f2937",
    missions: [
      { id: "report1", text: "回報 1 件社區問題", type: "report", goal: 1 },
      { id: "confirm2", text: "確認 2 件別人的回報", type: "confirm", goal: 2 },
    ],
  },
  {
    id: "patrol", name: "巡守隊", head: "#f5d0a9", body: "#f59e0b",
    missions: [
      { id: "walk500", text: "巡守步行 500 公尺", type: "walk", goal: 500 },
      { id: "confirm3", text: "確認 3 件回報", type: "confirm", goal: 3 },
    ],
  },
  {
    id: "parent", name: "家長", head: "#f5d0a9", body: "#2563eb",
    missions: [
      { id: "visitSchool", text: "走到樟樹國小附近", type: "visit", target: "樟樹國小", goal: 1 },
      { id: "light1", text: "檢查上學路的路燈並回報 1 件", type: "report", cat: "light", goal: 1 },
    ],
  },
  {
    id: "shop", name: "店家", head: "#f5d0a9", body: "#16a34a",
    missions: [
      { id: "arcade", text: "走進騎樓巡一段", type: "arcade", goal: 1 },
      { id: "clutter1", text: "回報或確認 1 件人行道雜物", type: "any", cat: "clutter", goal: 1 },
    ],
  },
  {
    id: "walker", name: "遛狗人", head: "#f5d0a9", body: "#a16207",
    missions: [
      { id: "walk300", text: "散步 300 公尺", type: "walk", goal: 300 },
      { id: "report1", text: "回報 1 件社區問題", type: "report", goal: 1 },
    ],
  },
  {
    id: "student", name: "學生", head: "#f5d0a9", body: "#dc2626",
    missions: [
      { id: "walk200", text: "放學路上走 200 公尺", type: "walk", goal: 200 },
      { id: "confirm1", text: "確認 1 件回報", type: "confirm", goal: 1 },
    ],
  },
];

export const NEAR_ALERT_M = 30;      // 靠近回報點多少公尺內提醒
export const ARCADE_ENTER_M = 4.5;   // 距騎樓中心線多少公尺內算「進入」
export const MERGE_M = 5;            // 同類別幾公尺內的回報整併成同一件
export const CANCEL_HOURS = 24;      // 回報後幾小時內本人可取消
