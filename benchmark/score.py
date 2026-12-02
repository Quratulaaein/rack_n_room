#!/usr/bin/env python3
"""Score a blind reader or the shelf-price baseline on exact store answers and complete pairs."""
import argparse, json
from pathlib import Path

def score(key, responses):
    actual={row["id"]:row["answer"] for row in responses}
    expected={row["id"]:row["expected"] for row in key["records"]}
    if set(actual)!=set(expected) or len(actual)!=len(responses):
        raise ValueError("Provide exactly one response per task ID.")
    hits={k:isinstance(actual[k],str) and actual[k].strip().casefold()==v.casefold() for k,v in expected.items()}
    details=[]; family={}
    for pair in key["pairs"]:
        ids=pair["ids"]; matched=all(hits[k] for k in ids)
        details.append({**pair,"answer":[actual[k] for k in ids],"expected":[expected[k] for k in ids],
                        "correct":[hits[k] for k in ids],"pass":matched})
        m=family.setdefault(pair["family"],{"pairsCorrect":0,"pairsTotal":0,"imagesCorrect":0,"imagesTotal":0})
        m["pairsCorrect"]+=int(matched);m["pairsTotal"]+=1
        m["imagesCorrect"]+=sum(hits[k] for k in ids);m["imagesTotal"]+=len(ids)
    return {"imagesCorrect":sum(hits.values()),"imagesTotal":len(hits),"pairsCorrect":sum(r["pass"] for r in details),
            "pairsTotal":len(details),"family":family,"pairs":details}

def score_file(directory, source, target):
    ref=json.loads((directory/"key.json").read_text())
    if source=="baseline":
        source_data=json.loads((directory/"validation.json").read_text())
        responses=[{"id":r["id"],"answer":r["shelfPriceOnlyBaseline"]} for r in source_data["records"]]
        method={"label":"Shelf price only","protocol":"Cheapest in-stock current shelf price for the selected size, with no delivery or pickup fees."}
    else:
        preds=json.loads(Path(source).read_text());responses=preds["responses"];method=preds["method"]
    out={"method":method,**score(ref,responses)}
    target.write_text(json.dumps(out,indent=2)+"\n");return out

if __name__=="__main__":
    a=argparse.ArgumentParser(description=__doc__);a.add_argument("directory",type=Path)
    a.add_argument("predictions",help="JSON with method/responses, or the literal baseline");a.add_argument("output",type=Path)
    args=a.parse_args();r=score_file(args.directory,args.predictions,args.output)
    print(r["method"]["label"],r["imagesCorrect"],"/",r["imagesTotal"],"images;",r["pairsCorrect"],"/",r["pairsTotal"],"pairs")
