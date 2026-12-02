# Supply live cart offers

Use a current file from merchants who have agreed to provide their product, inventory, delivery and pricing data. Retailers with the same product must refer to the same canonical productId, including size, colour, quantity and condition. A merchantId identifies the fulfilling seller or storefront with one common delivery policy. Separate storefronts with different shipping policies. For eligible destinations in this first version, each seller has a single flat fee or one free-delivery threshold and an optional fixed, automatic order discount. More complex merchant policies need an adapter before ranking.

Copy merchant-feed.example.json to a working file, replace sample identities, URLs, prices, quantities, coverage and timestamps with real current values, and set MERCHANT_FEED_FILE to its absolute path. Set DATA_MODE=live and restart. The example contains fictional offers and a past validity window to prevent accidental use as a current quote. Store prices in integer paise (₹349.50 = 34950), inclusive of mandatory item taxes/charges. The example uses one model across two stores. Add more products for a multi-line cart. A current feed is read per catalogue request, so update it using atomic rename and reload the page to pick it up.

- checkedAt and validUntil are ISO 8601 timestamps with timezone. Expired snapshots expose product identities for ad matching and withhold all online quotes. Reject future check times. Choose the window the merchant can honor.
- products[].links optionally contains exact product URLs accepted in the search box. Products with different variants must have different IDs. aliases is an optional list of search strings.
- merchants[].pins is an explicit list of deliverable PIN codes. Use "*" only for a policy covering every Indian PIN. shippingPaise is a fixed order fee or null if unknown. freeFromPaise is the free-delivery threshold or null for none. discountFromPaise and discountPaise are both zero if no automatic checkout discount applies.
- offers[] contains one current listing per seller and product. stock is the number of available units. url is its real listing. A quote with unknown shipping may appear as a listing and stays outside cheapest-total rankings.
- pins maps optional delivery-area PINs to approximate coordinates for nearby ad matching. Without these coordinates, use device location or optional Google geocoding.
- Publish local ads via Sell locally with the operator token. This avoids combining an unverified directory listing with an unrelated item price. Replace the sample retailer search links with genuine product URLs for live feeds.

Single-process vendor posts are serialized and atomically saved to STATE_DIR. Use a shared transactional data store and merchant-specific authentication before running multiple writer instances.

## Fitting-room product images

Place a merchant-authorized transparent PNG or WebP in public/fitting-assets/. Add the following optional field to the matching exact product record. The app accepts local cutout filenames only. Select "wear" for apparel and "room" for home products. Optional placement values align the overlay to the bundled sample scene. x and y are normalized centre coordinates, width is a fraction of scene width, and angle is in degrees. Customers can also supply their own product photo during a preview.

    "preview": {
      "kind": "wear",
      "asset": "fitting-assets/navy-tee.png",
      "placement": {"x": 0.5, "y": 0.535, "width": 0.544, "angle": 0}
    }

The bundled tee, chair, model and interior are generated examples. Both inventory and pricing for the two demo SKUs are illustrative.
