import { useState, useEffect, useCallback } from "react";
import { db } from "./client";
import {
  classify,
  difference,
  type Live,
  groups as defaults,
  unassigned,
  validLabel,
  moveGroup,
  feed,
  status,
  catalog,
  productId,
  single,
  type Group,
  type Offer as BaseOffer,
} from "./adRules";
type Offer = BaseOffer & { imageLink?: string };
function Thumbnail({ url }: { url?: string }) {
  const [failed, fail] = useState(false);
  if (
    failed ||
    !url ||
    !/^https:\/\/(cdn\.shopify\.com|(?:www\.)?letletter\.com)\//i.test(url)
  )
    return <small>暂无图</small>;
  const image = new URL(url);
  image.searchParams.set("width", "128");
  return (
    <img
      loading="lazy"
      width={56}
      height={56}
      style={{ objectFit: "contain", borderRadius: 6 }}
      src={image.href}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => fail(true)}
    />
  );
}
const scope = "USD_106338910515";
const key = "ll.ads.groups.5920916704." + scope;
type Plan = {
  representatives?: Record<string, string>;
  custom: string[];
  rules: Record<string, string>;
};
function draft(): Plan {
  const raw = JSON.parse(localStorage.getItem(key) || "{}");
  const custom: string[] = Array.isArray(raw.custom)
    ? raw.custom.filter((v: unknown) => typeof v === "string" && validLabel(v))
    : [];
  const allowed = new Set<string>([...defaults, ...custom, unassigned]);
  return {
    custom,
    rules: Object.fromEntries(
      Object.entries(raw.rules || raw).filter(([, v]) =>
        allowed.has(String(v)),
      ),
    ) as Record<string, string>,
  };
}
export function AdGroups() {
  const [plan, change] = useState<Plan | null>(null);
  const [version, rev] = useState("");
  const [saving, lock] = useState(false);
  const [sync, say] = useState("正在读取云端分组…");
  const [legacy, legacySet] = useState<Plan | null>(() => {
    try {
      const d = draft();
      return d.custom.length || Object.keys(d.rules).length ? d : null;
    } catch {
      return null;
    }
  });
  const loadCloud = useCallback(async () => {
    const client = db;
    if (!client) return;
    try {
      const { data, error } = await client
        .from("ll_ads_plans")
        .select("plan,version")
        .maybeSingle();
      if (error) throw error;
      change(data?.plan ?? { custom: [], rules: {} });
      rev(data?.version ?? "");
      say("已读取云端分组");
    } catch {
      say("云端读取失败，请重试。");
      change(null);
    }
  }, []);
  useEffect(() => {
    void loadCloud();
  }, [loadCloud]);
  const { custom, rules } = plan ?? {
    custom: [],
    rules: {} as Record<string, string>,
  };
  const groups = [...new Set([...defaults, "Single Letters", ...custom])];
  const [name, edit] = useState("");
  const [note, notify] = useState("");
  const [live, showLive] = useState<Record<string, Live>>({});
  const [checking, checkMsg] = useState("");
  const [tick, refresh] = useState(0);
  const [rows, set] = useState<Offer[]>([]);
  const [msg, info] = useState("");
  const [busy, loading] = useState(false);
  const [q, query] = useState("");
  const [filter, choose] = useState("");

  const [pick, select] = useState(new Set<string>());
  const [limit, more] = useState(50);
  const [target, assign] = useState<Group>("Priority");
  const read = useCallback(async () => {
    const client = db;
    if (!client) return info("请使用已登录的在线工作台");
    loading(true);
    info("正在读取 Merchant Center 快照…");
    showLive({});
    set([]);
    select(new Set());
    try {
      const source = () =>
        client
          .from("ll_channel_data")
          .select("id,day,payload")
          .eq("source", "merchant")
          .eq("report", "products");
      const latest = await source().order("day", { ascending: false }).limit(1);
      const day = latest.data?.[0]?.day;
      if (latest.error || !day) throw Error();
      const list: Offer[] = [];
      for (let start = 0; ; start += 500) {
        const { data, error } = await source()
          .eq("day", day)
          .order("id")
          .range(start, start + 499);
        if (error || !data) throw Error();
        for (const { payload: p } of data) {
          if (
            p.feedLabel === scope &&
            p.language === "en" &&
            typeof p.offer === "string" &&
            p.id?.startsWith("accounts/5920916704/")
          )
            list.push(p);
        }
        if (data.length < 500) break;
      }
      if (new Set(list.map((p) => p.offer.toLowerCase())).size !== list.length)
        throw Error();
      set(list);
      info(day + " · 英文 USD · " + list.length + " 个变体");
    } catch {
      info("读取失败或快照不完整，请重新采集后再试。");
    } finally {
      loading(false);
    }
  }, []);
  useEffect(() => {
    void read();
  }, [read]);

  const { byProduct, representatives } = catalog(
    rows,
    rules,
    plan?.representatives,
  );
  const primary = new Set(representatives);
  const [allVariants, mode] = useState(false);
  const group = (p: Offer) =>
    rules[p.offer] ||
    (!primary.has(p)
      ? single(p)
        ? "Single Letters"
        : unassigned
      : classify(p));
  const pendingSingle = (p: Offer) =>
    group(p) === "Single Letters" && !rules[p.offer];
  const pool =
    allVariants || filter === "Excluded" || filter === "Single Letters"
      ? rows
      : representatives;
  const matching = pool.filter(
    (p) =>
      (!filter || group(p) === filter) &&
      ((p.title || "") + " " + p.offer)
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const selected = matching.filter((p) => pick.has(p.offer));
  const priority = representatives.filter((p) => group(p) === "Priority");
  function designate(p: Offer, v: Offer) {
    const id = productId(p);
    const next = { ...rules };
    if (p !== v) {
      if (classify(p) === "Priority") next[p.offer] = unassigned;
      else delete next[p.offer];
      next[v.offer] = group(p);
    }
    void save(
      {
        custom,
        rules: next,
        representatives: { ...plan?.representatives, [id]: v.offer },
      },
      group(p),
      "代表变体已保存。原 Shopify 标签不会自动清除。",
    );
  }
  function switchTo(g: string) {
    report("");
    checkMsg("");
    choose(g);
    if (g === "Single Letters" || g === "Excluded") assign(g);
    else if (target === "Single Letters" || target === "Excluded")
      assign("Priority");
    query("");
    more(50);
    select(new Set());
    edit("");
    notify("");
  }
  async function save(
    next: Plan,
    view: string,
    message: string,
    importing = false,
  ) {
    const client = db;
    if (!client || !plan || saving) return;
    lock(true);
    try {
      next = { representatives: plan.representatives, ...next };
      const table = client.from("ll_ads_plans");
      const op = version
        ? table
            .update({ plan: next, version: crypto.randomUUID() })
            .eq("version", version)
        : table.insert({ plan: next });
      const { data, error } = await op.select("version").single();
      if (error || !data) throw Error();
      change(next);
      rev(data.version);
      switchTo(view);
      if (view === "Single Letters" || next.custom.includes(view)) assign(view);
      else if (![...defaults, ...next.custom].includes(target))
        assign("Priority");
      notify(message);
      say("已保存到云端");
      if (importing) {
        legacySet(null);
        try {
          localStorage.removeItem(key);
        } catch {
          /* keep backup */
        }
      }
    } catch {
      say("保存失败或其他设备已更新。请重新读取云端分组后再试。");
    } finally {
      lock(false);
    }
  }
  function mergeLocal() {
    if (
      !legacy ||
      !plan ||
      !window.confirm(
        "将旧浏览器的分组并入云端，同一变体以本机记录为准。确定导入？",
      )
    )
      return;
    void save(
      {
        custom: [...new Set([...custom, ...legacy.custom])],
        rules: { ...rules, ...legacy.rules },
      },
      "",
      "本机分组已导入。",
      true,
    );
  }
  function manage(action: "add" | "rename" | "delete") {
    const removing = action === "delete";
    const next = removing ? unassigned : name.trim();
    if (action !== "add" && !custom.includes(filter)) return;
    if (
      !removing &&
      (!validLabel(next) ||
        groups.some((g) => g.toLowerCase() === next.toLowerCase()))
    )
      return notify(
        "请输入不重复的组名，以中文、字母或数字开头，限 100 字，支持空格、&、括号、点、短横线和下划线。",
      );
    if (
      removing &&
      !window.confirm(
        "删除分组「" +
          filter +
          "」？组内变体将移至未分组，Shopify 商品和 Google 标签不变。",
      )
    )
      return;
    const updated =
      action === "add"
        ? [...custom, next]
        : custom.flatMap((g) => (g !== filter ? [g] : removing ? [] : [next]));
    save(
      {
        custom: updated,
        rules: action === "add" ? rules : moveGroup(rules, filter, next),
      },
      next,
      removing
        ? "分组已删除，原成员已移到未分组。"
        : "已保存。点击所有商品，勾选变体后移入目标组。",
    );
  }
  function update(dest: string) {
    const next = { ...rules };
    if (dest === "Single Letters" && selected.some((p) => !single(p))) {
      notify("Single Letters 只接受单字母变体。");
      return;
    }
    if (
      dest &&
      dest !== unassigned &&
      dest !== "Excluded" &&
      dest !== "Single Letters" &&
      (new Set(selected.map(productId)).size !== selected.length ||
        selected.some((p) => !primary.has(p)))
    ) {
      notify("请在主商品视图展开商品，先设为代表，再移入推广组。");
      return;
    }
    for (const p of selected) {
      if (!dest) {
        delete next[p.offer];
        if (plan?.representatives?.[productId(p)] === p.offer) {
          for (const v of byProduct.get(productId(p)) ?? [])
            if (classify(v) === "Priority" && next[v.offer] === unassigned)
              delete next[v.offer];
        }
      } else next[p.offer] = dest;
    }
    save(
      {
        custom,
        rules: next,
        representatives: Object.fromEntries(
          Object.entries(plan?.representatives ?? {}).filter(
            ([, id]) => dest || !selected.some((p) => p.offer === id),
          ),
        ),
      },
      dest,
      "已更新 " + selected.length + " 个变体。",
    );
  }
  const counts = new Map<string, number>();
  for (const p of allVariants ? rows : representatives)
    counts.set(group(p), (counts.get(group(p)) || 0) + 1);
  const [result, report] = useState("");

  const inspect = useCallback(async (ids: string[], revision: string) => {
    const client = db;
    if (!client) throw Error("请登录");
    const { data, error } = await client.functions.invoke("sync-ad-labels", {
      body: {
        action: "inspect",
        version: revision,
        items: ids.map((offer) => ({ offer })),
      },
    });
    if (
      error ||
      !data?.ok ||
      !Array.isArray(data.states) ||
      data.states.length !== ids.length ||
      data.states.some(
        (v: Live, i: number) =>
          v.offer !== ids[i] ||
          typeof v.active !== "boolean" ||
          (v.value !== null && typeof v.value !== "string"),
      )
    )
      throw Error(data?.message || "Shopify 核验失败");
    return Object.fromEntries(
      (data.states as Live[]).map((v) => [v.offer, v]),
    ) as Record<string, Live>;
  }, []);
  const pageIds = JSON.stringify(matching.slice(0, limit).map((p) => p.offer));
  useEffect(() => {
    if (saving || !version || pageIds === "[]") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const ids: string[] = JSON.parse(pageIds);
      checkMsg(tick ? "正在刷新 Shopify…" : "正在读取 Shopify…");
      try {
        for (let i = 0; i < ids.length; i += 50) {
          const states = await inspect(ids.slice(i, i + 50), version);
          if (cancelled) return;
          showLive((old) => ({ ...old, ...states }));
        }
        checkMsg("当前列表核验于 " + new Date().toLocaleTimeString());
      } catch (e) {
        if (!cancelled) {
          showLive({});
          checkMsg(e instanceof Error ? e.message : "读取失败");
        }
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pageIds, version, saving, tick, inspect]);
  const scopeRows = selected.length ? selected : matching;
  const eligible = (p: Offer) =>
    group(p) !== unassigned &&
    !pendingSingle(p) &&
    p.customLabels?.length === 5;
  async function pushLabels(changed = false) {
    const client = db;
    if (!client || saving || !version) return;
    const batch = changed ? scopeRows.filter(eligible) : selected;
    if (!batch.length || (!changed && batch.length > 25)) return;
    lock(true);
    report("同步前正在核对 Shopify…");
    let done = 0;
    try {
      let todo = batch;
      let summary = "";
      if (changed) {
        const current: Record<string, Live> = {};
        for (let i = 0; i < batch.length; i += 50) {
          Object.assign(
            current,
            await inspect(
              batch.slice(i, i + 50).map((p) => p.offer),
              version,
            ),
          );
          report("核验 " + Object.keys(current).length + " / " + batch.length);
        }
        showLive((old) => ({ ...old, ...current }));
        todo = batch.filter(
          (p) => difference(p, group(p), current[p.offer]) === "待写入",
        );
        const same = batch.filter(
          (p) => difference(p, group(p), current[p.offer]) === "已匹配",
        ).length;
        summary =
          "已匹配 " +
          same +
          "，其他跳过 " +
          (scopeRows.length - same - todo.length) +
          "。";
        if (!todo.length) {
          report("没有可安全写入的变更。" + summary);
          return;
        }
      }
      const items = todo.map((p) => ({
        offer: p.offer,
        label: group(p),
        previous: p.customLabels?.[0] ?? null,
      }));
      const replacing = items.filter(
        (x) => x.previous && x.previous !== x.label,
      );
      if (
        changed ||
        replacing.length ||
        items.some((x) => x.label === "Excluded")
      ) {
        const totals = new Map<string, number>();
        for (const x of items)
          totals.set(x.label, (totals.get(x.label) || 0) + 1);
        const msg =
          (selected.length ? "所选" : "当前筛选全部（含后续页）") +
          "，拟同步 " +
          items.length +
          " 个变体到 Shopify。" +
          summary +
          "\n" +
          [...totals].map(([k, n]) => k + " × " + n).join("，") +
          "\n替换已有标签 " +
          replacing.length +
          " 个。\n" +
          replacing
            .slice(0, 15)
            .map((x) => x.offer + " " + x.previous + " → " + x.label)
            .join("\n") +
          (replacing.length > 15
            ? "\n另有 " + (replacing.length - 15) + " 个替换项"
            : "");
        if (!window.confirm(msg)) {
          report("已取消，未写入。");
          return;
        }
      }
      for (let i = 0; i < items.length; i += 25) {
        const part = items.slice(i, i + 25);
        report("同步中，已核验 " + done + " / " + items.length);
        const { data, error } = await client.functions.invoke(
          "sync-ad-labels",
          { body: { version, items: part } },
        );
        if (error || !data?.ok)
          throw Error(data?.message || "结果未确认，请重新核验");
        done += part.length;
        showLive((old) => ({
          ...old,
          ...Object.fromEntries(
            part.map((x) => [
              x.offer,
              { offer: x.offer, value: x.label, active: true },
            ]),
          ),
        }));
        report(
          changed
            ? "Shopify 已核验 " +
                done +
                " 个变更项。" +
                summary +
                " Merchant Center 以新快照为准。"
            : data.message,
        );
      }
      select(new Set());
    } catch (e) {
      report(
        "已确认 " +
          done +
          " 个，已停止。" +
          (e instanceof Error ? e.message : "请刷新后核对"),
      );
    } finally {
      lock(false);
    }
  }
  function download() {
    try {
      const url = URL.createObjectURL(
        new Blob([feed(selected, group)], {
          type: "text/tab-separated-values;charset=utf-8",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "letletter-labels.txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      info("请取消勾选冲突或无效的商品后再导出");
    }
  }
  return (
    <section
      style={{
        background: "white",
        padding: 20,
        borderRadius: 14,
        minWidth: 0,
      }}
    >
      <h3>投放分组</h3>
      <p>
        分组自动保存到云端。勾选变体并点击同步才会写入 Shopify 的 Google 标签
        0。不会修改出价、价格或库存。
      </p>
      <button type="button" disabled={busy || saving} onClick={read}>
        刷新商品快照
      </button>{" "}
      <output>{msg}</output>
      <p>
        <output>{saving ? "正在保存…" : sync}</output>{" "}
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            switchTo("");
            assign("Priority");
            change(null);
            void loadCloud();
          }}
        >
          重新读取云端分组
        </button>{" "}
        {legacy && (
          <button type="button" disabled={!plan || saving} onClick={mergeLocal}>
            导入旧版本机分组
          </button>
        )}
      </p>
      {rows.length > 0 && plan && (
        <fieldset
          disabled={saving}
          style={{ border: 0, padding: 0, minWidth: 0 }}
        >
          <div style={{ background: "#f6f2fc", padding: 14, borderRadius: 10 }}>
            {representatives.length} 款商品 · {rows.length} 个变体　｜　Priority
            计划 {priority.length} 款 · Merchant Center 快照匹配{" "}
            {priority.filter((p) => status(p, "Priority") === "已匹配").length}{" "}
            款（非 Ads 实时数据）
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              marginBlock: 16,
            }}
          >
            {["", ...groups, unassigned].map((g) => (
              <button
                type="button"
                key={g}
                aria-pressed={filter === g}
                style={
                  filter === g ? { background: "#7836b4", color: "white" } : {}
                }
                onClick={() => switchTo(g)}
              >
                {g || (allVariants ? "所有变体" : "所有商品")} ·{" "}
                {g === "Single Letters" || g === "Excluded"
                  ? rows.filter((p) => group(p) === g).length
                  : g
                    ? counts.get(g) || 0
                    : allVariants
                      ? rows.length
                      : representatives.length}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <input
              value={name}
              aria-label="组名"
              placeholder="输入新组名"
              onChange={(e) => edit(e.target.value)}
            />
            <button type="button" onClick={() => manage("add")}>
              新建分组
            </button>
            {custom.includes(filter) && (
              <>
                <button type="button" onClick={() => manage("rename")}>
                  重命名当前组
                </button>
                <button type="button" onClick={() => manage("delete")}>
                  删除当前组
                </button>
              </>
            )}
          </div>
          <p>
            内置组由自动规则维护。选择自建组可改名或删除。移出分组只会把变体移至未分组。
          </p>
          <p>
            <label>
              <input
                type="checkbox"
                checked={allVariants}
                onChange={(e) => {
                  mode(e.target.checked);
                  switchTo("");
                }}
              />{" "}
              显示全部变体
            </label>
          </p>
          <p>
            默认每款展示一个代表变体，优先 A–Z 套装。Single Letters 和 Excluded
            按变体计数。展开商品可更换代表。
          </p>
          {filter === "Single Letters" && (
            <p>
              单字母默认不参与同步。如需投放，先移入所选组并保存，再勾选同步。
            </p>
          )}
          <output style={{ color: "#7836b4" }}>{note}</output>
          <p>
            <input
              style={{ width: "min(100%,420px)" }}
              aria-label="组内搜索"
              placeholder="搜索当前列表，查其他规格请勾选显示全部变体"
              value={q}
              onChange={(e) => {
                query(e.target.value);
                select(new Set());
                more(50);
              }}
            />
          </p>
          <p>
            匹配 {new Set(matching.map((p) => p.offer.split("_")[2])).size}{" "}
            款商品 · {matching.length} 个变体 · 已选 {selected.length}　
            <button
              type="button"
              onClick={() => select(new Set(matching.map((p) => p.offer)))}
            >
              全选匹配项（含后续页）
            </button>{" "}
            <button type="button" onClick={() => select(new Set())}>
              清空选择
            </button>
          </p>
          <select
            aria-label="目标组"
            value={target}
            onChange={(e) => assign(e.target.value as Group)}
          >
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>{" "}
          <button
            type="button"
            disabled={!selected.length}
            onClick={() => update(target)}
          >
            移入所选组
          </button>{" "}
          <button
            type="button"
            disabled={!selected.length}
            onClick={() => update("")}
          >
            恢复自动
          </button>{" "}
          <button
            type="button"
            disabled={!selected.length}
            onClick={() => update(unassigned)}
          >
            移出分组
          </button>{" "}
          <button
            type="button"
            disabled={
              !selected.length ||
              selected.some((p) => pendingSingle(p)) ||
              selected.some((p) => group(p) === unassigned)
            }
            onClick={download}
          >
            导出补充数据源
          </button>
          <button
            type="button"
            disabled={
              !version ||
              !selected.length ||
              selected.length > 25 ||
              selected.some((p) => pendingSingle(p)) ||
              selected.some(
                (p) => group(p) === unassigned || p.customLabels?.length !== 5,
              )
            }
            style={{ background: "#7836b4", color: "white" }}
            onClick={() => void pushLabels()}
          >
            同步所选到 Shopify（{selected.length}）
          </button>
          <p>
            手动同步每批最多 25 个变体。未分组不会清空 Shopify 标签。Google
            &amp; YouTube 渠道同步后，请刷新商品快照核对。
          </p>
          <button
            type="button"
            disabled={!version || !scopeRows.some(eligible)}
            onClick={() => void pushLabels(true)}
            style={{ background: "#7836b4", color: "white" }}
          >
            仅同步有变更的商品
          </button>{" "}
          <button
            type="button"
            disabled={!version}
            onClick={() => {
              showLive({});
              refresh((t) => t + 1);
            }}
          >
            刷新 Shopify 状态
          </button>{" "}
          <small>{checking}</small>
          <p>
            范围：{selected.length ? "已选" : "当前筛选全部（含后续页）"}{" "}
            {scopeRows.length}{" "}
            个变体。先核对，再确认，分批写入。跳过已匹配、未分组、未指定的单字母及两端不一致项。
          </p>
          {filter === "Excluded" && (
            <p>
              Excluded 只写入标签。请在 Google Ads
              将此标签的产品组设为排除。按变体生效，整款停投需在全部变体视图选择所有规格。
            </p>
          )}
          <output>{result}</output>
          <p>
            仅使用 Custom Label
            0。未采集表示快照不含标签，上传前请核对原值。已有不同标签的商品禁止导出。
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th>选择</th>
                  <th>图片</th>
                  <th>商品 / 变体</th>
                  <th>计划分组</th>
                  <th>Shopify 标签 0</th>
                  <th>Merchant Center 快照</th>
                  <th>Google 核对</th>
                </tr>
              </thead>
              <tbody>
                {matching.slice(0, limit).map((p) => (
                  <tr key={p.offer}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={p.offer}
                        checked={pick.has(p.offer)}
                        onChange={() => {
                          const next = new Set(pick);
                          if (!next.delete(p.offer)) next.add(p.offer);
                          select(next);
                        }}
                      />
                    </td>
                    <td>
                      <Thumbnail key={p.imageLink} url={p.imageLink} />
                    </td>
                    <td>
                      {p.title}
                      <br />
                      <small>{p.offer}</small>
                      {primary.has(p) &&
                        byProduct.get(productId(p))!.length > 1 && (
                          <details>
                            <summary
                              style={{ cursor: "pointer", color: "#7836b4" }}
                            >
                              查看 {byProduct.get(productId(p))!.length} 个变体
                            </summary>
                            {byProduct.get(productId(p))!.map((v) => (
                              <p key={v.offer}>
                                {v.title} · {v.offer.split("_").pop()} · Google{" "}
                                {v.customLabels?.[0] || "—"}{" "}
                                {v === p ? (
                                  "当前代表"
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => designate(p, v)}
                                  >
                                    设为代表
                                  </button>
                                )}
                              </p>
                            ))}
                          </details>
                        )}
                    </td>
                    <td>
                      {group(p)}
                      {rules[p.offer] ? " · 手动" : ""}
                    </td>
                    <td>
                      {live[p.offer]?.value || "—"}
                      <br />
                      <small
                        style={{
                          color:
                            live[p.offer]?.active &&
                            live[p.offer].value === group(p)
                              ? "#13734b"
                              : "#78511e",
                        }}
                      >
                        {pendingSingle(p)
                          ? "未指定"
                          : difference(p, group(p), live[p.offer])}
                      </small>
                    </td>
                    <td>{p.customLabels?.[0] || "—"}</td>
                    <td>
                      {group(p) === unassigned
                        ? "不参与导出"
                        : live[p.offer]?.active &&
                            live[p.offer].value === group(p) &&
                            status(p, group(p)) !== "已匹配"
                          ? "待新快照核验"
                          : status(p, group(p))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {matching.length > limit && (
            <button type="button" onClick={() => more(limit + 50)}>
              显示更多
            </button>
          )}
        </fieldset>
      )}
    </section>
  );
}
