/**
 * Cloudflare Worker - 代理转发
 * 用于绕过 gmgn 等网站的IP封禁
 * 
 * 部署：
 * 1. 登录 Cloudflare Dashboard
 * 2. Workers & Pages -> Create Worker
 * 3. 粘贴此代码并部署
 * 4. 将 Worker URL 填入 .env 的 CF_WORKER_URL
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const targetUrl = url.searchParams.get('url');

    // CORS 预检
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': '*'
        }
      });
    }

    if (!targetUrl) {
      return new Response(JSON.stringify({ error: '缺少 url 参数' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // 强制Token验证（AUTH_TOKEN 必须在 Worker 环境变量中配置）
    if (!env.AUTH_TOKEN) {
      return new Response(JSON.stringify({ error: 'Worker 未配置 AUTH_TOKEN，拒绝服务' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const authToken = url.searchParams.get('token');
    if (authToken !== env.AUTH_TOKEN) {
      return new Response(JSON.stringify({ error: '未授权' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    try {
      // 转发请求
      const proxyResponse = await fetch(targetUrl, {
        method: request.method,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
          'Accept-Encoding': 'gzip, deflate, br'
        },
        redirect: 'follow'
      });

      // 返回响应
      const body = await proxyResponse.text();
      return new Response(body, {
        status: proxyResponse.status,
        headers: {
          'Content-Type': proxyResponse.headers.get('Content-Type') || 'text/html',
          'Access-Control-Allow-Origin': '*',
          'X-Proxied-Url': targetUrl
        }
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }
  }
};
