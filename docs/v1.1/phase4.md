# V1.1 第四阶段操作单 · 待确认

当前为本地候选版本。先检查登录界面及 SQL，确认进入第四阶段后再按以下顺序操作。不要运行 supabase/migrations 中的旧版 001、002，也不要执行 supabase db push。

## 1. 配置重置回调

进入 Echo Management → echo-management-hub → Authentication → URL Configuration → Redirect URLs，逐条核对并仅添加缺失的完整地址，保存。保留原 Site URL 和工作计划台的所有地址。

- 本地 `http://127.0.0.1:5173/?recovery=1`
- 生产 `https://branchecho.github.io/letletter-operations-hub/?recovery=1`

本地固定使用 127.0.0.1 及端口 5173。邮件模板应保留 Supabase 的确认链接和重定向参数。必须在发起重置的同一浏览器配置文件中打开最新邮件。生产回调在第六阶段发布前不可用于验收。重置会修改两系统共用的账号密码，可能影响其他会话。邮件服务可能限制收件人及发送频率。

## 2. 在 SQL Editor 分开执行

1. 核对项目引用 yqdmbgfmjzlwvkvxkqev。若已存在 ll_access，先停止并复核结构。仅运行一次 [02-access.sql](02-access.sql)。此时默认无人获权。
2. 在 Authentication → Users 找到目标账号，核实邮箱及账号状态，复制 User UID，不能使用组织或项目 ID。
3. 在新的 SQL Editor 查询中粘贴 [03-authorize.sql](03-authorize.sql)，把单引号内整个尖括号占位符替换为刚复制的 UUID，保留单引号。只在后台填写，不要提交或回传填写后的脚本。执行一次，期望一行 enabled=true。发生冲突时停止，不覆盖原有授权。
4. 新建查询运行 [04-verify.sql](04-verify.sql)。应返回 anon 与 authenticated 两行，rls、forced 为 true，policy_count 和首位用户 enabled_count 均为 1。select_rule 应限定本人、启用、非匿名。anon 所有 read 和 can 列均为 false；authenticated 仅 read_uid、read_enabled 为 true。出现偏差先暂停。无需发送密钥、密码或 UID。

## 3. 验收及撤回

第五阶段才执行真实账号测试。分别验证未登录、未授权、已授权及禁用账号行为，核实两系统独立退出，真实密码由本人输入。客户端仅读 ll_access 的 user_id、enabled；管理端 SELECT 不能替代真实 API 验收。确认 wp_ 数据和策略未发生变动。

如需撤销 LetLetter 授权，由管理员将已核实 UID 的 ll_access.enabled 更新为 false，保留原记录。不要删除共享 Auth 账号、清空业务表或关闭 RLS。开发异常时保留线上 v1.0.0，禁止将真实数据发布到旧演示版本。
