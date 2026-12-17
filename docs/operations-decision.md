# 运营分析验收和发布顺序

## 本地变更

沿用 ll_catalog、ll_channel_runs、ll_channel_data、ll_links 和商品任务。新增商品级机会排序、渠道日期覆盖、关键词和页面联合维度、人工网址核实、效果基线和 Markdown 周报。业务报告仅在授权用户浏览器下载。测试截图使用隔离样本，禁止将生产内容写入静态资源。

## 判断口径

- 日期以北京时间昨日为终点，各平台采用各自报表日期。快照仅使用最近成功批次。报表按实际观测日期去重，整段和上段所有日期都完整且基数为正时展示环比。GA4 为事件，不代替订单。
- 自然搜索以 100 次曝光作为观察门槛，CTR 低于 2%、曝光加权平均排名 8 至 20 位分别提示。完整可比周期检查曝光下降至少 30%、排名降低至少 3 位和三段日均曝光连续增长。联合查询维度缺失时不推断关键词归属。
- 周推荐只含在售已发布商品，严重异常可跨过最小天数。按拒登、搜索机会、浏览与购买线索、健康度及上次优化时间排序。手动添加，已完成或移除任务按健康问题指纹去重。当前指纹与全部已关闭任务不同才重新列入候选，缺失指纹时保守排除。仅渠道发生变化而商品问题指纹未改变的异常仍需在渠道页复核。图片按 Feed 主图 URL 合并，缺失链接时只展示候选。
- 修改前后各取 7、14、28 个完整日，排除当天。只比较有完整记录的点击、曝光、浏览和加购等数量。CTR 按区间点击总数除以曝光总数，排名按曝光加权，排名数字变小代表向前。绝对变化小于基线的 10% 为暂无明显变化。零基线只判断方向，不计算百分比。不能由前后变化推断因果关系。

## 验收与回退

1. 本地执行 npm run typecheck、npm run lint、npm test、npm run test:rls、node tests/decisions.mjs、python -m unittest discover -s tests。以 VITE_DATA_MODE=live 构建 dist/live-test 后执行 node tests/live.mjs。
2. 获批准后先备份并审查 supabase/migrations/202612170001_decisions.sql。在预发布和目标库依次检查匿名、未授权、已启用和撤权账号。只新增 ll_ 对象，不修改 wp_。历史 URL 仅经核实后进入人工映射，源报表不改写。
3. 后台与前端分开发布。先手动验证渠道，检查 Merchant 主图及处理后报价、GSC queryPage 的实际覆盖。Pinterest 使用独立 pinterest-sync 环境的 PINTEREST_OAUTH_JSON，包含 client_id、client_secret 和 encryption_key。刷新令牌用 Fernet 加密，储存在 ll_private.ll_pinterest_auth 单行表。禁止暴露到 Vite。用 verify_only 验证刷新与账号、图板和 Pin 读取。验证时也要连接私有表保存新令牌，但不写业务报表。先锁定该行，刷新后持久化密文，再读取渠道。若轮换时发生网络中断，先检查最近更新时间，必要时重新授权。核实账号和指标后再启用计划任务。
4. 统一验收批准后发布 Pages，验证登录、刷新、撤权、数据来源和 Markdown 导出。回退时先暂停相关同步，再恢复上一个已验证的前端构建和同步脚本，保留新增记录供复核。

## 诊断与证据

在本地终端运行 `node scripts/check-variant.mjs "https://letletter.com/products/HANDLE?variant=ID"`，将占位符替换为实际公开路径和数字 ID。可传入多个地址。需本机安装 Chrome。只允许商品页 GET 和指定的静态资源域名，禁止提交输出到仓库。记录检查时间、是否保留变体、首屏可见价格候选、按变体 URL 选择的 JSON-LD Offer、OG 金额与币种。多价格、地区、Cookie 和异步渲染可能影响页面结果，须结合 Merchant 后台证据判断。

Merchant 处理后报价与原始投放价、抓取价分开记录。Feed 主图链接仅在问题明确指向 image_link 字段时计入主图证据。属性不明的只用作候选，其他图像字段不会套用主图。以 URL 去除片段后去重，保留可能影响图片内容的查询参数。缺少 URL 的 Offer 不能用于估算异常图片总数。

搜索机会以 Search Console 查询词和页面联合维度为依据，禁止将两份单维度报表按排名或序号配对。点击和曝光都有效且达到门槛时才用于生成具体文案方向。排名、CTR 和效果分析需同时复核样本大小、日期和归因变化。

Pinterest 单元测试需要 cryptography，版本见 .github/workflows/channels.yml。使用 node tests/pinterest-rls.mjs 检查私有表权限。
