# Virtual try-on for tops

A shopper can preview a top on a still photo of themselves or on one frame they choose from a video. FASHN generates one still image. The visual preview helps the shopper consider colour and styling. Sizing and physical fit require the retailer's measurements.

## Activate the optional renderer

Create a private API key in FASHN's developer dashboard and add credits. Set `FASHN_API_KEY` in the server's `.env` file and restart Rack n Room. The integration requests one output with `tryon-v1.6`. FASHN lists one credit per successful output for this model. [FASHN dashboard](https://app.fashn.ai/api) · [Model and cost](https://docs.fashn.ai/api-reference/tryon-v1-6)

## What leaves the device

When the shopper confirms generation, Rack n Room sends FASHN two images through the server. One contains the person and one contains the garment. For video input, the browser extracts the selected frame before uploading. Re-encoding the images on a canvas also discards original file metadata. The provider module keeps no logs, files or application records. Route handlers and hosting logs should exclude request bodies, image outputs and API credentials.

FASHN says it deletes temporary base64 input copies when processing ends, with automatic cleanup within one day as a backstop. It makes base64 output available for 60 minutes after completion. Request metadata, including placeholders for base64 content and the job's status, can persist. FASHN says model training on customer content requires a separate express opt-in. Explain this processing before the shopper submits images. Rack n Room requires a consent checkbox before starting each render. [FASHN data retention and privacy](https://docs.fashn.ai/api-overview/data-retention-privacy)

## Server integration

| Function | Input | Output |
| --- | --- | --- |
| `startTryOn({ person, garment, apiKey, fetchImpl })` | Two base64 JPEG or PNG data URIs | Promise resolving to a prediction ID string |
| `pollTryOn({ id, apiKey, fetchImpl })` | ID of the submitted prediction | Promise resolving to `{state:'pending'}`, `{state:'completed',image}` or `{state:'failed'}` |

Both functions live in `server/tryon-provider.mjs`. The optional `fetchImpl` defaults to Node's native fetch. POSTed inputs must each decode to fewer than 2 MiB. A raster can span up to 4,096 pixels on either side and 8 million pixels overall. The adapter checks base64, format signatures and header dimensions before contacting FASHN. For a compact upload, re-encode each image with its longest edge around 1,296 pixels. The provider processes v1.6 at 864 × 1,296. [Model parameters](https://docs.fashn.ai/api-reference/tryon-v1-6)

The start helper sends the two images to the fixed FASHN run endpoint, requesting `category: "tops"`, balanced mode and base64 output. The poll helper reads the matching prediction at FASHN's status endpoint. A completed local response contains a validated JPEG or PNG data URI. Expired outputs and failed predictions surface as a failed preview. Provider access errors throw a short message. [FASHN run and status endpoints](https://docs.fashn.ai/api-overview/api-fundamentals)

The server keeps the provider key private and issues a random bearer handle for each job. Handles expire after 15 minutes and stay in process memory. Server responses use Cache-Control: no-store. The input body is capped before JSON parsing. Rack n Room permits eight creation attempts per rolling hour per process and retries status polling without resubmitting the pictures. Loopback-only access can run with the provider key alone. For remote callers also set TRYON_ACCESS_CODE and serve over HTTPS. Each permitted viewer with that code can consume the configured credits.

## Test

From the project root, run `node --test server/tryon-provider.test.mjs`. These tests use tiny generated fixture images and mocked API responses. A live account, credits and a consenting shopper's photos are needed to verify a real render.
