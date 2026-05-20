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

// 响应拦截器：统一错误处理
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token无效，提示用户
      const currentToken = localStorage.getItem('auth_token');
      if (currentToken) {
        // token存在但无效
        console.error('[API] 认证失败，请检查Token');
      }
      // 不自动清除token，让用户在设置页面处理
    }
    if (error.code === 'ECONNABORTED') {
      error.message = '请求超时，请稍后重试';
    }
    if (!error.response && error.message === 'Network Error') {
      error.message = '网络连接失败，请检查后端服务';
    }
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
