# Hosting Both DistributionFlow & RetailFlow Free on Cloudflare Pages

Both websites deploy from this single GitHub repository and connect to the exact same free Firebase Spark project. Zero paid services and zero credit card required.

## Cloudflare Pages Settings for RetailFlow (Second Site)
- **Project name:** `retailflow-erp` (produces `https://retailflow-erp.pages.dev`; if taken, use `retailflow-pos` or `retailflow-in`)
- **Framework preset:** `None` (or `Vite`)
- **Build command:** `npm run build:retailflow`
- **Build output directory:** `dist`
- **Environment variables:**
  - `VITE_PRODUCT_MODE` = `retailflow`
  - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` (exact same values as your DistributionFlow project)

## Firebase Authentication Authorized Domains
In **Firebase Console → Build → Authentication → Settings → Authorized domains**, ensure these domains are listed:
1. `distributionflow-erp.pages.dev`
2. `retailflow-erp.pages.dev` (or your chosen Cloudflare Pages domain)
3. `localhost`
4. `127.0.0.1`

## Rollback on Cloudflare Pages (1 Tap)
Open **Cloudflare Dashboard → Workers & Pages → retailflow-erp → Deployments** → tap the **3 dots (`...`)** on any previous working deployment → tap **Rollback to this deployment**.
