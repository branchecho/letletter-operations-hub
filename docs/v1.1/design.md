# V1.1 第二阶段 · 待实施设计

## 认证流程

1. 使用独立 Supabase SDK 单例。Pages 构建仅通过 GitHub Variables 显式注入 VITE_SUPABASE_URL 与 VITE_SUPABASE_PUBLISHABLE_KEY，验证项目主机及 sb_publishable_ 格式。缺失或失效时关闭入口，绝不回退到 demo 身份。
2. storageKey 为 ll-v1-auth，persistSession 和 autoRefreshToken 开启，PKCE，退出只用 signOut({scope:'local'})。两个 Pages 项目同源，命名空间只能防冲突，不能抵御同源恶意脚本。避免注入第三方脚本，禁止渲染未净化 HTML。共享账号变更密码可能影响其他会话。
3. 初始化仅显示加载。订阅 onAuthStateChange，在回调外执行 getUser 验证和授权查询，按会话版本丢弃过期结果。无会话显示邮箱密码、显隐开关、忘记密码、仅限授权提示，禁止注册。区分凭证错误、权限不足、网络异常和配置错误。令牌失效且无法刷新时锁屏。切换用户或退出即取消查询、清理内存数据，退出失败保持锁屏并提示重试。
4. 通过服务端 RLS 仅取本人有效授权的 user_id,enabled。无行拒绝，查询失败不当作已授权。通过后才挂载 App，恢复经菜单白名单验证的内部哈希。刷新令牌、窗口恢复及受保护请求遇拒时复核。任何真实查询均受数据库独立校验。演示仅供授权用户，标明来源，不接入写入适配器。公开静态文件中的演示样本始终可被下载。
5. 现有 Vite 相对路径与哈希路由保留。Supabase → Authentication → URL Configuration → Redirect URLs 增加精确地址 https://branchecho.github.io/letletter-operations-hub/?recovery=1 。保持共享 Site URL 不变。resetPasswordForEmail 固定 redirectTo 为上述地址。核验邮件模板使用正确重定向。根路径处理 PKCE code，禁用重复自动交换，交换成功后清除查询参数，只开放重置表单。刷新丢失重置上下文时重新申请。updateUser 成功后本地退出并回本站登录。拒绝外部 next 参数。须在发起请求的浏览器与设备打开。默认邮件服务可能限制收件人和频率，成功响应不代表送达。

## 数据库决策

已收到 01-readonly.sql 结果，仅两张 wp_ 表，RLS 均开启。截图未展示完整策略及授权列。查询仅返回目录元数据、表级权限和策略摘要，不能替代完整策略审查，尤其是视图、列权限和自定义函数。若存在共享授权表，先核实系统标识、授权管理者和策略，再确定是否复用。不复用 wp_access 作为 LetLetter 通行证。

本次选择独立授权。02-access.sql 只创建 ll_access，以 auth.users.id 为主键，每人至多一行。管理员按后台核实的 UID 手动授权，默认禁用。匿名角色没有权限；已登录非匿名用户仅能读自己有效记录的两列，客户端不能新增、修改、删除。上线前确认匿名声明及有效权限。禁用授权后下次数据库请求须立即拒绝。

本期演示业务不创建云表。将来 ll_ 业务表逐表撤销默认授权并开启 RLS，策略检查有效 ll_access 和必要的所有权。SELECT 使用 USING，INSERT 使用 WITH CHECK，UPDATE 同时验证旧行与新行，DELETE 默认禁止。采集结果只读，连接状态仅暴露脱敏字段。专用后端按 Shopify、Merchant、Search Console、Analytics、Pinterest 顺序接入，密钥仅存服务端，先测试只读商品采集。旧迁移待核实后在代码库隔离，不在共享库重放。

## 验收与回滚

阶段三执行 typecheck、lint、test、build，更新现有依赖演示入口的浏览器测试。测试无配置、断网、过期、直接深链、退出与恢复。阶段四经核对后由管理员执行审定脚本。阶段五用户自行输入密码，验证邮件回调和两系统独立会话。用匿名、无权及有权身份验证读取、写入和自提权被拒，核对工作计划台权限前后快照。不得拿管理密钥代替普通客户端测试。

阶段六经明确确认才推送 main，检查 Pages 工作流、公开产物及在线深链。发布失败先关闭业务访问，回退至经过认证的稳定构建或维护页。切勿在真实数据接入后重新开放 v1.0 的演示旁路。数据库保留原表并禁用新增授权，禁止删表回滚。

参考 [Supabase PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow)、[邮件限制](https://supabase.com/docs/guides/auth/auth-smtp)、[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)。

## 阶段四执行顺序（当前未执行）

仅在目标项目逐份执行 02-access.sql、03-authorize.sql、04-verify.sql。03 仅填入已核实的 UID。删除 Auth 用户时仅级联清除其 ll_access 授权，避免阻止共享账号管理。核验预期两行，rls 和 forced 均为真，首位授权后 enabled_count 和 policy_count 均为 1。仅 authenticated 可读 user_id 与 enabled，其余列及写操作均拒绝。任何异常先暂停。
