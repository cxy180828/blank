import React from 'react';
import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import Dashboard from './pages/Dashboard.jsx';
import CoinDetail from './pages/CoinDetail.jsx';
import Settings from './pages/Settings.jsx';
import Positions from './pages/Positions.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen flex flex-col">
        {/* 顶部导航 */}
        <nav className="bg-gray-800 border-b border-gray-700 px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-2xl">📡</span>
            <h1 className="text-lg font-bold text-white">Crypto Signal Aggregator</h1>
          </div>
          <div className="flex gap-4">
            <NavLink to="/" className={({ isActive }) =>
              `px-3 py-1 rounded-lg transition-colors ${isActive ? 'bg-primary text-white' : 'text-gray-300 hover:text-white'}`
            }>信号面板</NavLink>
            <NavLink to="/positions" className={({ isActive }) =>
              `px-3 py-1 rounded-lg transition-colors ${isActive ? 'bg-primary text-white' : 'text-gray-300 hover:text-white'}`
            }>模拟仓</NavLink>
            <NavLink to="/settings" className={({ isActive }) =>
              `px-3 py-1 rounded-lg transition-colors ${isActive ? 'bg-primary text-white' : 'text-gray-300 hover:text-white'}`
            }>设置</NavLink>
          </div>
        </nav>

        {/* 主内容 */}
        <main className="flex-1 p-6">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/coin/:coin" element={<CoinDetail />} />
            <Route path="/positions" element={<Positions />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
