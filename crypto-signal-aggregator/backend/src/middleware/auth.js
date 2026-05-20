/**
 * API Token 认证中间件
 * 所有API请求需要携带 Authorization: Bearer <token>
 * Token 从 .env 的 AUTH_TOKEN 读取
 */
export function authMiddleware(req, res, next) {
  // 健康检查不需要认证
  if (req.path === '/health') {
    return next();
  }

  const authToken = process.env.AUTH_TOKEN;

  // 如果未配置 AUTH_TOKEN，跳过认证（开发模式）
  if (!authToken) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未授权：缺少 Authorization header' });
  }

  const token = authHeader.substring(7);
  if (token !== authToken) {
    return res.status(403).json({ error: '未授权：Token 无效' });
  }

  next();
}
