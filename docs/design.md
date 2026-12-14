> **共享项目警告** 旧版 supabase/migrations 不适用于共享库。不要运行旧脚本或 db push。仅先执行 [只读清单](v1.1/01-readonly.sql)。
> V1.1 未发布 · [审计](v1.1/audit.md) · [认证设计](v1.1/design.md) · [版本记录](v1.1/CHANGELOG.md)

# LetLetter Operations Hub v1.0.0

## 边界

React + TypeScript + Vite 单店站点。main.tsx 保留登录、路由、任务和设置。Hub.tsx 组合总览、详情、问题和报告。operations.ts 负责派生指标、关联映射和检测，Export.tsx 生成下载。Python 采集只跑离线样本。与每周任务系统无共享登录或写入，未来通过后端按 week_start 读取 weekly_reports。

## 统计口径

- 商品量和分数是当前快照，没有历史基期。低于 80 分标为待优化，优先清单限上架满 90 天且未完成的商品。本周新增按周一至今天对比上周同期。
- 其余卡片包含今日，环比前一等长周期。基期为零不计算百分比。GMC 仅免费展示，GSC 仅网页自然搜索。GA4 展示会话及加购事件，订单和美元销售金额取 Shopify 样本。不同渠道不可直接相加。
- 演示货号映射到模拟商品、变体、offer、相对路径和 Pin。真实接入时以 products.id 为内部键，外部 ID 用文本保存。通过 product_variants、gmc_product_status、pinterest_pins 外键追溯商品，GSC 用规范页面 URL 匹配，GA4 商品统计需新增商品级来源。
- 自动检测按商品 ID 与检查项或同步来源生成稳定 ID。暂缓、完成保存在当前浏览器。重新检测单项会将仍命中的问题重新打开。全量扫描保留人工状态。
- 保存任务时记录人工评分和修改内容。优化日 D 不参与对比，前窗为 D−N 至 D−1，后窗为 D+1 至 D+N。无完整观测时留空，界面显示暂无数据，零仅表示已确认的数值。演示版没有逐商品历史指标。
- 周报为近七天平台日指标及当前业务快照，附本地优化记录。JSON 保留记录字段，CSV 和 Excel 使用字段并集。白名单排除自由文本备注、认证会话和设置。CSV 防公式注入。
 
## 权限及接入

公开构建只运行演示。真实模式关闭业务读取，接入前需要 Auth、角色控制、RLS、审计与服务端令牌管理。旧版脚本仅作历史参考。新增 operation_issues 与 optimization_windows，扩展 integration_settings 时间字段。没有任何前端写策略。同步服务仅使用只读外部权限，日志只存脱敏错误分类。定时任务不可把密钥写入构建、缓存、产物或日志。


## V1.1 本地候选版

业务界面在 Auth 通过 getUser 和 ll_access 验证后挂载。ll-v1-auth 用于普通会话，ll-v1-recovery 仅跨标签保存 PKCE 校验值，恢复会话仅存内存。演示数据使用 ll:v1:demo:<uid>: 前缀。旧记录保留原位。参见 [第四阶段操作单](v1.1/phase4.md)。
