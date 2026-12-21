# Lookman Distribution

## Layout (MVC)

| Part | Folder |
|------|--------|
| Models (database) | `backend/models` |
| Controllers (what each request does) | `backend/controllers` |
| Routes (web addresses) | `backend/routes` |
| Middleware (admin check) | `backend/middleware` |
| Services (shared logic) | `backend/services` |
| Database connection | `backend/config` |
| Views (pages) | `frontend/src/views`, `frontend/src/components` |
| Page logic | `frontend/src/controllers` |
| Built-in page data | `frontend/src/models` |
| One-off tools | `scripts`, `frontend/scripts` |

## Run locally

```
npm run install:all
npm run build
node backend/server.js
```

## Deploy to Render

Web service from this repository:

- Build command: `npm run build`
- Start command: `node backend/server.js`
- Health check path: `/api/health`
- Environment variables:
  - `MONGODB_URI`: the Atlas connection address
  - `JWT_SECRET`: a long random text
  - `ADMIN_PASSWORD_HASH`: from `node backend/scripts/setAdminPassword.js`
  - `NODE_VERSION`: `22`
  - `VITE_API_URL`: `/api`
- In Atlas, Network Access must allow Render.

The Netlify site serves the pages only and calls the Render server (`netlify.toml`).
