// Server-side environment. Never import from client components.
function opt(name: string, fallback = ""): string {
  return process.env[name] ?? fallback;
}
function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name} (see .env.example; real values live in .env.local)`);
  return v;
}

export const env = {
  // Render sets RENDER_EXTERNAL_URL (https://<service>.onrender.com), so APP_URL is optional there.
  get appUrl() { return (opt("APP_URL") || opt("RENDER_EXTERNAL_URL") || "http://127.0.0.1:3000").replace(/\/$/, ""); },
  get sessionSecret() { return req("SESSION_SECRET"); },
  get databaseUrl() { return req("DATABASE_URL"); },
  get geminiKey() { return req("GEMINI_API_KEY"); },
  get gradiumKey() { return req("GRADIUM_API_KEY"); },
  get gradiumBase() { return opt("GRADIUM_BASE", "https://eu.api.gradium.ai/api"); },
  get tavilyKey() { return req("TAVILY_API_KEY"); },
  get clickhouse() {
    return {
      url: req("CLICKHOUSE_URL"),
      username: req("CLICKHOUSE_USER"),
      password: req("CLICKHOUSE_PASSWORD"),
      database: opt("CLICKHOUSE_DATABASE", "alpha"),
    };
  },
  // Hosted (production) defaults to Postgres: Render's free disk is wiped on restart (D33). Local dev can still use files.
  get storageDriver() { return opt("STORAGE_DRIVER") || (process.env.NODE_ENV === "production" ? "postgres" : "local"); },
  get smtpUrl() { return opt("SMTP_URL"); },
  /** Brevo HTTP API key (xkeysib-…). Preferred on Render's free plan, which blocks SMTP ports 25/465/587. */
  get brevoApiKey() { return opt("BREVO_API_KEY"); },
  get mailConfigured() { return !!(opt("BREVO_API_KEY") || opt("SMTP_URL")); },
  /** Sender for login emails, e.g. "Alpha <you@gmail.com>" (must be allowed by the SMTP provider). */
  get mailFrom() { return opt("MAIL_FROM"); },
  /** Escape hatch: show sign-in links on screen for every email even in production. Off unless set to "1". */
  get allowScreenLogin() { return opt("ALLOW_SCREEN_LOGIN") === "1"; },
  get githubToken() { return opt("GITHUB_TOKEN") || opt("GITHUB_APP_ID"); },
  get isProd() { return process.env.NODE_ENV === "production"; },
};

export const MODELS = {
  get fast() { return opt("GEMINI_MODEL_FAST", "gemini-3.5-flash-lite"); },
  get main() { return opt("GEMINI_MODEL", "gemini-3.8-flash"); },
  get deep() { return opt("GEMINI_MODEL_DEEP", "gemini-3.1-pro-preview"); },
  get embed() { return opt("GEMINI_MODEL_EMBED", "gemini-embedding-001"); },
};
