import React, { useState, useEffect } from 'react';
import { getSources, addSource, deleteSource, aiTest, saveSettingsBatch, getSettings, getErrorMessage } from '../lib/api.js';

export default function Settings() {
  const [tab, setTab] = useState('sources');
  const [sources, setSources] = useState([]);
  const [settings, setSettings] = useState({});
  const [settingsVersion, setSettingsVersion] = useState(0); // 用于强制刷新表单
  const [aiStatus, setAiStatus] = useState(null);
  const [newSource, setNewSource] = useState({ name: '', type: 'telegram', config: {} });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([loadSources(), loadSettings()]).finally(() => setLoading(false));
  }, []);

  async function loadSources() {
    try { const res = await getSources(); setSources(res.data.sources || []); } catch {}
  }
  async function loadSettings() {
    try {
      const res = await getSettings();
      setSettings(res.data.settings || {});
      setSettingsVersion(v => v + 1); // 触发表单重新渲染
    } catch {}
  }


  async function handleAddSource() {
    if (!newSource.name) return alert('请输入名称');
    try {
      await addSource(newSource);
      setNewSource({ name: '', type: 'telegram', config: {} });
      loadSources();
    } catch (err) { alert('添加失败: ' + (err.zhMessage || '请检查输入')); }
  }

  async function handleDeleteSource(id) {
    if (!confirm('确认删除?')) return;
    try { await deleteSource(id); loadSources(); } catch {}
  }

  async function handleTestAI() {
    setAiStatus('testing');
    try {
      const res = await aiTest();
      setAiStatus(res.data.success ? 'success' : 'fail');
    } catch (err) {
      setAiStatus('fail');
    }
  }

  async function handleSaveSettings(newSettings) {
    try {
      await saveSettingsBatch(newSettings);
      alert('设置已保存');
    } catch (err) { alert('保存失败: ' + (err.zhMessage || '请稍后重试')); }
  }

  const tabs = [
    { id: 'sources', label: '📡 数据源' },
    { id: 'ai', label: '🤖 AI配置' },
    { id: 'trade', label: '💰 交易参数' },
    { id: 'proxy', label: '🔒 代理' }
  ];

  return (
    <div className="max-w-4xl mx-auto">
      <h2 className="text-xl font-bold mb-6">⚙️ 设置</h2>

      {loading && (
        <div className="flex items-center justify-center h-32">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
        </div>
      )}

      {!loading && <>
      {/* Tab导航 */}
      <div className="flex gap-2 mb-6 border-b border-gray-700 pb-2">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-t text-sm ${tab === t.id ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* 数据源管理 */}
      {tab === 'sources' && (
        <div className="space-y-4">
          <div className="card">
            <h3 className="font-bold mb-3">添加数据源</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select value={newSource.type}
                onChange={e => setNewSource(s => ({ ...s, type: e.target.value }))}
                className="input-field">
                <option value="telegram">Telegram群</option>
                <option value="website">网站</option>
              </select>
              <input placeholder="名称" value={newSource.name}
                onChange={e => setNewSource(s => ({ ...s, name: e.target.value }))}
                className="input-field" />
              <input placeholder={newSource.type === 'telegram' ? '群ID/用户名' : '网站URL'}
                onChange={e => setNewSource(s => ({
                  ...s, config: { ...s.config, [s.type === 'telegram' ? 'chatId' : 'url']: e.target.value }
                }))} className="input-field" />
              <button onClick={handleAddSource} className="btn-primary text-sm">添加</button>
            </div>
            {newSource.type === 'website' && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <input placeholder="CSS选择器 (可选)"
                  onChange={e => setNewSource(s => ({ ...s, config: { ...s.config, selector: e.target.value } }))}
                  className="input-field text-sm" />
                <input placeholder="等待选择器 (可选)"
                  onChange={e => setNewSource(s => ({ ...s, config: { ...s.config, waitSelector: e.target.value } }))}
                  className="input-field text-sm" />
              </div>
            )}
          </div>

          <div className="card">
            <h3 className="font-bold mb-3">已配置数据源 ({sources.length})</h3>
            <div className="space-y-2">
              {sources.map(s => (
                <div key={s.id} className="flex items-center justify-between p-3 bg-gray-700/50 rounded">
                  <div className="flex items-center gap-3">
                    <span>{s.type === 'telegram' ? '💬' : '🌐'}</span>
                    <div>
                      <span className="font-medium">{s.name}</span>
                      <span className="text-xs text-gray-400 ml-2">{s.type}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${s.enabled ? 'bg-green-500' : 'bg-gray-500'}`}></span>
                    <button onClick={() => handleDeleteSource(s.id)}
                      className="text-xs text-red-400 hover:text-red-300">删除</button>
                  </div>
                </div>
              ))}
              {sources.length === 0 && <p className="text-gray-500 text-sm">暂无数据源</p>}
            </div>
          </div>
        </div>
      )}


      {/* AI配置 */}
      {tab === 'ai' && (
        <div className="card space-y-4" key={`ai-${settingsVersion}`}>
          <h3 className="font-bold">AI模型配置</h3>
          <p className="text-sm text-gray-400">选择AI模型，填入API Key。支持DeepSeek、OpenAI、Claude、自定义中转站。</p>

          <div className="space-y-3">
            <div>
              <label className="text-sm text-gray-400 block mb-1">当前模型</label>
              <select className="input-field w-full" defaultValue={settings.ai_provider || 'deepseek'}
                onChange={e => setSettings(s => ({ ...s, ai_provider: e.target.value }))}>
                <option value="deepseek">DeepSeek</option>
                <option value="openai">OpenAI</option>
                <option value="claude">Claude</option>
                <option value="custom">自定义中转站</option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-sm text-gray-400 block mb-1">API Key</label>
                <input type="password" placeholder="sk-..." className="input-field w-full"
                  defaultValue={settings.ai_api_key || ''}
                  onChange={e => setSettings(s => ({ ...s, ai_api_key: e.target.value }))} />
              </div>
              <div>
                <label className="text-sm text-gray-400 block mb-1">Base URL</label>
                <input placeholder="https://api.deepseek.com" className="input-field w-full"
                  defaultValue={settings.ai_base_url || ''}
                  onChange={e => setSettings(s => ({ ...s, ai_base_url: e.target.value }))} />
              </div>
              <div>
                <label className="text-sm text-gray-400 block mb-1">Model</label>
                <input placeholder="deepseek-chat" className="input-field w-full"
                  defaultValue={settings.ai_model || ''}
                  onChange={e => setSettings(s => ({ ...s, ai_model: e.target.value }))} />
              </div>
            </div>

            <div className="flex gap-3">
              <button onClick={() => handleSaveSettings(settings)} className="btn-primary text-sm">
                保存配置
              </button>
              <button onClick={handleTestAI} className="bg-gray-700 hover:bg-gray-600 px-4 py-2 rounded-lg text-sm">
                {aiStatus === 'testing' ? '测试中...' : '测试连接'}
              </button>
              {aiStatus === 'success' && <span className="text-green-400 text-sm self-center">✓ 连接成功</span>}
              {aiStatus === 'fail' && <span className="text-red-400 text-sm self-center">✗ 连接失败</span>}
            </div>
          </div>
        </div>
      )}

      {/* 交易参数 */}
      {tab === 'trade' && (
        <div className="card space-y-4" key={`trade-${settingsVersion}`}>
          <h3 className="font-bold">默认交易参数</h3>
          <p className="text-sm text-gray-400">设置默认下单参数，在币种详情页可以单独覆盖。</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-sm text-gray-400 block mb-1">默认金额 (USDT)</label>
              <input type="number" className="input-field w-full" defaultValue={settings.default_amount || 100}
                onChange={e => setSettings(s => ({ ...s, default_amount: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm text-gray-400 block mb-1">默认杠杆</label>
              <input type="number" className="input-field w-full" defaultValue={settings.default_leverage || 1}
                onChange={e => setSettings(s => ({ ...s, default_leverage: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm text-gray-400 block mb-1">止盈 (%)</label>
              <input type="number" className="input-field w-full" defaultValue={settings.default_tp || 10}
                onChange={e => setSettings(s => ({ ...s, default_tp: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm text-gray-400 block mb-1">止损 (%)</label>
              <input type="number" className="input-field w-full" defaultValue={settings.default_sl || 5}
                onChange={e => setSettings(s => ({ ...s, default_sl: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm text-gray-400 block mb-1">默认交易所</label>
              <select className="input-field w-full" defaultValue={settings.default_exchange || 'binance'}
                onChange={e => setSettings(s => ({ ...s, default_exchange: e.target.value }))}>
                <option value="binance">Binance</option>
                <option value="okx">OKX</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="w-4 h-4"
                  defaultChecked={settings.auto_simulate === 'true'}
                  onChange={e => setSettings(s => ({ ...s, auto_simulate: String(e.target.checked) }))} />
                <span className="text-sm">自动开模拟仓（当AI评分&ge;80时）</span>
              </label>
            </div>
          </div>

          <button onClick={() => handleSaveSettings(settings)} className="btn-primary text-sm">保存</button>
        </div>
      )}

      {/* 代理设置 */}
      {tab === 'proxy' && (
        <div className="card space-y-4" key={`proxy-${settingsVersion}`}>
          <h3 className="font-bold">代理配置</h3>
          <p className="text-sm text-gray-400">配置HTTP/SOCKS5代理或Cloudflare Worker转发，解决IP封禁问题。</p>

          <div className="space-y-3">
            <div>
              <label className="text-sm text-gray-400 block mb-1">HTTP/HTTPS 代理</label>
              <input placeholder="http://user:pass@host:port" className="input-field w-full"
                defaultValue={settings.http_proxy || ''}
                onChange={e => setSettings(s => ({ ...s, http_proxy: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm text-gray-400 block mb-1">SOCKS5 代理</label>
              <input placeholder="socks5://user:pass@host:port" className="input-field w-full"
                defaultValue={settings.socks5_proxy || ''}
                onChange={e => setSettings(s => ({ ...s, socks5_proxy: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm text-gray-400 block mb-1">Cloudflare Worker URL</label>
              <input placeholder="https://your-worker.workers.dev" className="input-field w-full"
                defaultValue={settings.cf_worker_url || ''}
                onChange={e => setSettings(s => ({ ...s, cf_worker_url: e.target.value }))} />
              <p className="text-xs text-gray-500 mt-1">用于绕过gmgn等网站的IP封禁</p>
            </div>
          </div>

          <button onClick={() => handleSaveSettings(settings)} className="btn-primary text-sm">保存</button>
        </div>
      )}
      </>}
    </div>
  );
}
