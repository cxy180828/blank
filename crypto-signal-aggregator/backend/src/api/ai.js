import { Router } from 'express';
import { AIEngine } from '../services/ai.js';

export function aiRoutes(db, aggregator) {
  const router = Router();
  const aiEngine = new AIEngine(db);

  // 分析某个币
  router.post('/analyze/:coin', async (req, res) => {
    const { coin } = req.params;
    const coinUpper = coin.toUpperCase();

    try {
      // 获取该币的聚合数据
      const aggregation = db.prepare('SELECT * FROM coin_aggregations WHERE coin = ?').get(coinUpper);
      const signals = db.prepare(
        'SELECT * FROM signals WHERE coin = ? ORDER BY created_at DESC LIMIT 50'
      ).all(coinUpper);

      const sources = db.prepare(`
        SELECT source_name, source_type, COUNT(*) as count
        FROM signals WHERE coin = ?
        GROUP BY source_name
      `).all(coinUpper);

      // 调用AI分析
      const analysis = await aiEngine.analyzeCoin({
        coin: coinUpper,
        aggregation,
        signals,
        sources,
        currentPrice: aggregation?.current_price
      });

      // 更新数据库
      db.prepare(`
        UPDATE coin_aggregations SET
          ai_score = ?, ai_suggestion = ?, ai_updated_at = ?
        WHERE coin = ?
      `).run(analysis.score, analysis.suggestion, Date.now(), coinUpper);

      res.json(analysis);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 批量分析热门币
  router.post('/analyze-top', async (req, res) => {
    const { limit = 10 } = req.body;

    try {
      const topCoins = db.prepare(`
        SELECT coin FROM coin_aggregations
        ORDER BY total_mentions DESC LIMIT ?
      `).all(limit);

      const results = [];
      for (const { coin } of topCoins) {
        try {
          const aggregation = db.prepare('SELECT * FROM coin_aggregations WHERE coin = ?').get(coin);
          const signals = db.prepare(
            'SELECT * FROM signals WHERE coin = ? ORDER BY created_at DESC LIMIT 20'
          ).all(coin);
          const sources = db.prepare(`
            SELECT source_name, source_type, COUNT(*) as count
            FROM signals WHERE coin = ? GROUP BY source_name
          `).all(coin);

          const analysis = await aiEngine.analyzeCoin({ coin, aggregation, signals, sources });

          db.prepare(`
            UPDATE coin_aggregations SET ai_score = ?, ai_suggestion = ?, ai_updated_at = ?
            WHERE coin = ?
          `).run(analysis.score, analysis.suggestion, Date.now(), coin);

          results.push({ coin, ...analysis });
        } catch (err) {
          results.push({ coin, error: err.message });
        }
      }

      res.json({ results });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 测试AI连接
  router.post('/test', async (req, res) => {
    try {
      const result = await aiEngine.test();
      res.json({ success: true, result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
