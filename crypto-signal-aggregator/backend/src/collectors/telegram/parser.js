/**
 * Telegram 消息解析器
 * 从群消息中提取币种信号
 */

// 常见的币种符号匹配模式（使用字符串存储，每次调用时创建新RegExp避免共享状态）
const COIN_PATTERN_SOURCES = [
  // $PEPE, $BTC 格式
  '\\$([A-Z]{2,10})',
  // #BTC, #PEPE 格式
  '#([A-Z]{2,10})',
  // PEPE/USDT, BTC/USD 格式
  '\\b([A-Z]{2,10})\\s*[\\/\\\\]\\s*(?:USDT?|BUSD|USD)\\b',
  // BTCUSDT, PEPEUSDT 格式
  '\\b([A-Z]{2,10})(?:USDT|USD|BUSD)\\b',
  // 明确的币种提及: "BTC 暴涨", "PEPE pump"
  '\\b([A-Z]{2,10})\\s*(?:pump|dump|暴涨|暴跌|拉盘|砸盘|异动|alert|signal|信号|突破|breakout)',
  // "买入 BTC", "sell PEPE"
  '(?:buy|sell|买入|卖出|做多|做空|long|short)\\s*\\$?([A-Z]{2,10})'
];

// 需要排除的非币种词汇
const EXCLUDED_WORDS = new Set([
  'USD', 'USDT', 'USDC', 'BUSD', 'EUR', 'GBP', 'JPY', 'CNY',
  'THE', 'AND', 'FOR', 'FROM', 'WITH', 'THAT', 'THIS', 'NOT',
  'ALL', 'ARE', 'BUT', 'CAN', 'HAS', 'HAD', 'WAS', 'WILL',
  'NEW', 'NOW', 'OUT', 'OUR', 'OWN', 'TOP', 'HOT', 'LOW',
  'HIGH', 'ATH', 'ATL', 'DCA', 'APY', 'APR', 'TVL', 'CEO',
  'NFT', 'DAO', 'DEX', 'CEX', 'API', 'URL', 'APP', 'IOS',
  'MAX', 'MIN', 'AVG', 'ETF', 'SEC', 'FED', 'GDP'
]);

// 价格提取模式（字符串形式）
const PRICE_PATTERN_SOURCES = [
  '\\$\\s*([\\d,]+\\.?\\d*)',
  '([\\d,]+\\.?\\d*)\\s*(?:USDT|USD|U)',
  '(?:price|价格|现价)[:\\s]*([\\d,]+\\.?\\d*)'
];

// 方向判断关键词
const BULLISH_KEYWORDS = [
  'pump', 'moon', 'bullish', 'long', 'buy', '暴涨', '拉盘', '做多',
  '买入', '突破', 'breakout', 'surge', 'rally', '起飞', 'up', '涨'
];

const BEARISH_KEYWORDS = [
  'dump', 'crash', 'bearish', 'short', 'sell', '暴跌', '砸盘', '做空',
  '卖出', '跌破', 'breakdown', 'plunge', 'drop', '下跌', 'down', '跌'
];

/**
 * 从消息文本中提取币种信号
 * @param {string} text 消息文本
 * @returns {Array<{coin: string, price: number|null, direction: string}>}
 */
export function extractCoinSignals(text) {
  if (!text || text.length < 3) return [];

  const foundCoins = new Set();
  const results = [];

  // 用所有模式提取币种（每次创建新RegExp，避免共享lastIndex）
  for (const source of COIN_PATTERN_SOURCES) {
    const regex = new RegExp(source, 'gi');
    for (const match of text.matchAll(regex)) {
      const coin = match[1].toUpperCase();
      if (coin.length >= 2 && coin.length <= 10 && !EXCLUDED_WORDS.has(coin)) {
        foundCoins.add(coin);
      }
    }
  }

  if (foundCoins.size === 0) return [];

  // 提取价格
  const prices = [];
  for (const source of PRICE_PATTERN_SOURCES) {
    const regex = new RegExp(source, 'gi');
    for (const m of text.matchAll(regex)) {
      const price = parseFloat(m[1].replace(/,/g, ''));
      if (price > 0 && price < 1000000) {
        prices.push(price);
      }
    }
  }

  // 判断方向
  const textLower = text.toLowerCase();
  let direction = 'neutral';
  const bullScore = BULLISH_KEYWORDS.filter(kw => textLower.includes(kw)).length;
  const bearScore = BEARISH_KEYWORDS.filter(kw => textLower.includes(kw)).length;

  if (bullScore > bearScore) direction = 'up';
  else if (bearScore > bullScore) direction = 'down';

  // 组装结果
  for (const coin of foundCoins) {
    results.push({
      coin,
      price: prices.length > 0 ? prices[0] : null,
      direction
    });
  }

  return results;
}

/**
 * 检测消息是否为有价值的信号（过滤噪声）
 */
export function isValidSignal(text) {
  if (!text || text.length < 10) return false;

  // 过滤纯表情/媒体消息
  const cleanText = text.replace(/[\u{1F600}-\u{1F9FF}]/gu, '').trim();
  if (cleanText.length < 5) return false;

  // 过滤广告/垃圾
  const spamKeywords = ['加我', '私信', 'click here', 'join now', '免费领'];
  if (spamKeywords.some(kw => text.toLowerCase().includes(kw))) return false;

  return true;
}
