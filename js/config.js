// 社區巡守地圖：可調整的設定都在這裡。
// 部署 Google Apps Script 後，把網址貼到 API_URL；留空 = 單機模式（資料只存在本機）。
export const API_URL = "https://script.google.com/macros/s/AKfycby2SSUa87Pj5Trgnbkj7k0mtwwq6JMxzQkVGWO1yKGjyZ9tdo0As5ofDfL3L5jrCs8H/exec";

export const APP_TITLE = "汐止巡守地圖";
// 預設起點的里；網址加 ?v=樟樹里 可指定別的里（各里的 QR Code 用）
export const HOME_VILLAGE = "忠孝里";

// Google 登入用戶端 ID（連結帳戶備份等級與外觀用，見 docs/部署說明.md）；留空 = 不顯示連結按鈕
// 要和 backend/Code.gs 的 GOOGLE_CLIENT_ID 一樣
// 贊助：綠界收款連結，一個金額一個網址；amount 0 = 讓對方自己填金額。全部留空 = 選單不顯示「贊助」。
// Google Play 版不顯示（Play 規定 App 內贊助要用 Play 付款）。
export const SPONSOR_LINKS = [
  { amount: 30, url: "https://p.ecpay.com.tw/403A403" },
  { amount: 50, url: "https://p.ecpay.com.tw/0D10747" },
  { amount: 100, url: "https://p.ecpay.com.tw/4B8B6C2" },
  { amount: 0, url: "https://p.ecpay.com.tw/5759650" },
];
// 綠界收款審核通過後改成 true，選單才會出現「贊助」
export const SPONSOR_ON = false;
export const SPONSOR_URL = SPONSOR_ON && SPONSOR_LINKS.some((l) => l.url) ? "set" : "";
// 管理者 Email：里長或查核單位來信索取陳情資料
export const CONTACT_EMAIL = "leafbyte.studio.tw@gmail.com";
export const GOOGLE_CLIENT_ID = "";

// 衣服顏色（另外可自訂）
export const BODY_COLORS = ["#64748b", "#1e3a8a", "#8b5cf6", "#16a34a", "#d97706", "#eab308",
  "#dc2626", "#2563eb", "#db2777", "#0891b2", "#1f2937", "#f8fafc"];
// 角色舊的預設衣服顏色 → 新的（玩家沒自己改過才換）
export const OLD_ROLE_BODY = { resident: "#1f2937", patrol: "#f59e0b", parent: "#2563eb", walker: "#a16207", student: "#dc2626" };

// 管委會：填了才會出現在處理方式裡。
// 里長與派出所依回報位置自動帶入（汐止區 50 里；派出所依汐止分局公告的轄區；資料在 data/villages.json）。
export const LOCAL_CONTACTS = {
  committee: { label: "社區管委會", tel: "" },
};

// 分類：顏色圓點（暫定）。
// steps：新北市（汐止區）的處理步驟，依情況由輕到重；actions 會變成可直接撥打或開啟的按鈕。
// local: chief = 該里里長、police = 最近的派出所、committee = 管委會（依回報位置自動帶入）。
export const CATEGORIES = [
  {
    id: "smoke", name: "二手菸", color: "#8b5cf6",
    tips: "先和當事人溝通；同一棟樓找管委會；禁菸場所打 1999。",
    steps: [
      "先和當事人好好溝通，可以把下面「如果你是吸菸的人」給對方看。",
      "同一棟樓（陽台、樓梯間、管道間飄菸）：請管委會協調；社區可在規約訂定禁菸區。住宅內吸菸不適用菸害防制法。",
      "留下紀錄：日期、時段、位置，可拍現場或門牌。",
      "禁菸場所（室內公共場所、學校、醫院、騎樓等公告禁菸處）有人吸菸：打 1999 由衛生局稽查，或打國健署菸害申訴專線。",
      "長期沒有改善：累積多筆紀錄後，向里長或市長信箱一併陳情。",
    ],
    actions: [
      { label: "新北市民專線（衛生局）", tel: "1999" },
      { label: "國健署菸害檢舉專線（市話撥打）", tel: "0800531531" },
      { label: "新北市長信箱（線上陳情）", url: "https://service.ntpc.gov.tw/contact/Index.action" },
      { local: "committee" }, { local: "chief" },
    ],
    // 給吸菸的人：不是要大家戒菸，而是減少別人吸到二手菸
    smoker: [
      "定點吸菸，不要邊走邊抽。",
      "先看風向，站在別人的下風處。",
      "避開學校、醫院、托嬰中心、公園遊戲區、騎樓與住家窗邊。",
      "附近有設吸菸區，就到吸菸區抽。",
      "菸蒂熄滅後丟進垃圾桶。",
    ],
    smokerActions: [{ label: "戒菸專線（想戒菸時）", tel: "0800636363" }],
    evidence: true,
  },
  {
    id: "dog", name: "狗吠", color: "#f97316",
    tips: "先與飼主或管委會溝通；長期吠叫擾鄰可報警。",
    steps: [
      "先和飼主好好溝通；同一棟樓可請管委會協調。",
      "留下紀錄：錄音、日期、時段、持續多久（見下面「怎麼留證據」）。",
      "長期吠叫妨害安寧：可請派出所處理（社會秩序維護法）。",
      "疑似不當飼養、虐待、棄養：打動保處 24 小時專線。",
    ],
    actions: [
      { local: "police" },
      { label: "動保處（不當飼養、虐待）", tel: "0229596353" },
      { label: "新北市民專線", tel: "1999" },
      { label: "新北市長信箱（線上陳情）", url: "https://service.ntpc.gov.tw/contact/Index.action" },
      { local: "committee" }, { local: "chief" },
    ],
    evidence: true,
  },
  {
    id: "noise", name: "噪音", color: "#ef4444",
    tips: "施工、音響、營業場所找環保局；住家夜間喧嘩報警。",
    steps: [
      "先和製造聲音的人好好溝通；同一棟樓請管委會協調。",
      "留下紀錄：錄音、日期、時段、持續多久（見下面「怎麼留證據」）。",
      "施工、音響、工廠、營業場所：打 1999 由環保局到你家量測，超過管制標準才會開罰。",
      "鄰居住家吵鬧（深夜喧嘩、敲打、大聲音響）：打 110 或派出所，依社會秩序維護法處理，不用量分貝。",
    ],
    // 回報前先看：什麼算噪音
    define: [
      "時段（住宅區）：日間 7–19 點、晚間 19–22 點、夜間 22 點到隔天 7 點。",
      "住宅區音量上限：營業場所、工廠 日間 57、晚間 52、夜間 47 分貝（dB(A)）；施工 日間 67、晚間 57、夜間 47 分貝。",
      "在你家量測，量一段時間取平均；偶爾一兩聲通常不算。",
      "鄰居生活噪音不看分貝：夜間持續吵鬧、經勸導仍不停，就可以報警。",
      "回報時請寫下：幾點到幾點、持續多久、大概是什麼聲音。",
    ],
    actions: [
      { label: "住家夜間喧嘩報案", tel: "110" },
      { local: "police" },
      { label: "新北市民專線（環保局）", tel: "1999" },
      { label: "新北市長信箱（線上陳情）", url: "https://service.ntpc.gov.tw/contact/Index.action" },
      { local: "committee" },
    ],
    evidence: true,
  },
  {
    id: "light", name: "路燈昏暗", color: "#eab308",
    tips: "記下燈桿上的編號，線上或 1999 報修最快。",
    steps: [
      "先問里長或看里辦公處公告，可能已經在修。",
      "沒有公告：記下燈桿上的路燈編號，到新北市路燈管理系統線上報修，或打 1999。",
      "路燈不亮依規定 1 日內現勘、修復；要換零件的 4 日內。",
      "超過時間沒修好，或想加裝路燈：找里長。",
    ],
    actions: [
      { label: "新北市路燈報修", url: "https://streetlight.ntpc.gov.tw/" },
      { label: "新北市民專線（路燈報修）", tel: "1999" },
      { local: "chief" },
    ],
  },
  {
    id: "clutter", name: "人行道雜物", color: "#0ea5e9",
    tips: "東西擋住人行道、騎樓：打 110 或路霸檢舉專線；廢棄物找 1999。",
    steps: [
      "擋住人行道或騎樓通行：打 110 或請派出所到場排除，也可以打路霸檢舉專線 0800-261-077。",
      "廢棄物、長期堆積：打 1999 轉環保局清除。",
      "反覆發生的地點，可請里長協調。",
    ],
    actions: [
      { label: "請警方到場排除", tel: "110" },
      { local: "police" },
      { label: "路霸檢舉專線（免付費）", tel: "0800261077" },
      { label: "新北市民專線（環保局）", tel: "1999" },
      { label: "新北市長信箱（線上陳情）", url: "https://service.ntpc.gov.tw/contact/Index.action" },
      { local: "chief" },
    ],
  },
  {
    id: "gang", name: "治安疑慮", color: "#1f2937",
    tips: "不要靠近或拍攝當事人；有立即危險直接撥 110。",
    steps: [
      "有立即危險：直接撥 110。",
      "可疑人車聚集：記下時間、地點、車號，告訴派出所請加強巡邏。",
      "不要靠近或拍攝當事人。",
    ],
    actions: [
      { label: "緊急報案", tel: "110" },
      { local: "police" },
      { label: "汐止分局", tel: "0226412610" },
      { label: "掃黑報案專線（幫派、黑道）", tel: "0280243033" },
      { local: "chief" },
    ],
  },
  {
    id: "parking", name: "違停", color: "#db2777",
    tips: "紅線、路口、消防栓違停不能上網檢舉；擋住路直接打 110。",
    steps: [
      "擋住通行、卡住車庫或出入口：直接打 110，請員警到場處理。",
      "紅線黃線、交岔路口、公車站、消防栓附近違停：不能上網檢舉，要打 110 或請派出所到場。",
      "可以拍照上網檢舉（違規結束後 7 天內）：汽車停在人行道或行人穿越道（機車、騎樓除外）、併排停車、逆向停車、占用身障車位。",
      "想反映某處長期違停：打 1999。",
    ],
    actions: [
      { label: "報案請警方取締", tel: "110" },
      { local: "police" },
      { label: "交通違規檢舉系統", url: "https://tvrs.ntpd.gov.tw/" },
      { label: "新北市民專線（反映長期違停）", tel: "1999" },
    ],
  },
  {
    id: "building", name: "違建", color: "#92400e",
    tips: "施工中打 1999；已蓋好的打 1999 或寫市長信箱。",
    steps: [
      "正在施工：馬上打 1999，轉違章建築拆除大隊，施工中的新違建會優先查報。",
      "已經蓋好：打 1999，或到新北市長信箱（雲端櫃檯）線上陳情，類別選違章建築。",
      "寫清楚門牌、樓層、位置（頂樓、陽台、騎樓），可附外觀照片。",
      "陳情要留真實姓名與聯絡方式，市府不會公開陳情人資料。",
    ],
    actions: [
      { label: "新北市民專線（違建查報）", tel: "1999" },
      { label: "新北市長信箱（線上陳情）", url: "https://service.ntpc.gov.tw/contact/Index.action" },
      { local: "chief" },
    ],
  },
  {
    id: "other", name: "其他", color: "#94a3b8",
    tips: "坑洞、積水、號誌故障等都可回報。",
    steps: ["坑洞、積水、號誌故障等：打 1999 由市府相關單位處理。"],
    actions: [
      { label: "新北市民專線", tel: "1999" },
      { label: "新北市長信箱（線上陳情）", url: "https://service.ntpc.gov.tw/contact/Index.action" },
      { local: "chief" },
    ],
  },
];

// 跑馬燈（上方選單下面）：最新消息、社區活動寫在這裡，會排在最前面輪播。
// text 是內容；有 url 點了會開網頁。例：{ text: "1/18（六）忠孝里淨街活動，早上 9 點里辦公處集合", url: "" }
export const TICKER_NEWS = [];
// 跑馬燈的使用小秘訣（和回報教學、好康輪流出現）
export const TICKER_TIPS = [
  "頭上有「!」的路人有事找你，走近就會跳出來",
  "頭上有星星的居民會送你裝飾，走近就拿到",
  "路上的貓狗可以摸摸，走近點牠一下",
  "廟附近有機會遇到土地公，給你財運或健康的祝福",
  "連點地圖兩下，小人會跑起來",
  "背包裡的小花可以灑在路上，被別人撿到你會收到通知",
  "按好康的「我想參加」，活動前一天會在「通知」提醒你",
  "地圖上寫「未提供」的地方，按小喇叭告訴我們正確資訊",
  "開發公告裡可以投票，決定下一個要做的系統",
];

// 開發公告（選單最上面）：置頂是工作室與聯絡管道（不放 email），下面是開發進度與更新公告。
// 新增更新時加在 NEWS_UPDATES 最前面，id 要不一樣：選單會出現小紅點。
export const NEWS_PINNED = {
  title: "Leafbyte 工作室",
  text: "汐止巡守地圖是 Leafbyte 工作室獨立開發的社區小遊戲。有建議、發現問題或想參加測試，歡迎到論壇留言；開發日常放在 IG 和 FB。",
  slow: "因為是獨立工作室，更新會很～～慢，歡迎用贊助來催更！",
  links: [
    { label: "Google 群組論壇", url: "https://groups.google.com/g/leafbyte-beta" },
    { icon: "ig", label: "@leafbyte.studio", url: "https://www.instagram.com/leafbyte.studio/" },
    { icon: "fb", label: "Leafbyte Studio - 葉位元工作室", url: "https://www.facebook.com/leafbyte.studio/" },
  ],
};
// 正在做的（不用投票）
export const NEWS_PROGRESS = [
  { title: "贊助", state: "準備中", text: "金流申請中，開好後會放在選單。" },
  { title: "廠商合作", state: "強制開發中", text: "(◣‿◢)" },
];
// 開發投票：還沒開始做的系統。票數到終點就開始做；沒到的每半年（6/30、12/31）結算一次，票最多的先做。
//   id 只能用英文小寫、數字、_（後台用來計票，改了票數會歸零）
export const ROADMAP = [
  { id: "pet", title: "寵物系統", text: "養一隻自己的貓或狗，帶牠一起巡守。", goal: 100 },
  { id: "river", title: "河堤路線", text: "記錄河堤上的路燈、廁所、椅子、好看的風景，散步騎車前先看。", goal: 100 },
  { id: "temple", title: "廟宇拜拜", text: "汐止的廟和拜拜的日子，到廟裡可以拜拜。", goal: 100 },
  { id: "library", title: "圖書館", text: "圖書館的位置、開放時間和活動。", goal: 100 },
  { id: "fire", title: "消防局", text: "消防分隊的位置和聯絡方式。", goal: 100 },
  { id: "flood", title: "災害警示", text: "標出容易淹水的路段，下大雨時提醒繞路。", goal: 100 },
];
export const ROAD_SETTLE = ["06-30", "12-31"];
export const NEWS_UPDATES = [
  { id: "u20261230e", date: "2026-12-30", title: "字的大小", items: ["選單最下面可以選字的大小：小、中、大。", "手機上方的標題和按鈕分成兩行，標題不會被切掉，按鈕也比較好按。", "比例尺移到移動鍵的另一邊。", "「回到我」的 ◎ 變大。"] },
  { id: "u20261230d", date: "2026-12-30", title: "角色新顏色", items: ["角色衣服換新顏色：居民石板灰、巡守隊深海軍藍、家長薰衣草紫、店家森林綠、遛狗人暖橘、學生黃。自己改過衣服顏色的不會變。", "篩選的「很久沒人回應的」旁邊有問號，按了看說明。", "「Excel 批次上傳」移到「好康逗相報」標題旁邊。"] },
  { id: "u20261230c", date: "2026-12-30", title: "汐止區外與批次上傳", items: ["可以走到、回報汐止區以外的地方，地圖用國土測繪中心的電子地圖。", "汐止區外的回報暫時只提供 110、119。", "好康可以用 Excel 一次上傳多則，每一則都經過審查。", "燈和平安的白光跟著地圖縮放變大變小，平安白光一個月內慢慢變暗。", "更新公告依月份收起來。"] },
  { id: "u20261230b", date: "2026-12-30", title: "燈泡三段", items: ["燈泡改成三段：白天、夜景、光線。", "夜景和光線裡，越多人關注、我也遇到、通報的事件，燈越亮。", "燈的顏色：事件綠燈、已通報橘燈、改善後又出現紅燈、已改善黃燈。", "光線模式：沒有底圖和地標，路是細細的淡黃光線，有人回報平安的地方會有淡淡的白光。"] },
  { id: "u20261230a", date: "2026-12-30", title: "悄悄話搬家", items: ["悄悄話移到右上，在通知左邊。", "悄悄話經確認內容無誤並回覆後，送你 +5 經驗。", "移動鍵：手指移到圓圈外面，小人會跑起來。", "任務的「最近」只顯示最新三筆。", "開發公告新增 FB 粉絲專頁。"] },
  { id: "u20261229e", date: "2026-12-29", title: "點亮夜景", items: ["指北針上方新增燈泡：按下去地圖變成夜景，每件回報都是一閃一閃的小燈。", "地圖縮到最小時，回報以每個里算一個圈，移動地圖時圈不會跳來跳去。", "左下角新增比例尺。", "更新公告改成只顯示標題，點開看內容。", "開發進度新增河堤路線、廟宇拜拜、圖書館、消防局、災害警示。", "回報附的照片會先由 AI 檢查，沒問題的馬上放上地圖。"] },
  { id: "u20261229d", date: "2026-12-29", title: "里長與小喇叭", items: ["「里長與派出所」可以選別的里，預設是你所在的里。", "地圖上營業時間、服務時間、電話寫「未提供」的，旁邊有小喇叭 📢，可以告訴我們正確資訊，第一次提供 +3 經驗。", "選單新增開發公告。", "暖心值改名為親近值。", "隱私權政策補上保存期限：結案滿一年刪除。", "已改善的事件改成淡黃色。", "開發公告新增「開發進度」投票：一人一票，票數跑到終點就開始做。", "右上新增「通知」：悄悄話的回覆、照片審核通過、關注的事件改善、想參加的活動倒數。", "跑馬燈輪流播回報教學、好康、使用小秘訣。", "學校圖示改成「文」。", "左上「種類」可以收起來，指北針改成小圓形。"] },
  { id: "u20261229c", date: "2026-12-29", title: "土地公與新衣服", items: ["廟附近有機會遇到土地公，給你財運或健康的祝福。", "背包分成頭、臉、手、衣服、褲子、鞋子，新增 9 件衣服褲子鞋子。", "第一人稱走近貓狗和居民不會再消失。"] },
  { id: "u20261229b", date: "2026-12-29", title: "該打哪裡更新", items: ["依官方資料重新整理 110、派出所、上網檢舉、路霸、1999 和其他專線。", "違停上網檢舉改成現行規定。"] },
  { id: "u20261229a", date: "2026-12-29", title: "新手教學與常見問題", items: ["新手教學分成五段，字放大。", "選單新增常見問題，可以搜尋。", "好康可以按「我想參加」，自己發布的可以編輯。"] },
  { id: "u20261228", date: "2026-12-28", title: "好康逗相報", items: ["右上「好康」：各里的活動、市集、校慶。", "大家可以自己發布，審查後上架；可以按愛心、檢舉。"] },
];

// 該打哪裡：110、派出所、上網檢舉、1999 的使用時機
export const CALL_GUIDE = [
  { title: "打 110（正在發生、要警察馬上到，最優先）", when: [
    "正在發生：車禍、打架、竊盜、家暴、有人身安全危險。",
    "要警察馬上到場：違停擋住路或出入口、深夜喧嘩、可疑人士徘徊。",
    "不知道該找哪個派出所，打 110 就對了。",
    "1999 不是報案專線：治安打 110，火災、救護打 119。",
  ], prep: [
    "不方便出聲：用「警政服務」App 的 110 視訊報案或文字報案，會用手機定位。",
    "聽語障朋友：傳簡訊到 0911-510-105。",
  ], rows: [{ label: "打 110", tel: "110" }, { label: "聽語障簡訊報案", sms: "0911510105" }] },
  { title: "到派出所報案（刑事案件）", when: [
    "竊盜、詐騙、傷害等刑事案件，不管在哪裡發生，到任何警察機關都會受理。",
    "全家出遠門：可以向派出所申請加強住宅巡邏。",
  ], prep: [
    "報案後會拿到「受（處）理案件證明單」，請收好。",
    "報案 2 天後，可以上內政部警政署網站查詢報案紀錄。",
  ], rows: [{ local: "police" }, { label: "汐止分局", tel: "0226412610" }] },
  { title: "上網檢舉交通違規（不用到場）", when: [
    "可以上網檢舉的違停：汽車停在人行道或行人穿越道（機車、騎樓除外）、併排停車、逆向停車、占用身障車位。",
    "交岔路口、公車站、消防栓附近、一般紅線黃線違停：不能上網檢舉，要打 110 或請派出所到場。",
  ], prep: [
    "違規結束後 7 天內檢舉，超過就不受理。",
    "附照片或影片，寫清楚時間、地點、車號、違規情形。",
  ], rows: [{ label: "交通違規檢舉系統", url: "https://tvrs.ntpd.gov.tw/" }] },
  { title: "路霸（東西占住道路、騎樓、人行道）", when: [
    "商品擺到騎樓、攤車、待修或待售車輛占住車道和人行道、放東西占停車位。",
    "可以打 110 或請派出所到場，也可以打交通警察大隊的路霸檢舉專線。",
  ], rows: [{ label: "路霸檢舉專線（免付費）", tel: "0800261077" }, { label: "交通警察大隊", tel: "0222255999,9" }] },
  { title: "打 1999（市政問題，24 小時）", when: [
    "不是警察管的：路燈、坑洞、號誌故障、垃圾、違建、環境髒亂。",
    "也可以提市政建議、反映問題。",
  ], prep: [
    "新北市境內直接撥 1999；在外縣市撥 (02)2960-3456，再按 9。",
  ], rows: [{ label: "打 1999", tel: "1999" }, { label: "外縣市撥（再按 9）", tel: "0229603456" }] },
  { title: "其他專線", when: [], rows: [
    { label: "113 保護專線（家暴、兒少、性侵害）", tel: "113" },
    { label: "婦幼警察隊（再按 8）", tel: "0222286033,8" },
    { label: "165 反詐騙", tel: "165" },
    { label: "掃黑報案專線", tel: "0280243033" },
    { label: "刑事案件報案傳真", fax: "(02)2272-1244" },
    { label: "聽語障報案傳真", fax: "(02)2966-8310、8312" },
    { text: "手機 App：「警政服務」可以 110 視訊或文字報案；「新北市 iPolice」可以定位報案、拍照檢舉交通違規、行動保母協尋家人。" },
  ] },
];

// 頻率：搭配確切的發生時間
export const FREQ_OPTIONS = [
  { id: "once", name: "只有這次" },
  { id: "sometimes", name: "偶爾" },
  { id: "weekly", name: "每週數次" },
  { id: "daily", name: "幾乎每天" },
];

// 通報管道（按「我已通報」時選）
export const CALL_CHANNELS = ["里長", "1999", "110", "派出所", "市長信箱", "線上檢舉", "其他"];

// 怎麼留證據（狗吠、噪音等生活問題）
export const EVIDENCE_GUIDE = [
  "錄音：iPhone 用「語音備忘錄」，Android 用「錄音機」，每次錄 1～3 分鐘，檔案會自動記錄日期時間。",
  "照片、影片加時間浮水印：Android 多數在相機「設定 → 浮水印」開啟日期時間（三星、小米、OPPO、vivo 等）；iPhone 相機沒有內建，可用「Timestamp Camera」這類 App，或在照片資訊裡看拍攝時間。",
  "同時記下日期、幾點到幾點、持續多久，累積一兩週的紀錄最有說服力。",
  "可以拍現場、建物外觀和門牌；不要拍進別人家裡（窗內、門內）。",
  "拍到人臉或車牌時，上傳請勾選「含人臉或車牌」：只在正式陳情時提供給受理單位，不會公開在地圖上。",
];
export const EVIDENCE_MB = { photo: 3, audio: 6, video: 12 };   // 上傳大小上限（與 Code.gs 相同）

// 改善方式：照片證明、正式文件要附照片；口頭宣導要有負責人
// 已改善：要幾個不同的人標記才算解決（要和 backend/Code.gs 的 RESOLVE_N 一樣）
export const RESOLVE_N = 5;
export const RESOLVE_METHODS = [
  { id: "seen", name: "現場看到改善了" },
  { id: "photo", name: "照片證明", photo: true },
  { id: "doc", name: "正式文件", photo: true },
  { id: "talk", name: "口頭宣導", person: true },
];
export const PERSON_ROLES = ["里長", "里幹事", "管委會", "警察", "店家", "居民", "其他"];

// 角色（扮演居民）。每個角色有外觀、每日任務與等級稱號（8 級，經驗門檻見 missions.js）。
export const ROLES = [
  {
    id: "resident", name: "居民", head: "#f5d0a9", body: "#64748b",
    titles: ["菜鳥市民", "見習鄰居", "熱心鄰居", "好厝邊", "社區幫手", "街坊之星", "社區守護者", "汐止傳奇"],
    missions: [
      { id: "r_report", text: "回報 1 件社區問題", type: "report", goal: 1 },
      { id: "r_confirm", text: "確認 2 件別人的回報", type: "confirm", goal: 2 },
      { id: "r_safe", text: "回報 1 次「這裡平安」", type: "safe", goal: 1 },
      { id: "r_walk", text: "在家附近走 200 公尺", type: "walk", goal: 200 },
    ],
  },
  {
    id: "patrol", name: "巡守隊", head: "#f5d0a9", body: "#1e3a8a",
    titles: ["見習隊員", "巡守隊員", "夜巡隊員", "資深隊員", "小隊長", "分隊長", "巡守隊長", "汐止守護神"],
    missions: [
      { id: "p_walk", text: "巡守步行 800 公尺", type: "walk", goal: 800 },
      { id: "p_safe", text: "巡過的地方回報 2 次平安", type: "safe", goal: 2 },
      { id: "p_watch", text: "關注 3 件回報", type: "watch", goal: 3 },
      { id: "p_gang", text: "回報或確認 1 件治安疑慮", type: "any", cat: "gang", goal: 1 },
    ],
  },
  {
    id: "parent", name: "家長", head: "#f5d0a9", body: "#8b5cf6",
    titles: ["新手爸媽", "接送家長", "路隊志工", "愛心家長", "家長會委員", "通學路守護者", "校園守護者", "汐止好爸媽"],
    missions: [
      { id: "f_school", text: "走到任一所學校附近", type: "visit", target: "school", goal: 1 },
      { id: "f_light", text: "檢查上學路的路燈，回報或確認 1 件", type: "any", cat: "light", goal: 1 },
      { id: "f_parking", text: "通學路上的違停，回報或確認 1 件", type: "any", cat: "parking", goal: 1 },
      { id: "f_walk", text: "陪孩子走 300 公尺", type: "walk", goal: 300 },
    ],
  },
  {
    id: "shop", name: "店家", head: "#f5d0a9", body: "#16a34a",
    titles: ["新開小店", "街角小店", "熱心店家", "騎樓好鄰居", "老字號", "商圈之光", "商圈會長", "汐止名店"],
    missions: [
      { id: "s_walk", text: "在店家附近巡 200 公尺", type: "walk", goal: 200 },
      { id: "s_clutter", text: "人行道雜物，回報或確認 1 件", type: "any", cat: "clutter", goal: 1 },
      { id: "s_safe", text: "店門口回報 1 次平安", type: "safe", goal: 1 },
      { id: "s_care", text: "通報、關注或「我也遇到」1 件", type: "care", goal: 1 },
    ],
  },
  {
    id: "walker", name: "遛狗人", head: "#f5d0a9", body: "#d97706",
    titles: ["新手狗主人", "散步常客", "文明狗主人", "巷弄熟面孔", "毛孩模範生", "散步達人", "街區守望者", "汐止好狗主"],
    missions: [
      { id: "w_walk", text: "散步 500 公尺", type: "walk", goal: 500 },
      { id: "w_dog", text: "狗吠，回報或確認 1 件", type: "any", cat: "dog", goal: 1 },
      { id: "w_smoke", text: "散步路上的二手菸，回報或確認 1 件", type: "any", cat: "smoke", goal: 1 },
      { id: "w_safe", text: "回報 1 次平安", type: "safe", goal: 1 },
    ],
  },
  {
    id: "student", name: "學生", head: "#f5d0a9", body: "#eab308",
    titles: ["新生", "上學小尖兵", "路隊長", "班級幹部", "糾察隊", "模範生", "學生會長", "汐止小英雄"],
    missions: [
      { id: "t_school", text: "走到任一所學校附近", type: "visit", target: "school", goal: 1 },
      { id: "t_walk", text: "放學路上走 200 公尺", type: "walk", goal: 200 },
      { id: "t_noise", text: "噪音，回報或確認 1 件", type: "any", cat: "noise", goal: 1 },
      { id: "t_confirm", text: "確認 1 件回報", type: "confirm", goal: 1 },
    ],
  },
];

export const NEAR_ALERT_M = 30;      // 靠近回報點多少公尺內提醒
export const ARCADE_ENTER_M = 4.5;   // 距騎樓中心線多少公尺內算「進入」
export const MERGE_M = 5;            // 同類別幾公尺內的回報整併成同一件
export const CANCEL_HOURS = 24;      // 回報後幾小時內本人可取消
