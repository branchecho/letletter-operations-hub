# LetLetter V1.2 · Shopify 只读接入评审稿

2026-12-14 ｜ 以 v1.1.0 为基线。仅供评审，不执行 SQL，不创建应用，不连接商店。

## 现状与边界

线上真实登录、全站商品页刷新恢复、本系统退出已验证。退出后停在登录页。共享库先前六项只读检查通过，工作计划台两表仍启用 RLS。未在另一个真实已登录的工作计划台会话中做同步退出测试。两个站点同源，存储键分离不能防同源恶意脚本，必须以 RLS 为准。

现有 src/main.tsx、Hub.tsx 和 model.ts 使用模拟列表与本地任务，Auth.tsx 的 live 模式仅占位。scripts/collect.py 是离线样本，collect.yml 目前北京时间 06:17 空跑。正式启用时替换旧调度，不能并行重复运行。只依赖已确认的 ll_access，禁止重放旧的无前缀迁移。单店、共享运营团队、全体获授权成员可管理任务。其他渠道继续待接入。

## 店主操作（批准方案后）

1. 在 Shopify 后台 Settings → Domains 记录永久的 *.myshopify.com 域名，并从后台地址记录实际店铺 handle。不要使用自定义域名换令牌。确认目标店铺与应用归属同一个 Shopify 组织，确认有开发应用和安装应用的权限。
2. 打开 [Dev Dashboard](https://dev.shopify.com/)，选择所属组织，Apps → Create app → Start from Dev Dashboard。命名 LetLetter Operations Sync，点击 Create。进入 Versions → Create a version。无嵌入式界面时 App URL 可填 https://shopify.dev/apps/default-app-home ，关闭嵌入；无需把 Supabase 密码重置地址填入 Shopify。
3. 在 Access → Scopes 仅选 read_products。无 write_*、客户、订单、分仓、文件库或独立翻译权限。产品所属的 metafields 只读可见的业务白名单键。汇总库存使用 ProductVariant.inventoryQuantity 与 inventoryPolicy，空值保留未知。若将来确需分仓，再单独评审 read_inventory 和库位权限。当前不申请。
4. 发布版本 Release。在应用首页 Installs → Install app → 选择正确商店，核对授权列表后安装。应用 Settings 中获取 Client ID 和 Client secret，直接录入 GitHub 受保护环境，不通过聊天或仓库传递。
5. 仅同组织自用应用使用 client_credentials。Actions 通过 HTTPS POST 至店铺 /admin/oauth/access_token，表单仅传 grant_type=client_credentials、client_id、client_secret。检查返回 scope；额外权限也暂停。令牌有效约 24 小时，每次任务临时获取，仅驻留内存。组织不一致则停止，另行评审授权码流程和受控回调服务。
6. 固定 GraphQL Admin API 路径 /admin/api/2026-10/graphql.json，使用 X-Shopify-Access-Token。仅 query。核对响应 X-Shopify-API-Version、店铺 ID、域名和币种。每季度复核版本，禁止静默切换。先读取 5 款样本在私有测试环境确认字段与访问范围。

[创建与安装](https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard) · [官方认证条件](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant) · [版本表](https://shopify.dev/docs/api/usage/versioning) · [变体字段](https://shopify.dev/docs/api/admin-graphql/2026-10/objects/ProductVariant)

## GitHub 与 Supabase

仓库 Settings → Environments → 新建 shopify-sync，仅允许受保护 main。仅同步工作流引用。Environment Secrets 录入 SHOPIFY_CLIENT_ID、SHOPIFY_CLIENT_SECRET、LL_SYNC_DATABASE_URL（仅专用采集账号的 TLS 连接串）。环境 Variables 放 SHOPIFY_SHOP_DOMAIN、SHOPIFY_SHOP_ID、SHOPIFY_ADMIN_HANDLE、SHOPIFY_API_VERSION=2026-10。保留 Pages 公开变量，严禁把采集凭证加 VITE_ 前缀。不保存长期 Shopify token，不使用数据库管理员、service_role 或个人登录账号。

先审核 migration.DRAFT.sql。九张业务表，全开强制 RLS。前端只能读授权数据；仅任务可按列新增、调整、软删除，规则版本及周目标初期仅由管理员配置。历史由采集任务追加，普通用户无权改写。所有未授权身份零行。不得给采集角色分配 ll_access 权限。脚本创建 ll_sync 无登录组角色，未配置密码。管理员在隔离测试库另设普通 NOINHERIT 登录角色，仅授予 ll_sync 成员资格，连接后 SET ROLE ll_sync，TLS 校验主机。上线前验证连接池支持该角色，检查 PUBLIC 继承的表和函数权限、wp_ 读写均拒绝、无 BYPASSRLS。若共享环境无法做到最小权限，暂停并改审仅限写入的服务端接口，不放宽共享库授权。

迁移不覆盖已有对象。先复核同名对象、备份和恢复路径，再在临时库逐角色测试。停用时关闭工作流、撤销采集凭证，页面显示维护状态，保留数据，不回退演示入口。生产 SQL 与发布另行确认。

## 同步与异常

- 北京时间每天 07:00，UTC 前日 23:00，cron 为 0 23 * * *。GitHub 定时可能延迟。workflow_dispatch 支持增量、全量和重试。使用单店并发锁，不取消在途任务。前端提供 Actions 链接，无 GitHub Token 或立即执行接口。
- 首次全量，商品每页建议 25 件。按游标和 pageInfo 独立翻页商品、变体、图片媒体、Collections 与商品 Metafields。按时间分段避免大结果窗口。只取图像 URL 与 ALT，不下载图片。禁止同步完整私有 metafields、HTML 脚本或任意外部链接。字段映射见 SQL，URL 为空则不提供前台跳转。
- 每次冻结 UTC 上界，按 UPDATED_AT 和 updated_at 过滤，上次全成功水位往前重叠 10 分钟；以 GID 幂等 upsert，拒绝旧版本覆盖。单商品全部子页成功才在同一事务更新并标记消失子项。失败保留旧快照。每日额外核对变体库存，每周全量对账补采关联变化。仅完整全量且二次确认后软标记下架或删除，不能把缺页当删除。
- 依据 extensions.cost.throttleStatus 的可用点数与恢复速率动态降速。HTTP 429、5xx、超时及 HTTP 200 携带 THROTTLED 均处理，优先 Retry-After，否则指数退避带随机抖动，最多重试 5 次。权限、字段错误、部分响应均不推进水位。按 run_key 防重复；同一任务重试复用逻辑键。失败记录分类码、起止、成功失败数量，禁止输出请求头、原始响应、连接串或真实商品；公开日志只留通用成功或失败，不上传运营数据。仅 contents:read，依赖锁定、动作固定提交，不向 PR 暴露环境。
- 设置页显示店铺、连接、最近成功和最近尝试、下次预计运行、总数、成功、失败及历史。未配置显示未连接，成功无记录显示暂无数据，失败保留最后成功时间和过期提示，真实 0 正常展示。数据库不可用时显示读取失败及 Actions 入口。演示与 live 使用不同数据提供器，绝不自动回退。
- 真实列表按商品分页，SKU 或名称搜索，按分类、状态、健康度和优化时间筛选排序。显示主图、变体 SKU、问题数、得分、最近优化时间、经核对的 Shopify 后台和前台 URL。站内展示纯文本。未接入渠道不显示虚构趋势，保留扩展接口。

[限流](https://shopify.dev/docs/apps/build/apis/graphql-admin/rate-limits) · [商品查询](https://shopify.dev/docs/api/admin-graphql/2026-10/queries/products)

## 评分初稿与周任务

每条输出规则 ID、适用范围、字段证据、原因、实际扣分及修复动作。每类扣分封顶。多图或多变体按缺失比例扣分。明确不适用的检查从类内分母移除，其余按比例归一，整类不适用则对其余类归一。未知或抓取不全标为待核实，不以零分排序。以下均为可配置建议，不是 Shopify 强制标准。

| 类别 | 分值与建议 |
|---|---|
| 标题 20 | 商品名非空 6、含类别关键词 6、尺寸与已知高度一致 4、仅热贴款核对 Iron-On 4。缺尺寸时按实际数值补单位，未知材质不推断热贴。 |
| 描述 20 | 有有效正文 8、说明材质与尺寸 6、说明使用方式 6。剔除空 HTML，按实际款式补贴合或悬挂方法。 |
| SEO 20 | Title 与 Description 各 10。缺失时补独立文案及商品用途，不以回退显示值冒充已填写。 |
| 图片 15 | 至少一张有效商品图 7，ALT 覆盖 8。为缺失项补具体款式、颜色、字母和视角。 |
| 分类与属性 15 | 分类一致 4、Collection 归属 3、Letter Style 3、Backing Type 3、Letter Height 2。仅字母款检查样式和字高，有背衬的 Patches 或 Stickers 才检查背衬。Charms 无背衬时免检。类型冲突人工复核。 |
| SKU、变体与库存 10 | 至少一个变体 2、非空且 LL- 前缀 4、SKU 全店唯一 2、适用库存策略字段完整 2。库存为零、负数或允许超卖单独提示，不因缺货扣内容分。 |

周一按上海时区选首次发布满 90 天的在售商品，默认 10 件，不足不补假数据。先按严重程度，再低分、最长未优化、稳定 GID 排序。排除无问题、已有开放任务及相同未变化问题已处理商品。指纹由规则版本、未解决规则 ID、相关字段标准化值生成，已修复后再次出现可重新入选。人工移除当周不再加入。手动支持新增、调整优先级、软删除、待优化、优化中、待复查和完成。仅跳转后台手动改。用同步前后持久版本生成快照和评分，记录备注、时间、规则版本。采集按任务创建时间关联最近可用的优化前快照，基线缺失时标记未知，不编造。同步复检仍未解决则待复查。历史只追加。下一版开发时需落实任务创建时的原子基线快照机制，避免两次同步之间丢失基线。

## 成本和审批节点

预估既有套餐内新增平台费 0 美元/月，不含现有 Shopify 订阅。公开仓库标准 GitHub 托管运行器免费。Supabase Free 公示数据库 500 MB、出站 5 GB、文件存储 1 GB、月活 50,000；与工作计划台共同消耗，实际余量未读取。仅存图片 URL，首轮实测平均行大小，近 30 日按变化保存详情，保留任务历史，容量达 70% 提醒。例：每日新增 1,000 条每条 1 KB 的评分，30 天约 30 MB，未计索引与备份。禁止默认开启付费升级。无 AI 费用。

[Supabase 价格](https://supabase.com/pricing) · [GitHub Actions 计费](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

确认方案后才开始本地开发：先验证角色隔离及分页、限流、重跑和空值，再做商品页与周任务，最后核验真实小批样本。V1.2 独立分支、独立测试记录与标签。正式变更及部署需再次确认。
