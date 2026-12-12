/* Use the same server-verified moderator membership and MFA as the dashboard. */
(() => {
  const scriptUrl = new URL(document.currentScript.src);
  const configUrl = new URL("supabase-config.js", scriptUrl);
  configUrl.search = scriptUrl.search;
  const dashboard = new URL("../moderation/", scriptUrl);

  function loadScript(url) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  window.openAdminPreview = async (open) => {
    const returnToDashboard = () => location.replace(dashboard.href);
    try {
      await Promise.all([
        window.BigScreenBibleSupabase || loadScript(configUrl.href),
        window.supabase || loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.110.1/dist/umd/supabase.js"),
      ]);
      const { url, anonKey } = window.BigScreenBibleSupabase;
      const client = window.supabase.createClient(url, anonKey);
      let userId;
      let accessChanged = false;
      client.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT" || (userId && session?.user?.id !== userId)) {
          accessChanged = true;
          returnToDashboard();
        }
      });

      async function checkAccess() {
        const { data, error } = await client.auth.getSession();
        const session = data?.session;
        if (error || !session || accessChanged || (userId && session.user.id !== userId)) return false;
        userId = session.user.id;
        const response = await fetch(`${url}/functions/v1/moderation`, {
          method: "POST",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ action: "access" }),
        });
        if (!response.ok) return false;
        const access = await response.json();
        return !accessChanged && access.allowed === true && access.mfa_required === false;
      }

      if (!(await checkAccess())) {
        if (!accessChanged) returnToDashboard();
        return;
      }
      open();
      const recheck = async () => {
        if (document.hidden || accessChanged) return;
        try {
          if (await checkAccess()) return;
        } catch {
          // Leave the preview when the server cannot confirm access.
        }
        returnToDashboard();
      };
      document.addEventListener("visibilitychange", recheck);
      window.addEventListener("pageshow", (event) => { if (event.persisted) recheck(); });
      setInterval(recheck, 60000);
    } catch {
      returnToDashboard();
    }
  };
})();
