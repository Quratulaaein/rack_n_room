# Rack n Room visual evaluation

## What the question tests

The buyer needs a particular cable size. An image shows three fictional retailers, with a crossed-out list price and a current price for each of two sizes, a stock badge, and a delivery or pickup fee. The answer is the in-stock retailer with the smallest sum of the selected size’s current price and the applicable fee. All amounts are INR. Exactly one retailer wins. The prompt asks for the store name and exact-match scoring ignores surrounding whitespace and letter case.

The archived pilot PNGs and prediction files preserve the original evaluation inputs. New examples display the Rack n Room name.

## Pilot

Five generated pairs contain ten images. The two images within a pair separately test what happens when store cards change places, one delivery charge increases, a listing sells out, the selected size changes, or prices switch between stores. The code generates both the listing image and a hidden structured record. The intended answer comes from the record. A second program reads pixels without consulting the generator’s coordinates or source record at evaluation time. It uses fixed template-specific regions and Tesseract to read the displayed variant, row labels, current price, seller, stock badge, fulfilment method, and fee. It independently recomputes eligible totals and compares the read-back fields and answer with the hidden record.

| Reader | Images correct | Both images in pair correct |
|---|---:|---:|
| GPT-6.2 Astra | 10/10 | 5/5 |
| GPT-6.2 Sol | 10/10 | 5/5 |
| Shelf price only | 9/10 | 4/5 |

Two separately configured Codex vision sessions received identical questions and the same ten anonymized PNGs in alphabetic ID order. The readers had no keys, pair IDs, or generator code, and each gave one response per image. These are observations from those sessions, not provider API runs. The baseline respects variant and availability but ignores pickup/delivery charges. It missed the case where Northline’s shelf price was ₹415, delivery was ₹59, and Shopwell offered ₹430 plus ₹9 pickup.

Both readers solved the pilot. That small result supports basic legibility and says little about differences between models. Product cards are synthetic, clean, English-language images of one product family in one layout. The experiment does not cover live retailer feeds, taxes, checkout changes, merchant reliability, or performance on real carts.

## Files

- `pilot/images/` and `pilot/tasks.json` are the blinded image/question package. The manifest binds each task to its image SHA-256.
- `pilot/key.json` gives the hidden pair membership, seed, scene, prices, eligible answer and store fields. Show only image and question to blind readers.
- `pilot/validation.json` includes actual pixel-read fields, per-store totals, checksum and reference agreement for all ten images.
- `pilot/astra-predictions.json` and `pilot/sol-predictions.json` preserve exact raw store names, IDs, method and prompt. The three `*-scores.json` files contain per-case and per-family outcomes.
- `heldout-validation.json` records pixel-read validation of 50 more images (25 pairs, seeds 1400–1424). These images were not used to score either model.
- `test-log.txt` records five passing offline checks. They include 250 generated pairs across 50 seeds plus fresh raster/score checks.

## Reproduce

Use Python 3.10 or later, Pillow, Tesseract with English language data, and DejaVu Sans fonts. The scripts run locally with no model account. The CLI can generate up to 1,000 pairs per invocation. Different font or Pillow installations can produce different PNG bytes, so use the supplied images to reproduce the original pilot evaluation.

```sh
cd benchmark
python -m pip install Pillow
python generate.py ./new-cases --pairs 5 --seed 261
python validate.py ./new-cases
python score.py pilot pilot/astra-predictions.json ./astra-replay.json
python score.py pilot baseline ./baseline-replay.json
python -m unittest -v test_benchmark
```

To repeat the additional validator run, generate 25 pairs with `--seed 1400` and validate their output. For fresh model evaluations, give each independent reader only `tasks.json` and `images/`. Save the outputs in the same JSON structure as `pilot/astra-predictions.json`, then run `score.py` against the new dataset. A complete run requires one answer per image. Neither generation nor OCR validation uses a paid API. Different provider evaluations may incur provider charges.
