# AB Vigor ERP

ERP for AB Vigor Precision LLP: buyer purchase orders, inspection reports, jobwork, attendance and masters in one place.

Node.js (Express) · React (Vite) · PostgreSQL (Drizzle) · npm workspaces

```
apps/api         REST API, sign-in, roles, database
apps/web         the screens
packages/shared  rules both sides use: validation, permissions, workflow, reading limits
Application/     the old app, kept for reference
```

## Start on a PC

Needs Node.js 20.19 or newer (22.13 or newer for `db:import-legacy`) and PostgreSQL installed.

```bash
npm run setup                                                       # first time only
npm run admin:create-super -- --email you@company.com --name "You"  # asks for a password
npm run dev                                                         # http://localhost:5180
```

`setup` makes its own database on port 5440 and does not touch any other PostgreSQL on the PC. Passwords and secrets are generated into `apps/api/.env`, which is never committed.

`npm run db:import-legacy` brings the employees over from the old app. It can be run again safely.

## How work flows

```
Buyer purchase order → Receiving QC → Cutting / Setup / Pipe QC → Jobwork → Final QC → Sales invoice (on the order)
```

- The **part** holds its processes and specifications. Reports are filled from it.
- The sales invoice number, date and quantities are entered on the buyer order, which works out its balance and status.
- Buyers and suppliers have their own masters, and can also be added with **+ New** beside the field that asks for them.
- Job cards and dispatch are built but switched off. Empty `HIDDEN_MODULES` in `packages/shared/src/constants/workflow.ts` to bring them back.
- A report with a reading out of limits cannot be saved as accepted.
- The daily CNC production report: typed in or imported from the shop's Excel sheet, with 100 % production and the
  percentage worked out, and printed or exported in the same format.
- Every report, the jobwork register and attendance export into the company's own Excel formats.
- Every list downloads to Excel as filtered, and Settings exports all registers in one workbook. Reports and orders print.
- Buyer POs, sales invoices and drawing dimensions can be read from a PDF or photo, in the browser.

## Roles

| Role                           | Works on                                                   |
| ------------------------------ | ---------------------------------------------------------- |
| Super Admin, Admin             | everything; Admin cannot change a Super Admin              |
| Manager                        | orders, quality, jobwork, masters, people                  |
| Quality Inspector              | inspection reports, parts, instruments                     |
| Production, Office, HR, Viewer | their own pages; see Role & Permissions for the exact list |

Roles can be edited, and new ones added, under Role & Permissions.

Reset emails are not sent until a mail service is added in `apps/api/src/utils/mailer.ts`. Until then an administrator sets a new password under User Management.

## Commands

| Command                             | Does                                                          |
| ----------------------------------- | ------------------------------------------------------------- |
| `npm run dev`                       | start database, API and web                                   |
| `npm test`                          | API and web tests (their own database)                        |
| `npm run typecheck`, `npm run lint` | code checks                                                   |
| `npm run build`                     | production build                                              |
| `npm run db:backup`                 | database backup into `Backups/` (copy `apps/api/uploads` too) |
| `npm run db:stop`                   | stop the database                                             |

The API also backs the database up by itself every six hours (`BACKUP_HOURS`, `BACKUP_DIR` in `apps/api/.env`) and keeps
the newest 40 automatic backups. To restore one: `pg_restore --clean --if-exists -d <DATABASE_URL> <file>`.

## On a server

1. Install Node.js and PostgreSQL, create a database, copy `apps/api/.env.example` to `apps/api/.env` and fill it in with
   `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`, `WEB_ORIGIN=https://your-domain`, `API_PUBLIC_URL=https://your-domain` and a new `JWT_ACCESS_SECRET`.
2. `npm ci && npm run build && npm run db:migrate && npm run db:seed`
3. `npm start` under pm2 or systemd. The API serves the web app too, so nginx only passes everything to port 4100, over HTTPS.
4. Back up the database and `apps/api/uploads` daily, to another machine.

`apps/api/templates/attendance-template.xlsx` contains employee names, so it is not in git. Copy it to the server by hand; without it only the attendance export fails.
