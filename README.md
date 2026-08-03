# Yes Research Consultancy — Scholar Ledger

Real backend for tracking scholars' chapters, payments, and deadlines, with
separate logins for you (the consultant) and each scholar. This version
matches everything built in the interactive preview: customizable fields,
customizable chapters (add/delete/rename/reorder), customizable payment
options, payment date + screenshot upload, self-registration with approval,
and unique scholar IDs (YRC-0001, YRC-0002, ...).

## What's inside

- `server.js` — Express backend. Handles login, and a small set of endpoints.
- `db.js` — reads/writes `data/db.json`. No external database needed.
- `public/index.html` — the whole app (dashboard, scholar management,
  payments, projects board, reports).

### How data is stored

Rather than dozens of narrow endpoints, most of the admin side works through
one pair of routes:

- `GET /api/state` — returns everything (fields, chapters, payment options,
  scholars) for the admin, or just your own record if you're a scholar.
- `PUT /api/state` — **admin only**. Overwrites fields/chapters/payment
  options/scholars in one shot. This is what every "add/delete/edit" action
  in the UI calls.

Scholars can't use that endpoint. They get two narrow ones instead:
- `PUT /api/scholars/self/profile` — for the one-time "complete your
  profile" form.
- `POST /api/scholars/self/payments/:index/screenshot` — for uploading proof
  of a payment.

Passwords/access codes are hashed with bcrypt and never sent back to the
browser. Sessions use signed tokens (30-day expiry).

## Run it on your own computer first

Needs [Node.js](https://nodejs.org) 18+.

```
cd yrc-app
npm install
npm start
```

Open **http://localhost:3000**. First login:
- **Consultant PIN:** `1234` — change it right away by calling
  `POST /api/auth/change-admin-pin` with your current and new PIN (there's
  no button for this in the UI yet — ask me to add one if you'd like it).

## Putting it on GitHub

1. Unzip this project.
2. Go to [github.com](https://github.com) → **New repository** (keep it
   **Private** — it will hold scholar data). Skip adding a README, you have one.
3. On the repo page: **Add file → Upload files**, drag in everything —
   `server.js`, `db.js`, `package.json`, `.gitignore`, `README.md`, and the
   whole `public` folder — then commit.

*(Command-line alternative: `git init`, `git add .`,
`git commit -m "initial"`, then follow GitHub's "push an existing
repository" instructions.)*

## Deploying on Render (free tier to start)

1. [render.com](https://render.com) → sign up → sign in with GitHub.
2. **New → Web Service** → pick your repo.
3. **Build Command:** `npm install`. **Start Command:** `npm start`.
4. Once live, go to **Disks → Add Disk**, mount path
   `/opt/render/project/src/data`, 1 GB. Without this, a redeploy wipes your
   scholar data.
5. Open the `https://your-app-name.onrender.com` URL Render gives you, log
   in with the PIN above, and change it immediately.

## Sharing with scholars

Add each scholar from the dashboard (their name + a 4-digit access code you
choose), or let them self-register from the Register tab and approve them
from Scholar Management. Send them the same URL — on their phone, "Add to
Home Screen" from the browser menu gives it an app icon.

## Known limits worth knowing about

- Payment screenshots are stored as embedded image data inside `db.json`
  rather than as separate files. Fine for a small number of scholars;
  if usage grows, this should move to real file storage.
- The admin PIN is a single shared PIN, not a full user-accounts system.
  Anyone with the PIN has full access — keep it private and change it if
  you ever suspect it's been shared.
