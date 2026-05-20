# 🚀 Crypto Signal Aggregator - 加密货币信号聚合工具

## 功能

- **Telegram 群监听** — 用你自己的账号监听多个群的币种异动消息
- **网站爬虫** — 定时爬取 gmgn/DEXScreener 等网站的异动数据
- **信号聚合** — 记录每个币被哪些源推送、次数、时间、推送价
- **实时价格** — 从 Binance/OKX 获取实时价格和涨跌幅
- **AI分析评分** — 支持 DeepSeek/OpenAI/Claude/自定义中转站，给出操作建议
- **模拟仓位** — 可以模拟开仓，自动止盈止损，统计胜率
- **代理支持** — HTTP/SOCKS5 代理 + Cloudflare Worker 转发

## 快速开始

### 1. 环境准备

```bash
# Node.js 20+
node --version

# 克隆项目
git clone <repo-url>
cd crypto-signal-aggregator

# 复制配置文件
cp .env.example .env
```

### 2. 配置 .env

必须配置：
- `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` — 从 https://my.telegram.org 获取
- `TELEGRAM_PHONE` — 你的手机号
- AI的API Key（至少配一个）

### 3. 安装和启动

```bash
# 安装依赖
npm install

# 启动后端
cd backend && npm run dev

# 首次启动会提示 Telegram 登录验证
# 登录成功后将 Session 字符串保存到 .env

# 另一个终端启动前端
cd frontend && npm run dev
```

### 4. Docker 部署（生产环境）

```bash
docker-compose up -d
```

### 5. 配置数据源

启动后访问 http://localhost:5173/settings：
1. 添加 Telegram 群（填入群ID或用户名）
2. 添加监控网站（填入URL和CSS选择器）
3. 配置AI模型和API Key
4. 配置代理（如需要）

## Cloudflare Worker 部署

用于绕过网站IP封禁：

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com)
2. Workers & Pages → Create Worker
3. 粘贴 `proxy/cloudflare-worker/worker.js` 代码
4. 部署后将 Worker URL 填入设置页

## 项目结构

```
├── backend/
│   └── src/
│       ├── collectors/     # 信号采集器
│       │   ├── telegram/   # Telegram Userbot
│       │   └── scraper/    # 网站爬虫
│       ├── services/       # 核心服务
│       │   ├── ai.js       # AI分析（多模型）
│       │   ├── price.js    # 价格服务
│       │   ├── signal.js   # 信号聚合
│       │   └── trade.js    # 交易/模拟仓
│       ├── api/            # REST API
│       └── db/             # SQLite 数据库
├── frontend/               # React 前端
├── proxy/                  # Cloudflare Worker
└── docker-compose.yml
```

## API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/signals | 获取信号列表 |
| GET | /api/coins | 获取币种排行 |
| GET | /api/coins/:coin | 币种详情 |
| POST | /api/ai/analyze/:coin | AI分析 |
| POST | /api/trade/positions/open | 开模拟仓 |
| POST | /api/trade/positions/:id/close | 平仓 |
| GET | /api/trade/positions | 获取仓位 |
| GET/POST | /api/sources | 管理数据源 |
| GET/PUT | /api/settings | 管理设置 |

## 注意事项

- Telegram Userbot 有封号风险，建议使用小号
- 爬虫请控制频率，避免被封IP
- AI分析仅供参考，不构成投资建议
- 模拟仓不涉及真实资金
