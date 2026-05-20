import { Router } from 'express';
import { TradeService } from '../services/trade.js';

export function tradeRoutes(db, aggregator) {
  const router = Router();
  const tradeService = new TradeService(db);

  // 暴露给外部用于关机清理
  aggregator.tradeService = tradeService;

  // === 交易参数设置 ===

  // 获取币种的交易设置
  router.get('/settings', (req, res) => {
    const { coin } = req.query;
    let settings;
    if (coin) {
      settings = db.prepare('SELECT * FROM trade_settings WHERE coin = ?').all(coin.toUpperCase());
    } else {
      settings = db.prepare('SELECT * FROM trade_settings ORDER BY updated_at DESC').all();
    }
    res.json({ settings });
  });

  // 保存交易设置
  router.post('/settings', (req, res) => {
    const {
      coin, exchange = 'binance', side = 'long',
      amount, leverage = 1, take_profit_pct, stop_loss_pct,
      auto_trade = false, is_simulation = true
    } = req.body;

    if (!coin || !amount) {
      return res.status(400).json({ error: '缺少必填字段: 币种(coin)和金额(amount)' });
    }

    const now = Date.now();
    db.prepare(`
      INSERT INTO trade_settings (coin, exchange, side, amount, leverage, take_profit_pct, stop_loss_pct, auto_trade, is_simulation, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(coin.toUpperCase(), exchange, side, amount, leverage, take_profit_pct, stop_loss_pct, auto_trade ? 1 : 0, is_simulation ? 1 : 0, now, now);

    res.json({ message: '交易参数已保存' });
  });

  // === 模拟仓位 ===

  // 获取所有仓位
  router.get('/positions', (req, res) => {
    const { status = 'open' } = req.query;
    const positions = db.prepare(
      'SELECT * FROM simulated_positions WHERE status = ? ORDER BY opened_at DESC'
    ).all(status);
    res.json({ positions });
  });

  // 开模拟仓
  router.post('/positions/open', async (req, res) => {
    const { coin, exchange, side, amount, leverage, take_profit_pct, stop_loss_pct } = req.body;

    if (!coin || !amount) {
      return res.status(400).json({ error: '缺少必填字段: 币种和金额不能为空' });
    }

    try {
      const position = await tradeService.openSimulatedPosition({
        coin: coin.toUpperCase(),
        exchange: exchange || 'binance',
        side: side || 'long',
        amount,
        leverage: leverage || 1,
        take_profit_pct,
        stop_loss_pct
      });
      res.json({ position, message: '模拟仓已开' });
    } catch (err) {
      res.status(500).json({ error: `开仓失败: ${err.message}` });
    }
  });

  // 平模拟仓
  router.post('/positions/:id/close', (req, res) => {
    const { id } = req.params;
    const { reason = 'manual' } = req.body;

    try {
      const result = tradeService.closeSimulatedPosition(Number(id), reason);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: `平仓失败: ${err.message}` });
    }
  });

  // === 预留：真实下单接口 ===
  router.post('/order', (req, res) => {
    // TODO: 接入真实交易所下单
    res.status(501).json({
      message: '真实下单接口预留，暂未实现',
      note: '需要在设置中启用自动交易并配置交易所API'
    });
  });

  return router;
}
