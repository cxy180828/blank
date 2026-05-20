import { logger } from '../utils/logger.js';
import { getCoinPrice } from './price.js';

/**
 * 交易服务
 * - 模拟仓管理
 * - 交易参数管理
 * - 预留真实下单接口
 */
export class TradeService {
  constructor(db) {
    this.db = db;

    // 每30秒检查模拟仓止盈止损
    this.checkInterval = setInterval(() => {
      this.checkPositions();
    }, 30000);
  }

  /**
   * 开模拟仓
   */
  async openSimulatedPosition({ coin, exchange, side, amount, leverage, take_profit_pct, stop_loss_pct }) {
    // 获取当前价格作为入场价（优先缓存，回退实时API）
    let entryPrice = this.db.prepare(
      'SELECT current_price FROM coin_aggregations WHERE coin = ?'
    ).get(coin)?.current_price;

    if (!entryPrice || entryPrice <= 0) {
      entryPrice = await getCoinPrice(coin);
    }

    if (!entryPrice || entryPrice <= 0) {
      throw new Error(`无法获取 ${coin} 当前价格`);
    }

    // 计算止盈止损价
    let takeProfitPrice = null;
    let stopLossPrice = null;

    if (take_profit_pct) {
      takeProfitPrice = side === 'long'
        ? entryPrice * (1 + take_profit_pct / 100)
        : entryPrice * (1 - take_profit_pct / 100);
    }

    if (stop_loss_pct) {
      stopLossPrice = side === 'long'
        ? entryPrice * (1 - stop_loss_pct / 100)
        : entryPrice * (1 + stop_loss_pct / 100);
    }

    const now = Date.now();
    const result = this.db.prepare(`
      INSERT INTO simulated_positions
        (coin, exchange, side, entry_price, current_price, amount, leverage,
         take_profit_price, stop_loss_price, status, opened_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
    `).run(
      coin, exchange, side, entryPrice, entryPrice, amount, leverage,
      takeProfitPrice, stopLossPrice, now
    );

    logger.info(`[模拟仓] 开仓: ${side} ${coin} @ ${entryPrice}, 金额: ${amount} USDT, 杠杆: ${leverage}x`);

    return {
      id: result.lastInsertRowid,
      coin, exchange, side, entryPrice, amount, leverage,
      takeProfitPrice, stopLossPrice, openedAt: now
    };
  }

  /**
   * 平模拟仓
   */
  closeSimulatedPosition(id, reason = 'manual') {
    const position = this.db.prepare('SELECT * FROM simulated_positions WHERE id = ?').get(id);
    if (!position) throw new Error('仓位不存在');
    if (position.status !== 'open') throw new Error('仓位已关闭');

    // 获取当前价格
    const currentPrice = this.db.prepare(
      'SELECT current_price FROM coin_aggregations WHERE coin = ?'
    ).get(position.coin)?.current_price || position.current_price;

    // 计算盈亏
    const { pnl, pnlPct } = this.calculatePnL(position, currentPrice);

    const now = Date.now();
    this.db.prepare(`
      UPDATE simulated_positions SET
        current_price = ?, pnl = ?, pnl_pct = ?,
        status = 'closed', closed_at = ?, close_reason = ?
      WHERE id = ?
    `).run(currentPrice, pnl, pnlPct, now, reason, id);

    logger.info(`[模拟仓] 平仓: ${position.side} ${position.coin} @ ${currentPrice}, PnL: ${pnl.toFixed(2)} USDT (${pnlPct.toFixed(2)}%), 原因: ${reason}`);

    return {
      id, coin: position.coin, side: position.side,
      entryPrice: position.entry_price, closePrice: currentPrice,
      pnl, pnlPct, reason
    };
  }

  /**
   * 计算盈亏
   */
  calculatePnL(position, currentPrice) {
    const { side, entry_price, amount, leverage } = position;
    let pnlPct;

    if (side === 'long') {
      pnlPct = ((currentPrice - entry_price) / entry_price) * 100 * leverage;
    } else {
      pnlPct = ((entry_price - currentPrice) / entry_price) * 100 * leverage;
    }

    const pnl = amount * (pnlPct / 100);
    return { pnl, pnlPct };
  }

  /**
   * 检查所有开仓仓位的止盈止损
   */
  async checkPositions() {
    const openPositions = this.db.prepare(
      "SELECT * FROM simulated_positions WHERE status = 'open'"
    ).all();

    for (const pos of openPositions) {
      try {
        // 优先从缓存读，失败则实时查询
        let currentPrice = this.db.prepare(
          'SELECT current_price FROM coin_aggregations WHERE coin = ?'
        ).get(pos.coin)?.current_price;

        if (!currentPrice || currentPrice <= 0) {
          // 回退：直接调实时API
          currentPrice = await getCoinPrice(pos.coin);
        }

        if (!currentPrice || currentPrice <= 0) continue;

        // 更新当前价格和盈亏
        const { pnl, pnlPct } = this.calculatePnL(pos, currentPrice);
        this.db.prepare(`
          UPDATE simulated_positions SET current_price = ?, pnl = ?, pnl_pct = ?
          WHERE id = ?
        `).run(currentPrice, pnl, pnlPct, pos.id);

        // 检查止盈
        if (pos.take_profit_price) {
          const hitTP = pos.side === 'long'
            ? currentPrice >= pos.take_profit_price
            : currentPrice <= pos.take_profit_price;

          if (hitTP) {
            this.closeSimulatedPosition(pos.id, 'tp');
            continue;
          }
        }

        // 检查止损
        if (pos.stop_loss_price) {
          const hitSL = pos.side === 'long'
            ? currentPrice <= pos.stop_loss_price
            : currentPrice >= pos.stop_loss_price;

          if (hitSL) {
            this.closeSimulatedPosition(pos.id, 'sl');
            continue;
          }
        }

        // 检查爆仓（模拟）: 亏损超过100%保证金
        if (pnlPct <= -100) {
          this.closeSimulatedPosition(pos.id, 'liquidated');
        }
      } catch (err) {
        logger.error(`检查仓位 ${pos.id} 失败:`, err.message);
      }
    }
  }

  /**
   * 获取交易统计
   */
  getTradeStats() {
    const stats = this.db.prepare(`
      SELECT
        COUNT(*) as total_trades,
        SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) as win_count,
        SUM(CASE WHEN pnl <= 0 THEN 1 ELSE 0 END) as lose_count,
        SUM(pnl) as total_pnl,
        AVG(pnl_pct) as avg_pnl_pct,
        MAX(pnl) as best_trade,
        MIN(pnl) as worst_trade
      FROM simulated_positions WHERE status = 'closed'
    `).get();

    return {
      ...stats,
      win_rate: stats.total_trades > 0
        ? ((stats.win_count / stats.total_trades) * 100).toFixed(1) + '%'
        : '0%'
    };
  }

  /**
   * 预留：真实下单接口
   * TODO: 接入Binance/OKX下单API
   */
  async placeRealOrder({ coin, exchange, side, amount, leverage, orderType }) {
    throw new Error('真实下单功能暂未实现，请使用模拟仓');
    // 未来实现：
    // if (exchange === 'binance') { ... }
    // if (exchange === 'okx') { ... }
  }
}
