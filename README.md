# Rack n Room by AP Studios

Rack n Room compares an exact product variant across online shops and nearby pickup ads. Its cart planner groups items by seller, charges delivery once per order and applies configured store discounts. AP Studios can compare a procurement list for studio accessories using the same workflow.

## Submit the prototype

The hackathon demo uses the manual catalogue, browser-based virtual fitting room and local vendor listings. All demo features run without API keys. The repository includes Vercel settings for the static site in `public/`. Follow the [GitHub and Vercel submission guide](docs/DEPLOY-VERCEL.md) for local setup, sample data, optional API keys and the two links to submit.

## Run the hackathon demo

Install Node.js 22 or newer. Unzip the download and open a terminal in the rack-n-room folder containing package.json and the included .env file.

    npm start

Open http://127.0.0.1:3000. No package installation, database, paid API or sign-in is required. Run `npm test` for the product tests. If a transfer hides or omits the dotfile, copy .env.example to .env. Keep a real filled-in .env private.

1. Open Compare at PIN 560001. Search Sony WH-CH520 and select the black variant. Compare the five illustrative listings and the Museum Road pickup ad. The blue variant has its own prices and ads.
2. Open My cart. The seeded headphones, mouse and cable cost ₹4,697 from one online store, ₹4,646 across two online stores, or ₹4,497 including pickup. Select a plan to see the items, shipping and discount per order. Change quantities or remove pickup to recompute the plan.
3. Open Sell locally. Pick an exact variant, enter a shop price, pickup coordinates, an expiry and a public business contact. Saving a demo offer makes it visible in this browser for matching nearby searches. A real submitted phone becomes a call link and a WhatsApp link appears when the merchant opts in. Existing illustrative contacts are masked. Try 12.971, 77.604 for central Bengaluru.
4. Open Benchmark to try the fee-change visual task. The benchmark/ folder includes the gallery, generator, OCR validation, score files, and evaluation notes.

## Virtual fitting room

Choose **Fitting room** from the shopper navigation or open it from a specific product. Search for **Studio Crew Tee** or **Cove Accent Chair** to compare the exact demo variant before or after its preview.

- **Try on clothing** starts with a navy T-shirt and a sample shopper. Choose your own front-facing photo or a video, then move, rotate and size the top. The standard mode uses a flat 2D product image.
- **Place in my room** starts with an ochre accent chair. Upload a room image or video and position the chair on the floor. Scale is visual; use actual measurements to check dimensions.
- **Video** accepts browser-decodable MP4, WebM or MOV files up to 100 MB. Scrub or play a muted clip. Pause, set the product position, click **Mark position**, then repeat at another time. During playback Rack n Room interpolates between these placements. **Save PNG** exports the current frame. It does not export a video or automatically track the person or furniture.
- Photos and custom product images accept JPEG, PNG and WebP up to 20 MB. A transparent PNG or WebP works best for a product cutout. The normal preview processes the files in this tab, keeps them in memory, and discards them when you leave.
- Optional **Generate a garment try-on** sends a downsampled still frame and garment image to FASHN after explicit consent. It renders a single image of a top. Enable it on the Node server with FASHN_API_KEY. For remote access also set TRYON_ACCESS_CODE and use HTTPS. The static demo uses the on-device preview only. See docs/TRYON.md.

## Go live

Set DATA_MODE=live and restart. The catalogue starts empty until you supply your own data. Configure the entries for the features you plan to use.

| .env entry | What to supply |
| --- | --- |
| SERPAPI_KEY | SerpApi private key. Enables India Google Shopping discovery and seller lookup for a user-selected listing group. The application uses one key for both engines. Coverage varies by query. [Get a key](https://serpapi.com/manage-api-key) |
| GOOGLE_MAPS_API_KEY | Optional server-side Google Maps Platform key with the Geocoding API enabled and billing configured. Resolves Indian PIN codes without a preconfigured coordinate. Device location and merchant-supplied PIN points also work. [Setup](https://developers.google.com/maps/documentation/geocoding/guides-v3/get-api-key) |
| MERCHANT_FEED_FILE | Path to a current INR JSON file from participating sellers. Supplies exact variant identifiers, quantity, price, eligible PINs, checkout links and order-level delivery rules. Required to compare a live whole cart or associate a local ad with a catalogue variant. Read docs/FEEDS.md. |
| VENDOR_ADMIN_TOKEN | A secret you generate and share only with approved posters. Enables persistent local-offer submissions through Sell locally. No local-ad, WhatsApp or Places API key is required. |
| FASHN_API_KEY | Optional FASHN secret for a generated still preview of a top. The 2D photo and video previews are free of API calls. |
| TRYON_ACCESS_CODE | Set your own shared private demo code before enabling paid generation for remote users. For loopback-only use the code is optional. The server caps requests at eight starts per rolling hour per process. |
| STATE_DIR | Writable directory for local ad records, separated by data mode. Default .state. |
| HOST / PORT | Local server defaults to 127.0.0.1:3000. For team hosting, use a persistent disk, a single app process, HTTPS and restricted operator access. |

Generate your posting secret locally:

    node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

Live product results come from the configured feed or provider. Cart prices require known merchant shipping rules. A discovery result with an unknown final total displays that status and a store link. A listing returned by a search provider is not a checkout guarantee. A product-specific local ad comes from an approved merchant and expires automatically. Visit docs/PROVIDERS.md for account setup, source documentation, data limits and what was tested.

## Project map

    public/        Shopper and vendor interfaces, sample catalogue, shared cart calculations
    server/        Node HTTP server, current merchant feed loader and live provider adapters
    tests/         Shopping and server regression tests
    docs/          API and feed setup
    benchmark/     Synthetic comparison cases, original responses and independent validator

The web app runs entirely in JavaScript. Python, Pillow and Tesseract are only needed to generate or OCR-check new visual benchmark cases. The hosted hackathon preview runs the static demo with browser-only submissions. The downloadable Node app runs both demo and live modes.

## Planning rules and scope

Whole-cart search examines feasible allocations of up to eight units, including units split across stores when stock requires it. Ties favor fewer orders. If the configured search bound is exceeded, the UI asks for a smaller cart. Unknown shipping, insufficient stock, an expired feed and unsupported delivery PINs cannot win a complete plan. Local ads represent a single available pickup unit per merchant and SKU. Distances use straight lines from the PIN centre or device coordinates. Personal travel costs, membership discounts, payment-card offers and checkout payment are outside this prototype.
