import React, { useState, useEffect } from 'react';
import { getPositions, closePosition } from '../lib/api.js';
import dayjs from 'dayjs';

export default function Positions() {
  const [openPos, setOpenPos] = useState([]);
  const [closedPos, setClosedPos] = useState([]);
  const [tab, setTab] = useState('open');

  useEffect(() => { loadPositions(); }, []);

  async function loadPositions() {
    try {
      const [openRes, closedRes] = await Promise.all([
        getPositions('open'),
        getPositions('closed')
      ]);
      setOpenPos(openRes.data.positions || []);
      setClosedPos(closedRes.data.positions || []);
    } catch (err) {
      console.error(err);
    }
  }


  async function handleClose(id) {
    if (!confirm('确认平仓?')) return;
    try {
      await closePosition(id, 'manual');
      loadPositions();
    } catch (err) {
      alert('平仓失败: ' + err.message);
    }
  }

  const positions = tab === 'open' ? openPos : closedPos;

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <h2 className="text-xl font-bold">📈 模拟仓位</h2>
        <div className="flex gap-2">
          <button onClick={() => setTab('open')}
            className={`px-3 py-1 rounded text-sm ${tab === 'open' ? 'bg-primary text-white' : 'bg-gray-700 text-gray-400'}`}>
            持仓中 ({openPos.length})
          </button>
          <button onClick={() => setTab('closed')}
            className={`px-3 py-1 rounded text-sm ${tab === 'closed' ? 'bg-primary text-white' : 'bg-gray-700 text-gray-400'}`}>
            已平仓 ({closedPos.length})
          </button>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-gray-400 border-b border-gray-700">
              <th className="text-left py-2">币种</th>
              <th className="text-center">方向</th>
              <th className="text-right">入场价</th>
              <th className="text-right">现价</th>
              <th className="text-right">金额</th>
              <th className="text-center">杠杆</th>
              <th className="text-right">盈亏</th>
              <th className="text-right">盈亏%</th>
              <th className="text-right">时间</th>
              {tab === 'open' && <th className="text-center">操作</th>}
            </tr>
          </thead>
          <tbody>
            {positions.map(pos => (
              <tr key={pos.id} className="border-b border-gray-700/50">
                <td className="py-2 font-bold">{pos.coin}</td>
                <td className="text-center">
                  <span className={pos.side === 'long' ? 'text-green-400' : 'text-red-400'}>
                    {pos.side === 'long' ? '多' : '空'}
                  </span>
                </td>
                <td className="text-right font-mono">${formatPrice(pos.entry_price)}</td>
                <td className="text-right font-mono">${formatPrice(pos.current_price)}</td>
                <td className="text-right">{pos.amount} U</td>
                <td className="text-center">{pos.leverage}x</td>
                <td className={`text-right font-mono ${pos.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  {pos.pnl >= 0 ? '+' : ''}{pos.pnl?.toFixed(2)} U
                </td>
                <td className={`text-right font-mono ${pos.pnl_pct >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  {pos.pnl_pct >= 0 ? '+' : ''}{pos.pnl_pct?.toFixed(1)}%
                </td>
                <td className="text-right text-xs text-gray-400">
                  {dayjs(pos.opened_at).format('MM-DD HH:mm')}
                </td>
                {tab === 'open' && (
                  <td className="text-center">
                    <button onClick={() => handleClose(pos.id)}
                      className="text-xs bg-red-600 hover:bg-red-700 px-2 py-1 rounded">
                      平仓
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {positions.length === 0 && (
              <tr><td colSpan="10" className="text-center py-8 text-gray-500">暂无仓位</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function formatPrice(price) {
  if (!price) return '0';
  if (price < 0.001) return price.toFixed(8);
  if (price < 1) return price.toFixed(6);
  return price.toFixed(4);
}
