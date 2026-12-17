import { endReports, startReports } from "./reportCache";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Eye, EyeOff, Mail } from "lucide-react";
import { db, recovery, redirectTo } from "./client";
import "./auth.css";
const query = new URLSearchParams(location.search);
const resetting = query.get("recovery") === "1";
const code = query.get("code");
const safeRoute =
  /^#\/\d+(\/\d+){0,3}$/.test(location.hash) ||
  ((import.meta.env.DEV || import.meta.env.MODE === "local-preview") &&
    import.meta.env.VITE_DATA_MODE !== "live" &&
    ["#/8/preview", "#/1/preview", "#/1/preview/example"].includes(
      location.hash,
    ));
if (location.search || !safeRoute)
  history.replaceState(
    null,
    "",
    location.pathname + (!resetting && safeRoute ? location.hash : ""),
  );
type State =
  | "checking"
  | "login"
  | "forgot"
  | "reset"
  | "denied"
  | "error"
  | "ready"
  | "locked";
const offline = "网络异常，无法连接认证服务，请检查网络后重试。";
const invalid = "重置链接已失效或缺少验证信息，请在原浏览器重新申请。";
function message(error: unknown, other: string) {
  const e = error as { status?: number; name?: string };
  return e.status === 429
    ? "请求过于频繁，请稍后重试。"
    : !navigator.onLine ||
        e.status === 0 ||
        e.name === "AuthRetryableFetchError" ||
        error instanceof TypeError
      ? offline
      : other;
}
export function Auth({
  children,
}: {
  children: (uid: string, logout: () => void) => ReactNode;
}) {
  const [state, set] = useState<State>("checking"),
    [uid, user] = useState(""),
    [msg, say] = useState(""),
    [busy, wait] = useState(false),
    [visible, show] = useState(false),
    [email, mail] = useState("");
  const verified = useRef("");
  const generation = useRef(0),
    blocked = useRef(resetting);
  const exit = useCallback(async (text = "") => {
    if (!db) return;
    verified.current = "";
    endReports();
    blocked.current = true;
    generation.current++;
    set("checking");
    user("");
    show(false);
    try {
      const { error } = await db.auth.signOut({ scope: "local" });
      if (error) throw error;
      history.replaceState(null, "", location.pathname);
      blocked.current = false;
      set("login");
      say(text);
    } catch {
      set("locked");
      say("退出尚未完成，当前界面已锁定，请联网后重试退出。");
    }
  }, []);
  useEffect(() => {
    const client = db;
    if (!client || !recovery) return;
    let active = true,
      timer: number;
    function check(id: string) {
      if (!client || blocked.current || !active) return;
      const n = ++generation.current;
      const silent = verified.current === id;
      if (!silent) {
        if (verified.current) endReports();
        verified.current = "";
        set("checking");
        say("");
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (!active || n !== generation.current) return;
        try {
          const { data, error } = await client.auth.getUser();
          if (n !== generation.current) return;
          if (
            error ||
            !data.user ||
            data.user.id !== id ||
            data.user.is_anonymous
          ) {
            if (error && message(error, "") === offline) throw error;
            void exit("登录已失效，请重新登录。");
            return;
          }
          const result = await client
            .from("ll_access")
            .select("user_id,enabled")
            .eq("user_id", id)
            .eq("enabled", true)
            .maybeSingle();
          if (n !== generation.current) return;
          if (result.error) {
            verified.current = "";
            endReports();
            set("error");
            say(
              result.status === 0
                ? offline
                : "业务权限验证失败，请检查 ll_access 配置或稍后重试。",
            );
            return;
          }
          if (result.data?.user_id !== id || result.data.enabled !== true) {
            verified.current = "";
            endReports();
            set("denied");
            say("当前账号尚未获得 LetLetter 访问权限。");
            return;
          }
          if (!silent) startReports(id);
          verified.current = id;
          user(id);
          set("ready");
        } catch {
          if (n === generation.current) {
            verified.current = "";
            endReports();
            set("error");
            say(offline);
          }
        }
      }, 0);
    }
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (!active || blocked.current) return;
      if (!session) {
        verified.current = "";
        endReports();
        generation.current++;
        set("login");
        user("");
        if (event === "SIGNED_OUT") say("会话已结束，请重新登录。");
        return;
      }
      check(session.user.id);
    });
    if (resetting) {
      const fail = () => {
        if (active) void exit(invalid);
      };
      if (!code) fail();
      else
        void recovery.auth
          .exchangeCodeForSession(code)
          .then(({ data, error }) => {
            if (!active) return;
            if (
              error ||
              !data.session ||
              !("redirectType" in data) ||
              data.redirectType !== "recovery"
            )
              fail();
            else set("reset");
          })
          .catch(fail);
    }
    function recheck() {
      if (blocked.current || document.hidden) return;
      const n = generation.current;
      void client?.auth.getSession().then(({ data, error }) => {
        if (!active || n !== generation.current) return;
        if (error) {
          verified.current = "";
          endReports();
          set("error");
          say(offline);
        } else if (data.session) check(data.session.user.id);
        else {
          verified.current = "";
          endReports();
          set((s) => (s === "ready" ? "login" : s));
        }
      });
    }
    function lock() {
      if (!blocked.current) {
        generation.current++;
        verified.current = "";
        endReports();
        set("error");
        say(offline);
      }
    }
    window.addEventListener("offline", lock);
    window.addEventListener("online", recheck);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      active = false;
      generation.current++;
      clearTimeout(timer);
      subscription.unsubscribe();
      window.removeEventListener("offline", lock);
      window.removeEventListener("online", recheck);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [exit]);
  const reset = state === "reset",
    forgot = state === "forgot";
  if (state === "ready" && db && uid) return children(uid, () => void exit());
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db || !recovery || busy) return;
    const values = new FormData(e.currentTarget),
      password = String(values.get("password") ?? "");
    wait(true);
    say("");
    try {
      if (forgot) {
        const { error } = await recovery.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo },
        );
        if (error) throw error;
        say("如账号有效，请在当前浏览器打开邮件中的链接。");
        set("login");
      } else if (reset) {
        if (password !== values.get("confirm")) {
          say("两次密码不一致。");
          return;
        }
        const { error } = await recovery.auth.updateUser({ password });
        if (error) throw error;
        await recovery.auth.signOut({ scope: "local" });
        await exit("密码已更新，请重新登录。");
      } else {
        const { error } = await db.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        show(false);
      }
    } catch (error) {
      say(
        message(
          error,
          forgot
            ? "发送失败，请检查邮件配置。"
            : reset
              ? "密码更新失败，请检查密码要求或重新申请链接。"
              : "登录失败，请检查邮箱和密码。",
        ),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="login">
      <section className="account">
        <h1>
          <Mail size={27} /> LetLetter
        </h1>
        <p>Operations Hub · 运营管理平台</p>
        {!db ? (
          <p role="alert">认证未配置，访问已关闭。</p>
        ) : state === "checking" ? (
          <output>正在验证身份与权限…</output>
        ) : (
          <>
            {state === "login" || forgot || reset ? (
              <form key={state} onSubmit={submit}>
                <h3>
                  {reset ? "设置新密码" : forgot ? "找回密码" : "登录工作台"}
                </h3>
                {!reset && (
                  <label>
                    邮箱
                    <input
                      type="email"
                      required
                      autoComplete="username"
                      placeholder="请输入邮箱"
                      value={email}
                      onChange={(e) => mail(e.target.value)}
                    />
                  </label>
                )}
                {!forgot && (
                  <>
                    <label>
                      {reset ? "新密码" : "密码"}
                      <input
                        required
                        name="password"
                        type={visible ? "text" : "password"}
                        placeholder="请输入密码"
                        autoComplete={
                          reset ? "new-password" : "current-password"
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="eye"
                      aria-label={visible ? "隐藏密码" : "显示密码"}
                      onClick={() => show(!visible)}
                    >
                      {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </>
                )}
                {reset && (
                  <label>
                    确认新密码
                    <input
                      required
                      type="password"
                      name="confirm"
                      autoComplete="new-password"
                    />
                  </label>
                )}
                <button disabled={busy} type="submit" className="primary">
                  {busy
                    ? "正在处理…"
                    : reset
                      ? "保存新密码"
                      : forgot
                        ? "发送重置邮件"
                        : "登录"}
                </button>
                <button
                  disabled={busy}
                  className="link"
                  type="button"
                  onClick={() => {
                    show(false);
                    say("");
                    if (reset) void exit();
                    else set(forgot ? "login" : "forgot");
                  }}
                >
                  {reset || forgot ? "返回登录" : "忘记密码？"}
                </button>
              </form>
            ) : (
              <>
                <h3>
                  {state === "denied"
                    ? "未获授权"
                    : state === "locked"
                      ? "工作台已锁定"
                      : "连接异常"}
                </h3>
                {state !== "locked" && (
                  <button type="button" onClick={() => location.reload()}>
                    重新验证
                  </button>
                )}{" "}
                <button type="button" onClick={() => void exit()}>
                  退出登录
                </button>
              </>
            )}
            {msg && <output>{msg}</output>}
          </>
        )}
        <small>仅限授权用户访问</small>
      </section>
    </div>
  );
}
