import puppeteer from 'puppeteer';
import { logger } from '../../utils/logger.js';
import { getPuppeteerProxyArgs } from '../../utils/proxy.js';
import { extractCoinSignals } from '../telegram/parser.js';
import { messageHash } from '../../db/index.js';

let browser = null;
const scraperJobs = new Map(); // 存储各网站的爬虫定时器

/**
 * 启动网站爬虫采集器
 */
export async function startScraperCollector(db, aggregator) {
  // 获取所有已配置的网站数据源
  const sources = db.prepare(
    "SELECT * FROM sources WHERE type = 'website' AND enabled = 1"
  ).all();

  if (sources.length === 0) {
    logger.warn('没有配置网站数据源，跳过爬虫启动');
    return;
  }

  // 启动浏览器
  browser = await launchBrowser();

  // 为每个网站启动定时爬取
  for (const source of sources) {
    const config = JSON.parse(source.config || '{}');
    startScrapingJob(source, config, db, aggregator);
  }
}

/**
 * 启动浏览器实例
 */
async function launchBrowser() {
  const proxyArgs = getPuppeteerProxyArgs();
  const headless = process.env.PUPPETEER_HEADLESS !== 'false';

  return puppeteer.launch({
    headless: headless ? 'new' : false,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      ...proxyArgs
    ]
  });
}

/**
 * 为某个网站启动定时爬取任务
 */
function startScrapingJob(source, config, db, aggregator) {
  const interval = config.interval || Number(process.env.SCRAPER_INTERVAL) || 30000;

  const job = async () => {
    try {
      const signals = await scrapeSite(source, config);

      if (signals.length > 0) {
        const now = Date.now();
        const insertStmt = db.prepare(`
          INSERT OR IGNORE INTO signals (coin, source_name, source_type, source_id, message, message_hash, push_price, direction, created_at, received_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const signal of signals) {
          const hash = messageHash(signal.coin, source.id, signal.message || '');
          const result = insertStmt.run(
            signal.coin,
            source.name,
            'website',
            source.id,
            signal.message || '',
            hash,
            signal.price || null,
            signal.direction || 'neutral',
            now,
            now
          );

          // 重复信号跳过通知
          if (result.changes === 0) continue;

          aggregator.onNewSignal({
            coin: signal.coin,
            source_name: source.name,
            source_type: 'website',
            push_price: signal.price,
            direction: signal.direction,
            message: signal.message,
            created_at: now
          });

          logger.info(`[爬虫] ${source.name} → ${signal.coin} ${signal.direction || ''}`);
        }
      }
    } catch (err) {
      logger.error(`[爬虫] ${source.name} 抓取失败:`, err.message);
    }
  };

  // 立即执行一次
  job();

  // 设置定时任务
  const timer = setInterval(job, interval);
  scraperJobs.set(source.id, timer);

  logger.info(`[爬虫] ${source.name} 已启动，间隔 ${interval}ms`);
}

/**
 * 爬取单个网站
 */
async function scrapeSite(source, config) {
  if (!browser) {
    browser = await launchBrowser();
  }

  const page = await browser.newPage();

  try {
    // 设置 User-Agent
    await page.setUserAgent(
      process.env.SCRAPER_USER_AGENT ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );

    // 设置视口
    await page.setViewport({ width: 1920, height: 1080 });

    // Cloudflare Worker 代理
    let url = config.url;
    if (process.env.CF_WORKER_URL && config.useProxy) {
      url = `${process.env.CF_WORKER_URL}?url=${encodeURIComponent(config.url)}`;
    }

    // 访问页面
    await page.goto(url, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    // 等待目标元素加载
    if (config.waitSelector) {
      await page.waitForSelector(config.waitSelector, { timeout: 10000 });
    }

    // 根据配置的选择器提取数据（不支持自定义脚本，防止RCE）
    let signals = [];

    if (config.selector) {
      // 用选择器提取文本，再用解析器分析
      const texts = await page.$$eval(config.selector, (elements) =>
        elements.map(el => el.textContent?.trim()).filter(Boolean)
      );

      for (const text of texts) {
        const extracted = extractCoinSignals(text);
        for (const s of extracted) {
          signals.push({ ...s, message: text.substring(0, 200) });
        }
      }
    } else {
      // 默认：提取整个页面文本
      const bodyText = await page.evaluate(() => document.body.innerText);
      signals = extractCoinSignals(bodyText);
    }

    // 去重（同一批次内）
    const seen = new Set();
    return signals.filter(s => {
      if (seen.has(s.coin)) return false;
      seen.add(s.coin);
      return true;
    });
  } catch (err) {
    logger.error(`[爬虫] 页面加载失败 ${source.name}:`, err.message);
    return [];
  } finally {
    await page.close();
  }
}

/**
 * 动态添加/移除爬虫任务
 */
export function addScraperJob(source, config, db, aggregator) {
  if (scraperJobs.has(source.id)) {
    clearInterval(scraperJobs.get(source.id));
  }
  startScrapingJob(source, config, db, aggregator);
}

export function removeScraperJob(sourceId) {
  if (scraperJobs.has(sourceId)) {
    clearInterval(scraperJobs.get(sourceId));
    scraperJobs.delete(sourceId);
  }
}

/**
 * 关闭浏览器
 */
export async function closeBrowser() {
  if (browser) {
    await browser.close();
    browser = null;
  }
}
