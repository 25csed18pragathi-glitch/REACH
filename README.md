# REACH
AI-powered community resource sharing and donation management platform.

> **Surplus to support, one connection at a time.**

REACH (Resource Exchange and Community Help) is a full-stack web application built with React, TypeScript, Tailwind CSS, and Python FastAPI.

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Python, FastAPI, SQLAlchemy
- **Database:** SQLite (for local demo), structured for PostgreSQL migration via `DATABASE_URL`

## Project Structure

```text
REACH/
├── backend/
│   ├── app/
│   │   ├── api/routes/health.py   # GET /health endpoint
│   │   ├── core/config.py         # Environment & app configuration
│   │   └── db/session.py          # SQLAlchemy engine & session setup
│   ├── main.py                    # FastAPI application entrypoint
│   └── requirements.txt           # Python dependencies
├── frontend/
│   ├── src/
│   │   ├── lib/api.ts             # Frontend API client
│   │   ├── App.tsx                # REACH landing page
│   │   ├── index.css              # Tailwind CSS entrypoint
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

