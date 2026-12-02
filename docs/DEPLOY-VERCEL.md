# Run and submit Rack n Room

Use the bundled sample catalogue for the hackathon. One public deployment can demonstrate exact-variant price comparison, whole-cart totals, nearby shops, the photo/video fitting room, and the visual benchmark. This configuration requires zero API keys.

## 1. Run locally

1. Install Node.js 22 or newer, including npm. [Node.js downloads](https://nodejs.org/en/download)
2. Extract the code ZIP. Open a terminal in the folder containing `package.json`, `public/` and `vercel.json`. On a fresh GitHub clone, copy `.env.example` to `.env`. On macOS/Linux use `cp .env.example .env`. In Windows PowerShell use `Copy-Item .env.example .env`. The distributed ZIP already contains a sample .env with blank credentials.
3. Run `npm test`, then `npm start`. Open http://127.0.0.1:3000. There are no npm dependencies to install for this prototype. Press Ctrl+C in the terminal to stop it.

## 2. Use or edit manual data

You can submit the included data as-is and identify prices as illustrative. To change the demo, edit `public/catalog.json` and refresh the local page. Commit and push your edits to update the Git-backed deployment.

| Entry | What to edit |
| --- | --- |
| products | One ID for each exact model, size and colour. Copy an existing record to add a new variant and give it a unique ID. |
| offers | Add one row per product and merchant. Reuse the matching productId and merchantId. Set pricePaise, available stock and a listing or search URL. ₹549 = 54900 paise. |
| merchants | Each store's label, delivery fee, free-delivery threshold, discount and covered PINs. The cart applies the fee once per order. |
| pins and localOffers | A PIN centre plus a product-specific shop offer, price, pickup coordinates, expiry and contact. Reuse a sample marked fixture for a fictional shop. Use a shop's approved public contact for genuine listings. |
| products[].preview | Connects an exact variant to a transparent product image in public/fitting-assets/. The included tee and chair already have preview images. |

**Example edit.** In offers, find the Amazon row for `cove-chair-ochre`. Change its `pricePaise` from `849900` to `799900`. Search for **Cove Accent Chair** and select the ochre variant. The illustrative listing will show ₹7,999. Click **See in my room** to preview that same chair. This edit leaves the three-item sample cart intact.

**Local ads for judges.** Put shared demo listings in `localOffers` and commit them. A new listing entered through **Sell locally** on the static site stays in the browser that submitted it. Uploads in the standard fitting room also stay in that tab. No account or service is needed to try either feature.

## 3. Put the source on GitHub

The commands assume a new empty GitHub repository. Sign in to Git, create a repository such as `rack-n-room`, and leave GitHub's initial README, license and .gitignore options unchecked. Choose visibility that lets judges open the source under the event's rules. [Create a repository](https://github.com/new) · [GitHub's local-project instructions](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)

From the directory containing `package.json`, run these commands. Replace YOUR-USERNAME and the repository name with your actual values.

```sh
git init -b main
git add .
git status --short
git commit -m "Submit Rack n Room hackathon prototype"
git remote add origin https://github.com/YOUR-USERNAME/rack-n-room.git
git push -u origin main
```

The staged files should include `vercel.json`, `public/`, `server/`, `tests/`, `benchmark/`, `docs/`, `.gitignore` and `.env.example`. The supplied .gitignore keeps your local .env out of Git. Push the extracted source tree. Vercel needs the individual files to deploy it.

## 4. Deploy the prototype on Vercel

1. Open [Vercel New Project](https://vercel.com/new), connect the GitHub account containing the repo, select the repository and click **Import**. Grant Vercel access to that repository if prompted.
2. Set **Root Directory** to the directory containing `package.json` and `vercel.json`. This is the repository root (`.` or `./`) if you used the Git commands above. If GitHub shows everything inside a `rack-n-room/` subfolder, select that subfolder.
3. The included `vercel.json` sets **Framework Preset** to **Other**, skips the **Build Command** and sets **Output Directory** to **public**. Leave environment variables empty. If using the previous code ZIP without this file, choose **Other**, enable the Build Command override and leave it empty, then override Output Directory with `public`.
4. Click **Deploy**. Once the production deployment is ready, open the project's production domain. Future pushes to the connected production branch update it. [Vercel Git integration](https://vercel.com/docs/git) · [Static build settings](https://vercel.com/docs/deployments/configure-a-build) · [Production domains](https://vercel.com/docs/deployments/environments)

**What is deployed.** Vercel serves the files in `public/`. Its runtime.json selects the manual catalogue and browser preview, so the deployed prototype makes zero paid API calls. The Node server in `server/` is available for local use or separate server hosting. Turning on the optional services requires that server or a serverless adaptation with shared storage for persistent ads and try-on jobs. Adding keys to this static Vercel project alone has no effect.

## 5. Optional API keys for the Node server

| Environment variable | Where to get it and when to use it |
| --- | --- |
| SERPAPI_KEY | Sign in to [SerpApi's API key dashboard](https://serpapi.com/manage-api-key) and copy your private API key. Set DATA_MODE=live for live shopping search and seller groups. Store coverage varies. |
| GOOGLE_MAPS_API_KEY | Choose a Google Cloud project, enable billing and the Geocoding API, create a server-side API key under Keys & Credentials, and restrict it to this API. Use with DATA_MODE=live to resolve extra Indian PINs. [Google Maps setup](https://developers.google.com/maps/documentation/geocoding/guides-v3/get-api-key) |
| FASHN_API_KEY | Sign up, buy API credits, then create a key in the developer dashboard. Enables the optional generated still of a shopper wearing a top on the Node server. The normal photo/video fitting room already works offline from the provider. [FASHN API setup](https://docs.fashn.ai/getting-started/api-setup) |
| VENDOR_ADMIN_TOKEN / TRYON_ACCESS_CODE | Choose your own private strings. The first enables persistent vendor posting on the Node server. The second controls remote access to paid try-on renders. These do not come from a provider. |
| MERCHANT_FEED_FILE | Optional data-file path for live mode. Supply current inventory, exact product IDs and store shipping rules for live whole-cart totals. A shopping search API alone does not supply those basket rules. See [merchant feed guide](FEEDS.md). |

For local live mode, fill the values you plan to use in `.env` and restart `npm start`. A live server starts with an empty merchant catalogue unless you supply a feed. Keep the manual hackathon demo in DATA_MODE=demo. Only share example settings without credentials.

## 6. Submit the two links

Copy the repository homepage from GitHub and the production website URL from Vercel. Open both in a signed-out or incognito window and check the access judges will have. If your event requires a private repository, grant the requested judge access instead.

A one-minute demo starts at PIN **560001**. Open **My cart** to show the supplied three-item list at ₹4,697 from one online store, ₹4,646 across online stores or ₹4,497 including pickup. Then open **Fitting room**, switch from the navy tee to the ochre chair and save a preview. These prices describe the bundled illustrative data.

```text
GitHub repository: [paste the actual repository homepage]
Live prototype: [paste the Vercel production URL]
Demo data: Illustrative retailer prices and local offers. The photo/video fitting room runs on-device.
```
