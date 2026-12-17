# V1.2 本地验证

默认保留原有认证及演示模式。只有在隔离测试项目配置好认证、授权和业务表后，才使用 VITE_DATA_MODE=live 读取商品。请勿将采集凭证写入 Vite 变量。

在仓库根目录执行以下 PowerShell 命令。浏览器测试需要 Chrome，数据库测试使用进程内 PGlite，不需要正式库凭证。

```powershell
npm run lint
npm test
npm run test:rls
node tests/catalog.mjs
python -m unittest discover -s tests -p 'test_*.py'
npm run build
npm run browser
$env:VITE_DATA_MODE='live'
try {
  node_modules/.bin/vite.cmd build --outDir dist/live-test
  node tests/live.mjs
} finally {
  Remove-Item Env:VITE_DATA_MODE
}
npm run build
```

集成测试使用合成商品验证全量导入、健康评分、每周推荐、增量过滤和失败回滚。浏览器测试使用隔离响应。上述测试不验证线上采集账户、网络、TLS 或真实商品字段。

## 真实同步前

### 商品检查与规则版本

在系统设置的 Shopify 元字段管理中编辑 15 分组。默认容差为 0.1 cm，尺寸组区间为 [1,3)、[3,7)、[7,+∞)，正高度低于 1 cm 或区间外偏差不超过容差时只提示。容差设为 0 时严格执行区间。分母只包含启用、必填、适用且权重大于零的项目。商品大类控制适用范围，Letter Type 仅检查材质或工艺字段。选填项不扣分。

正式模式的“保存为新规则版本”仅允许已授权成员调用 ll_publish_rules，旧版本保留。变更在下一批同步时统一重检，保留 ll_product_health 每次结果和版本。同步整体读取失败时显示上次成功结果，适用字段定义或引用不可读时单品不出分。当前版本只把可解析的显示名用于引用型字段检测。规则草稿不直接生效。

每周推荐使用上海时区，默认选上架至少 90 天、仍发布的 ACTIVE 商品。按严重程度、分数、历史及商品 ID 排序，跳过未完成、当周处理过及没有新增问题的已完成任务。新增问题按字段代码和结果类别识别，同类问题数值变化不会触发重复推荐。

本地开发服务器登录后可访问 #/7/5、#/8/preview、#/1/preview/example、#/1/preview。演示使用独立样例，试用配置不会改动样例分数。正式模式没有演示回退。迁移草案只针对未执行 V1.2 的库。

使用 npm run build:preview 后运行 preview.cmd，或直接运行 npm run dev。普通发布构建不包含本地专用演示路由。

### 采集准备

1. 同步应用需要且仅接受 read_products 和 read_metaobjects。catalog.sql 后评审 metafields.sql。每次同步单独全量扫描 PRODUCT 定义及商品值，按 namespace 和 key 关联，批量读取引用内容。发现未定义字段时仅记录商品值来源。零和 false 计入已填，失效引用另计。系统设置的元字段检测草稿不会改变评分，定义变化后草稿重置。旧版商品快照的 custom 白名单独立于发现流程。请在正式同步前审查可见字段和示例的数据敏感性，限制业务账号范围。
2. 先在隔离库核对 V1.1 ll_access，按 migration.DRAFT.sql、catalog.sql 顺序评审及测试。确认 ll_collector 仅能切换到 ll_sync，禁止使用管理员、service_role 或工作计划台账号。验证真实 psycopg 会话、受限权限、证书和存储增长。
3. 正式迁移和试同步需单独确认。届时将专用连接串保存到 shopify-sync 环境的 LL_SYNC_DATABASE_URL。使用支持会话锁的连接，避免事务池。首次运行前核对商品数量及日志脱敏。
4. sync.yml.example 仅为草案。获准启用后支持手动运行和北京时间每日 07:00 调度。前端切换及正式发布另行确认。回退时停用同步并恢复 V1.1 构建，保留业务表和历史。
