-- 仅管理员在 SQL Editor 中替换占位符，勿将填写后的脚本提交仓库。
-- 使用 Authentication → Users 中核实的 UID。重复授权、未知 UID 均报错，不覆盖原记录。
insert into public.ll_access(user_id,enabled)
values ('<替换为已核实的用户UID>'::uuid,true)
returning enabled;
