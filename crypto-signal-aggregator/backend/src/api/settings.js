import { Router } from 'express';

export function settingsRoutes(db) {
  const router = Router();

  // 获取所有设置
  router.get('/', (req, res) => {
    const configs = db.prepare('SELECT * FROM ai_config').all();
    const settings = {};
    configs.forEach(({ key, value }) => {
      try {
        settings[key] = JSON.parse(value);
      } catch {
        settings[key] = value;
      }
    });
    res.json({ settings });
  });

  // 获取单个设置
  router.get('/:key', (req, res) => {
    const { key } = req.params;
    const row = db.prepare('SELECT value FROM ai_config WHERE key = ?').get(key);
    if (!row) {
      return res.status(404).json({ error: '该设置项不存在' });
    }
    try {
      res.json({ key, value: JSON.parse(row.value) });
    } catch {
      res.json({ key, value: row.value });
    }
  });

  // 保存设置
  router.put('/:key', (req, res) => {
    const { key } = req.params;
    const { value } = req.body;

    db.prepare('INSERT OR REPLACE INTO ai_config (key, value) VALUES (?, ?)').run(
      key,
      typeof value === 'string' ? value : JSON.stringify(value)
    );

    res.json({ message: '设置已保存' });
  });

  // 批量保存设置
  router.post('/batch', (req, res) => {
    const { settings } = req.body;
    if (!settings || typeof settings !== 'object') {
      return res.status(400).json({ error: '无效的设置数据，请传入对象格式' });
    }

    const stmt = db.prepare('INSERT OR REPLACE INTO ai_config (key, value) VALUES (?, ?)');
    const batchInsert = db.transaction((items) => {
      for (const [key, value] of Object.entries(items)) {
        stmt.run(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
    });

    batchInsert(settings);
    res.json({ message: '设置已批量保存' });
  });

  return router;
}
