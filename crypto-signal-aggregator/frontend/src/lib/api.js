import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 30000
});

// 请求拦截器：自动附加 Auth Token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token') || import.meta.env.VITE_AUTH_TOKEN || '';
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * 从错误对象中提取中文友好的错误消息
 */
export function getErrorMessage(error) {
  // 优先使用后端返回的中文错误
  if (error.response?.data?.error) {
    return error.response.data.error;
  }
  // 网络层错误
  if (error.code === 'ECONNABORTED') {
    return '请求超时，请检查网络后重试';
  }
  if (!error.response && (error.message === 'Network Error' || error.code === 'ERR_NETWORK')) {
    return '无法连接服务器，请确认后端服务已启动';
  }
  // HTTP 状态码对应中文
  const statusMessages = {
    400: '请求参数错误',
    401: '未授权，请在设置中配置 Auth Token',
    403: 'Token 无效，请检查配置',
    404: '请求的资源不存在',
    500: '服务器内部错误，请查看后台日志',
    502: '网关错误，后端服务可能未启动',
    503: '服务暂不可用，请稍后重试'
  };
  if (error.response?.status && statusMessages[error.response.status]) {
    return statusMessages[error.response.status];
  }
  // 兜底
  return error.message || '未知错误';
}

// 响应拦截器：统一错误处理
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // 统一给error对象附加中文消息
    error.zhMessage = getErrorMessage(error);
    return Promise.reject(error);
  }
);

// === 信号 ===
export const getSignals = (params) => api.get('/signals', { params });
export const getCoinSignals = (coin) => api.get(`/signals/coin/${coin}`);
export const addManualSignal = (data) => api.post('/signals', data);

// === 币种 ===
export const getCoins = (params) => api.get('/coins', { params });
export const getCoinDetail = (coin) => api.get(`/coins/${coin}`);
export const analyzeCoin = (coin) => api.post(`/coins/${coin}/analyze`);

// === 数据源 ===
export const getSources = () => api.get('/sources');
export const addSource = (data) => api.post('/sources', data);
export const updateSource = (id, data) => api.put(`/sources/${id}`, data);
export const deleteSource = (id) => api.delete(`/sources/${id}`);

// === 交易 ===
export const getTradeSettings = (coin) => api.get('/trade/settings', { params: { coin } });
export const saveTradeSettings = (data) => api.post('/trade/settings', data);
export const getPositions = (status) => api.get('/trade/positions', { params: { status } });
export const openPosition = (data) => api.post('/trade/positions/open', data);
export const closePosition = (id, reason) => api.post(`/trade/positions/${id}/close`, { reason });

// === AI（超时设长，AI分析可能需要60s）===
export const aiAnalyze = (coin) => api.post(`/ai/analyze/${coin}`, {}, { timeout: 90000 });
export const aiAnalyzeTop = (limit) => api.post('/ai/analyze-top', { limit }, { timeout: 120000 });
export const aiTest = () => api.post('/ai/test', {}, { timeout: 30000 });

// === 设置 ===
export const getSettings = () => api.get('/settings');
export const saveSetting = (key, value) => api.put(`/settings/${key}`, { value });
export const saveSettingsBatch = (settings) => api.post('/settings/batch', { settings });

export default api;
