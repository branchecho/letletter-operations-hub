# V1.2 首次接入操作

只在当前 LetLetter 授权项目操作。Supabase SQL Editor 使用 postgres。先确认可用备份。旧版 02-access 和拆分草稿均不重跑。

1. 运行 01-v12-install.sql 一次。只在私密窗口保存末行 collector_password_private。该随机密码仅供 ll_collector 登录。不要截图、发到聊天、提交到仓库或填到 Pages。前置检查发现已有对象或授权不一致时会停止，不要删除旧表来绕过检查。
2. 另开查询运行 02-verify.sql。前六项应为 true。首次同步前没有商品和同步记录。同步后检查实际数量、fields_resolved 应为 5、incomplete_checks 应为 0、last_run 应为 success。
3. Supabase 顶部 Connect → Session pooler → URI。仅使用 IPv4 会话连接，端口 5432。保留原主机和项目后缀，用户名改成 ll_collector.项目引用，密码改成第 1 步生成的密码。不要使用 postgres 密码、service_role、事务池或参数。格式如下。

```
postgresql://ll_collector.yqdmbgfmjzlwvkvxkqev:PASSWORD@HOST:5432/postgres
```

4. GitHub 仓库 Settings → Environments → shopify-sync，限制 main。Environment secrets 保留 SHOPIFY_CLIENT_ID、SHOPIFY_CLIENT_SECRET，添加 LL_SYNC_DATABASE_URL，值为上一步完整连接串。Environment variables 保留 SHOPIFY_SHOP_DOMAIN 和 SHOPIFY_API_VERSION，新增 LL_SYNC_ENABLED，先填 false。客户端凭证按运行换取临时令牌。勿使用 VITE_ 前缀。脚本仅允许 HTTPS 店铺白名单和经证书校验的会话池连接。
5. 后台工作流进入 main 后执行 Actions → Shopify catalog sync → Run workflow → main → 勾选 Force full product refresh。先通过只读检查，失败时不启用计划。网络、限流及 5xx 在程序内重试；整批失败保留旧快照，检查私有日志后使用 Re-run failed jobs。数量不一致时重新运行全量。禁止启用调试日志或上传数据附件。
6. 比对 Shopify 同时点商品及变体总数、媒体、SEO、价格及字段。核对已授权账户、未授权账号、匿名请求和工作计划台。通过后在 shopify-sync 设置 LL_SYNC_ENABLED=true，每日北京时间 07:00 计划执行，首次及每隔七天全量，平日商品增量并复查元字段和删除。GitHub 调度可能延迟。
7. 正式上线另行确认。新 Pages 工作流只有仓库变量 LL_PAGES_APPROVED=true 且 main 才允许 live 发布。发布后检查原网址、登录、刷新及退出。出现异常时关闭计划、停止发布，回退已验收 V1.1 构建，保留数据库，必要时由管理员禁用 ll_collector 登录。不要清空 wp_ 或 ll_access。

同步和 Pages 工作流分开发行。仅更新本地文件不会改变当前 GitHub 工作流。工作流及生产数据库没有验证前，不能把本地测试视为生产验收。

