import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { socket } from '../lib/socket.js';
import { getCoins, getSignals, getErrorMessage } from '../lib/api.js';
import { formatTime, formatDateTime } from '../lib/dayjs.js';

export default function Dashboard() {
  const [coins, setCoins] = useState([]);
  const [signals, setSignals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const signalListRef = useRef(null);
  const priceBufferRef = useRef({}); // 缓冲价格更新，避免频繁re-render

  // 初始加载
  useEffect(() => {
    loadData();
  }, []);

  // WebSocket 实时更新
  useEffect(() => {
    const handleSnapshot = (data) => {
      setCoins(data.coins || []);
      setSignals(data.recentSignals || []);
      setLoading(false);
    };

    const handleNewSignal = (signal) => {
      setSignals(prev => [signal, ...prev].slice(0, 100));
      setCoins(prev => {
        const idx = prev.findIndex(c => c.coin === signal.coin);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], total_mentions: (updated[idx].total_mentions || 0) + 1, last_seen_at: signal.created_at };
          return updated;
        }
        return [{ coin: signal.coin, total_mentions: 1, source_count: 1, last_seen_at: signal.created_at }, ...prev];
      });
    };

    // 价格更新使用缓冲 + requestAnimationFrame 避免频繁渲染
    const handlePriceUpdate = (prices) => {
      Object.assign(priceBufferRef.current, prices);
      // 使用 RAF 合并连续的价格更新
      if (!priceBufferRef.current._rafId) {
        priceBufferRef.current._rafId = requestAnimationFrame(() => {
          const buffered = { ...priceBufferRef.current };
          delete buffered._rafId;
          priceBufferRef.current = {};

          setCoins(prev => {
            let changed = false;
            const updated = prev.map(c => {
              if (buffered[c.coin] && buffered[c.coin] !== c.current_price) {
                changed = true;
                const newPrice = buffered[c.coin];
                const pct = c.first_price > 0 ? ((newPrice - c.first_price) / c.first_price * 100) : 0;
                return { ...c, current_price: newPrice, price_change_pct: pct };
              }
              return c;
            });
            return changed ? updated : prev; // 没变化就不更新引用
          });
        });
      }
    };

    const handleAnalysisUpdate = (data) => {
      setCoins(prev => prev.map(c =>
        c.coin === data.coin ? { ...c, ai_score: data.score, ai_suggestion: data.suggestion } : c
      ));
    };

    socket.on('snapshot', handleSnapshot);
    socket.on('new_signal', handleNewSignal);
    socket.on('price_update', handlePriceUpdate);
    socket.on('analysis_update', handleAnalysisUpdate);

    return () => {
      socket.off('snapshot', handleSnapshot);
      socket.off('new_signal', handleNewSignal);
      socket.off('price_update', handlePriceUpdate);
      socket.off('analysis_update', handleAnalysisUpdate);
      // 清理 RAF
      if (priceBufferRef.current._rafId) {
        cancelAnimationFrame(priceBufferRef.current._rafId);
      }
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [coinsRes, signalsRes] = await Promise.all([
        getCoins({ sort: 'last_seen_at', limit: 50 }),
        getSignals({ limit: 30 })
      ]);
      setCoins(coinsRes.data.coins || []);
      setSignals(signalsRes.data.signals || []);
      setError(null);
    } catch (err) {
      console.error('加载数据失败:', err);
      setError(err.zhMessage || getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
          <span className="text-gray-400">加载数据中...</span>
        </div>
      </div>
    );
  }

  if (error && coins.length === 0) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="card text-center p-6 max-w-md">
          <p className="text-yellow-400 mb-2">⚠️ {error}</p>
          <p className="text-gray-500 text-sm mb-4">页面可以正常浏览，等待后端服务或数据就绪</p>
          <button onClick={loadData} className="btn-primary text-sm">重新加载</button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* 左侧：币种排行榜 */}
      <div className="lg:col-span-2">
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">🔥 信号排行榜</h2>
            <span className="text-sm text-gray-400">{coins.length} 个币种追踪中</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-gray-400 border-b border-gray-700">
                  <th className="text-left py-2 px-2">币种</th>
                  <th className="text-center py-2">提及</th>
                  <th className="text-center py-2">来源</th>
                  <th className="text-right py-2">当前价</th>
                  <th className="text-right py-2">涨跌</th>
                  <th className="text-center py-2">AI评分</th>
                  <th className="text-right py-2 px-2">最后提及</th>
                </tr>
              </thead>
              <tbody>
                {coins.map((coin) => (
                  <CoinRow key={coin.coin} coin={coin} />
                ))}
                {coins.length === 0 && (
                  <tr>
                    <td colSpan="7" className="text-center py-8 text-gray-500">
                      暂无信号数据，等待采集器启动...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 右侧：实时信号流 */}
      <div className="lg:col-span-1">
        <div className="card h-[calc(100vh-200px)] flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">⚡ 实时信号</h2>
            <div className="flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
              <span className="text-xs text-gray-400">Live</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2" ref={signalListRef}>
            {signals.map((signal, idx) => (
              <SignalCard key={`${signal.coin}-${signal.created_at}-${idx}`} signal={signal} />
            ))}
            {signals.length === 0 && (
              <div className="text-center py-8 text-gray-500">
                等待信号中...
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// 抽离为独立组件，避免整个列表re-render
const CoinRow = React.memo(function CoinRow({ coin }) {
  return (
    <tr className="border-b border-gray-700/50 hover:bg-gray-700/30 transition-colors">
      <td className="py-2 px-2">
        <Link to={`/coin/${coin.coin}`} className="font-bold text-white hover:text-primary transition-colors">
          {coin.coin}
        </Link>
      </td>
      <td className="text-center">
        <span className="bg-primary/20 text-primary px-2 py-0.5 rounded-full text-xs font-bold">
          {coin.total_mentions}
        </span>
      </td>
      <td className="text-center text-gray-300">{coin.source_count}</td>
      <td className="text-right font-mono text-gray-200">
        {coin.current_price ? `$${formatPrice(coin.current_price)}` : '-'}
      </td>
      <td className={`text-right font-mono ${coin.price_change_pct > 0 ? 'text-green-400' : coin.price_change_pct < 0 ? 'text-red-400' : 'text-gray-400'}`}>
        {coin.price_change_pct ? `${coin.price_change_pct > 0 ? '+' : ''}${coin.price_change_pct.toFixed(1)}%` : '-'}
      </td>
      <td className="text-center">
        {coin.ai_score != null ? (
          <span className={`font-bold ${coin.ai_score >= 80 ? 'text-green-400' : coin.ai_score >= 60 ? 'text-yellow-400' : coin.ai_score >= 30 ? 'text-orange-400' : 'text-gray-400'}`}>
            {coin.ai_score}
          </span>
        ) : (
          <span className="text-gray-500">-</span>
        )}
      </td>
      <td className="text-right text-gray-400 text-xs px-2">
        {coin.last_seen_at ? formatTime(coin.last_seen_at) : '-'}
      </td>
    </tr>
  );
});

const SignalCard = React.memo(function SignalCard({ signal }) {
  return (
    <div className="p-3 bg-gray-700/50 rounded-lg border-l-4 border-primary/50 hover:border-primary transition-colors">
      <div className="flex items-center justify-between mb-1">
        <Link to={`/coin/${signal.coin}`} className="font-bold text-white hover:text-primary">
          {signal.coin}
        </Link>
        <span className={signal.direction === 'up' ? 'badge-up' : signal.direction === 'down' ? 'badge-down' : 'badge-neutral'}>
          {signal.direction === 'up' ? '📈 涨' : signal.direction === 'down' ? '📉 跌' : '⚡ 异动'}
        </span>
      </div>
      <div className="text-xs text-gray-400 flex items-center gap-2">
        <span>{signal.source_type === 'telegram' ? '💬' : '🌐'} {signal.source_name}</span>
        <span>·</span>
        <span>{formatTime(signal.created_at)}</span>
      </div>
      {signal.message && (
        <p className="text-xs text-gray-300 mt-1 line-clamp-2">{signal.message}</p>
      )}
      {signal.push_price && (
        <span className="text-xs text-gray-400 mt-1 inline-block">
          推送价: ${formatPrice(signal.push_price)}
        </span>
      )}
    </div>
  );
});

function formatPrice(price) {
  if (!price) return '0';
  if (price < 0.001) return price.toFixed(8);
  if (price < 1) return price.toFixed(6);
  if (price < 100) return price.toFixed(4);
  return price.toFixed(2);
}
