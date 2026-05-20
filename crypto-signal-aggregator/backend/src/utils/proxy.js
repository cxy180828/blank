import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';

/**
 * 获取代理Agent（根据环境变量配置）
 */
export function getProxyAgent() {
  const socks5 = process.env.SOCKS5_PROXY;
  const httpProxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;

  if (socks5) {
    return new SocksProxyAgent(socks5);
  }
  if (httpProxy) {
    return new HttpsProxyAgent(httpProxy);
  }
  return undefined;
}

/**
 * 获取axios代理配置
 */
export function getAxiosProxyConfig() {
  const agent = getProxyAgent();
  if (agent) {
    return {
      httpAgent: agent,
      httpsAgent: agent
    };
  }
  return {};
}

/**
 * 获取Puppeteer代理参数
 */
export function getPuppeteerProxyArgs() {
  const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
  if (proxy) {
    return [`--proxy-server=${proxy}`];
  }
  return [];
}
