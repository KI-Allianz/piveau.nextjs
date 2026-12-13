# Piveau (Next.js)

The **Next.js-based web version of Piveau**, a modern open-source data portal built for discoverability, accessibility, and performance.  
This project reimagines the web UI for the [Piveau](https://www.piveau.de/) platform, offering the full functionality of the original site — plus enhanced user experience, favorites, example code blocks, and AI-chat.

### Demos

- [KI-Allianz Datenplattform](https://next-piveau.vercel.app/de/)
- [Hammerhai Datenplattform](https://next-piveau-git-hammerhai-felixsmtts-projects.vercel.app/en)

---

## ✨ Features

- **Full Feature Parity with Original Piveau**
  - Dataset search, filtering, sorting, and visualization
  - Support for all metadata structures and linked data standards
- **User Favorites**
  - Save and manage favorite datasets directly in your browser
- **AI Model Routing**
  - Dedicated details pages for AI models with structured metadata
- **Modern Frontend Stack**
  - Built with [Next.js 15](https://nextjs.org/)
  - Fully typed with TypeScript
  - ShadCN and Tailwind CSS for styling
- **Optimized Performance**
  - Server-side rendering (SSR) for SEO

---

## 🚀 Getting Started

### 1. Installation

```bash
git clone https://gitlab.kit.edu/kit/ki-allianz/datenplattform-core/piveau-hub/piveau.nextjs.git
cd piveau.nextjs
pnpm i
```

### 2. Configuration

Create a .env file with the following environment variables or copy from .env.example:

```env
DOMAIN="http://localhost:3000"
NEXT_PUBLIC_UPLOADED_FILES_DOMAIN="https://data.hammerhai.eu/"

# Deployment identifier shown in the footer (e.g. blue, green). Read at runtime,
# so the same image can be deployed to either slot without rebuilding.
DEPLOYMENT=blue

SEARCH_HUB_URL="https://DOMAIN_OF_PIVEAU_BACKEND/hub/search/"
REPO_HUB_URL="https://DOMAIN_OF_PIVEAU_BACKEND/hub/repo/"
UPLOAD_API_URL="https://DOMAIN_OF_UPLOADER_BACKEND"

# Auth configuration
AUTH_SECRET=<your secret>  # Added by `npx auth secret`. Read more: https://cli.authjs.dev
AUTH_KEYCLOAK_ID=<keycloak client id>
AUTH_KEYCLOAK_SECRET=<keycloak secret>
AUTH_KEYCLOAK_ISSUER=<keycloak issuer url>
# Keycloak client that owns the catalogue resources (e.g. piveau-hub-repo)
AUTH_KEYCLOAK_RPT_AUDIENCE=<keycloak resource server client id>
AUTH_DISABLED="false" # Set to true to disable authentication, AUTH_SECRET needs to still have a value.

NEXTAUTH_URL=${DOMAIN}
NEXT_PUBLIC_AUTH_DISABLED=${AUTH_DISABLED}
NEXT_PUBLIC_AUTH_URL=${DOMAIN}
NEXT_PUBLIC_AUTH_KEYCLOAK_ID=${AUTH_KEYCLOAK_ID}
NEXT_PUBLIC_AUTH_KEYCLOAK_ISSUER=${AUTH_KEYCLOAK_ISSUER}
NEXT_PUBLIC_SUPPORT_EMAIL=info@hlrs.de
CHATBOT_BACKEND_URL=https://piveau.hlrs.de/metadataassistant

NEXT_PUBLIC_DISABLE_THEME_SWITCHING="false" # Wether to allow theme switching in the URI
NEXT_PUBLIC_DEFAULT_THEME=hammerhai # The default theme to use, if switching is disabled or no theme is set in the URI.

# Needs to be keycloak token of api user
API_KEYS="key1,key2" # Comma separated list of valid API keys for accessing protected routes.

# Imagor image proxy (server-side only; never expose the secret to the browser)
IMAGOR_SECRET=<same secret as the imagor service>
IMAGOR_SIGNER_TYPE=sha256
IMAGOR_SIGNER_TRUNCATE= # Empty unless imagor sets IMAGOR_SIGNER_TRUNCATE
IMAGOR_INTERNAL_URL="http://localhost:8001" # Local development only
```

Images pasted into the dataset description are rewritten to signed imagor URLs.
For local development, run imagor on port `8001` and set `IMAGOR_SECRET` to
the same value used by that instance. The imagor service must also use the same
`IMAGOR_SIGNER_TYPE` and optional `IMAGOR_SIGNER_TRUNCATE`. Production routes
`/images` through Traefik instead of `IMAGOR_INTERNAL_URL`; that router must
strip the `/images` prefix before forwarding to imagor, because the signature
covers the path after the prefix.

Run the following command to generate a secret for `AUTH_SECRET`:

```bash
npx auth secret --copy
```

Copy the generated secret and paste it into your `.env` file.

### 3. Run the development server

```bash
pnpm dev
```

Visit http://localhost:3000 to view the application.

### Using your access token against the piveau API

The frontend wraps the Keycloak access token in the NextAuth session and forwards it to the
piveau backend as a `Bearer` token. To call the backend API directly, open the account menu in
the header and select **Copy access token**, then use it in a request:

```bash
curl -H "Authorization: Bearer $TOKEN" "${SEARCH_HUB_URL}search?q=test"
```

The copy action refreshes the session first, so the token is renewed automatically if it expired. If
the Keycloak session is no longer valid, you are signed out and the menu switches back to **Sign In**.

## 🐳 Docker Deployment

For frontend-only deployment (existing behavior), use:

```bash
docker-compose up -d
```

For full stack deployment (frontend + backend services), use:

- `piveau-nextjs` (this frontend)
- `piveau-hub-repo`
- `piveau-hub-search`
- `elasticsearch`
- `virtuoso`

```bash
docker-compose -f docker-compose.fullstack.yml up -d
```

Useful environment overrides (optional) can be set in your shell or in a compose `.env` file:

```env
FRONTEND_PORT=3000
FRONTEND_DOMAIN=http://localhost:3000
AUTH_DISABLED=true
PIVEAU_SEARCH_API_KEY=dev-search-api-key
PIVEAU_REPO_API_KEY=dev-repo-api-key
```

## License

This project is licensed under the Apache 2.0 License - see the [LICENSE](LICENSE) file for details.
