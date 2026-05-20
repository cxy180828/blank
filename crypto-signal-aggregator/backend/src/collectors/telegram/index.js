import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { NewMessage } from 'telegram/events/index.js';
import { logger } from '../../utils/logger.js';
import { extractCoinSignals } from './parser.js';
import { messageHash } from '../../db/index.js';

let client = null;
let monitoredChats = new Set();
let monitorReloadInterval = null;

/**
 * 启动 Telegram Userbot 采集器
 * 使用你自己的账号监听群消息
 */
export async function startTelegramCollector(db, aggregator) {
  const apiId = Number(process.env.TELEGRAM_API_ID);
  const apiHash = process.env.TELEGRAM_API_HASH;
  const sessionStr = process.env.TELEGRAM_SESSION || '';

  if (!apiId || !apiHash) {
    throw new Error('Telegram API 未配置');
  }

  const session = new StringSession(sessionStr);
  client = new TelegramClient(session, apiId, apiHash, {
    connectionRetries: 5,
    useWSS: false
  });

  // 如果没有session，需要首次登录
  if (!sessionStr) {
    logger.info('首次登录 Telegram，请在终端中完成验证...');
    await client.start({
      phoneNumber: async () => process.env.TELEGRAM_PHONE,
      password: async () => {
        const readline = await import('readline');
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        return new Promise((resolve) => rl.question('请输入2FA密码: ', (answer) => { rl.close(); resolve(answer); }));
      },
      phoneCode: async () => {
        const readline = await import('readline');
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        return new Promise((resolve) => rl.question('请输入验证码: ', (answer) => { rl.close(); resolve(answer); }));
      },
      onError: (err) => logger.error('Telegram 登录错误:', err)
    });

    // 保存session字符串
    const newSession = client.session.save();
    logger.info('=== 请将以下 Session 保存到 .env 文件中 ===');
    logger.info(`TELEGRAM_SESSION=${newSession}`);
    logger.info('==============================================');
  } else {
    await client.connect();
  }

  logger.info('Telegram 已连接');

  // 获取已配置的监听群
  const sources = db.prepare(
    "SELECT * FROM sources WHERE type = 'telegram' AND enabled = 1"
  ).all();

  if (sources.length === 0) {
    logger.warn('没有配置 Telegram 监听群，请在设置页面添加');
  }

  // 构建监听群ID集合
  reloadMonitoredChats(db);

  // #5 热重载：每60秒重新加载数据源列表
  monitorReloadInterval = setInterval(() => {
    reloadMonitoredChats(db);
  }, 60000);

  // 监听新消息
  client.addEventHandler(async (event) => {
    try {
      const message = event.message;
      if (!message || !message.text) return;

      const chatId = message.peerId?.channelId?.toString() ||
                     message.peerId?.chatId?.toString() ||
                     message.chatId?.toString();

      // 如果配置了特定群，只处理那些群的消息
      if (monitoredChats.size > 0 && !monitoredChats.has(chatId)) {
        return;
      }

      // 获取群名称
      let chatName = '未知群';
      try {
        const chat = await message.getChat();
        chatName = chat?.title || chat?.username || chatId;
      } catch { }

      // 解析消息，提取币种信号
      const signals = extractCoinSignals(message.text);

      if (signals.length === 0) return;

      const now = Date.now();
      const insertStmt = db.prepare(`
        INSERT OR IGNORE INTO signals (coin, source_name, source_type, source_id, message, message_hash, push_price, direction, created_at, received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const signal of signals) {
        const hash = messageHash(signal.coin, chatId, message.text);
        const result = insertStmt.run(
          signal.coin,
          chatName,
          'telegram',
          chatId,
          message.text.substring(0, 500),
          hash,
          signal.price || null,
          signal.direction || 'neutral',
          now,
          now
        );

        // 如果是重复信号（被IGNORE了），跳过通知
        if (result.changes === 0) continue;

        // 通知聚合器
        aggregator.onNewSignal({
          coin: signal.coin,
          source_name: chatName,
          source_type: 'telegram',
          push_price: signal.price,
          direction: signal.direction,
          message: message.text.substring(0, 200),
          created_at: now
        });

        logger.info(`[TG] ${chatName} → ${signal.coin} ${signal.direction || ''} ${signal.price || ''}`);
      }
    } catch (err) {
      logger.error('处理 Telegram 消息出错:', err.message);
    }
  }, new NewMessage({}));

  return client;
}

/**
 * 获取Telegram客户端实例
 */
export function getTelegramClient() {
  return client;
}

/**
 * 获取监听热重载interval（用于关机清理）
 */
export function getMonitorReloadInterval() {
  return monitorReloadInterval;
}

/**
 * 重新加载监听群列表（热重载）
 */
function reloadMonitoredChats(db) {
  const sources = db.prepare(
    "SELECT * FROM sources WHERE type = 'telegram' AND enabled = 1"
  ).all();

  monitoredChats.clear();
  sources.forEach(s => {
    const config = JSON.parse(s.config || '{}');
    if (config.chatId) monitoredChats.add(config.chatId);
  });
}

/**
 * 获取已加入的群列表（用于配置页面）
 */
export async function getJoinedGroups() {
  if (!client) return [];

  const dialogs = await client.getDialogs({});
  const groups = dialogs
    .filter(d => d.isGroup || d.isChannel)
    .map(d => ({
      id: d.id?.toString(),
      name: d.title || d.name,
      type: d.isChannel ? 'channel' : 'group',
      participantsCount: d.entity?.participantsCount
    }));

  return groups;
}
