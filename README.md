# rmtDMS

Regulatory management and data tracking system for internal operational workflows.

## Local setup

Prerequisites:
- Node.js
- PostgreSQL instance configured in the local `.env`

1. Install dependencies:
   `npm install`
2. Configure environment variables in `.env` (database, API port, admin credentials, auth secret, and Moodle Web Services token).
3. Start the app:
   `npm run dev`

This project runs the frontend and API together in development mode using the configured local environment.

## Production secret handling

Do not commit real secrets to the repository. The app refuses placeholder values at runtime, but production deployments must use a proper secret manager or hosting environment store.

Required steps before production deployment:
1. Rotate the database password, admin password, auth secret, and Moodle token immediately.
2. Store each secret in the deployment platform's secret manager or environment configuration, not in a tracked file.
3. Keep local-only settings in a non-committed `.env` file and never check it into source control.
4. Ensure `DATABASE_URL`, `AUTH_SECRET`, `ADMIN_PASSWORD`, and `MOODLE_TOKEN` are server-only values and are never exposed to the browser.

## Production build

```bash
npm run build
```
