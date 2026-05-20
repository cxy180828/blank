import { Router } from 'express';

export function coinRoutes(db, aggregator) {
  const router = Router();

  // 获取所有币种聚合数据（排行榜）
  router.get('/', (req, res) => {
    const { sort = 'total_mentions', order = 'desc', limit = 50 } = req.query;
    // 使用Map防止SQL注入（只允许预定义的字段名）
    const SORT_MAP = {
      'total_mentions': 'total_mentions',
      'source_count': 'source_count',
      'ai_score': 'ai_score',
      'price_change_pct': 'price_change_pct',
      'last_seen_at': 'last_seen_at'
    };
    const sortField = SORT_MAP[sort] || 'total_mentions';
    const sortOrder = order === 'asc' ? 'ASC' : 'DESC';

    const coins = db.prepare(`
      SELECT * FROM coin_aggregations
      ORDER BY ${sortField} ${sortOrder}
      LIMIT ?
    `).all(Number(limit) || 50);

    res.json({ coins });
  });

  // 获取单个币种详情
  router.get('/:coin', (req, res) => {
    const { coin } = req.params;
    const coinUpper = coin.toUpperCase();

    const aggregation = db.prepare(
      'SELECT * FROM coin_aggregations WHERE coin = ?'
    ).get(coinUpper);

    if (!aggregation) {
      return res.status(404).json({ error: `币种 ${coinUpper} 暂无数据，等待信号采集` });
    }

    // 获取该币的所有信号源
    const sources = db.prepare(`
      SELECT source_name, source_type, COUNT(*) as count, 
             MAX(created_at) as last_mention
      FROM signals WHERE coin = ?
      GROUP BY source_name
      ORDER BY count DESC
    `).all(coinUpper);

    // 最近的信号
    const recentSignals = db.prepare(`
      SELECT * FROM signals WHERE coin = ?
      ORDER BY created_at DESC LIMIT 20
    `).all(coinUpper);

    res.json({
      ...aggregation,
      sources,
      recentSignals
    });
  });

  // 手动触发AI分析
  router.post('/:coin/analyze', async (req, res) => {
    const { coin } = req.params;
    try {
      const result = await aggregator.analyzeCoins(coin.toUpperCase());
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: `AI分析失败: ${err.message}` });
    }
  });

  return router;
}
