# LetLetter Operations Hub · V1.2

[运营工作台](https://branchecho.github.io/letletter-operations-hub/) · [版本记录](CHANGELOG.md) · [决策口径](docs/operations-decision.md) · [认证设计](docs/v1.1/design.md)

工作台通过 Supabase Auth 和 ll_access 验证业务访问权限，RLS 限制操作范围。Shopify、Merchant Center、Search Console、GA4 和 Pinterest 由后台采集。工作台读取已授权的数据库记录，切换窗口不会触发外部平台同步。本站不调用付费 AI 服务。

## 本地运行

使用 Node.js 22.16+ 和 Python 3.12。执行 `npm ci`，将 .env.example 中前端需要的 Supabase URL 和公开 publishable key 填入被忽略的 .env.local，设置 `VITE_DATA_MODE=live` 后执行 `npm run dev`。禁止把数据库密码、OAuth 授权或同步角色密钥放入 VITE 变量。演示构建不能用于验收实际数据。

## 工作台使用

- 运营总览和周报使用跨平台推荐，健康度独立计算。默认以北京时间昨天为周期终点，指标使用各平台报表日。覆盖不足时不计算环比。GA4 的购买事件独立于 Shopify 订单。
- 展开 TOP 推荐，点击「查看原文及英文草稿」按需读取商品及主图。逐字段核实并复制，手动进入 Shopify 修改。记录修改内容后按 7、14、28 天复查。周报可在浏览器导出，禁止将真实报告、抓取结果和密钥提交至仓库。
- Pinterest 数据分析按已匹配商品提供内容候选。人工关联优先，未匹配记录需先核实链接。Merchant 免费展示对账仅比较同一范围的汇总和明细，缺失记录显示为空。

## 同步与排障

Shopify 使用 .github/workflows/collect.yml。其余渠道使用 channels.yml 中各自的受限环境。北京时间 07:23 和 09:43 计划运行，依实际调度时间启动。当天成功覆盖目标日期后跳过重复采集。手动执行 Private channel reports 时选择来源，verify_only 仅验证授权，Pinterest 验证会轮换加密令牌。full 重新读取 90 天，正式执行前复核范围。

先看 Actions 的各步骤，再核对 ll_channel_runs、ll_sync_logs 和业务数据最新日期。检查 GitHub 通知收件设置及实际失败送达情况。Supabase 项目 Database → Backups 中核对最近恢复点、保留期限和恢复演练。共享库不得针对单一工作台直接执行整库恢复。仅使用已审查的增量迁移，不要批量执行旧 SQL、db push 或改动 wp_ 对象。

## 检查与发布

运行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`、`node tests/decisions.mjs`、`node tests/pinterest-rls.mjs` 和 `python -m unittest discover -s tests`。Python 依赖版本见对应工作流。RLS 测试使用本地临时数据库。

通过验收并获得批准后合并 main。Pages 工作流按路径触发或手动运行，使用相对资源路径及哈希路由。发布后检查登录、权限、刷新、渠道明细与 Markdown 导出。异常时回退前端及同步代码到已验证提交，保留业务记录与续期密文。
