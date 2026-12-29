// 送禮的居民：地圖上隨機出現，走近就會送經驗、小東西或裝飾。存在本機的進度裡（跟經驗一起同步）。
import { addDeco, DECO } from "./life.js";
export const GIFT_DAILY = 5;      // 每天最多收幾份禮物
export const GIFT_NEAR_M = 12;    // 走到幾公尺內算找到
export const GIFT_COUNT = 3;      // 附近同時有幾位

// w：出現機率的權重
export const GIFTS = [
  { id: "found", name: "你找到我了！", exp: 10, w: 5, line: "你找到我了！送你一點經驗" },
  { id: "cabbage", name: "一顆大白菜", icon: "🥬", exp: 3, w: 4, line: "市場買多了，這顆大白菜給你" },
  { id: "tomato", name: "番茄", icon: "🍅", exp: 3, w: 3, line: "自己種的番茄，很甜喔" },
  { id: "potato", name: "地瓜", icon: "🍠", exp: 3, w: 3, line: "剛烤好的地瓜，小心燙" },
  { id: "bamboo", name: "綠竹筍", icon: "🎋", exp: 4, w: 2, line: "汐止的綠竹筍，煮湯很好喝" },
  { id: "top", name: "戰鬥陀螺", icon: "🌀", exp: 5, w: 2, line: "我小時候的戰鬥陀螺，送你" },
  { id: "snack", name: "寵物零食", icon: "🦴", exp: 3, w: 3, line: "家裡貓狗吃的零食，路上遇到可以餵牠們" },
  { id: "flower", name: "一朵小花", icon: "🌼", exp: 3, w: 2, line: "路邊開的，送你一朵" },
  { id: "luck", name: "撿到 100 元", icon: "💰", exp: 5, w: 1, luck: true, line: "地上有 100 元！今天幸運一整天" },
  // 裝飾：收到會自動戴上（那個位置空著的話），背包裡可以換
  { id: "d_cowboy", deco: "cowboy", exp: 3, w: 1, line: "這頂牛仔帽送你，戴戴看！" },
  { id: "d_straw", deco: "straw", exp: 3, w: 1, line: "夏天戴草帽最涼了，送你" },
  { id: "d_patrol", deco: "patrol", exp: 3, w: 1, line: "巡守隊多的帽子，給你戴" },
  { id: "d_shades", deco: "shades", exp: 3, w: 1, line: "太陽好大，這副墨鏡給你" },
  { id: "d_flower", deco: "flower", exp: 3, w: 1, line: "這朵小花讓你拿著，很可愛" },
  { id: "d_balloon", deco: "balloon", exp: 3, w: 1, line: "活動剩下的氣球，送你一顆" },
  { id: "d_flag", deco: "flag", exp: 3, w: 1, line: "巡守的小旗子，拿著走路很有精神" },
  { id: "d_vest", deco: "vest", exp: 3, w: 0.7, line: "巡守隊多一件反光背心，晚上穿比較安全" },
  { id: "d_stripe", deco: "stripe", exp: 3, w: 0.7, line: "這件條紋衫我穿不下了，給你" },
  { id: "d_jacket", deco: "jacket", exp: 3, w: 0.7, line: "天氣涼了，這件外套給你" },
  { id: "d_jeans", deco: "jeans", exp: 3, w: 0.7, line: "新買的牛仔褲尺寸不對，送你" },
  { id: "d_shorts", deco: "shorts", exp: 3, w: 0.7, line: "夏天穿短褲最舒服" },
  { id: "d_track", deco: "track", exp: 3, w: 0.7, line: "運動褲送你，一起去散步" },
  { id: "d_sneaker", deco: "sneaker", exp: 3, w: 0.7, line: "白球鞋給你，巡守走路不會累" },
  { id: "d_boots", deco: "boots", exp: 3, w: 0.7, line: "汐止常下雨，雨鞋很好用" },
  { id: "d_slipper", deco: "slipper", exp: 3, w: 0.7, line: "藍白拖，出門買東西剛好" },
];
for (const g of GIFTS) if (g.deco) { g.name = DECO[g.deco].name; g.icon = DECO[g.deco].icon; }
export const GIFT_SKINS = [
  { head: "#fde68a", body: "#f472b6" }, { head: "#f5d0a9", body: "#a78bfa" },
  { head: "#fcd34d", body: "#34d399" }, { head: "#f5d0a9", body: "#fb923c" },
];

export function pickGift(rand = Math.random) {
  const total = GIFTS.reduce((s, g) => s + g.w, 0);
  let x = rand() * total;
  for (const g of GIFTS) { if ((x -= g.w) < 0) return g; }
  return GIFTS[0];
}

export const isLucky = (p, day) => p.luck === day;

// 收下禮物：加經驗（幸運日加倍）、放進背包。回傳 { exp, gift } 或 null（今天收滿了）
export function receiveGift(p, gift, day) {
  p.counts = p.counts || {};
  p.items = p.items || {};
  if ((p.counts.gift || 0) >= GIFT_DAILY) return null;
  p.counts.gift = (p.counts.gift || 0) + 1;
  const exp = gift.exp * (isLucky(p, day) ? 2 : 1);
  p.points += exp;
  p.total = p.total || {};
  p.total.gift = (p.total.gift || 0) + 1;
  let newDeco = false;
  if (gift.deco) newDeco = addDeco(p, gift.deco);
  else if (gift.icon) p.items[gift.id] = (p.items[gift.id] || 0) + 1;
  if (gift.luck) p.luck = day;
  return { exp, gift, newDeco };
}

export const giftsLeft = (p) => Math.max(0, GIFT_DAILY - ((p.counts && p.counts.gift) || 0));

// 背包：[{ id, name, icon, n }]
export function bagOf(p) {
  return GIFTS.filter((g) => g.icon && !g.deco && p.items && p.items[g.id]).map((g) => ({ ...g, n: p.items[g.id] }));
}
