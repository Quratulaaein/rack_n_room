# Connecting Rack n Room to live data

The sample catalog runs locally without credentials. The two optional integrations below cover online shopping and PIN lookup. A local merchant supplies the product-specific ad and public business contact details.

| Capability | Setup | Data returned |
| --- | --- | --- |
| Online product discovery and offers | Create a SerpApi account, copy its private key into the shopping-key entry in the server's `.env`, and restart the server. One key serves both search engines. [SerpApi dashboard](https://serpapi.com/manage-api-key) | Product choices, then the sellers Google Shopping found for the selected product. A result can have zero eligible offers. |
| Indian PIN lookup | Enable billing and Geocoding API in a Google Cloud project. Create a server key, restrict it to the Geocoding API, set a quota, and use the geocoding-key entry in `.env`. [Google setup guide](https://developers.google.com/maps/documentation/geocoding/guides-v3/get-api-key) | Approximate coordinates and a location label for a matching six-digit Indian PIN. |

## Online offers

1. Search using a product name, model, size or capacity. The server queries SerpApi's `google_shopping` engine in English with India as the market. The selectable results come from the first page's `shopping_results` entries carrying an `immersive_product_page_token`. The server sends queries to the provider's fixed endpoint. Pasted retail URLs do not trigger URL importing. [Google Shopping API](https://serpapi.com/google-shopping-api)
2. Choose the exact variant. The server passes the selected token as `page_token` to `google_immersive_product` and asks for `more_stores=true`. Each seller link comes from `product_results.stores[].link`. Availability varies with the product, search coverage and region. A specific retailer such as Amazon or Flipkart can be absent. Each search and detail lookup makes one provider request. [Google Immersive Product API](https://serpapi.com/google-immersive-product-api)
3. Compare the offers. The adapter stores integer paise for amounts explicitly labelled in rupees. It accepts a zero delivery charge when the provider states one. Unknown shipping and missing totals stay empty. It skips unmarked currencies, foreign currencies and installment offers. Only explicit in-stock or out-of-stock labels set a stock state. The displayed check time records when Rack n Room retrieved the response. SerpApi may serve cached results. [Price, stock and cache fields](https://serpapi.com/google-immersive-product-api)

Reported totals cover a **single item** under the provider's delivery assumptions. Search targets India and the site uses the shopper's PIN for local discovery. A single-item estimate can differ from checkout at that PIN. Delivery thresholds, membership, coupons, stock, variant, taxes and minimum order value can change the outcome.

For whole-cart comparisons, add a merchant feed with stable variant IDs, available stock, item prices, a delivery area and an explicit per-order fee or free-shipping threshold. Group items by the fulfilling seller and apply the fee once to that subtotal. Live search offers alone cannot establish the rules for a multi-item checkout. Rack n Room's demo cart uses its supplied merchant policies.

## Local product ads and PIN lookup

A local offer needs an identifiable product variant, advertised price, pickup location, a current validity window and a business contact supplied by the vendor. A directory listing of a nearby store cannot establish what it sells today. An onboarding process can accept a merchant's feed or submitted ad with permission to show its advertised price and contact. Link the ad to the same catalog variant shoppers select online.

The geocoding request filters by both country and postal code. The adapter independently checks the returned country and full PIN and rejects partial matches. Distance from a PIN point is an approximation. Display Google Maps attribution next to Google-derived location information in line with Google's guidance. [Component filters](https://developers.google.com/maps/documentation/geocoding/guides-v3/requests-geocoding) · [Attribution and usage policies](https://developers.google.com/maps/documentation/geocoding/policies)

## Testing

From the codebase root, run `node --test server/providers.test.mjs`. The tests use recorded field shapes with fictional values and make no paid requests. To confirm account access, set your keys locally, restart the app, search for a specific model, select a candidate and open its seller link. Try a valid PIN outside the bundled sample locations to exercise geocoding. Keep credentials on the server and outside your published source archive.
