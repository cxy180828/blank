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

// === AI ===
export const aiAnalyze = (coin) => api.post(`/ai/analyze/${coin}`);
export const aiAnalyzeTop = (limit) => api.post('/ai/analyze-top', { limit });
export const aiTest = () => api.post('/ai/test');

// === 设置 ===
export const getSettings = () => api.get('/settings');
export const saveSetting = (key, value) => api.put(`/settings/${key}`, { value });
export const saveSettingsBatch = (settings) => api.post('/settings/batch', { settings });

export default api;
