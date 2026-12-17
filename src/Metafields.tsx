import { useEffect, useState } from "react";
import { db } from "./client";
import { Table } from "./Table";
import { Classification } from "./Classification";
type Draft = {
  types: string[];
  required: boolean;
  enabled: boolean;
  weight: number;
};
type Field = {
  namespace: string;
  key: string;
  definition: {
    id?: string;
    name: string;
    type: string;
    description: string;
    validations: unknown[];
  };
  total: number;
  filled: number;
  unresolved: number;
  examples: unknown[];
  checked_at: string;
  draft: Partial<Draft>;
};
const blank: Draft = { types: [], required: false, enabled: false, weight: 0 };
const label = (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x));
const id = (f: Field) => f.namespace + "." + f.key;
export function Metafields({ live }: { live: boolean }) {
  const [fields, setFields] = useState<Field[]>([]),
    [current, choose] = useState<Field>(),
    [rule, setRule] = useState(blank),
    [status, setStatus] = useState("正在读取…"),
    [busy, lock] = useState(false);
  useEffect(() => {
    if (!live || !db) return;
    let active = true;
    const client = db;
    async function load() {
      const rows: Field[] = [];
      for (let start = 0; ; start += 500) {
        const { data, error } = await client
          .from("ll_fields")
          .select(
            "namespace,key,definition,total,filled,examples,unresolved,checked_at,draft",
          )
          .order("namespace")
          .order("key")
          .range(start, start + 499);
        if (!active) return;
        if (error || !data) {
          setStatus("读取失败，请检查数据库迁移及业务授权");
          return;
        }
        rows.push(...(data as Field[]));
        if (data.length < 500) break;
      }
      setFields(rows);
      setStatus(rows.length ? "" : "暂无同步数据");
    }
    void load().catch(() => {
      if (active) setStatus("网络异常，读取失败");
    });
    return () => {
      active = false;
    };
  }, [live]);
  async function save() {
    if (!current || !db) return;
    lock(true);
    try {
      const { error } = await db
        .from("ll_fields")
        .update({ draft: rule })
        .eq("namespace", current.namespace)
        .eq("key", current.key)
        .eq("checked_at", current.checked_at)
        .select("key")
        .single();
      if (error) throw error;
      setFields(fields.map((f) => (f === current ? { ...f, draft: rule } : f)));
      choose(undefined);
      setStatus("草稿已保存，未计分");
    } catch {
      setStatus("保存失败，请刷新后检查字段及权限");
    } finally {
      lock(false);
    }
  }
  return (
    <>
      {!live && (import.meta.env.DEV || import.meta.env.MODE==="local-preview") && (
        <section>
          <a href="#/8/preview">查看 V1.2 异常中心演示 →</a>　
          <a href="#/1/preview">每周推荐演示 →</a>
        </section>
      )}
      <Classification
        live={live}
        drafts={Object.fromEntries(fields.map((f) => [id(f), f.draft]))}
      />
      <section>
        <h3>商品元字段 · 只读分析</h3>
        <p>
          覆盖率按全部商品统计，含已填的零值和
          false。下方规则草稿需先载入上方配置，再保存新版本才生效。
        </p>
        <output>{!live ? "演示模式 · 未加载真实店铺数据" : status}</output>
        {fields.length > 0 && (
          <p>
            {fields.length} 个字段 · {fields[0].total} 款商品 ·{" "}
            {new Date(fields[0].checked_at).toLocaleString()}
          </p>
        )}
      </section>
      {current && (
        <section style={{ overflowWrap: "anywhere" }}>
          <h3>{id(current)} · 检测草稿</h3>
          <p>
            {current.definition.description || "无描述"} · 验证规则{" "}
            {JSON.stringify(current.definition.validations)}
          </p>
          <p>
            示例 {current.examples.map(label).join(" / ") || "暂无可解析示例"}
          </p>
          <div
            style={{
              display: "flex",
              gap: 14,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            {["Patches", "Stickers", "Charms"].map((t) => (
              <label key={t}>
                <input
                  type="checkbox"
                  checked={rule.types.includes(t)}
                  onChange={(e) =>
                    setRule({
                      ...rule,
                      types: e.target.checked
                        ? [...rule.types, t]
                        : rule.types.filter((x) => x !== t),
                    })
                  }
                />
                {t}
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={(e) =>
                  setRule({ ...rule, enabled: e.target.checked })
                }
              />
              参与检测
            </label>
            <label>
              <input
                type="checkbox"
                checked={rule.required}
                onChange={(e) =>
                  setRule({ ...rule, required: e.target.checked })
                }
              />
              必填
            </label>
            <label>
              权重{" "}
              <input
                type="number"
                min={0}
                max={100}
                value={rule.weight}
                onChange={(e) =>
                  setRule({ ...rule, weight: Number(e.target.value) })
                }
              />
            </label>
            <button
              type="button"
              disabled={
                busy ||
                !Number.isInteger(rule.weight) ||
                rule.weight < 0 ||
                rule.weight > 100 ||
                ((rule.enabled || rule.required) && !rule.types.length)
              }
              onClick={save}
            >
              保存草稿
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => choose(undefined)}
            >
              取消
            </button>
          </div>
        </section>
      )}
      {fields.length > 0 && (
        <Table
          filter="数据类型"
          rows={fields.map((f) => ({
            字段名称: f.definition.name,
            Namespace: f.namespace,
            Key: f.key,
            数据类型: f.definition.type,
            来源: f.definition.id ? "定义" : "仅商品值",
            已填: f.filled,
            未填: f.total - f.filled,
            覆盖率: f.total
              ? ((100 * f.filled) / f.total).toFixed(2) + "%"
              : "—",
            引用未解析: f.unresolved,
            示例: f.examples.length ? label(f.examples[0]).slice(0, 50) : "—",
            检测草稿: f.draft.enabled ? "参与" : "关闭",
            适用类型: f.draft.types?.join(", ") || "无",
            必填: f.draft.required ? "是" : "否",
            权重: f.draft.weight ?? 0,
          }))}
          action={(r) => (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const f = fields.find(
                  (x) => x.namespace === r.Namespace && x.key === r.Key,
                );
                choose(f);
                setRule({ ...blank, ...f?.draft });
                setStatus("");
              }}
            >
              详情与规则
            </button>
          )}
        />
      )}
    </>
  );
}
