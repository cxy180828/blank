import { Router } from 'express';
import { messageHash } from '../db/index.js';

export function signalRoutes(db, aggregator) {
  const router = Router();

  // 获取最新信号列表
  router.get('/', (req, res) => {
    const { limit = 50, offset = 0, coin, source } = req.query;
    let sql = 'SELECT * FROM signals WHERE 1=1';
    const params = [];

    if (coin) {
      sql += ' AND coin = ?';
      params.push(coin.toUpperCase());
    }
    if (source) {
      sql += ' AND source_name LIKE ?';
      params.push(`%${source}%`);
    }

    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(Number(limit), Number(offset));

    const signals = db.prepare(sql).all(...params);
    const total = db.prepare('SELECT COUNT(*) as count FROM signals').get().count;

    res.json({ signals, total, limit: Number(limit), offset: Number(offset) });
  });

  // 获取某币种的所有信号
  router.get('/coin/:coin', (req, res) => {
    const { coin } = req.params;
    const signals = db.prepare(
      'SELECT * FROM signals WHERE coin = ? ORDER BY created_at DESC'
    ).all(coin.toUpperCase());

    res.json({ coin: coin.toUpperCase(), signals, count: signals.length });
  });

  // 手动添加信号（用于测试）
  router.post('/', (req, res) => {
    const { coin, source_name, source_type, message, push_price, direction } = req.body;

    if (!coin || !source_name) {
      return res.status(400).json({ error: '缺少必填字段: 币种(coin)和来源名称(source_name)' });
    }

    const now = Date.now();
    const hash = messageHash(coin.toUpperCase(), 'manual', message || '');
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO signals (coin, source_name, source_type, message, message_hash, push_price, direction, created_at, received_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      coin.toUpperCase(),
      source_name,
      source_type || 'manual',
      message || '',
      hash,
      push_price || null,
      direction || 'neutral',
      now,
      now
    );

    if (result.changes === 0) {
      return res.json({ message: '信号已存在（重复）' });
    }

    // 通知聚合器
    aggregator.onNewSignal({
      coin: coin.toUpperCase(),
      source_name,
      source_type: source_type || 'manual',
      push_price,
      created_at: now
    });

    res.json({ id: result.lastInsertRowid, message: '信号已添加' });
  });

  return router;
}
