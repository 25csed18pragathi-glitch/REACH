# REACH
AI-powered community resource sharing and donation management platform.

> **Surplus to support, one connection at a time.**

REACH (Resource Exchange and Community Help) is a full-stack web application built with React, TypeScript, Tailwind CSS, and Python FastAPI.

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Axios, Lucide React, Leaflet + OpenStreetMap, Recharts
- **Backend:** Python, FastAPI, SQLAlchemy, Pydantic, PyJWT, bcrypt
- **Database:** SQLite (for local demo), structured for PostgreSQL migration via `DATABASE_URL`

## Resource Matching (RM) Module

The RM module connects available donor surplus with eligible receivers while minimizing food/resource wastage and supporting safe partial allocations:

- **Eligibility Filters:** Checks `Available` status, `remainingQuantity > 0`, matching category, non-expired `pickupDeadline` / `foodSafety.expiresAt`, Haversine distance within receiver's `1–50 km` radius, and collection feasibility.
- **Weighted Scoring (`0–100%`):** Combines receiver urgency (`25 pts`), beneficiaries served (`20 pts`), shortage & coverage fit (`20 pts`), expiry/pickup urgency (`15 pts`), bounded distance & collection readiness (`12 pts`), and wait-time fairness (`8 pts`), returning human-readable match reasons.
- **Atomic Partial Allocation:** Uses conditional SQL `UPDATE` + transaction rollback to support multiple partial allocations without oversubscription, race conditions, or duplicate allocations.
- **Privacy & Notifications:** Pre-allocation views mask street-level donor/receiver locations (`approximateLocation`) and emit deduplicated in-app notifications on recommendations, requests, status updates, and allocations.

## API Endpoints

### Health & Auth
- `GET /health` — Service & database health check
- `POST /auth/register` — Register Donor, Receiver, or Volunteer
- `POST /auth/login` — Login and receive JWT Bearer token
- `POST /auth/forgot-password` — Request password reset
- `GET /auth/me` — Current user profile

### Donations, Receiver & Requests
- `GET /donations/my`, `POST /donations`, `PUT /donations/{id}`, `PATCH /donations/{id}/status`, `DELETE /donations/{id}`
- `GET /donations/requests`, `GET /donations/nearby`
- `GET /receiver/profile`, `PUT /receiver/profile`
- `GET /receiver/requirements`, `POST /receiver/requirements`, `DELETE /receiver/requirements/{id}`
- `GET /requests/my`, `POST /requests`, `PATCH /requests/{id}/status`

### Resource Matching (RM) & Notifications
- `GET /matching/recommendations` — Scored eligible donation recommendations for a receiver
- `GET /matching/donations/{donation_id}/receivers` — Ranked eligible receivers for a donation
- `POST /matching/allocate` — Atomic partial/full resource allocation
- `GET /matching/history` — Role-scoped allocation history
- `GET /matching/allocations/{allocation_id}` — Detailed allocation & match score explanation
- `GET /matching/summary` — Aggregate RM dashboard analytics
- `GET /notifications`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all`

## Project Structure

```text
REACH/
├── backend/
│   ├── app/
│   │   ├── api/routes/
│   │   │   ├── auth.py            # Auth & JWT endpoints
│   │   │   ├── donations.py       # Donation CRUD, nearby & requests
│   │   │   ├── health.py          # GET /health endpoint
│   │   │   ├── matching.py        # Resource Matching (RM) endpoints
│   │   │   ├── notifications.py   # Deduplicated in-app notifications
│   │   │   ├── receiver.py        # Receiver profile & requirements
│   │   │   └── requests.py        # Resource requests & status transitions
│   │   ├── core/                  # Config & JWT/RBAC security
│   │   ├── db/                    # SQLAlchemy session & demo seeder
│   │   ├── models/                # User, Donation, Request, RM & Notification models
│   │   ├── schemas/               # Pydantic request/response schemas
│   │   └── services/              # Matching engine, atomic allocator, geo, serializers
│   ├── tests/
│   │   ├── test_api.py            # Core API & auth tests
│   │   └── test_matching.py       # 12 RM & concurrency tests
│   ├── main.py                    # FastAPI application entrypoint
│   └── requirements.txt           # Python dependencies
├── frontend/
│   ├── src/
│   │   ├── api/                   # Axios client + auth, donation, receiver, matching, notification APIs
│   │   ├── components/            # Layout, Navbar (with notifications), Sidebar, MapView, UI kit
│   │   ├── context/               # AuthContext & ToastContext
│   │   ├── pages/                 # Landing, Auth, Donor, Receiver, Volunteer & Matching Dashboards
│   │   ├── types/                 # TypeScript domain interfaces
│   │   ├── App.tsx                # React Router routes
│   │   └── main.tsx               # React entrypoint
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts             # Vite & /api proxy configuration
├── .env.example                   # Sample environment variables
└── .gitignore
```

## Prerequisites

- **Python** 3.10+
- **Node.js** 18+ and **npm**

## Setup & Installation

### 1. Configure Environment Variables

From the `REACH` root directory, copy `.env.example` to `.env`:

```powershell
Copy-Item .env.example .env
```

*(On macOS/Linux: `cp .env.example .env`)*

### 2. Backend Setup (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

*(On macOS/Linux: `source .venv/bin/activate` instead of `.\.venv\Scripts\Activate.ps1`)*

### 3. Frontend Setup (React + Vite)

Open a second terminal in `REACH`:

```powershell
cd frontend
npm install
```

*(If PowerShell blocks `npm` scripts on Windows, use `npm.cmd install`.)*

## Running the Application

### Start the Backend Server

From `REACH/backend` (with `.venv` activated):

```powershell
uvicorn main:app --reload --port 8000
```

- API root: http://localhost:8000
- Health check: http://localhost:8000/health
- Interactive API docs (Swagger): http://localhost:8000/docs

### Start the Frontend Server

From `REACH/frontend`:

```powershell
npm run dev
```

*(Or `npm.cmd run dev` on Windows PowerShell if script execution is restricted.)*

- Landing page: http://localhost:5173

The Vite dev server automatically proxies `/api/*` requests to `http://localhost:8000/*`.

## Switching to PostgreSQL Later

1. Install a PostgreSQL driver (e.g., `psycopg[binary]` or `psycopg2-binary`) in `backend/requirements.txt`.
2. Update `DATABASE_URL` in `.env` (for example: `postgresql+psycopg2://user:password@localhost:5432/reach`).
3. Restart the backend server—`app/db/session.py` automatically adjusts connection settings for PostgreSQL.

