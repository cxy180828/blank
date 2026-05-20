import { logger } from '../utils/logger.js';

/**
 * 全局错误处理中间件
 * 所有未捕获的错误都会经过这里，统一返回中文错误提示
 */
export function errorHandler(err, req, res, next) {
  logger.error(`[${req.method} ${req.path}] ${err.message}`, { stack: err.stack?.split('\n')[1]?.trim() });

  // 已经发送了响应头
  if (res.headersSent) {
    return next(err);
  }

  const status = err.statusCode || err.status || 500;

  // 根据错误类型返回中文提示
  const errorMessages = {
    400: '请求参数错误',
    401: '未授权，请检查认证Token',
    403: '权限不足，Token无效',
    404: '请求的资源不存在',
    408: '请求超时，请稍后重试',
    429: '请求过于频繁，请稍后重试',
    500: '服务器内部错误',
    502: '网关错误，后端服务不可用',
    503: '服务暂时不可用，请稍后重试'
  };

  const message = err.zhMessage || errorMessages[status] || '服务器错误，请稍后重试';

  res.status(status).json({
    error: message,
    detail: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
}

/**
 * 404 路由不存在处理
 */
export function notFoundHandler(req, res) {
  res.status(404).json({ error: `接口不存在: ${req.method} ${req.path}` });
}
