# LetLetter 统一 Google 接入

## 先做一次

1. 在 [Google Cloud](https://console.cloud.google.com/projectcreate) 新建或选择专用项目。记下 Project ID 和纯数字 Project number。不要把工作计划台项目当作数据源。
2. API 和服务 → 库，启用 [Merchant API](https://console.cloud.google.com/apis/library/merchantapi.googleapis.com)、[Search Console API](https://console.cloud.google.com/apis/library/searchconsole.googleapis.com)、[Google Analytics Data API](https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com)。无需 Analytics Admin API 或旧 Content API。
3. IAM 和管理 → [服务账号](https://console.cloud.google.com/iam-admin/serviceaccounts) → 创建 ll-merchant、ll-search、ll-analytics。创建时跳过项目角色，不分配 Owner 或 Editor，不下载 JSON 密钥。三者各自只访问一个平台。
4. [工作负载身份联合](https://console.cloud.google.com/iam-admin/workload-identity-pools) 使用专用池 letletter，OIDC 提供方 github，签发方 https://token.actions.githubusercontent.com 。启用 IAM、IAM Service Account Credentials、Security Token Service API。映射 google.subject=assertion.sub，attribute.repository_id=assertion.repository_id。条件限制为 GitHub 数字仓库 ID 和所有者 ID、refs/heads/main、指定工作流。下列占位符须替换为实际数字。

```
assertion.repository_id=='1494784588' && assertion.repository_owner_id=='249001777' && assertion.ref=='refs/heads/main' && assertion.workflow_ref=='branchecho/letletter-operations-hub/.github/workflows/channels.yml@refs/heads/main' && assertion.event_name in ['schedule','workflow_dispatch']
```

分别在三个服务账号上授予角色 Workload Identity User，仅对应环境主体。例子中的 merchant-sync 分别换为 search-sync、analytics-sync。
```
principal://iam.googleapis.com/projects/NUMBER/locations/global/workloadIdentityPools/letletter/subject/repo:branchecho/letletter-operations-hub:environment:merchant-sync
```
先核实仓库 OIDC subject 格式。若启用不可变 ID 以实际 subject 为准，不要放宽为整个池。[身份联合指南](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines)

## 各资源分别授权

* [Merchant Center](https://merchants.google.com/) 核实生产账号已验证网站，记下 Merchant ID。设置 → 访问权限和服务，仅给 ll-merchant 只读权限。效果和数据洞见包含自定义报告管理权限，先不授予。不要给日常采集账号管理员权限。若界面没有只读选项，暂停核对权限。Merchant 授权范围 https://www.googleapis.com/auth/content 本身不保证只读，必须结合账号权限。还需由直接加入对应生产账号的管理员使用本项目的用户 OAuth 授权执行一次 [registerGcp](https://developers.google.com/merchant/api/reference/rest/accounts_v1/accounts.developerRegistration/registerGcp)，POST https://merchantapi.googleapis.com/accounts/v1/accounts/ID/developerRegistration:registerGcp，请求体 {"developerEmail":"可收信的 Google 账号邮箱"}。先确认尚未注册，不能使用服务账号邮箱做联系人。此操作会更改开发者注册和通知设置，须单独确认，采集程序不执行。不要拿其他项目默认 OAuth 客户端代替。
* [Search Console](https://search.google.com/search-console) 选择准确资源 → 设置 → 用户和权限 → 添加用户，添加 ll-search 邮箱，先授予受限用户。复制资源标识，例如 sc-domain:letletter.com 或带末尾斜线的确切 URL 前缀。权限范围 webmasters.readonly。若抽检权限不足先记录受限，不自动升级所有者。搜索分析会忽略匿名查询和部分长尾，汇总单独查询。索引检查只表示样本。
* [GA4](https://analytics.google.com/) 管理 → 媒体资源访问权限管理 → 添加 ll-analytics 邮箱为查看者。管理 → 媒体资源详情，记录数字 Property ID，不能用 G- 衡量 ID。需要收入分析时检查收入限制。范围 analytics.readonly。未见事件并不能证明没有安装跟踪，需与调试视图核对。
* GitHub → Settings → Environments，新建 merchant-sync、search-sync、analytics-sync，逐个限制分支 main。分别填写环境变量 WIF_PROVIDER（projects/NUMBER/locations/global/workloadIdentityPools/letletter/providers/github）、SERVICE_ACCOUNT（对应邮箱），环境 Secret RESOURCE_ID 分别填 Merchant ID、GSC 标识、GA4 数字 ID。专用数据库连接串 CHANNEL_DB_URL 仅在确认迁移及账号隔离后配置。目前 CHANNEL_ENABLED 必须为 true 才会执行。待迁移与凭证审核通过后再启用，先手动验证。Google 私钥、用户密码和访问令牌均不用发送。

## 费用与限制

常规 API 读请求预计无需额外付费，不开通账单、BigQuery、付费 AI 或付费代理。共享 Supabase 容量和 Actions 时间需持续跟踪。遇到计费提示停止。以控制台实际配额为准。

* [Merchant 配额](https://developers.google.com/merchant/api/guides/quotas-limits/overview) 按账号和方法组动态分配。
* [GSC 限制](https://developers.google.com/webmaster-tools/limits) 搜索分析每站点每分钟 1200 次且有负载限制，URL Inspection 每资源每天 2000 次，优先每日少量重点商品。
* [GA4 限制](https://developers.google.com/analytics/devguides/reporting/data/v1/quotas) 标准媒体资源 Core 每日 200000、每小时 40000 个令牌。令牌不等于请求数。监控 returnPropertyQuota，避免大量维度组合。


## GSC 与 GA4 用户授权备选路径

Google Auth Platform 创建桌面客户端，将 JSON 放在仓库外。按平台分别运行 python -m scripts.google_readonly search CLIENT_PATH SITE 或 python -m scripts.google_readonly analytics CLIENT_PATH PROPERTY_ID。默认仅检查资源，退出即丢弃令牌。只允许对应只读范围。外部测试状态下刷新令牌通常 7 天过期，正式定时任务前须检查发布状态。

仅在批准配置凭证后，核对目标仓库、环境和 main 限制，使用已登录的 GitHub CLI，追加 --save-to-github 会再次授权并设置或覆盖对应环境的 GOOGLE_OAUTH_JSON。变量 GOOGLE_AUTH_MODE 设为 oauth，RESOURCE_ID 仍须单独配置。此方式不需要 WIF。禁止将 OAuth 客户端或令牌写入前端。Merchant 继续单独处理。
