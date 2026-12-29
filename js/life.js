// 居民生活：裝飾（送禮的居民會給）、路上的小事件（2～3 個選項）、積極度與親近值。
// 都存在本機進度裡（跟經驗一起同步）。

// 裝飾：slot = head（頭）、face（臉）、hand（手）、top（衣服）、pants（褲子）、shoes（鞋子），同一個位置一次一件
export const DECOS = [
  { id: "cowboy", name: "牛仔帽", slot: "head", icon: "🤠" },
  { id: "straw", name: "草帽", slot: "head", icon: "👒" },
  { id: "patrol", name: "巡守隊帽", slot: "head", icon: "🧢" },
  { id: "shades", name: "墨鏡", slot: "face", icon: "🕶️" },
  { id: "flower", name: "手上的小花", slot: "hand", icon: "🌼" },
  { id: "balloon", name: "氣球", slot: "hand", icon: "🎈" },
  { id: "flag", name: "小旗子", slot: "hand", icon: "🚩" },
  { id: "vest", name: "巡守反光背心", slot: "top", icon: "🦺" },
  { id: "stripe", name: "條紋衫", slot: "top", icon: "👕" },
  { id: "jacket", name: "綠外套", slot: "top", icon: "🧥" },
  { id: "jeans", name: "牛仔褲", slot: "pants", icon: "👖" },
  { id: "shorts", name: "短褲", slot: "pants", icon: "🩳" },
  { id: "track", name: "運動褲", slot: "pants", icon: "🏃" },
  { id: "sneaker", name: "白球鞋", slot: "shoes", icon: "👟" },
  { id: "boots", name: "雨鞋", slot: "shoes", icon: "🥾" },
  { id: "slipper", name: "藍白拖", slot: "shoes", icon: "🩴" },
  // 積極度、親近值到了就拿到
  { id: "heart", name: "愛心髮夾", slot: "head", icon: "💗", need: { warm: 15 } },
  { id: "wreath", name: "花圈", slot: "head", icon: "🌸", need: { warm: 50 } },
  { id: "torch", name: "手電筒", slot: "hand", icon: "🔦", need: { zeal: 30 } },
  { id: "mega", name: "大聲公", slot: "hand", icon: "📣", need: { zeal: 80 } },
];
export const needText = (d) => d.need ? (d.need.warm ? `親近值 ${d.need.warm}` : `積極度 ${d.need.zeal}`) : "";
// 數值到了的裝飾放進背包；回傳這次新拿到的
export function unlockDecos(p) {
  ensure(p);
  const got = [];
  for (const d of DECOS) {
    if (!d.need || p.deco.owned.includes(d.id)) continue;
    if ((d.need.warm && p.warm >= d.need.warm) || (d.need.zeal && p.zeal >= d.need.zeal)) { addDeco(p, d.id); got.push(d); }
  }
  return got;
}
export const DECO = Object.fromEntries(DECOS.map((d) => [d.id, d]));
export const SLOTS = ["head", "face", "hand", "top", "pants", "shoes"];   // 之後的寵物也放在背包分頁
export const SLOT_NAME = { head: "頭", face: "臉", hand: "手", top: "衣服", pants: "褲子", shoes: "鞋子" };

const ensure = (p) => {
  p.deco = p.deco || { owned: [] };
  p.deco.owned = p.deco.owned || [];
  p.items = p.items || {};
  p.counts = p.counts || {};
  p.zeal = +p.zeal || 0;
  p.warm = +p.warm || 0;
  return p;
};

// 收到裝飾：已經有了回傳 false
export function addDeco(p, id) {
  ensure(p);
  if (!DECO[id] || p.deco.owned.includes(id)) return false;
  p.deco.owned.push(id);
  if (!p.deco[DECO[id].slot]) p.deco[DECO[id].slot] = id;   // 那個位置空著就直接戴上
  return true;
}
// 戴上或拿下（同一個再按一次 = 拿下）
export function toggleDeco(p, id) {
  ensure(p);
  const d = DECO[id];
  if (!d || !p.deco.owned.includes(id)) return;
  p.deco[d.slot] = p.deco[d.slot] === id ? "" : id;
}
// 目前穿戴的：{ head, face, hand, top, pants, shoes }
export const wornOf = (p) => Object.fromEntries(SLOTS.map((k) => [k, p?.deco?.[k] || ""]));

// 土地公的祝福：每天最多一次。財運 = 送禮的居民經驗加倍（同撿到 100 元的幸運日）；健康 = 走路跑步比較快
export const BLESSINGS = [
  { id: "wealth", name: "財運++", icon: "💰", line: "保佑你財運亨通，今天好事連連", desc: "找到送禮的居民經驗加倍" },
  { id: "health", name: "健康++", icon: "💪", line: "保佑你身體健康，走路有力", desc: "走路、跑步比較快" },
];
export const BLESS_EXP = 5;
export const HEALTH_SPEED = 1.25;
export const blessOf = (p, day) => p?.bless?.day === day ? BLESSINGS.find((b) => b.id === p.bless.id) || null : null;
export function bless(p, day, rand = Math.random) {
  ensure(p);
  if (blessOf(p, day)) return null;
  const b = BLESSINGS[Math.floor(rand() * BLESSINGS.length)];
  p.bless = { day, id: b.id };
  if (b.id === "wealth") p.luck = day;
  p.points = (+p.points || 0) + BLESS_EXP;
  return b;
}

// 積極度：回報、通報、改善、平安回報、確認、遇到事件時主動處理
export const ZEAL_EVENTS = { report: 2, call: 2, resolve: 2, safe: 1, confirm: 1, perk: 2, perkReport: 1, infoFix: 1 };
export function addZeal(p, event) {
  ensure(p);
  const n = ZEAL_EVENTS[event] || 0;
  p.zeal += n;
  return n;
}

// 稱號：依數值給一句話（不扣分，只會往上加）
export const zealWord = (n) => n >= 200 ? "社區守護者" : n >= 80 ? "熱心巡守" : n >= 30 ? "常常出門看看" : n >= 5 ? "開始關心社區" : "剛加入";
export const warmWord = (n) => n >= 120 ? "大家的好鄰居" : n >= 50 ? "很會照顧人" : n >= 15 ? "樂於助人" : n >= 3 ? "願意伸出手" : "剛加入";

// 路上的小事件：need = 背包裡要有的東西（food = 任一種食物，luck = 撿到的 100 元）；
// report = 選了之後可以直接回報的類別；不理他不會扣分
export const FOODS = ["cabbage", "tomato", "potato", "bamboo"];
export const EVENT_DAILY = 8;
export const EVENTS = [
  { id: "askway", title: "問路", line: "不好意思，請問汐止火車站怎麼走？", options: [
    { text: "帶他走到看得到路的路口", warm: 2, zeal: 1, exp: 3, result: "他說謝謝，你們一起走了一小段。" },
    { text: "用手機地圖指給他看", warm: 1, zeal: 1, exp: 2, result: "他看懂了，跟你揮揮手。" },
    { text: "說不知道，先走了", result: "他去問下一個路人。" },
  ] },
  { id: "borrow", title: "借錢", line: "我錢包掉了，可以借我 100 元坐車回家嗎？", options: [
    { text: "陪他去派出所求助", warm: 2, zeal: 2, exp: 4, result: "派出所可以幫忙聯絡家人。陌生人借錢也可能是詐騙，找警察最安全。" },
    { text: "把背包裡的食物分給他", need: "food", warm: 3, exp: 3, result: "他說還沒吃飯，謝謝你。" },
    { text: "給他撿到的 100 元", need: "luck", warm: 3, exp: 3, result: "他說到家會好好休息，謝謝你。" },
    { text: "不理他", result: "他低著頭走開了。" },
  ] },
  { id: "smoke", title: "好像有煙霧", line: "那邊好像有煙冒出來，是不是失火了？", options: [
    { text: "看到火光或濃煙，打 119", zeal: 3, exp: 4, result: "失火打 119，說清楚地址、有沒有人受困，人先離開現場。" },
    { text: "走過去看看，是燒東西就回報", zeal: 2, warm: 1, exp: 3, report: "other", result: "有人在燒垃圾，空氣污染可以打 1999 請環保局處理。" },
    { text: "不理他", result: "煙慢慢散了。" },
  ] },
  { id: "fall", title: "有人跌倒", line: "哎唷…我腳扭到了，站不起來。", options: [
    { text: "扶他到旁邊坐，問要不要叫 119", warm: 3, zeal: 1, exp: 4, result: "他說不用叫救護車，休息一下就好。受傷嚴重或意識不清就打 119。" },
    { text: "請附近店家幫忙", warm: 2, zeal: 1, exp: 3, result: "店家拿了椅子和冰塊給他。" },
    { text: "不理他", result: "後面的路人過來扶他了。" },
  ] },
  { id: "lostkid", title: "找不到媽媽", line: "嗚嗚…我找不到媽媽了。", options: [
    { text: "陪他在原地等，請附近店家幫忙", warm: 3, exp: 3, result: "過了一下，媽媽跑回來了。走失的孩子先留在原地最容易被找到。" },
    { text: "打 110 請警察協助", warm: 2, zeal: 2, exp: 4, result: "警察很快就到，幫忙找到了媽媽。" },
    { text: "不理他", result: "他哭得更大聲了。" },
  ] },
  { id: "blocked", title: "人行道被擋住", line: "人行道被大型垃圾擋住了，推嬰兒車過不去。", options: [
    { text: "一起回報人行道雜物", zeal: 3, exp: 3, report: "clutter", result: "回報之後，附近的人也看得到。" },
    { text: "幫忙推到旁邊，先讓路", warm: 2, exp: 2, result: "嬰兒車過去了，媽媽跟你道謝。" },
    { text: "不理他", result: "他只好繞到馬路上。" },
  ] },
  { id: "cig", title: "騎樓有人抽菸", line: "騎樓有人在抽菸，我家小孩一直咳嗽。", options: [
    { text: "客氣地請吸菸的人到下風處", warm: 1, zeal: 2, exp: 3, result: "對方說不好意思，換了位置。" },
    { text: "回報二手菸", zeal: 3, exp: 3, report: "smoke", result: "回報之後，常發生的地點會更清楚。" },
    { text: "不理他", result: "小孩還在咳嗽。" },
  ] },
  { id: "cold", title: "寒流", line: "好冷…（公園長椅上的阿伯一直發抖）", options: [
    { text: "把背包裡的食物給他", need: "food", warm: 3, exp: 3, result: "阿伯說吃了暖一點，謝謝你。" },
    { text: "問他需不需要幫忙，打 1999", warm: 2, zeal: 2, exp: 4, result: "1999 會轉給社會局，寒流期間有關懷訪視和臨時住宿可以安排。" },
    { text: "不理他", result: "阿伯縮著身體繼續坐著。" },
  ] },
  { id: "stray", title: "流浪狗", line: "有隻流浪狗一直跟著人，我女兒嚇到了。", options: [
    { text: "打 1999 請動保處處理", zeal: 3, exp: 4, result: "動保處可以派人來捕捉或安置，不要自己追趕或餵食引來更多狗。" },
    { text: "陪她們走到路口", warm: 2, exp: 3, result: "狗跟了一下就走開了，小女孩說謝謝。" },
    { text: "不理他", result: "她們繞了另一條路。" },
  ] },
  { id: "wheel", title: "輪椅過不去", line: "騎樓停滿機車，我推輪椅過不去…", options: [
    { text: "回報違停", zeal: 3, exp: 3, report: "parking", result: "騎樓違停可以打 110 或 1999，回報後常發生的地方會更清楚。" },
    { text: "幫忙推輪椅繞過去", warm: 3, exp: 3, result: "你們一起從車道旁邊慢慢繞過去。" },
    { text: "不理他", result: "他只好在旁邊等。" },
  ] },
];
export const GIFT_BACK = 0.3;   // 幫了忙（親近 2 以上）對方送小花的機率
export const EVENT = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

export function pickEvent(rand = Math.random) { return EVENTS[Math.floor(rand() * EVENTS.length)]; }
export const eventsLeft = (p) => Math.max(0, EVENT_DAILY - (p?.counts?.event || 0));

// 背包有沒有選項需要的東西；回傳要用掉的物品 id，或 "" 表示不需要，null 表示沒有
export function needItem(p, opt) {
  ensure(p);
  if (!opt.need) return "";
  if (opt.need === "luck") return p.items.luck > 0 ? "luck" : null;
  if (opt.need === "food") return FOODS.find((f) => p.items[f] > 0) || null;
  return p.items[opt.need] > 0 ? opt.need : null;
}

// 選了某個選項：加經驗（今天的事件次數用完就只加數值）、用掉背包的東西。回傳 { exp, warm, zeal, used }
export function choose(p, ev, opt, rand = Math.random) {
  ensure(p);
  const used = needItem(p, opt);
  if (used === null) return null;
  if (used) { p.items[used]--; if (!p.items[used]) delete p.items[used]; }
  const capped = (p.counts.event || 0) >= EVENT_DAILY;
  p.counts.event = (p.counts.event || 0) + 1;
  const exp = capped ? 0 : opt.exp || 0;
  p.points = (+p.points || 0) + exp;
  p.warm += opt.warm || 0;
  p.zeal += opt.zeal || 0;
  p.total = p.total || {};
  p.total.event = (p.total.event || 0) + 1;
  let gift = "";
  if ((opt.warm || 0) >= 2 && rand() < GIFT_BACK) { p.items.flower = (p.items.flower || 0) + 1; gift = "flower"; }
  return { exp, warm: opt.warm || 0, zeal: opt.zeal || 0, used, gift, unlocked: unlockDecos(p) };
}
