import winston from 'winston';

/**
 * UTC+8 时间格式化
 */
function getUTC8Timestamp() {
  const now = new Date();
  // UTC+8
  const utc8 = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return utc8.toISOString().replace('T', ' ').substring(0, 19);
}

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: getUTC8Timestamp }),
    winston.format.colorize(),
    winston.format.printf(({ timestamp, level, message, ...meta }) => {
      const metaStr = Object.keys(meta).length ? JSON.stringify(meta) : '';
      return `[${timestamp}] ${level}: ${message} ${metaStr}`;
    })
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/combined.log' })
  ]
});

/**
 * 将时间戳(ms)格式化为 UTC+8 可读字符串
 */
export function formatTimeUTC8(timestamp) {
  if (!timestamp) return '-';
  const d = new Date(timestamp + 8 * 60 * 60 * 1000);
  return d.toISOString().replace('T', ' ').substring(0, 19);
}

/**
 * 获取当前时间戳(ms) - 统一使用UTC时间存储
 */
export function now() {
  return Date.now();
}
