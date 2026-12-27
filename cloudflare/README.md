# AutoFlow on Cloudflare

This staging configuration serves the static Next.js export and routes
`/_backend/*` to a single FastAPI container. MongoDB remains external.
Workers Paid and usage charges apply. One Lite instance limits concurrency
across replicas but does not cap cost. Check https://developers.cloudflare.com/containers/pricing/.

## Local validation

Use Docker with Linux containers, Node 24 and PowerShell from the repository root.

```powershell
npm ci --prefix cloudflare
npm ci --prefix frontend
$env:NEXT_PUBLIC_CLOUDFLARE_PAGES='1'
npm --prefix frontend run build
Remove-Item Env:NEXT_PUBLIC_CLOUDFLARE_PAGES
docker build -f backend/Cloudflare.Dockerfile -t autoflow-cf-local backend
Get-Content -Raw cloudflare/smoke.py | docker run --rm -i --network none --memory 256m --memory-swap 256m --cpus 0.0625 -e FORCE_IN_MEMORY_DB=true autoflow-cf-local python -
Set-Location cloudflare
npx wrangler deploy --dry-run
```

## Before publishing

Confirm the target account, Worker name, billing and HTTPS origin. Configure
Worker secrets using Wrangler or the dashboard. Never add secrets to the
frontend build, Docker context or wrangler.jsonc.

- Set MONGODB_URL, DATABASE_NAME, SECRET_KEY and API_KEY_ENCRYPTION_KEY.
  Preserve existing encryption keys. Verify Atlas network access from the container.
- Set FRONTEND_BASE_URL to the public HTTPS origin without a trailing slash.
- For Google, supply GOOGLE_OAUTH_CLIENT_JSON as the OAuth client configuration
  and register `https://<host>/_backend/api/google/oauth/callback` with Google.
- See worker.mjs for optional SMTP and AI settings. Production uses user keys
  by default. Check provider quotas before allowing shared keys.

For an approved release run `npx wrangler deploy` from this directory.
Verify login, OAuth callbacks, webhooks, MongoDB writes and real trigger
delivery in staging before switching production traffic.

## Operational limits

The backend checks for scheduler jobs and running workflows before sleeping
after ten idle minutes. Active Gmail and cron jobs can keep it running all month.
Jobs and Gmail cursors are in memory and may be lost on crashes or deploys.
Persist and restore them before relying on unattended delivery. Move temporary
uploads and reports to durable storage if they must survive restarts.
Wrangler currently warns about legacy scheduling. The newer scheduling mode
rejects the explicit instance size and replica limit used here.
