import { Container } from "@cloudflare/containers";

const required = ["MONGODB_URL", "SECRET_KEY", "API_KEY_ENCRYPTION_KEY", "FRONTEND_BASE_URL"];
const settings = [...required, "DATABASE_NAME", "GOOGLE_OAUTH_CLIENT_JSON",
  "GEMINI_API_KEY", "GEMINI_VOICE_MODEL", "GROQ_API_KEY", "ALLOW_SERVER_KEY_FALLBACK",
  "EMAIL_USER", "EMAIL_PASSWORD", "SMTP_SERVER", "SMTP_PORT", "SMTP_USE_TLS", "SMTP_TIMEOUT"];

export class AutoFlowApi extends Container {
  defaultPort = 8000;
  sleepAfter = "10m";
  envVars = {
    ...Object.fromEntries(settings.filter(key => this.env[key]).map(key => [key, this.env[key]])),
    REQUIRE_MONGODB: "1",
    FRONTEND_URL: this.env.FRONTEND_BASE_URL,
    GOOGLE_OAUTH_REDIRECT_URI: this.env.FRONTEND_BASE_URL + "/_backend/api/google/oauth/callback",
  };

  async fetch(request) {
    if ((await this.getState()).status !== "healthy") {
      await this.startAndWaitForPorts(8000, {portReadyTimeoutMS: 90000, abort: request.signal});
    }
    return super.fetch(request);
  }

  async onActivityExpired() {
    const response = await this.containerFetch("http://localhost/_internal/activity");
    if (response.ok && (await response.json()).busy === false) {
      await this.stop();
    } else {
      await this.renewActivityTimeout();
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/_backend/")) return env.ASSETS.fetch(request);
    url.pathname = url.pathname.slice("/_backend".length);
    if (url.pathname.startsWith("/_internal/")) return new Response(null, {status: 404});
    if (required.some(key => !env[key])) {
      return new Response("API configuration incomplete", {status: 503});
    }
    return env.API.getByName("autoflow").fetch(new Request(url, request));
  },
};
