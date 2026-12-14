import { createClient } from "@supabase/supabase-js";
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } =
  import.meta.env;
const configured =
  url === "https://yqdmbgfmjzlwvkvxkqev.supabase.co" &&
  /^sb_publishable_[\w-]+$/.test(key ?? "");
export const db = configured
  ? createClient(url, key, {
      auth: {
        storageKey: "ll-v1-auth",
        persistSession: true,
        autoRefreshToken: true,
        flowType: "pkce",
        detectSessionInUrl: false,
      },
    })
  : null;
const memory = new Map<string, string>();
// Share only PKCE verifiers across tabs. Recovery sessions never enter the dashboard.
export const recovery = configured
  ? createClient(url, key, {
      auth: {
        storageKey: "ll-v1-recovery",
        autoRefreshToken: false,
        detectSessionInUrl: false,
        flowType: "pkce",
        persistSession: true,
        storage: {
          getItem: (k) =>
            k.endsWith("-code-verifier")
              ? localStorage.getItem(k)
              : (memory.get(k) ?? null),
          setItem: (k, v) => {
            if (k.endsWith("-code-verifier")) localStorage.setItem(k, v);
            else memory.set(k, v);
          },
          removeItem: (k) => {
            if (k.endsWith("-code-verifier")) localStorage.removeItem(k);
            else memory.delete(k);
          },
        },
      },
    })
  : null;
export const redirectTo =
  location.origin === "http://127.0.0.1:5173"
    ? "http://127.0.0.1:5173/?recovery=1"
    : "https://branchecho.github.io/letletter-operations-hub/?recovery=1";
