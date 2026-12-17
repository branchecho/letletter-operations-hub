# 渠道联调检查单

前端继续在本地分支验收。不要直接将整个分支合入 main。正式迁移和后台发布分别确认。工作计划台不参与操作。

## Shopify

仓库 Settings → Environments → shopify-sync → Environment variables。确认 LL_SYNC_ENABLED 精确为 true。Actions → Shopify catalog sync → 选择 schedule 记录，核实 Read Shopify and reconcile private catalog 实际成功且未跳过，再与 ll_sync_logs 最近成功时间核对。手动触发和定时开关不同。触发时间为北京时间 07:00，GitHub 可能延后。没有运行记录时不能仅凭变量判定原因。

01-shopify.sql 在现有 V1.2 上执行一次。先确认存在且仅存在一个激活版本，并备份当前函数定义。需配套更新评分脚本与设置页面，核对新签名。下一次完整同步后复核评分版本，按实际任务检查每周目标。保留历史记录，不回写 Shopify。

## 新平台

先按 [Google 设置](google.md) 配置三个独立身份。Pinterest 不影响 Google。到 [Pinterest Apps](https://developers.pinterest.com/apps/) 用商家账号创建应用，填写真实用途、网站和隐私政策，申请 Trial。仅申请 user_accounts:read、boards:read、pins:read。只分析获准账号、公开 Board 与 Pin，不获取私密内容。若需 Standard，在应用内提交升级申请，附完整 OAuth 授权流程和只读分析界面录像，隐藏凭证和业务内容。[审核说明](https://developers.pinterest.com/docs/key-concepts/access-tiers/)

确认后在 Supabase SQL Editor 运行 02-channels.sql 一次。四个角色初始禁止登录。由数据库管理员通过受保护的数据库管理连接为每个角色独立设置随机密码并授予 LOGIN。不要把密码保存在 SQL 历史或聊天中。检查每个账号无法读取其他来源和工作计划台表，确认 Session pooler 支持该角色和证书。每个 GitHub 环境分别添加 CHANNEL_DB_URL，URI 的用户名为 ll_渠道名.项目引用，密码需百分号编码，主机从 Connect → Session pooler 获取，端口 5432，库 postgres，不加查询参数。严禁使用 postgres 管理账号连接串。

在 pinterest-sync 环境限制 main，单独保存 PINTEREST_ACCESS_TOKEN，过期前需安全换发，目前未实现自动续期。在 search-sync 可设置 INSPECT_URLS，每行一个 LetLetter 商品绝对网址，最多取十条。每个环境独立设置 CHANNEL_ENABLED。发布后才可设为 true。Actions → Private channel reports → Run workflow → main，选择单一来源，首次 full。之后北京时间 07:23 调度。与 Shopify 独立。首次尝试最近 90 天，之后回补一周。实际可用范围受限于授权、留存及报告延迟。商品状态、Board、Pin 和索引抽检是采集快照，不代表历史状态。Pin 明细不可用时查看 unavailable。渠道汇总仅展示观测值，部分天数不作全周期比较。当前周报按近七个完整自然日滚动计算。

