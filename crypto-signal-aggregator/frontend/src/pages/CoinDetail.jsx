import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getCoinDetail, aiAnalyze, openPosition, getErrorMessage } from '../lib/api.js';
import { formatDateShort, formatDateTime } from '../lib/dayjs.js';

export default function CoinDetail() {
  const { coin } = useParams();
  const [data, setData] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);

  // 交易表单
  const [tradeForm, setTradeForm] = useState({
    side: 'long',
    amount: 100,
    leverage: 1,
    take_profit_pct: 10,
    stop_loss_pct: 5
  });

  useEffect(() => {
    // 切换币种时重置状态，避免显示旧数据
    setLoading(true);
    setData(null);
    setAnalysis(null);
    loadCoinData();
  }, [coin]);

  async function loadCoinData() {
    try {
      const res = await getCoinDetail(coin);
      setData(res.data);
      if (res.data.ai_suggestion) {
        try {
          setAnalysis(JSON.parse(res.data.ai_suggestion));
        } catch {
          setAnalysis({ suggestion: res.data.ai_suggestion, score: res.data.ai_score });
        }
      }
    } catch (err) {
      console.error('加载币种数据失败:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyze() {
    setAnalyzing(true);
    try {
      const res = await aiAnalyze(coin);
      setAnalysis(res.data);
    } catch (err) {
      alert('AI分析失败: ' + (err.response?.data?.error || err.zhMessage || '请检查AI配置'));
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleOpenPosition() {
    try {
      await openPosition({
        coin: coin.toUpperCase(),
        exchange: 'binance',
        ...tradeForm
      });
      alert('模拟仓已开');
    } catch (err) {
      alert('开仓失败: ' + (err.response?.data?.error || err.zhMessage || '请检查价格服务'));
    }
  }

  if (loading) return <div className="text-center py-8 text-gray-400">加载中...</div>;
  if (!data) return <div className="text-center py-8 text-gray-400">币种未找到</div>;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* 头部 */}
      <div className="flex items-center gap-4">
        <Link to="/" className="text-gray-400 hover:text-white">&larr; 返回</Link>
        <h1 className="text-2xl font-bold">{coin.toUpperCase()}</h1>
        <span className="text-xl font-mono text-gray-200">
          ${data.current_price ? formatPrice(data.current_price) : '—'}
        </span>
        {data.price_change_pct != null && (
          <span className={`text-lg font-mono ${data.price_change_pct >= 0 ? 'text-green-400' : 'text-red-400'}`}>
            {data.price_change_pct >= 0 ? '+' : ''}{data.price_change_pct.toFixed(2)}%
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 统计卡片 */}
        <div className="card">
          <h3 className="text-sm text-gray-400 mb-3">信号统计</h3>
          <div className="space-y-2">
            <div className="flex justify-between"><span className="text-gray-400">总提及</span><span className="font-bold">{data.total_mentions}</span></div>
            <div className="flex justify-between"><span className="text-gray-400">来源数</span><span className="font-bold">{data.source_count}</span></div>
            <div className="flex justify-between"><span className="text-gray-400">首次发现</span><span>{data.first_seen_at ? formatDateShort(data.first_seen_at) : '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-400">最后提及</span><span>{data.last_seen_at ? formatDateShort(data.last_seen_at) : '-'}</span></div>
            <div className="flex justify-between"><span className="text-gray-400">首次推送价</span><span className="font-mono">${formatPrice(data.first_price)}</span></div>
          </div>
        </div>

        {/* AI分析 */}
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm text-gray-400">AI分析</h3>
            <button onClick={handleAnalyze} disabled={analyzing}
              className="btn-primary text-xs disabled:opacity-50">
              {analyzing ? '分析中...' : '🤖 分析'}
            </button>
          </div>
          {analysis ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-3xl font-bold" style={{ color: analysis.score >= 60 ? '#22c55e' : analysis.score >= 30 ? '#f59e0b' : '#6b7280' }}>
                  {analysis.score}
                </span>
                <span className="text-sm text-gray-400">/100</span>
                <span className={`badge ${analysis.action === 'long' ? 'badge-up' : analysis.action === 'short' ? 'badge-down' : 'badge-neutral'}`}>
                  {analysis.action === 'long' ? '做多' : analysis.action === 'short' ? '做空' : '观望'}
                </span>
              </div>
              <p className="text-sm text-gray-300">{analysis.suggestion || analysis.analysis}</p>
              {analysis.risk_warning && (
                <p className="text-xs text-yellow-400">⚠️ {analysis.risk_warning}</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-500">点击分析按钮获取AI建议</p>
          )}
        </div>

        {/* 模拟开仓 */}
        <div className="card">
          <h3 className="text-sm text-gray-400 mb-3">模拟开仓</h3>
          <div className="space-y-2">
            <div className="flex gap-2">
              <button onClick={() => setTradeForm(f => ({ ...f, side: 'long' }))}
                className={`flex-1 py-1 rounded text-sm ${tradeForm.side === 'long' ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-400'}`}>
                做多
              </button>
              <button onClick={() => setTradeForm(f => ({ ...f, side: 'short' }))}
                className={`flex-1 py-1 rounded text-sm ${tradeForm.side === 'short' ? 'bg-red-600 text-white' : 'bg-gray-700 text-gray-400'}`}>
                做空
              </button>
            </div>
            <input type="number" placeholder="金额 (USDT)" value={tradeForm.amount}
              onChange={e => setTradeForm(f => ({ ...f, amount: Number(e.target.value) }))}
              className="input-field w-full text-sm" />
            <div className="grid grid-cols-3 gap-2">
              <input type="number" placeholder="杠杆" value={tradeForm.leverage}
                onChange={e => setTradeForm(f => ({ ...f, leverage: Number(e.target.value) }))}
                className="input-field text-sm" />
              <input type="number" placeholder="止盈%" value={tradeForm.take_profit_pct}
                onChange={e => setTradeForm(f => ({ ...f, take_profit_pct: Number(e.target.value) }))}
                className="input-field text-sm" />
              <input type="number" placeholder="止损%" value={tradeForm.stop_loss_pct}
                onChange={e => setTradeForm(f => ({ ...f, stop_loss_pct: Number(e.target.value) }))}
                className="input-field text-sm" />
            </div>
            <button onClick={handleOpenPosition} className="btn-primary w-full text-sm">
              开模拟仓
            </button>
          </div>
        </div>
      </div>

      {/* 信号来源 + 最近信号 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 来源列表 */}
        <div className="card">
          <h3 className="font-bold mb-3">📊 信号来源</h3>
          <div className="space-y-2">
            {data.sources?.map((s, i) => (
              <div key={i} className="flex items-center justify-between p-2 bg-gray-700/50 rounded">
                <div className="flex items-center gap-2">
                  <span>{s.source_type === 'telegram' ? '💬' : '🌐'}</span>
                  <span className="text-sm">{s.source_name}</span>
                </div>
                <span className="text-sm text-primary font-bold">{s.count}次</span>
              </div>
            ))}
          </div>
        </div>

        {/* 最近信号 */}
        <div className="card max-h-96 overflow-y-auto">
          <h3 className="font-bold mb-3">📜 最近信号</h3>
          <div className="space-y-2">
            {data.recentSignals?.map((s, i) => (
              <div key={i} className="p-2 bg-gray-700/50 rounded text-sm">
                <div className="flex justify-between text-xs text-gray-400 mb-1">
                  <span>{s.source_name}</span>
                  <span>{formatDateTime(s.created_at)}</span>
                </div>
                {s.message && <p className="text-gray-300 text-xs line-clamp-2">{s.message}</p>}
              </div>
            ))}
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
