import { Router } from 'express';
import { signalRoutes } from './signals.js';
import { coinRoutes } from './coins.js';
import { sourceRoutes } from './sources.js';
import { tradeRoutes } from './trade.js';
import { settingsRoutes } from './settings.js';
import { aiRoutes } from './ai.js';
import { authMiddleware } from '../middleware/auth.js';

export function apiRouter(db, aggregator) {
  const router = Router();

  // 健康检查（无需认证）
  router.get('/health', (req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  // 所有其他API都需要认证
  router.use(authMiddleware);

  router.use('/signals', signalRoutes(db, aggregator));
  router.use('/coins', coinRoutes(db, aggregator));
  router.use('/sources', sourceRoutes(db));
  router.use('/trade', tradeRoutes(db, aggregator));
  router.use('/settings', settingsRoutes(db));
  router.use('/ai', aiRoutes(db, aggregator));

  return router;
}
