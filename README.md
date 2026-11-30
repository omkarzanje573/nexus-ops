# NexusOps

NexusOps is a multi-tenant operations workspace for service requests, assets, maintenance, tasks, teams, projects, resource bookings, notifications, and operational reporting. The client is a React/Vite app; the API is an Express/Mongoose modular monolith backed by MongoDB.

## Requirements

- Node.js 20 or later (Node 22 LTS recommended)
- npm
- MongoDB locally or a MongoDB Atlas connection string

## Run locally

1. Start MongoDB, or create an Atlas database and copy its connection string.
2. In `server`, copy `.env.example` to `.env`. Set `MONGODB_URI` and replace both secrets with different random strings of at least 32 characters. Keep `CLIENT_URL=http://localhost:5173` for the default Vite URL.
3. In a terminal, run `cd server`, `npm install`, then `npm run dev`.
4. In a second terminal, run `cd client`, `npm install`, then `npm run dev`.
5. Open the URL Vite prints (normally `http://localhost:5173`), register, and verify the email. Without email credentials, development shows the verification link in the app response. Create a workspace to continue.

The API listens on `http://localhost:5000`; its health endpoint is `http://localhost:5000/api/health`. The client defaults to that API. If you change the API URL, set `VITE_API_URL` in `client/.env` to the API base URL ending in `/api` and set `CLIENT_URL` in the server `.env` to the exact client origin.

To send verification, reset-password, and invitation emails, configure `EMAIL_API_KEY` with a Resend API key and `EMAIL_FROM` with a verified sender address. Local development without these settings presents one-time links for manual use. Production requires HTTPS and a mail configuration.

## Workspace capabilities

- Account registration, email verification, login, logout, password reset, and session revocation
- Organization creation, industry profiles, module settings, categories, and tenant selection
- Tenant-scoped members, invitations, role permissions, departments, locations, skills, and teams
- Role-aware dashboards and task assignment, department scoping, due dates, checklists, comments, blockers, progress history, evidence links and file attachments, review, and verified completion
- Basic projects linked to tasks, with status and completion tracking
- Tenant-scoped asset register and history; service requests, comments, assignments, resolution, and SLA policies
- Maintenance tasks, resource inventory, booking conflict checks, and booking approval
- Notifications, audit records, and operational analytics

The backend API is versioned under `/api/v1`. Successful responses use `{ "success": true, "data": ... }`; errors use `{ "success": false, "error": { "code": ..., "message": ... } }`. Organization records are scoped using the authenticated user's active membership; clients cannot select a tenant without membership.

## Configuration and deployment

See `server/.env.example` and `client/.env.example`. Before production deployment, use TLS, a managed MongoDB deployment with backups, strong independent secrets, a verified email sender, and the correct client origin. Keep `.env` files and credentials out of source control.

Task evidence attachments are stored in MongoDB and limited to PDF, PNG, JPEG, or WebP files up to 1 MB each. This is intended for local/demo use; production deployments should use object storage and configure retention and backup policies. Email delivery requires a verified Resend sender. External identity providers, multi-factor authentication, and background job processing are not included in this release.
