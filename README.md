# Job Application & Interview Tracker

A full-stack web application for tracking job applications, interview stages, and offers—built with **Node.js**, **Express**, **SQLite**, and automated API tests using Node's built-in `node:test` runner.

## Features
- **User Authentication:** Salted password hashing (`crypto.scryptSync` + `timingSafeEqual`) and HMAC-signed `HttpOnly` session cookies.
- **User-Scoped Data Isolation:** Every API query is scoped to the authenticated user so users can only view, update, or delete their own applications.
- **Pipeline & Filtering:** Track status counts (`Applied`, `Interview`, `Offer`, `Rejected`), search by company or role, filter by status, and update stages inline.
- **Automated API Tests:** Integration tests running against an isolated in-memory SQLite database (`:memory:`).

## Tech Stack
- **Backend:** Node.js, Express, `better-sqlite3`, `node:crypto`
- **Frontend:** HTML, CSS, Vanilla JavaScript (`fetch`)
- **Testing:** `node:test`, `node:assert/strict`

## Run Locally
```bash
npm install
npm start
```
Open `http://localhost:3000` in your browser.

## Run Tests
```bash
npm test
```

## API Endpoints
- `POST /api/auth/register` — Create an account
- `POST /api/auth/login` — Sign in
- `POST /api/auth/logout` — Sign out
- `GET /api/auth/me` — Get current user
- `GET /api/applications?status=&q=` — List, search, and filter applications
- `POST /api/applications` — Add a new application
- `PATCH /api/applications/:id` — Update status or notes
- `DELETE /api/applications/:id` — Delete an application