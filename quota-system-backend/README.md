# Quota-Limited Request Management System (FSD-38)

## 1. Project Overview
A full-stack app where **USERS** submit requests inside an admin-defined quota and **ADMINS** manage quotas and view usage reports.

**Critical business rule:** once a user's quota is exhausted, every further request is **rejected**. The quota is validated *before* the request is processed, using a single **atomic MongoDB update** (`used < limit` check + `$inc` in one operation). All counters are stored in the database, there are **no in-memory counters**, and concurrent requests can never exceed the limit.

## 2. Tech Stack
| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router |
| Backend | Node.js, Express 4 |
| Database | MongoDB (Atlas / local) with Mongoose |
| Auth | JWT (jsonwebtoken) + bcryptjs password hashing |
| Security | helmet, CORS allow-list, env-based secrets |

## 3. User Roles and Permissions
| Capability | USER | ADMIN |
|---|:-:|:-:|
| Register / log in | Yes | Yes (needs `ADMIN_SECRET` to register) |
| Submit requests (consumes quota) | Yes | No (403) |
| View own remaining quota & history | Yes | No (403) |
| Set quota limit per user / reset usage | No (403) | Yes |
| View usage reports | No (403) | Yes |

Role checks run on the **backend** (`requireRole` middleware, role read from the DB) and the **frontend** (`ProtectedRoute`).

## 4. API Endpoints
Base URL: `/api`. Protected routes need `Authorization: Bearer <token>`.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/auth/register` | Public | `{name,email,password,role?,adminSecret?}`; new USER gets `DEFAULT_QUOTA` |
| POST | `/auth/login` | Public | Returns `{token,user}` |
| GET | `/auth/me` | Any logged in | Current user |
| GET | `/quota/me` | USER | `{limit,used,remaining}` |
| POST | `/requests` | USER | Submit `{title,description}`; **429 when quota exhausted** |
| GET | `/requests/my` | USER | Own request history |
| GET | `/admin/users` | ADMIN | All users with quota |
| PUT | `/admin/quota/:userId` | ADMIN | `{limit, resetUsed?}` |
| GET | `/admin/reports` | ADMIN | Totals, per-user accepted/rejected, recent requests |
| GET | `/health` | Public | Health check |

## 5. Database Schema (MongoDB collections)
**users**: `name`, `email` (unique), `password` (bcrypt hash, `select:false`), `role` (`USER`|`ADMIN`), timestamps
**quotas**: `user` (ref users, unique), `limit` (Number >= 0), `used` (Number >= 0), timestamps
**requestlogs**: `user` (ref users, indexed), `title`, `description`, `status` (`ACCEPTED`|`REJECTED`), timestamps

Atomic enforcement (`backend/src/controllers/requestController.js`):
```js
Quota.findOneAndUpdate(
  { user: userId, $expr: { $lt: ['$used', '$limit'] } },
  { $inc: { used: 1 } },
  { new: true }
);   // null  =>  quota exhausted  =>  reject with 429
```

## 6. Run Locally
Prerequisites: Node.js 18+, and MongoDB running locally **or** a free MongoDB Atlas connection string.

```bash
# Backend
cd backend
cp .env.example .env        # then edit MONGO_URI, JWT_SECRET, ADMIN_SECRET
npm install
npm run dev                 # http://localhost:5000

# Frontend (new terminal)
cd frontend
cp .env.example .env        # VITE_API_URL=http://localhost:5000/api
npm install
npm run dev                 # http://localhost:5173
```

Quick demo: register an ADMIN (role ADMIN + the `ADMIN_SECRET`), register a USER, set the user's limit to 2 in the admin panel, then submit 3 requests as the user. The 3rd is rejected.

### Test with curl
```bash
API=http://localhost:5000/api
curl -s -X POST $API/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Admin","email":"admin@test.com","password":"secret123","role":"ADMIN","adminSecret":"change_me_admin_secret"}'
curl -s -X POST $API/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Alice","email":"alice@test.com","password":"secret123"}'
# copy the tokens from the responses:
curl -s $API/admin/users -H "Authorization: Bearer ADMIN_TOKEN"
curl -s -X PUT $API/admin/quota/USER_ID -H "Authorization: Bearer ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"limit":2}'
for i in 1 2 3; do curl -s -X POST $API/requests -H "Authorization: Bearer USER_TOKEN" -H 'Content-Type: application/json' -d '{"title":"Req '$i'"}'; echo; done
curl -s $API/admin/users -H "Authorization: Bearer USER_TOKEN"   # 403 role control
```

## 7. Deployment
- **Database:** MongoDB Atlas (free M0), allow network access `0.0.0.0/0`, copy the connection string.
- **Backend (Render):** Root dir `backend`, build `npm install`, start `npm start`. Env: `MONGO_URI`, `JWT_SECRET`, `ADMIN_SECRET`, `DEFAULT_QUOTA`, `CLIENT_URL=<frontend URL>`.
- **Frontend (Vercel/Netlify):** Root dir `frontend`, build `npm run build`, output `dist`. Env: `VITE_API_URL=<backend URL>/api`. For SPA routing add a rewrite of all paths to `/index.html` (Netlify: `_redirects` containing `/* /index.html 200`; Vercel does this for Vite automatically in most cases, otherwise add `vercel.json`).

## 8. Live Links
- Frontend: `<add your deployed frontend URL>`
- Backend: `<add your deployed backend URL>`
