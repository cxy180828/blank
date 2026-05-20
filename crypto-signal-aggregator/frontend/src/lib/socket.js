import { io } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_WS_URL || '';

export const socket = io(SOCKET_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: 10
});

socket.on('connect', () => {
  console.log('[WS] 已连接:', socket.id);
});

socket.on('disconnect', () => {
  console.log('[WS] 已断开');
});

socket.on('connect_error', (err) => {
  console.warn('[WS] 连接错误:', err.message);
});
