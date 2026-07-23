[Test the template](./d4-test.md) < Back | **Return to** > [Developer Guide](../README.md)

---

# Deploy step 5: Deploy the web client for users

## Build static assets

1. From the repository root, run **`npm run build`**.
2. Webpack writes output to the **`build/`** folder (see [`webpack.prod.js`](../../../webpack.prod.js)).

## Configure production `config.js` and `version.js`

After build, adjust copies under `build/` if needed:

* **`config.js`** — Same shape as [`app/public/config.js`](../../../app/public/config.js): set every `*ServiceOrigin` to your Twinit stack, **`applicationId`**, and **`baseRoot`** to the **public URL** where the app is hosted.
* **`version.js`** — Align with your release label (shown in the client chrome when configured).

## Host static files

Twinit does not host the SPA; upload **`build/`** contents to your CDN or static host. Update the application’s **allowed redirects** and **authorized origins** in the Twinit console to include the hosted URL (same requirement as Quick Model View).

---

[Test the template](./d4-test.md) < Back | **Return to** > [Developer Guide](../README.md)
