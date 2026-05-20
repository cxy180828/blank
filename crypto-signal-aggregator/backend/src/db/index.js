import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

const DB_PATH = process.env.DB_PATH || './data/signals.db';

/**
 * 生成消息去重hash
 */
export function messageHash(coin, sourceId, message) {
  const content = `${coin}:${sourceId}:${(message || '').substring(0, 200)}`;
  return crypto.createHash('md5').update(content).digest('hex');
}

export function initDatabase() {
  // 确保数据目录存在
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(DB_PATH);

  // 开启WAL模式提升并发性能
  db.pragma('journal_mode = WAL');

  // 创建表
  db.exec(`
    -- 信号记录表
    CREATE TABLE IF NOT EXISTS signals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coin TEXT NOT NULL,                    -- 币种符号 如 BTC, PEPE
      source_name TEXT NOT NULL,             -- 来源名称
      source_type TEXT NOT NULL,             -- telegram / website
      source_id TEXT,                        -- 群ID或网站标识
      message TEXT,                          -- 原始消息内容
      message_hash TEXT,                     -- 消息去重hash
      push_price REAL,                       -- 推送时价格
      direction TEXT,                        -- up/down/neutral
      created_at INTEGER NOT NULL,           -- 信号时间戳(ms)
      received_at INTEGER NOT NULL           -- 接收时间戳(ms)
    );

    -- 币种聚合表（缓存，定期更新）
    CREATE TABLE IF NOT EXISTS coin_aggregations (
      coin TEXT PRIMARY KEY,
      total_mentions INTEGER DEFAULT 0,      -- 总提及次数
      source_count INTEGER DEFAULT 0,        -- 不同来源数
      first_seen_at INTEGER,                 -- 首次发现时间
      last_seen_at INTEGER,                  -- 最后一次提及
      first_price REAL,                      -- 首次推送价
      current_price REAL,                    -- 当前价格
      price_change_pct REAL,                 -- 涨跌幅%
      ai_score REAL,                         -- AI评分 0-100
      ai_suggestion TEXT,                    -- AI建议
      ai_updated_at INTEGER,                 -- AI更新时间
      updated_at INTEGER
    );

    -- 数据源配置表
    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,                    -- telegram / website
      config TEXT,                           -- JSON配置（群ID/URL/选择器等）
      enabled INTEGER DEFAULT 1,
      created_at INTEGER
    );

    -- 交易参数表
    CREATE TABLE IF NOT EXISTS trade_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coin TEXT NOT NULL,
      exchange TEXT DEFAULT 'binance',       -- binance / okx
      side TEXT DEFAULT 'long',             -- long / short
      amount REAL,                          -- 下单金额 USDT
      leverage INTEGER DEFAULT 1,           -- 杠杆
      take_profit_pct REAL,                 -- 止盈百分比
      stop_loss_pct REAL,                   -- 止损百分比
      auto_trade INTEGER DEFAULT 0,         -- 是否自动下单
      is_simulation INTEGER DEFAULT 1,      -- 是否模拟仓
      created_at INTEGER,
      updated_at INTEGER
    );

    -- 模拟仓位表
    CREATE TABLE IF NOT EXISTS simulated_positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coin TEXT NOT NULL,
      exchange TEXT NOT NULL,
      side TEXT NOT NULL,
      entry_price REAL NOT NULL,
      current_price REAL,
      amount REAL NOT NULL,
      leverage INTEGER DEFAULT 1,
      take_profit_price REAL,
      stop_loss_price REAL,
      pnl REAL DEFAULT 0,
      pnl_pct REAL DEFAULT 0,
      status TEXT DEFAULT 'open',           -- open / closed / liquidated
      opened_at INTEGER NOT NULL,
      closed_at INTEGER,
      close_reason TEXT                     -- tp / sl / manual
    );

    -- AI配置表
    CREATE TABLE IF NOT EXISTS ai_config (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    -- 索引
    CREATE INDEX IF NOT EXISTS idx_signals_coin ON signals(coin);
    CREATE INDEX IF NOT EXISTS idx_signals_created ON signals(created_at);
    CREATE INDEX IF NOT EXISTS idx_signals_source ON signals(source_name);
    CREATE INDEX IF NOT EXISTS idx_positions_status ON simulated_positions(status);
    -- 去重索引：同一来源同一消息5分钟内不重复插入
    CREATE UNIQUE INDEX IF NOT EXISTS idx_signals_dedup ON signals(message_hash, source_id);
  `);

  return db;
}
