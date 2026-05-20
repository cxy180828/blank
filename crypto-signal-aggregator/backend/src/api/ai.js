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
      const aggregation = db.prepare('SELECT * FROM coin_aggregations WHERE coin = ?').get(coinUpper);

      if (!aggregation) {
        return res.status(404).json({ error: `币种 ${coinUpper} 暂无信号数据，无法分析` });
      }

      const signals = db.prepare(
        'SELECT * FROM signals WHERE coin = ? ORDER BY created_at DESC LIMIT 50'
      ).all(coinUpper);

      const sources = db.prepare(`
        SELECT source_name, source_type, COUNT(*) as count
        FROM signals WHERE coin = ?
        GROUP BY source_name
      `).all(coinUpper);

      const analysis = await aiEngine.analyzeCoin({
        coin: coinUpper,
        aggregation,
        signals,
        sources,
        currentPrice: aggregation?.current_price
      });

      db.prepare(`
        UPDATE coin_aggregations SET
          ai_score = ?, ai_suggestion = ?, ai_updated_at = ?
        WHERE coin = ?
      `).run(analysis.score, analysis.suggestion, Date.now(), coinUpper);

      res.json(analysis);
    } catch (err) {
      const msg = err.message.includes('API Key')
        ? 'AI API Key 未配置，请在设置页面填入'
        : err.message.includes('timeout')
          ? 'AI 分析超时，请稍后重试'
          : `AI 分析失败: ${err.message}`;
      res.status(500).json({ error: msg });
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

      if (topCoins.length === 0) {
        return res.json({ results: [], message: '暂无币种数据可分析' });
      }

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
          results.push({ coin, error: `分析失败: ${err.message}` });
        }
      }

      res.json({ results });
    } catch (err) {
      res.status(500).json({ error: `批量分析失败: ${err.message}` });
    }
  });

  // 测试AI连接
  router.post('/test', async (req, res) => {
    try {
      const result = await aiEngine.test();
      res.json({ success: true, result, message: 'AI 连接测试成功' });
    } catch (err) {
      const msg = err.message.includes('API Key')
        ? 'API Key 未配置或无效，请检查设置'
        : err.message.includes('timeout')
          ? '连接超时，请检查网络或代理配置'
          : `连接失败: ${err.message}`;
      res.status(500).json({ success: false, error: msg });
    }
  });

  return router;
}
