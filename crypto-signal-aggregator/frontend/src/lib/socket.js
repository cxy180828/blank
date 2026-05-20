import { io } from 'socket.io-client';

// 自动检测WebSocket URL
// 开发模式: vite proxy 处理，用空字符串
// 生产模式: 用当前域名 (nginx代理到后端)
const SOCKET_URL = import.meta.env.VITE_WS_URL ||
  (import.meta.env.PROD ? window.location.origin : '');

export const socket = io(SOCKET_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 30000,    // 最大重连间隔30s
  reconnectionAttempts: Infinity, // 永远重试
  timeout: 10000,
  // 生产环境传递auth token
  auth: {
    token: localStorage.getItem('auth_token') || ''
  }
});

socket.on('connect', () => {
  console.log('[WS] 已连接:', socket.id);
});

socket.on('disconnect', (reason) => {
  console.log('[WS] 已断开:', reason);
  // 如果是服务端断开，自动重连
  if (reason === 'io server disconnect') {
    socket.connect();
  }
});

socket.on('connect_error', (err) => {
  console.warn('[WS] 连接错误:', err.message);
});

// 暴露连接状态
export function isConnected() {
  return socket.connected;
}
