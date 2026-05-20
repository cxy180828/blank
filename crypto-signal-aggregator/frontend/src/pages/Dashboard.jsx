import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { socket } from '../lib/socket.js';
import { getCoins, getSignals } from '../lib/api.js';
import dayjs from 'dayjs';

export default function Dashboard() {
  const [coins, setCoins] = useState([]);
  const [signals, setSignals] = useState([]);
  const [loading, setLoading] = useState(true);
  const signalListRef = useRef(null);

  // 初始加载
  useEffect(() => {
    loadData();
  }, []);

  // WebSocket 实时更新
  useEffect(() => {
    socket.on('snapshot', (data) => {
      setCoins(data.coins || []);
      setSignals(data.recentSignals || []);
      setLoading(false);
    });

    socket.on('new_signal', (signal) => {
      setSignals(prev => [signal, ...prev].slice(0, 100));
      // 更新对应币种的提及次数
      setCoins(prev => {
        const idx = prev.findIndex(c => c.coin === signal.coin);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], total_mentions: (updated[idx].total_mentions || 0) + 1, last_seen_at: signal.created_at };
          return updated;
        }
        return [{ coin: signal.coin, total_mentions: 1, source_count: 1, last_seen_at: signal.created_at }, ...prev];
      });
    });

    socket.on('price_update', (prices) => {
      setCoins(prev => prev.map(c => {
        if (prices[c.coin]) {
          const newPrice = prices[c.coin];
          const pct = c.first_price > 0 ? ((newPrice - c.first_price) / c.first_price * 100) : 0;
          return { ...c, current_price: newPrice, price_change_pct: pct };
        }
        return c;
      }));
    });

    socket.on('analysis_update', (data) => {
      setCoins(prev => prev.map(c =>
        c.coin === data.coin ? { ...c, ai_score: data.score, ai_suggestion: data.suggestion } : c
      ));
    });

    return () => {
      socket.off('snapshot');
      socket.off('new_signal');
      socket.off('price_update');
      socket.off('analysis_update');
    };
  }, []);

  async function loadData() {
    try {
      const [coinsRes, signalsRes] = await Promise.all([
        getCoins({ sort: 'last_seen_at', limit: 50 }),
        getSignals({ limit: 30 })
      ]);
      setCoins(coinsRes.data.coins || []);
      setSignals(signalsRes.data.signals || []);
    } catch (err) {
      console.error('加载数据失败:', err);
    } finally {
      setLoading(false);
    }
  }

  function getScoreColor(score) {
    if (score >= 80) return 'text-green-400';
    if (score >= 60) return 'text-yellow-400';
    if (score >= 30) return 'text-orange-400';
    return 'text-gray-400';
  }

  function getPriceColor(pct) {
    if (pct > 0) return 'text-green-400';
    if (pct < 0) return 'text-red-400';
    return 'text-gray-400';
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-400 text-lg">加载中...</div>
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
                  <tr key={coin.coin} className="border-b border-gray-700/50 hover:bg-gray-700/30 transition-colors">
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
                    <td className={`text-right font-mono ${getPriceColor(coin.price_change_pct)}`}>
                      {coin.price_change_pct ? `${coin.price_change_pct > 0 ? '+' : ''}${coin.price_change_pct.toFixed(1)}%` : '-'}
                    </td>
                    <td className="text-center">
                      {coin.ai_score != null ? (
                        <span className={`font-bold ${getScoreColor(coin.ai_score)}`}>
                          {coin.ai_score}
                        </span>
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                    <td className="text-right text-gray-400 text-xs px-2">
                      {coin.last_seen_at ? dayjs(coin.last_seen_at).format('HH:mm:ss') : '-'}
                    </td>
                  </tr>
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
              <div key={`${signal.coin}-${signal.created_at}-${idx}`}
                className="p-3 bg-gray-700/50 rounded-lg border-l-4 border-primary/50 hover:border-primary transition-colors">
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
                  <span>{dayjs(signal.created_at).format('HH:mm:ss')}</span>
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

function formatPrice(price) {
  if (!price) return '0';
  if (price < 0.001) return price.toFixed(8);
  if (price < 1) return price.toFixed(6);
  if (price < 100) return price.toFixed(4);
  return price.toFixed(2);
}
