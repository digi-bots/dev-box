# Dev-Box — GitHub Pages Ready Clone + Hybrid Dynamic Admin Panel

A complete, GitHub-ready static + hybrid dynamic source code marketplace (**Dev-Box**), including all **69 scripts**, **11 categories**, **19 community requests**, **nested menus & sub-menus**, **logged-in Dashboard / Activity / Video-Watch Task Verification / Checkout / Support Chat**, **legal pages**, **custom Dev-Box branding**, and a **fully responsive Hybrid Admin CMS**.

---

## Features

- **100% GitHub Pages Ready**: Works directly on `https://<username>.github.io/<repo>/` or custom domain with zero PHP/MySQL required. Includes `.nojekyll`, `404.html` smart clean-URL router, and `.github/workflows/deploy.yml`.
- **Exact Layout & Cloned Menus / Sub-Menus**:
  - Desktop Header (`Home`, `Browse` with all 11 Category Sub-Menus + `Free via Task`, `Requests` with sort sub-menus, `Resources` with Legal & Social sub-menus, Live Instant Search, User Profile Dropdown).
  - Mobile Slide-over Drawer with expandable Sub-Menus + 5-slot Mobile Bottom Navigation (`Home`, `Browse`, `Requests`, `Chat`, `Profile`).
  - Full Marketplace (`scripts.html`), Script Detail (`script.html?slug=...`) with interactive **Donate & Download** and **Complete Task for Free** unlock modals, Community Requests (`requests.html`) with upvotes & sorting, Auth (`login.html`, `register.html`), Support Chat (`chat.html`), and Legal Pages (`page.html?slug=...`).
- **Professional Hybrid & Dynamic Admin Panel (`admin.html`)**:
  - **Default Admin Login**: `admin@dev-box.com` / `admin123` (changeable in Settings).
  - **Hybrid Persistence**:
    1. **Local Browser Preview Mode**: Edits save instantly to `localStorage` and update the storefront immediately.
    2. **GitHub Live Sync Mode**: Enter your GitHub Owner, Repo, Branch, and Personal Access Token (`repo` scope) in **Hybrid Sync & Settings** to commit & publish `data/site-data.json` straight to GitHub from the browser!
    3. **JSON Export / Import**: Download `site-data.json` or import backups anytime.
    4. **Optional Node.js Hybrid Server (`server.js`)**: Run `npm start` locally or on any VPS/Render/Railway to persist admin edits directly to `data/site-data.json` on disk.
  - **Light & Dark Theme** + **Full Mobile/Tablet/Desktop Responsive UI**.

---

## How to Host on GitHub Pages

1. Create a new GitHub repository (e.g. `dev-box`).
2. Upload all contents of the `dev-box/` folder to the repository root (`index.html`, `admin.html`, `assets/`, `data/`, `.nojekyll`, `.github/`).
3. Go to **Repository Settings → Pages**.
4. Under **Build and deployment → Source**, choose **GitHub Actions** (or **Deploy from a branch → `main` / `(root)`**).
5. Your site will be live at `https://<your-username>.github.io/<repo-name>/`!
6. Open `/admin.html`, sign in with `admin@dev-box.com` / `admin123`, customize your scripts, menus, sub-menus, and branding, then use **Hybrid Sync & Settings → Push & Publish to GitHub** to save changes globally.

---

## Firebase Production Mode (Cloud Firestore + Firebase Auth — Free Spark Plan)

Dev-Box includes built-in support for a real multi-user production database using **Cloud Firestore** and **Firebase Authentication** (zero backend server needed — works directly on Vercel & GitHub Pages):

1. Go to [Firebase Console](https://console.firebase.google.com/) and create a project on the free **Spark Plan**.
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Create a **Firestore Database** (Production mode).
4. Add a **Web App** in Project Settings and copy the `firebaseConfig` snippet.
5. Open **`/admin.html` → Sync, Firebase & SEO → Firebase Production Database**:
   - Paste your snippet and click **Auto-Fill Fields**, check **Enable Firebase Production Mode**, and click **Save Firebase Config**.
   - Click **1-Click Seed Firestore** (creates/signs in your Firebase Admin account and uploads all 69 scripts, 19 requests, and site config to Firestore).
   - Click **View firestore.rules** and publish those rules under **Firebase Console → Firestore Database → Rules**.
   - Click **Push & Publish to GitHub** (or export `site-data.json`) so live visitors connect automatically.

---

## Optional Local / VPS Run (Node.js Hybrid Mode)

```bash
node server.js
```
Then visit `http://localhost:3000` and `http://localhost:3000/admin.html`.
