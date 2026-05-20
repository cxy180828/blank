import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { Server as SocketIO } from 'socket.io';
import cors from 'cors';
import { initDatabase } from './db/index.js';
import { apiRouter } from './api/index.js';
import { startTelegramCollector, getMonitorReloadInterval } from './collectors/telegram/index.js';
import { startScraperCollector, closeBrowser } from './collectors/scraper/index.js';
import { startPriceService, getPriceInterval } from './services/price.js';
import { SignalAggregator } from './services/signal.js';
import { logger } from './utils/logger.js';

const PORT = process.env.PORT || 3000;

async function main() {
  // 初始化数据库
  const db = initDatabase();
  logger.info('数据库初始化完成');

  // 创建Express应用
  const app = express();
  app.use(cors());
  app.use(express.json());

  // HTTP + WebSocket 服务器
  const httpServer = createServer(app);
  const io = new SocketIO(httpServer, {
    cors: { origin: '*' }
  });

  // 信号聚合器
  const aggregator = new SignalAggregator(db, io);

  // 注册API路由
  app.use('/api', apiRouter(db, aggregator));

  // WebSocket连接
  io.on('connection', (socket) => {
    logger.info(`客户端连接: ${socket.id}`);

    // 发送当前聚合数据
    socket.emit('snapshot', aggregator.getSnapshot());

    socket.on('disconnect', () => {
      logger.info(`客户端断开: ${socket.id}`);
    });
  });

  // 启动采集器（根据配置）
  try {
    if (process.env.TELEGRAM_API_ID && process.env.TELEGRAM_API_ID !== 'your_api_id') {
      await startTelegramCollector(db, aggregator);
      logger.info('Telegram 采集器已启动');
    } else {
      logger.warn('Telegram 未配置，跳过启动');
    }
  } catch (err) {
    logger.error('Telegram 采集器启动失败:', err.message);
  }

  try {
    await startScraperCollector(db, aggregator);
    logger.info('网站爬虫采集器已启动');
  } catch (err) {
    logger.error('爬虫采集器启动失败:', err.message);
  }

  // 启动价格服务
  startPriceService(db, aggregator);
  logger.info('价格服务已启动');

  // 启动服务器
  httpServer.listen(PORT, () => {
    logger.info(`服务器启动在 http://localhost:${PORT}`);
    logger.info(`WebSocket 在同一端口`);
  });

  // 优雅关机
  const shutdown = async (signal) => {
    logger.info(`收到 ${signal}，正在关闭...`);

    // 清理定时器
    const priceTimer = getPriceInterval();
    if (priceTimer) clearTimeout(priceTimer);

    const monitorTimer = getMonitorReloadInterval();
    if (monitorTimer) clearInterval(monitorTimer);

    if (aggregator.autoAnalyzeInterval) {
      clearInterval(aggregator.autoAnalyzeInterval);
    }

    if (aggregator.tradeService?.checkInterval) {
      clearInterval(aggregator.tradeService.checkInterval);
    }

    // 关闭浏览器
    try { await closeBrowser(); } catch {}

    // 关闭HTTP服务器
    httpServer.close(() => {
      // 关闭数据库（确保WAL checkpoint）
      try { db.close(); } catch {}
      logger.info('关机完成');
      process.exit(0);
    });

    // 超时强制退出
    setTimeout(() => {
      logger.warn('关机超时，强制退出');
      process.exit(1);
    }, 10000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error('启动失败:', err);
  process.exit(1);
});
