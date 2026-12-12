# Frontend

Vite React/TypeScript SPA for Ahara Mail.

The app reads `window.__APP_CONFIG__` from the platform website runtime config,
signs in through the shared Cognito pool's managed login with `oidc-client-ts`,
and calls the project API with Cognito access tokens. The primary workspace includes mailbox reads,
thread detail, read/unread state, search, contact linking, text-only
compose/reply with attachments, sent mail, routing admin, raw-retention
controls, and conditional forwarding rules.

Mail content rendering follows ADR-0002: stored plaintext only, no
sender-provided HTML rendering, inert links, and untrusted display handling for
sender names and attachment metadata.

## Verification

```bash
pnpm install --frozen-lockfile
pnpm exec eslint .
pnpm exec tsc --noEmit
pnpm exec vitest run --coverage
pnpm run build
```
