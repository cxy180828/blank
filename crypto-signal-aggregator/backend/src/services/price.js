import axios from 'axios';
import { logger } from '../utils/logger.js';
import { getAxiosProxyConfig } from '../utils/proxy.js';

// 价格缓存
const priceCache = new Map(); // coin -> { price, updatedAt }
let priceInterval = null;
let consecutiveFailures = 0;
const MAX_BACKOFF = 120000; // 最大退避2分钟

/**
 * 获取价格服务interval（用于关机清理）
 */
export function getPriceInterval() {
  return priceInterval;
}

/**
 * 启动价格服务
 * 定期从交易所获取热门币的最新价格
 */
export function startPriceService(db, aggregator) {
  const updatePrices = async () => {
    try {
      const coins = db.prepare('SELECT coin FROM coin_aggregations').all();
      if (coins.length === 0) return;

      const symbols = coins.map(c => c.coin);
      const prices = await getBatchPrices(symbols);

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

      aggregator.broadcastPriceUpdate(prices);
      consecutiveFailures = 0; // 成功后重置
    } catch (err) {
      consecutiveFailures++;
      logger.error(`价格更新失败 (连续${consecutiveFailures}次):`, err.message);
    }
  };

  updatePrices();

  // 动态间隔：成功时10s，失败时指数退避
  const scheduleNext = () => {
    const baseInterval = 10000;
    const backoff = Math.min(baseInterval * Math.pow(2, consecutiveFailures), MAX_BACKOFF);
    priceInterval = setTimeout(() => {
      updatePrices().finally(scheduleNext);
    }, backoff);
  };
  scheduleNext();
}

/**
 * 批量获取价格（优先Binance，失败后用OKX并行）
 */
async function getBatchPrices(symbols) {
  const prices = {};

  try {
    const binancePrices = await getBinancePrices(symbols);
    Object.assign(prices, binancePrices);
  } catch (err) {
    logger.warn('Binance 价格获取失败:', err.message);
  }

  // OKX并行请求（仅查缺失的币种）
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
 * 从Binance获取价格 - 只查需要的币种
 */
async function getBinancePrices(symbols) {
  const proxyConfig = getAxiosProxyConfig();
  const prices = {};

  // 使用 symbols 参数只查需要的（而非拉全量）
  const querySymbols = symbols.map(c => `"${c}USDT"`).join(',');
  
  try {
    const response = await axios.get('https://api.binance.com/api/v3/ticker/price', {
      params: { symbols: `[${querySymbols}]` },
      ...proxyConfig,
      timeout: 10000
    });

    for (const t of response.data) {
      const coin = t.symbol.replace('USDT', '');
      prices[coin] = parseFloat(t.price);
    }
  } catch (err) {
    // 如果symbols参数失败（可能coins太多），fallback到全量
    if (symbols.length > 100) {
      const response = await axios.get('https://api.binance.com/api/v3/ticker/price', {
        ...proxyConfig,
        timeout: 10000
      });
      const tickerMap = new Map(response.data.map(t => [t.symbol, parseFloat(t.price)]));
      for (const coin of symbols) {
        const price = tickerMap.get(`${coin}USDT`);
        if (price) prices[coin] = price;
      }
    } else {
      throw err;
    }
  }

  return prices;
}

/**
 * 从OKX获取价格 - 并行请求，限制并发5个
 */
async function getOKXPrices(symbols) {
  const proxyConfig = getAxiosProxyConfig();
  const prices = {};
  const CONCURRENCY = 5;

  // 分批并行
  for (let i = 0; i < symbols.length; i += CONCURRENCY) {
    const batch = symbols.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async (coin) => {
        const instId = `${coin}-USDT`;
        const response = await axios.get('https://www.okx.com/api/v5/market/ticker', {
          params: { instId },
          ...proxyConfig,
          timeout: 5000
        });
        if (response.data?.data?.[0]) {
          return { coin, price: parseFloat(response.data.data[0].last) };
        }
        return null;
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) {
        prices[r.value.coin] = r.value.price;
      }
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
