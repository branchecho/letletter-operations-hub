import { useState, useEffect } from "react";
import { db } from "./client";
import defaults from "./defaultRules.json";

type Rule = {
  weight: number;
  enabled: boolean;
  required: boolean;
  types: string[];
};
type Config = {
  version: number;
  weekly_target: number;
  settings: {
    min_age_days?: number;
    fields: Record<string, Rule>;
    tolerance_cm: number;
  };
};
const demo: Config = {
  version: 1,
  weekly_target: 10,
  settings: { fields: defaults, tolerance_cm: 0.1 },
};
const labels: Record<string, string> = {
  productType: "Product Type · 商品大类",
  collections: "Collection · 商品系列",
  "custom.letter_height": "Letter Height · 实测高度",
  "custom.letter_size": "Letter Size · 尺寸组",
  "custom.letter_type": "Letter Type · 材质或工艺",
  "custom.backing_type": "Backing Type · 背面",
  "custom.letter_style": "Letter Style · 风格",
};
export function Classification({
  live,
  drafts,
}: {
  live: boolean;
  drafts: Record<string, Partial<Rule>>;
}) {
  const [cfg, set] = useState<Config | undefined>(live ? undefined : demo);
  const [status, msg] = useState("");
  const [busy, lock] = useState(false);
  useEffect(() => {
    if (!live || !db) return;
    let active = true;
    void db
      .from("ll_optimization_rules")
      .select("version,weekly_target,settings")
      .eq("active", true)
      .single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data?.settings?.fields) msg("未能读取评分规则");
        else set(data as Config);
      });
    return () => {
      active = false;
    };
  }, [live]);
  if (!cfg) return <section>{status || "正在读取规则…"}</section>;
  const { fields, tolerance_cm } = cfg.settings;
  const update = (k: string, r: Rule) => {
    msg("");
    set({
      ...cfg,
      settings: { ...cfg.settings, fields: { ...fields, [k]: r } },
    });
  };
  async function publish(c: Config) {
    lock(true);
    try {
      let version = c.version + 1;
      if (live) {
        if (!db) throw Error();
        const result = await db.rpc("ll_publish_rules", {
          expected: c.version,
          rules: c.settings.fields,
          tolerance: c.settings.tolerance_cm,
          target: c.weekly_target,
          min_days: c.settings.min_age_days ?? 14,
        });
        if (result.error) throw Error();
        version = result.data;
      }
      set({ ...c, version });
      msg(
        live
          ? "已保存新版本，下次同步生效"
          : "演示版本仅在本页有效，刷新后恢复",
      );
    } catch {
      msg("保存失败，请检查权限或刷新后重新编辑");
    } finally {
      lock(false);
    }
  }
  return (
    <section>
      <h3>
        分类与元字段 · 15 分 · v{cfg.version} {!live && "（演示）"}
      </h3>
      <p>
        仅启用且必填的适用项按相对权重折算。尺寸冲突只扣尺寸组，读取失败暂停出分。商品大类决定适用范围，材质或工艺单独检查完整性。
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void publish(cfg);
        }}
      >
        <fieldset
          disabled={busy}
          style={{ border: 0, padding: 0, minWidth: 0 }}
        >
          <header>
            <label>
              最低发布天数{" "}
              <input
                type="number"
                required
                min={0}
                max={3650}
                value={cfg.settings.min_age_days ?? 14}
                onChange={(e) =>
                  set({
                    ...cfg,
                    settings: {
                      ...cfg.settings,
                      min_age_days: Number(e.target.value),
                    },
                  })
                }
              />
            </label>
            <small>缺主图、标题或变体可提前推荐，仍须已发布。</small>
            <label>
              尺寸容差（cm）{" "}
              <input
                aria-label="尺寸容差"
                type="number"
                min="0"
                max="1"
                step="0.01"
                value={tolerance_cm}
                onChange={(e) =>
                  set({
                    ...cfg,
                    settings: {
                      ...cfg.settings,
                      tolerance_cm: Number(e.target.value),
                    },
                  })
                }
              />
            </label>
            <label>
              每周推荐上限{" "}
              <input
                type="number"
                min="1"
                max="100"
                value={cfg.weekly_target}
                onChange={(e) =>
                  set({ ...cfg, weekly_target: Number(e.target.value) })
                }
              />
            </label>
          </header>
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  {[
                    "字段",
                    "启用",
                    "必填",
                    "Patches",
                    "Stickers",
                    "Charms",
                    "权重",
                    "",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from(
                  new Set([
                    ...Object.keys(fields),
                    ...Object.keys(drafts).filter((k) => drafts[k]?.enabled),
                  ]),
                ).map((k) => {
                  const r = fields[k] ?? {
                    enabled: false,
                    required: false,
                    types: [],
                    weight: 0,
                  };
                  return (
                    <tr key={k}>
                      <td>{labels[k] || k}</td>
                      {(["enabled", "required"] as const).map((b) => (
                        <td key={b}>
                          <input
                            aria-label={k + " " + b}
                            type="checkbox"
                            checked={r[b]}
                            onChange={(e) =>
                              update(k, { ...r, [b]: e.target.checked })
                            }
                          />
                        </td>
                      ))}
                      {["Patches", "Stickers", "Charms"].map((t) => (
                        <td key={t}>
                          <input
                            aria-label={k + " " + t}
                            type="checkbox"
                            checked={r.types.includes(t)}
                            onChange={(e) =>
                              update(k, {
                                ...r,
                                types: e.target.checked
                                  ? [...r.types, t]
                                  : r.types.filter((x) => x !== t),
                              })
                            }
                          />
                        </td>
                      ))}
                      <td>
                        <input
                          aria-label={k + " 权重"}
                          style={{ width: 74 }}
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={r.weight}
                          onChange={(e) =>
                            update(k, { ...r, weight: Number(e.target.value) })
                          }
                        />
                      </td>
                      <td>
                        {drafts[k]?.types && (
                          <button
                            type="button"
                            onClick={() => update(k, { ...r, ...drafts[k] })}
                          >
                            载入草稿
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button
            type="submit"
            disabled={Object.values(fields).some(
              (r) => r.enabled && !r.types.length,
            )}
          >
            {live ? "保存为新规则版本" : "试用配置"}
          </button>{" "}
          <output>{status}</output>
        </fieldset>
      </form>
    </section>
  );
}
