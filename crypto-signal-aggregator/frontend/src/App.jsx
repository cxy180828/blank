import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';

// 路由懒加载 - 代码分割，减少首次加载体积
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const CoinDetail = lazy(() => import('./pages/CoinDetail.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Positions = lazy(() => import('./pages/Positions.jsx'));

// 加载占位
function PageLoader() {
  return (
    <div className="flex items-center justify-center h-64">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
        <span className="text-gray-400 text-sm">加载中...</span>
      </div>
    </div>
  );
}

// 错误边界
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center h-64">
          <div className="card text-center p-8 max-w-md">
            <p className="text-red-400 text-lg mb-2">页面加载出错</p>
            <p className="text-gray-400 text-sm mb-4">{this.state.error?.message || '未知错误'}</p>
            <button onClick={() => { this.setState({ hasError: false }); window.location.reload(); }}
              className="btn-primary text-sm">刷新页面</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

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
            <NavLink to="/" end className={({ isActive }) =>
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
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/coin/:coin" element={<CoinDetail />} />
                <Route path="/positions" element={<Positions />} />
                <Route path="/settings" element={<Settings />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </BrowserRouter>
  );
}
