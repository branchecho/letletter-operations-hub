> **共享项目警告** 旧版 supabase/migrations 不适用于共享库。不要运行旧脚本或 db push。仅先执行 [只读清单](docs/v1.1/01-readonly.sql)。
> V1.1 未发布 · [审计](docs/v1.1/audit.md) · [认证设计](docs/v1.1/design.md) · [版本记录](docs/v1.1/CHANGELOG.md)

# LetLetter Operations Hub · v1.1.0

独立项目，建议仓库名 `letletter-operations-hub`。[在线演示](https://branchecho.github.io/letletter-operations-hub/) · [系统设计](docs/design.md)。本地需联网认证，请勿使用旧版离线演示。源码以 package.json 所在目录为根目录。

## 本地开发

复制 .env.example 为 .env.local，填写项目 URL 与 publishable key。运行 npm run build 后运行 npm run preview -- --host 127.0.0.1 --port 5173 --strictPort。运行 npm run test:rls 在内存 PostgreSQL 验证迁移。[第四阶段操作单](docs/v1.1/phase4.md)。

Node.js 22.16+，执行 `npm ci`、`npm run dev`。生产检查用 `npm run build` 和 `npm run preview`。哈希路由和相对资源路径兼容 Pages 子目录。

必须通过 Supabase 登录和 ll_access 授权。缺少配置时关闭访问。所有业务数据均为模拟，任务、历史、权重与设置按用户保存在此浏览器 localStorage，不跨设备同步，退出不会删除。请勿填写敏感信息。页面更新日期代表样本生成时间。日期选择作用于各渠道趋势与区间指标，商品为当前快照，周报固定近七天。日志为连接状态示例。

## 操作验收

1. 登录并通过授权后，切换近 7、30、90 天并检查趋势。
2. 商品运营 → 全站商品，按 SKU 搜索，点击表头排序。详情查看八项检查。演示检查按通过得满分、失败零分计算。
3. 老商品优化清单推荐上架至少 90 天、低于 80 分且尚无任务的商品。也可从全站商品手动添加。每次保存生成历史快照。手录的优化后评分仅作记录，商品分数仍由八项检查计算。演示商品无后台 ID。未来填入经核对的 Shopify 数字 ID 与店铺 handle 后可跳转。
4. 系统设置 → 商品评分规则。非负整数合计 100 可保存。顺序为标题、SEO、描述及 GEO、图片、SKU 及变体、Metafields、Collection、购买信息。修改后刷新验证持久化。同步及 SKU 配置仅作界面演示。

## Supabase

共享项目仅按 V1.1 审核流程操作。

## 发布

将源码包解压后连同 .github 等隐藏文件推送到 GitHub 仓库 main。Settings → Pages → Source 选择 GitHub Actions。仅在第六阶段确认后部署。在 Actions Variables 设置 VITE_SUPABASE_URL 和 VITE_SUPABASE_PUBLISHABLE_KEY，缺失时应用关闭访问。每次推送自动部署，也可手动运行 Pages。授权用户方可进入演示工作台。Pages 静态资源公开，切勿嵌入真实运营数据。

采集模板每天北京时间 06:17 或手动执行。Python 3.12 运行 `python scripts/collect.py` 应输出分数 65、写入 0。无平台请求、无 OpenAI、无数据库写入。后续在 fetch 中接入适配器，从 scoring_rules 读取权重，并按各表唯一键幂等写入。每周系统可通过独立后端读取 weekly_reports 的 week_start 和 report，当前没有跨系统通信。


## v1.0.0 增量内容及验收

- 232px 导航可折叠到 68px。总览依次展示 12 项指标、待处理问题、趋势、优化候选和连接状态。
- 商品详情新增七个标签页，异常与优化机会支持规则扫描、暂缓、完成和复检。周报页可选平台或整包导出。商品详情可单独导出 Excel、CSV、JSON。
- 执行 npm run typecheck、npm run lint、npm test、npm run build、npm run browser。浏览器测试需要已安装 Google Chrome，使用本地生产预览，通过浏览器拦截测试响应，禁止连接生产账号。7 个单元测试，27 个菜单路由与 7 个详情标签，1280、1440、1920 和 390 像素布局，深链刷新与下载冒烟测试。
- 未完成真实数据适配、数据库实测、跨设备任务持久化和逐商品历史回填。真实数据对比必须等完整前后窗口。公开仓库只发布模拟数据。

## Shopify 只读接入准备

1. 核实店铺的永久 myshopify.com 域名及管理员权限。在 Shopify Dev Dashboard 创建同组织自用应用，在版本中先申请 read_products，按实际库存需求另加 read_inventory。发布版本并由店铺管理员安装。
2. 同组织且符合条件时使用 [Client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant)。其他情况使用 Shopify 授权码流程。客户端 ID、密钥以 SHOPIFY_CLIENT_ID、SHOPIFY_CLIENT_SECRET 放入受保护环境的 GitHub Actions Secrets。域名用 SHOPIFY_SHOP_DOMAIN。按需动态获取短期令牌，禁止输出令牌或在前端换取令牌。
3. 在隔离测试库验证审定后的新迁移并验证匿名和越权请求被拒绝。认证开启后再实现 Python 只读 GraphQL Admin API 分页采集，按商品和变体 ID 幂等更新，检查限速和脱敏日志。先手动小批验证，再启用定时任务。不要将生产密钥放入公开演示的构建流程。
## V1.2 本地开发版

见 [本地验证和上线边界](docs/v1.2/local.md)。线上仍为 V1.1。
