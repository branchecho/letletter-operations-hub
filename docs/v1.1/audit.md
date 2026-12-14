# V1.1 第一阶段 · 安全审计

2026-12-13，本地基线 b79f6bb，线上仍为公开 v1.0.0。此报告记录检查范围，不是生产安全验收。

|范围|观察与处理|
|---|---|
|入口 src/main.tsx|存在可选 signInWithPassword 和 onAuthStateChange。未传公开配置可点按钮设置 demo 身份，不能作为安全边界。未见硬编码账号密码。live 分支只显示未连接。未实现业务授权、重置、初始化屏障及会话隔离。默认退出未限定 local。|
|数据|src/model.ts 及 operations.ts 生成模拟商品和趋势。未发现前端业务表或 RPC 调用。导出在浏览器完成。Python 只跑离线样本。|
|存储|useSaved 使用 demo 或 UID 拼接 weights、tasks、history、settings、issues，另有通用 fold。未发现应用直接使用 sessionStorage。SDK 会话由默认配置管理。线上用户浏览器、其他设备及离线文件各自的实际内容未知，不能推断为空。|
|工作计划台|只读参考 branchecho/personal-work-planner 的 src/auth.tsx、supabase.ts、cloud-storage.ts。采用 wp-v2-auth、本地范围退出、wp_access、wp_workspaces。代码不足以证明线上表和策略已部署。未读取工作计划业务行。|
|数据库|旧脚本 001/002 共 21 张无前缀表，使用 JWT app_metadata.letletter_role。与共享项目新约束不符。不要运行旧脚本或直接 db push。仅凭本地文件不能确认远端是否执行过。|
|仓库及部署|GitHub 公开，远端入口仍有 demo。检查本地两次提交 0b9d4eb、b79f6bb 的跟踪文件、工作区源码、环境变量名、dist 及离线 HTML。只有 .env.example 被跟踪，当前 shell 未发现相关 VITE、SUPABASE、SHOPIFY 变量。未见真实业务数据或硬编码密码。|
|日志|检查 Pages 运行 49086254365、49086400284 的四份 job 日志，常见令牌模式未命中。Pages 上传 dist，采集任务仅输出模拟结果。未覆盖已删除日志、不可达历史、其他分支、第三方缓存或所有编码形式。|

模式检查覆盖常见 GitHub、Shopify、Supabase 私钥、JWT、数据库连接串和私钥头等。未发现需立即轮换的明确泄漏。如果发现泄漏，先在签发端撤销并轮换，检查访问日志，再清理历史、缓存及产物。前端公开参数不能替代 RLS。

## 升级前保护已有记录

先在原浏览器和原域名只统计上述键是否存在及数量，不读取或导出 SDK 会话。旧周报会省略备注，不能用作完整备份。开发迁移前提供仅针对这些业务键的本地备份，离线加密保存并验证可恢复性。手动区分真实记录与演示记录，核对商品外部 ID 和所有者后再决定迁移。默认不导入、不覆盖、不删除。新演示键单独使用 ll:v1:demo:<uid>: 范围。禁止从共享来源批量复制 localStorage。

## 本阶段限制

没有数据库管理连接，没有执行任何线上 SQL、登录、密码重置、RLS 实测、跨平台回归或新版本构建。未检查真实浏览器存储内容。阶段三前先审核只读元数据。
