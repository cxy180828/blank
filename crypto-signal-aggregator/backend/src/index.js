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
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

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

  // 404 处理（放在路由之后）
  app.use('/api/*', notFoundHandler);

  // 全局错误处理（放在最后）
  app.use(errorHandler);

  // WebSocket连接
  io.on('connection', (socket) => {
    logger.info(`客户端连接: ${socket.id}`);
    socket.emit('snapshot', aggregator.getSnapshot());
    socket.on('disconnect', () => {
      logger.info(`客户端断开: ${socket.id}`);
    });
  });

  // ====== 采集器启动（全部优雅降级，任何一个失败不影响服务） ======

  // Telegram采集器
  try {
    if (process.env.TELEGRAM_API_ID && process.env.TELEGRAM_API_ID !== 'your_api_id') {
      await startTelegramCollector(db, aggregator);
      logger.info('Telegram 采集器已启动');
    } else {
      logger.info('Telegram 未配置，跳过（可在设置页面配置后重启）');
    }
  } catch (err) {
    logger.warn(`Telegram 采集器启动失败: ${err.message}（服务继续运行）`);
  }

  // 网站爬虫
  try {
    await startScraperCollector(db, aggregator);
    logger.info('网站爬虫采集器已启动');
  } catch (err) {
    logger.warn(`爬虫采集器启动失败: ${err.message}（服务继续运行）`);
  }

  // 价格服务（即使交易所API未配置也能启动，只是获取不到价格）
  try {
    startPriceService(db, aggregator);
    logger.info('价格服务已启动');
  } catch (err) {
    logger.warn(`价格服务启动失败: ${err.message}（服务继续运行）`);
  }

  // 启动服务器
  httpServer.listen(PORT, () => {
    logger.info(`服务器启动在 http://localhost:${PORT}`);
    logger.info('所有API均可正常访问，即使采集器未配置');
  });

  // 优雅关机
  const shutdown = async (signal) => {
    logger.info(`收到 ${signal}，正在关闭...`);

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

    try { await closeBrowser(); } catch {}

    httpServer.close(() => {
      try { db.close(); } catch {}
      logger.info('关机完成');
      process.exit(0);
    });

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
