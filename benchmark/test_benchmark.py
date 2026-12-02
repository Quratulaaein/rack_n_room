"""Run with python -m unittest -v test_benchmark from the benchmark directory."""
import copy, json, unittest
from pathlib import Path
from generate import FAMILIES, make_pair, render, solve
from score import score
from validate import recover

HERE=Path(__file__).resolve().parent
class CartScoutChecks(unittest.TestCase):
    def test_generator_relations_across_seeds(self):
        for seed in range(50):
            for family in FAMILIES:
                a,b=make_pair(seed,family)
                self.assertEqual((a,b),make_pair(seed,family))
                self.assertEqual(solve(a)==solve(b),family=="reorder")
                self.assertEqual({c["store"] for c in a["cards"]},{c["store"] for c in b["cards"]})
                self.assertEqual(len(a["cards"]),3)
                for scene in (a,b):
                    for c in scene["cards"]:
                        self.assertTrue(all(c["list"][size]>c["prices"][size] for size in c["prices"]))
    def test_new_seed_with_real_ocr(self):
        a,b=make_pair(3952,"stock")
        for c in (a,b):
            image=render(c)
            self.assertEqual(recover(image)["answer"],solve(c))
    def test_pixel_reader_catches_changed_fee(self):
        a,_=make_pair(262,"fee")
        changed=copy.deepcopy(a)
        winner=solve(a)
        next(c for c in changed["cards"] if c["store"]==winner)["fee"]+=100
        self.assertNotEqual(recover(render(changed))["answer"],solve(a))
    def test_scoring_rejects_duplicate_or_missing_and_penalizes_bad_pair(self):
        key=json.loads((HERE/"pilot/key.json").read_text())
        preds=[{"id":a["id"],"answer":"  "+a["expected"].lower()} for a in key["records"]]
        self.assertEqual(score(key,preds)["pairsCorrect"],5)
        preds[0]["answer"]="Unreadable"
        self.assertEqual(score(key,preds)["pairsCorrect"],4)
        with self.assertRaises(ValueError):score(key,preds+preds[:1])
        with self.assertRaises(ValueError):score(key,preds[:-1])
    def test_published_scores_reproduce(self):
        key=json.loads((HERE/"pilot/key.json").read_text())
        for tag in ("astra","sol"):
            fresh=score(key,json.loads((HERE/"pilot"/(tag+"-predictions.json")).read_text())["responses"])
            saved=json.loads((HERE/"pilot"/(tag+"-scores.json")).read_text())
            self.assertEqual(fresh["pairs"],saved["pairs"])

if __name__=="__main__":unittest.main(verbosity=2)
