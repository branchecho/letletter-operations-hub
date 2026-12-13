# LetLetter Operations Hub · v1.0.0

独立项目，建议仓库名 `letletter-operations-hub`。[在线演示](https://branchecho.github.io/letletter-operations-hub/) · [系统设计](docs/design.md)。执行 node scripts/offline.mjs 可生成本地单文件。源码以 package.json 所在目录为根目录。

## 本地开发

Node.js 22.16+，执行 `npm ci`、`npm run dev`。生产检查用 `npm run build` 和 `npm run preview`。哈希路由和相对资源路径兼容 Pages 子目录。

默认无凭证进入演示模式。所有业务数据均为模拟，任务、历史、权重与设置按用户保存在此浏览器 localStorage，不跨设备同步，退出不会删除。请勿填写敏感信息。页面更新日期代表样本生成时间。日期选择作用于各渠道趋势与区间指标，商品为当前快照，周报固定近七天。日志为连接状态示例。

## 操作验收

1. 进入演示，切换近 7、30、90 天并检查趋势。
2. 商品运营 → 全站商品，按 SKU 搜索，点击表头排序。详情查看八项检查。演示检查按通过得满分、失败零分计算。
3. 老商品优化清单推荐上架至少 90 天、低于 80 分且尚无任务的商品。也可从全站商品手动添加。每次保存生成历史快照。手录的优化后评分仅作记录，商品分数仍由八项检查计算。演示商品无后台 ID。未来填入经核对的 Shopify 数字 ID 与店铺 handle 后可跳转。
4. 系统设置 → 商品评分规则。非负整数合计 100 可保存。顺序为标题、SEO、描述及 GEO、图片、SKU 及变体、Metafields、Collection、购买信息。修改后刷新验证持久化。同步及 SKU 配置仅作界面演示。

## Supabase

在新的 Supabase 项目 SQL Editor 中按文件名顺序分别执行 supabase/migrations 下的两份 SQL 一次，或通过已关联的 Supabase CLI 执行 `supabase db push`。单店设计。开启 Email 登录，关闭公开注册，从后台创建用户。复制 .env.example 为 .env.local，设置 URL 和公开 publishable key 两项，重启开发服务器。本地配置后改用邮箱密码认证，业务数据仍为演示。设置 VITE_DATA_MODE=live 会关闭演示并显示待接入，未配置认证时禁止访问。

RLS 默认禁止匿名访问，只有由可信管理员在 app_metadata 中授予 letletter_role=operator 的用户可读业务表，刷新登录令牌后生效。前端无数据库写入权限。未来通过可信后端写入。禁止将 service_role、平台 token 或密码写入 VITE_*、日志或 integration_settings。只在 GitHub Actions Secrets 配置私密凭证并按采集步骤注入。不要提交实际环境文件。

## 发布

将源码包解压后连同 .github 等隐藏文件推送到 GitHub 仓库 main。Settings → Pages → Source 选择 GitHub Actions。Pages 固定为公开演示，忽略真实连接变量。每次推送自动部署，也可手动运行 Pages。任何访客均可查看模拟页面。Pages 静态资源公开，切勿嵌入真实运营数据。

采集模板每天北京时间 06:17 或手动执行。Python 3.12 运行 `python scripts/collect.py` 应输出分数 65、写入 0。无平台请求、无 OpenAI、无数据库写入。后续在 fetch 中接入适配器，从 scoring_rules 读取权重，并按各表唯一键幂等写入。每周系统可通过独立后端读取 weekly_reports 的 week_start 和 report，当前没有跨系统通信。


## v1.0.0 增量内容及验收

- 232px 导航可折叠到 68px。总览依次展示 12 项指标、待处理问题、趋势、优化候选和连接状态。
- 商品详情新增七个标签页，异常与优化机会支持规则扫描、暂缓、完成和复检。周报页可选平台或整包导出。商品详情可单独导出 Excel、CSV、JSON。
- 执行 npm run typecheck、npm run lint、npm test、npm run build、npm run browser。浏览器测试需要已安装 Google Chrome，使用本地生产预览；可通过 HUB_URL 指向部署地址。7 个单元测试，27 个菜单路由与 7 个详情标签，1280、1440、1920 和 390 像素布局，深链刷新与下载冒烟测试。
- 未完成真实数据适配、数据库实测、跨设备任务持久化和逐商品历史回填。真实数据对比必须等完整前后窗口。公开仓库只发布模拟数据。

## Shopify 只读接入准备

1. 核实店铺的永久 myshopify.com 域名及管理员权限。在 Shopify Dev Dashboard 创建同组织自用应用，在版本中先申请 read_products，按实际库存需求另加 read_inventory。发布版本并由店铺管理员安装。
2. 同组织且符合条件时使用 [Client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant)。其他情况使用 Shopify 授权码流程。客户端 ID、密钥以 SHOPIFY_CLIENT_ID、SHOPIFY_CLIENT_SECRET 放入受保护环境的 GitHub Actions Secrets。域名用 SHOPIFY_SHOP_DOMAIN。按需动态获取短期令牌，禁止输出令牌或在前端换取令牌。
3. 在独立测试库执行迁移并验证匿名和越权请求被拒绝。认证开启后再实现 Python 只读 GraphQL Admin API 分页采集，按商品和变体 ID 幂等更新，检查限速和脱敏日志。先手动小批验证，再启用定时任务。不要将生产密钥放入公开演示的构建流程。
