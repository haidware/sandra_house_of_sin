(function () {
  const config = window.SANDRA_SUPABASE_CONFIG;
  const url = config && typeof config.url === "string" ? config.url.trim() : "";
  const publishableKey = config && typeof config.publishableKey === "string"
    ? config.publishableKey.trim()
    : "";

  if (
    !url ||
    publishableKey.length <= 20 ||
    !window.supabase ||
    !window.supabase.createClient
  ) return;

  window.sandraSupabase = window.supabase.createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true
    }
  });
})();
