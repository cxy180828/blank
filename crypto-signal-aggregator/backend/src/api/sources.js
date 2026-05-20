import { Router } from 'express';

export function sourceRoutes(db) {
  const router = Router();

  // 获取所有数据源
  router.get('/', (req, res) => {
    const sources = db.prepare('SELECT * FROM sources ORDER BY type, name').all();
    res.json({ sources });
  });

  // 添加数据源
  router.post('/', (req, res) => {
    const { id, name, type, config } = req.body;

    if (!name || !type) {
      return res.status(400).json({ error: '缺少必填字段: 名称(name)和类型(type)' });
    }

    const sourceId = id || `${type}_${Date.now()}`;
    db.prepare(`
      INSERT OR REPLACE INTO sources (id, name, type, config, enabled, created_at)
      VALUES (?, ?, ?, ?, 1, ?)
    `).run(sourceId, name, type, JSON.stringify(config || {}), Date.now());

    res.json({ id: sourceId, message: '数据源已添加' });
  });

  // 更新数据源
  router.put('/:id', (req, res) => {
    const { id } = req.params;
    const { name, config, enabled } = req.body;

    const existing = db.prepare('SELECT * FROM sources WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: '数据源不存在' });
    }

    db.prepare(`
      UPDATE sources SET
        name = COALESCE(?, name),
        config = COALESCE(?, config),
        enabled = COALESCE(?, enabled)
      WHERE id = ?
    `).run(name, config ? JSON.stringify(config) : null, enabled, id);

    res.json({ message: '数据源已更新' });
  });

  // 删除数据源
  router.delete('/:id', (req, res) => {
    const { id } = req.params;
    db.prepare('DELETE FROM sources WHERE id = ?').run(id);
    res.json({ message: '数据源已删除' });
  });

  return router;
}
