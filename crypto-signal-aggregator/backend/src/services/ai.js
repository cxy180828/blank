import axios from 'axios';
import { logger } from '../utils/logger.js';
import { getAxiosProxyConfig } from '../utils/proxy.js';
import { getKlineData } from './price.js';

/**
 * AI分析引擎 - 多模型适配器
 * 支持: DeepSeek, OpenAI, Claude, 自定义中转站
 * 优先读数据库配置，fallback 到环境变量
 */
export class AIEngine {
  constructor(db) {
    this.db = db || null;
  }

  /**
   * 从数据库读取配置值，fallback到默认值
   */
  _getDbConfig(key, fallback = null) {
    if (!this.db) return fallback;
    try {
      const row = this.db.prepare('SELECT value FROM ai_config WHERE key = ?').get(key);
      if (row && row.value) {
        try { return JSON.parse(row.value); } catch { return row.value; }
      }
    } catch { }
    return fallback;
  }

  /**
   * 获取当前使用的AI配置
   * 优先级：数据库 > 环境变量 > 默认值
   */
  getConfig() {
    const provider = this._getDbConfig('ai_provider', process.env.AI_PROVIDER || 'deepseek');

    const envConfigs = {
      deepseek: {
        apiKey: process.env.DEEPSEEK_API_KEY,
        baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
        model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
        type: 'openai-compatible'
      },
      openai: {
        apiKey: process.env.OPENAI_API_KEY,
        baseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
        model: process.env.OPENAI_MODEL || 'gpt-4o',
        type: 'openai-compatible'
      },
      claude: {
        apiKey: process.env.CLAUDE_API_KEY,
        baseUrl: process.env.CLAUDE_BASE_URL || 'https://api.anthropic.com',
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        type: 'anthropic'
      },
      custom: {
        apiKey: process.env.CUSTOM_AI_API_KEY,
        baseUrl: process.env.CUSTOM_AI_BASE_URL,
        model: process.env.CUSTOM_AI_MODEL,
        type: 'openai-compatible'
      }
    };

    const base = envConfigs[provider] || envConfigs.deepseek;

    // 数据库配置覆盖环境变量
    const dbApiKey = this._getDbConfig('ai_api_key');
    const dbBaseUrl = this._getDbConfig('ai_base_url');
    const dbModel = this._getDbConfig('ai_model');

    return {
      apiKey: dbApiKey || base.apiKey,
      baseUrl: dbBaseUrl || base.baseUrl,
      model: dbModel || base.model,
      type: provider === 'claude' ? 'anthropic' : 'openai-compatible'
    };
  }

  /**
   * 调用AI模型
   */
  async callModel(prompt, systemPrompt = '') {
    const config = this.getConfig();
    const proxyConfig = getAxiosProxyConfig();

    if (!config.apiKey) {
      const provider = this._getDbConfig('ai_provider', process.env.AI_PROVIDER || 'deepseek');
      throw new Error(`AI Provider "${provider}" 的 API Key 未配置`);
    }

    if (config.type === 'anthropic') {
      return this.callClaude(config, prompt, systemPrompt, proxyConfig);
    } else {
      return this.callOpenAICompatible(config, prompt, systemPrompt, proxyConfig);
    }
  }

  /**
   * OpenAI兼容接口（DeepSeek/OpenAI/自定义中转站）
   */
  async callOpenAICompatible(config, prompt, systemPrompt, proxyConfig) {
    const messages = [];
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    messages.push({ role: 'user', content: prompt });

    const response = await axios.post(
      `${config.baseUrl}/chat/completions`,
      {
        model: config.model,
        messages,
        temperature: 0.7,
        max_tokens: 2000
      },
      {
        headers: {
          'Authorization': `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json'
        },
        ...proxyConfig,
        timeout: 60000
      }
    );

    return response.data.choices[0].message.content;
  }

  /**
   * Claude API
   */
  async callClaude(config, prompt, systemPrompt, proxyConfig) {
    const body = {
      model: config.model,
      max_tokens: 2000,
      messages: [{ role: 'user', content: prompt }]
    };
    if (systemPrompt) body.system = systemPrompt;

    const response = await axios.post(
      `${config.baseUrl}/v1/messages`,
      body,
      {
        headers: {
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json'
        },
        ...proxyConfig,
        timeout: 60000
      }
    );

    return response.data.content[0].text;
  }

  /**
   * 分析某个币种并给出评分和建议
   */
  async analyzeCoin({ coin, aggregation, signals, sources, currentPrice }) {
    // 获取K线数据
    let klineData = [];
    try {
      klineData = await getKlineData(coin, '1h', 24);
    } catch { }

    const systemPrompt = `你是一个专业的加密货币分析师。你需要根据提供的信号数据、市场数据进行分析，给出评分和操作建议。
请用中文回答，格式如下：
1. 评分（0-100，其中 0-30=观望，30-60=关注，60-80=适度参与，80-100=强烈推荐）
2. 简短分析（3-5句话）
3. 操作建议（做多/做空/观望，入场价，止盈价，止损价）
4. 风险提示

请严格按照JSON格式输出：
{
  "score": 75,
  "analysis": "分析内容...",
  "suggestion": "操作建议...",
  "action": "long/short/hold",
  "entry_price": 0.001,
  "take_profit": 0.0015,
  "stop_loss": 0.0008,
  "risk_warning": "风险提示..."
}`;

    const prompt = `
请分析币种: ${coin}

=== 信号数据 ===
- 总提及次数: ${aggregation?.total_mentions || signals?.length || 0}
- 不同信号源数量: ${sources?.length || 0}
- 信号来源: ${sources?.map(s => `${s.source_name}(${s.count}次)`).join(', ') || '无'}
- 首次发现: ${aggregation?.first_seen_at ? new Date(aggregation.first_seen_at).toLocaleString() : '未知'}
- 最后一次提及: ${aggregation?.last_seen_at ? new Date(aggregation.last_seen_at).toLocaleString() : '未知'}

=== 价格数据 ===
- 当前价格: ${currentPrice || aggregation?.current_price || '未知'}
- 首次推送价: ${aggregation?.first_price || '未知'}
- 涨跌幅: ${aggregation?.price_change_pct?.toFixed(2) || '未知'}%

=== 近24小时K线 (1小时线) ===
${klineData.length > 0
  ? klineData.slice(-6).map(k => `时间:${new Date(k.openTime).toLocaleTimeString()} 开:${k.open} 高:${k.high} 低:${k.low} 收:${k.close} 量:${k.volume.toFixed(0)}`).join('\n')
  : '暂无K线数据'}

=== 最近信号 ===
${signals?.slice(0, 10).map(s => `[${new Date(s.created_at).toLocaleTimeString()}] ${s.source_name}: ${(s.message || '').substring(0, 80)}`).join('\n') || '无'}

请给出分析评分和操作建议（JSON格式）。`;

    try {
      const response = await this.callModel(prompt, systemPrompt);

      // 尝试解析JSON
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          score: Math.min(100, Math.max(0, parsed.score || 50)),
          suggestion: parsed.suggestion || parsed.analysis || response,
          analysis: parsed.analysis || '',
          action: parsed.action || 'hold',
          entry_price: parsed.entry_price,
          take_profit: parsed.take_profit,
          stop_loss: parsed.stop_loss,
          risk_warning: parsed.risk_warning || '',
          raw: response
        };
      }

      // 如果解析失败，返回原始文本
      return {
        score: 50,
        suggestion: response,
        analysis: response,
        action: 'hold',
        raw: response
      };
    } catch (err) {
      logger.error(`AI分析 ${coin} 失败:`, err.message);
      throw err;
    }
  }

  /**
   * 测试AI连接
   */
  async test() {
    const result = await this.callModel('请回复"AI连接成功"', '你是一个助手。');
    return result;
  }
}
