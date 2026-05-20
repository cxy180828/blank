import { logger } from '../utils/logger.js';
import { AIEngine } from './ai.js';
import { getCoinPrice } from './price.js';

/**
 * 信号聚合器
 * 负责汇总所有信号源的数据，计算评分，推送实时更新
 */
export class SignalAggregator {
  constructor(db, io) {
    this.db = db;
    this.io = io;
    this.aiEngine = new AIEngine(db);

    // 自动分析间隔（5分钟）
    this.autoAnalyzeInterval = setInterval(() => {
      this.autoAnalyze();
    }, 5 * 60 * 1000);
  }

  /**
   * 当接收到新信号时调用
   */
  async onNewSignal(signal) {
    const { coin, source_name, source_type, push_price, direction, message, created_at } = signal;

    // 更新聚合数据
    this.updateAggregation(coin, push_price, created_at);

    // 通过WebSocket推送到前端
    this.io.emit('new_signal', {
      coin,
      source_name,
      source_type,
      push_price,
      direction,
      message,
      created_at,
      time: new Date(created_at).toLocaleTimeString()
    });

    // 检查是否达到触发分析的阈值
    const aggregation = this.db.prepare('SELECT * FROM coin_aggregations WHERE coin = ?').get(coin);
    if (aggregation && this.shouldTriggerAnalysis(aggregation)) {
      // 异步触发AI分析（不阻塞信号处理）
      this.analyzeCoins(coin).catch(err => {
        logger.error(`自动分析 ${coin} 失败:`, err.message);
      });
    }
  }

  /**
   * 更新币种聚合数据
   */
  updateAggregation(coin, pushPrice, createdAt) {
    const existing = this.db.prepare('SELECT * FROM coin_aggregations WHERE coin = ?').get(coin);

    if (!existing) {
      // 新币种
      this.db.prepare(`
        INSERT INTO coin_aggregations (coin, total_mentions, source_count, first_seen_at, last_seen_at, first_price, current_price, updated_at)
        VALUES (?, 1, 1, ?, ?, ?, ?, ?)
      `).run(coin, createdAt, createdAt, pushPrice || 0, pushPrice || 0, Date.now());

      // 尝试获取实时价格
      getCoinPrice(coin).then(price => {
        if (price) {
          this.db.prepare('UPDATE coin_aggregations SET current_price = ? WHERE coin = ?').run(price, coin);
        }
      }).catch(() => {});
    } else {
      // 更新已有币种
      const sourceCount = this.db.prepare(`
        SELECT COUNT(DISTINCT source_name) as count FROM signals WHERE coin = ?
      `).get(coin).count;

      this.db.prepare(`
        UPDATE coin_aggregations SET
          total_mentions = total_mentions + 1,
          source_count = ?,
          last_seen_at = ?,
          first_price = CASE WHEN first_price = 0 AND ? > 0 THEN ? ELSE first_price END,
          updated_at = ?
        WHERE coin = ?
      `).run(sourceCount, createdAt, pushPrice || 0, pushPrice || 0, Date.now(), coin);
    }
  }

  /**
   * 判断是否应该触发AI分析
   * 条件：提及次数达到3次以上，或多个不同源提及
   */
  shouldTriggerAnalysis(aggregation) {
    // 已经最近分析过（5分钟内），跳过
    if (aggregation.ai_updated_at && (Date.now() - aggregation.ai_updated_at) < 5 * 60 * 1000) {
      return false;
    }

    // 3个不同源提及 或 5次以上提及
    return aggregation.source_count >= 3 || aggregation.total_mentions >= 5;
  }

  /**
   * 分析某个币种
   */
  async analyzeCoins(coin) {
    const aggregation = this.db.prepare('SELECT * FROM coin_aggregations WHERE coin = ?').get(coin);
    const signals = this.db.prepare(
      'SELECT * FROM signals WHERE coin = ? ORDER BY created_at DESC LIMIT 50'
    ).all(coin);
    const sources = this.db.prepare(`
      SELECT source_name, source_type, COUNT(*) as count
      FROM signals WHERE coin = ? GROUP BY source_name
    `).all(coin);

    const analysis = await this.aiEngine.analyzeCoin({
      coin,
      aggregation,
      signals,
      sources,
      currentPrice: aggregation?.current_price
    });

    // 更新数据库
    this.db.prepare(`
      UPDATE coin_aggregations SET
        ai_score = ?, ai_suggestion = ?, ai_updated_at = ?
      WHERE coin = ?
    `).run(analysis.score, JSON.stringify(analysis), Date.now(), coin);

    // 推送到前端
    this.io.emit('analysis_update', { coin, ...analysis });

    return analysis;
  }

  /**
   * 自动分析热门币
   */
  async autoAnalyze() {
    try {
      const hotCoins = this.db.prepare(`
        SELECT coin FROM coin_aggregations
        WHERE total_mentions >= 3
          AND (ai_updated_at IS NULL OR ai_updated_at < ?)
        ORDER BY total_mentions DESC
        LIMIT 5
      `).all(Date.now() - 10 * 60 * 1000); // 10分钟未分析的

      for (const { coin } of hotCoins) {
        try {
          await this.analyzeCoins(coin);
          // 间隔2秒避免API限流
          await new Promise(r => setTimeout(r, 2000));
        } catch (err) {
          logger.error(`自动分析 ${coin} 失败:`, err.message);
        }
      }
    } catch (err) {
      logger.error('自动分析任务失败:', err.message);
    }
  }

  /**
   * 广播价格更新
   */
  broadcastPriceUpdate(prices) {
    this.io.emit('price_update', prices);
  }

  /**
   * 获取当前快照（用于新连接的客户端）
   */
  getSnapshot() {
    const coins = this.db.prepare(`
      SELECT * FROM coin_aggregations
      ORDER BY last_seen_at DESC
      LIMIT 50
    `).all();

    const recentSignals = this.db.prepare(`
      SELECT * FROM signals
      ORDER BY created_at DESC
      LIMIT 30
    `).all();

    return { coins, recentSignals };
  }
}
