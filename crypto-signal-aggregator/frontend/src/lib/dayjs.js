/**
 * dayjs 统一配置 - 所有时间显示为 UTC+8（北京时间）
 */
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

// 设置默认时区为 UTC+8
dayjs.tz.setDefault('Asia/Shanghai');

/**
 * 格式化时间戳为 UTC+8 时间字符串
 * @param {number} timestamp - 毫秒时间戳
 * @param {string} format - 格式，默认 'HH:mm:ss'
 */
export function formatTime(timestamp, format = 'HH:mm:ss') {
  if (!timestamp) return '-';
  return dayjs(timestamp).tz('Asia/Shanghai').format(format);
}

/**
 * 格式化为日期+时间
 */
export function formatDateTime(timestamp, format = 'MM-DD HH:mm:ss') {
  if (!timestamp) return '-';
  return dayjs(timestamp).tz('Asia/Shanghai').format(format);
}

/**
 * 格式化为短日期+时间
 */
export function formatDateShort(timestamp, format = 'MM-DD HH:mm') {
  if (!timestamp) return '-';
  return dayjs(timestamp).tz('Asia/Shanghai').format(format);
}

export default dayjs;
