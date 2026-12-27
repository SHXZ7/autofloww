/**
 * The keys a user can save, one entry per service on the API keys page.
 *
 * `unused` marks services whose saved key no workflow step reads today, so the page does
 * not promise something that will not happen. Remove the flag when the backend uses it.
 */

export const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "ai", label: "AI models" },
  { id: "messaging", label: "Messaging" },
  { id: "data", label: "Data" },
  { id: "social", label: "Social" },
]

export const SERVICES = [
  {
    id: "gemini",
    name: "Google Gemini",
    category: "ai",
    colour: "#4285F4",
    about: "Workflow generation, text, images and voice dictation.",
    link: ["Get a Gemini key", "https://aistudio.google.com/apikey"],
    fields: [{ key: "gemini", label: "API key", placeholder: "Enter your Gemini API key" }],
  },
  {
    id: "groq",
    name: "Groq",
    category: "ai",
    colour: "#F55036",
    about: "Runs the text generation in your AI steps.",
    link: ["Get a Groq key", "https://console.groq.com/keys"],
    fields: [{ key: "groq", label: "API key", placeholder: "gsk_..." }],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    category: "ai",
    colour: "#AE5838",
    about: "Claude models for workflows. Enable in AI models.",
    link: ["Get an Anthropic key", "https://console.anthropic.com/settings/keys"],
    fields: [{ key: "anthropic", label: "API key", placeholder: "sk-ant-..." }],
  },
  {
    id: "openai",
    name: "OpenAI",
    category: "ai",
    colour: "#0F8F6E",
    about: "GPT models and image generation.",
    link: ["Get an OpenAI key", "https://platform.openai.com/api-keys"],
    fields: [{ key: "openai", label: "API key", placeholder: "sk-..." }],
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    category: "ai",
    colour: "#F48120",
    about: "Generate square images with FLUX.1 Schnell.",
    link: ["Create a Cloudflare token", "https://dash.cloudflare.com/profile/api-tokens"],
    fields: [
      { key: "cloudflare_account_id", label: "Account ID", placeholder: "32-character account ID", help: "Copy the account ID from Cloudflare Account Home." },
      { key: "cloudflare_api_token", label: "API token", placeholder: "Workers AI token", help: "Choose Workers AI Read for this account." },
    ],
  },
  {
    id: "stability",
    name: "Stability AI",
    category: "ai",
    colour: "#6D4AE8",
    about: "Stable Diffusion image generation.",
    link: ["Get a Stability key", "https://platform.stability.ai/account/keys"],
    fields: [{ key: "stability", label: "API key", placeholder: "sk-..." }],
  },
  {
    id: "slack",
    name: "Slack",
    category: "messaging",
    colour: "#4A154B",
    about: "Post messages to your channels.",
    link: ["Open your Slack apps", "https://api.slack.com/apps"],
    fields: [{ key: "slack_token", label: "Webhook URL or bot token", placeholder: "https://hooks.slack.com/services/... or xoxb-..." }],
  },
  {
    id: "discord",
    name: "Discord",
    category: "messaging",
    colour: "#5865F2",
    about: "Send alerts to a Discord channel.",
    link: ["How to create a webhook", "https://support.discord.com/hc/en-us/articles/228383668"],
    fields: [{ key: "discord", label: "Webhook URL", placeholder: "https://discord.com/api/webhooks/..." }],
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    category: "messaging",
    colour: "#128C4A",
    about: "Message people through the Meta Cloud API.",
    link: ["Open your Meta apps", "https://developers.facebook.com/apps"],
    fields: [
      { key: "whatsapp_token", label: "Access token", placeholder: "EAAG..." },
      { key: "whatsapp_phone_number_id", label: "Phone number ID", placeholder: "123456789012345", help: "From your app in the Meta dashboard." },
      { key: "whatsapp_sender_number", label: "Sender number (optional)", placeholder: "+91...", optional: true },
    ],
  },
  {
    id: "notion",
    name: "Notion",
    category: "data",
    colour: "#191919",
    about: "Create pages and update databases.",
    link: ["Create an integration", "https://www.notion.so/my-integrations"],
    fields: [{ key: "notion_token", label: "Integration token", placeholder: "secret_..." }],
  },
  {
    id: "airtable",
    name: "Airtable",
    category: "data",
    colour: "#1F6FEB",
    about: "Read and write records in your bases.",
    link: ["Create a token", "https://airtable.com/create/tokens"],
    fields: [{ key: "airtable_token", label: "Personal access token", placeholder: "pat..." }],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    colour: "#5B5FC7",
    unused: true,
    fields: [{ key: "openrouter", label: "API key", placeholder: "sk-or-v1-..." }],
  },
  {
    id: "google",
    name: "Google API key",
    colour: "#3F7BE0",
    unused: true,
    fields: [{ key: "google", label: "API key", placeholder: "AIza..." }],
  },
  {
    id: "github",
    name: "GitHub",
    colour: "#24292F",
    unused: true,
    fields: [{ key: "github", label: "Personal access token", placeholder: "ghp_..." }],
  },
  {
    id: "twitter",
    name: "X (Twitter)",
    category: "social",
    colour: "#111111",
    about: "Post from your own X account.",
    link: ["Open the X developer portal", "https://developer.x.com/en/portal/dashboard"],
    fields: [
      { key: "twitter_api_key", label: "API key" },
      { key: "twitter_api_secret", label: "API secret" },
      { key: "twitter_access_token", label: "Access token" },
      { key: "twitter_access_secret", label: "Access token secret" },
    ],
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    category: "social",
    colour: "#0A66C2",
    about: "Post to your own LinkedIn feed.",
    link: ["Open your LinkedIn apps", "https://www.linkedin.com/developers/apps"],
    fields: [{ key: "linkedin_token", label: "Access token", help: "Needs the openid, profile and w_member_social permissions." }],
  },
  {
    id: "instagram",
    name: "Instagram",
    colour: "#B8336F",
    unused: true,
    fields: [{ key: "instagram_token", label: "Access token" }],
  },
]

// Every key the server knows. A save has to send all of them, or the missing ones are dropped.
export const ALL_KEYS = [
  "google_token_json",
  "gmail_token_json",
  ...SERVICES.flatMap((service) => service.fields.map((field) => field.key)),
]
