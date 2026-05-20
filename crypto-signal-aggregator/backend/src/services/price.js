import axios from 'axios';
import { logger } from '../utils/logger.js';
import { getAxiosProxyConfig } from '../utils/proxy.js';

// 价格缓存
const priceCache = new Map(); // coin -> { price, updatedAt }
let priceInterval = null;

/**
 * 启动价格服务
 * 定期从交易所获取热门币的最新价格
 */
export function startPriceService(db, aggregator) {
  // 每10秒更新一次正在追踪的币种价格
  const updatePrices = async () => {
    try {
      // 获取所有聚合中的币种
      const coins = db.prepare('SELECT coin FROM coin_aggregations').all();
      if (coins.length === 0) return;

      const symbols = coins.map(c => c.coin);

      // 批量获取价格
      const prices = await getBatchPrices(symbols);

      // 更新数据库和缓存
      const updateStmt = db.prepare(`
        UPDATE coin_aggregations SET
          current_price = ?,
          price_change_pct = CASE 
            WHEN first_price > 0 THEN ((? - first_price) / first_price * 100)
            ELSE 0
          END,
          updated_at = ?
        WHERE coin = ?
      `);

      const now = Date.now();
      for (const [coin, price] of Object.entries(prices)) {
        if (price > 0) {
          priceCache.set(coin, { price, updatedAt: now });
          updateStmt.run(price, price, now, coin);
        }
      }

      // 通知前端更新
      aggregator.broadcastPriceUpdate(prices);
    } catch (err) {
      logger.error('价格更新失败:', err.message);
    }
  };

  // 立即执行一次
  updatePrices();

  // 每10秒轮询
  priceInterval = setInterval(updatePrices, 10000);
}

/**
 * 批量获取价格（优先Binance，失败后用OKX）
 */
async function getBatchPrices(symbols) {
  const prices = {};

  try {
    // 尝试从Binance获取
    const binancePrices = await getBinancePrices(symbols);
    Object.assign(prices, binancePrices);
  } catch (err) {
    logger.warn('Binance 价格获取失败:', err.message);
  }

  // 对于Binance没获取到的，尝试OKX
  const missing = symbols.filter(s => !prices[s]);
  if (missing.length > 0) {
    try {
      const okxPrices = await getOKXPrices(missing);
      Object.assign(prices, okxPrices);
    } catch (err) {
      logger.warn('OKX 价格获取失败:', err.message);
    }
  }

  return prices;
}

/**
 * 从Binance获取价格
 */
async function getBinancePrices(symbols) {
  const proxyConfig = getAxiosProxyConfig();
  const prices = {};

  // Binance ticker接口一次可以获取所有
  const response = await axios.get('https://api.binance.com/api/v3/ticker/price', {
    ...proxyConfig,
    timeout: 10000
  });

  const tickers = response.data;
  const tickerMap = new Map();
  for (const t of tickers) {
    tickerMap.set(t.symbol, parseFloat(t.price));
  }

  for (const coin of symbols) {
    // 尝试 COINUSDT
    const symbol = `${coin}USDT`;
    if (tickerMap.has(symbol)) {
      prices[coin] = tickerMap.get(symbol);
    }
  }

  return prices;
}

/**
 * 从OKX获取价格
 */
async function getOKXPrices(symbols) {
  const proxyConfig = getAxiosProxyConfig();
  const prices = {};

  for (const coin of symbols) {
    try {
      const instId = `${coin}-USDT`;
      const response = await axios.get(`https://www.okx.com/api/v5/market/ticker`, {
        params: { instId },
        ...proxyConfig,
        timeout: 10000
      });

      if (response.data?.data?.[0]) {
        prices[coin] = parseFloat(response.data.data[0].last);
      }
    } catch (err) {
      // 单个币失败不影响其他
    }
  }

  return prices;
}

/**
 * 获取单个币种的实时价格
 */
export async function getCoinPrice(coin, exchange = 'binance') {
  // 先查缓存
  const cached = priceCache.get(coin);
  if (cached && Date.now() - cached.updatedAt < 15000) {
    return cached.price;
  }

  const proxyConfig = getAxiosProxyConfig();

  if (exchange === 'binance') {
    try {
      const resp = await axios.get('https://api.binance.com/api/v3/ticker/price', {
        params: { symbol: `${coin}USDT` },
        ...proxyConfig,
        timeout: 5000
      });
      const price = parseFloat(resp.data.price);
      priceCache.set(coin, { price, updatedAt: Date.now() });
      return price;
    } catch { }
  }

  // Fallback to OKX
  try {
    const resp = await axios.get('https://www.okx.com/api/v5/market/ticker', {
      params: { instId: `${coin}-USDT` },
      ...proxyConfig,
      timeout: 5000
    });
    const price = parseFloat(resp.data.data[0].last);
    priceCache.set(coin, { price, updatedAt: Date.now() });
    return price;
  } catch { }

  return null;
}

/**
 * 获取K线数据（用于AI分析）
 */
export async function getKlineData(coin, interval = '1h', limit = 24) {
  const proxyConfig = getAxiosProxyConfig();

  try {
    const resp = await axios.get('https://api.binance.com/api/v3/klines', {
      params: {
        symbol: `${coin}USDT`,
        interval,
        limit
      },
      ...proxyConfig,
      timeout: 10000
    });

    return resp.data.map(k => ({
      openTime: k[0],
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[5]),
      closeTime: k[6]
    }));
  } catch (err) {
    logger.warn(`获取 ${coin} K线失败:`, err.message);
    return [];
  }
}
