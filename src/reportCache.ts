// Only for read-only report data. Never cache auth decisions, credentials or failures.
const prefix = "ll-report-v1:";
const age = 30 * 60 * 1000;
const hot = new Map<string, { expires: number; promise: Promise<unknown> }>();
const views = new Map<string, { data: unknown; expires: number }>();
export function lastView<T>(key: string): T | undefined {
  const v = views.get(key);
  if (owner && v && v.expires > Date.now()) return v.data as T;
}
export function rememberView(key: string, data: unknown) {
  if (!owner) return;
  if (views.size >= 5) views.delete(views.keys().next().value as string);
  views.set(key, { data, expires: Date.now() + 60_000 });
}
let owner = "",
  generation = 0;
function keys() {
  const found: string[] = [];
  for (let i = 0; i < sessionStorage.length; i++) {
    const k = sessionStorage.key(i);
    if (k?.startsWith(prefix)) found.push(k);
  }
  return found;
}
export function clearReports() {
  generation++;
  views.clear();
  hot.clear();
  try {
    for (const k of keys()) sessionStorage.removeItem(k);
  } catch {
    /* storage may be disabled */
  }
}
export function endReports() {
  owner = "";
  clearReports();
}
export function startReports(id: string) {
  generation++;
  views.clear();
  hot.clear();
  owner = id;
  try {
    for (const k of keys()) {
      const item = JSON.parse(sessionStorage.getItem(k) ?? "null");
      if (item?.owner !== id || !(item.expires > Date.now()))
        sessionStorage.removeItem(k);
    }
  } catch {
    clearReports();
  }
}

async function store(
  key: string,
  version: string,
  expires: number,
  data: unknown,
  epoch: number,
) {
  try {
    const stream = new Blob([JSON.stringify(data)])
      .stream()
      .pipeThrough(new CompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    if (bytes.length > 1500000 || generation !== epoch || !owner) return;
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192)
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const payload = JSON.stringify({
      owner,
      expires,
      version,
      body: btoa(text),
    });
    // Evict only this app's entries when the per-tab quota is reached.
    for (const k of [...keys(), null]) {
      try {
        sessionStorage.setItem(key, payload);
        return;
      } catch {
        if (k) sessionStorage.removeItem(k);
      }
    }
  } catch {
    /* fall back to memory */
  }
}
async function restore<T>(key: string, version: string) {
  try {
    const record = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      record?.owner !== owner ||
      record.version !== version ||
      !(record.expires > Date.now())
    )
      return;
    const bytes = Uint8Array.from(atob(record.body), (s) => s.charCodeAt(0));
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    return (await new Response(stream).json()) as T;
  } catch {
    return;
  }
}
export function report<T>(
  key: string,
  version: string,
  loader: () => Promise<T>,
  persist = true,
): Promise<T> {
  if (!owner || !version) return loader();
  const id = JSON.stringify([key, version]),
    epoch = generation;
  const existing = hot.get(id);
  if (existing && existing.expires > Date.now())
    return existing.promise as Promise<T>;
  const expires = Date.now() + (persist ? age : 60000);
  const promise = (async () => {
    if (persist) {
      const prior = await restore<T>(prefix + key, version);
      if (prior !== undefined && epoch === generation) return prior;
    }
    if (epoch !== generation) throw Error("Expired request");
    const data = await loader();
    if (persist && epoch === generation)
      void store(prefix + key, version, expires, data, epoch);
    return data;
  })();
  if (hot.size >= 20) hot.delete(hot.keys().next().value as string);
  hot.set(id, { expires, promise });
  void promise.catch(() => {
    if (hot.get(id)?.promise === promise) hot.delete(id);
  });
  return promise;
}
