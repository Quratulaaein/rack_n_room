#!/usr/bin/env python3
"""Render seeded, fictional Rack n Room shopping tasks and keep answers in a separate key."""
import argparse, copy, hashlib, json, random
from functools import lru_cache
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

QUESTION = ("Buy the selected size shown at the top. Among in-stock offers, which store has the lowest total "
            "after its delivery or pickup fee? Use the current price for that size. Reply with the store name only.")
FAMILIES = ("reorder", "fee", "stock", "size", "sale")
STORES = ("Northline", "Marketlane", "Shopwell")
PRODUCTS = ("Braided USB-C cable", "Woven charging cable", "USB-C data cable")
W, H = 1060, 570
INK, SECONDARY, PAPER, GREEN, GRAY = "#192b29", "#53645f", "#f4f6ed", "#125c4b", "#aebcb1"
FONTROOT = Path("/usr/share/fonts/truetype/dejavu")

@lru_cache()
def font(size, bold=False):
    family = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    try: return ImageFont.truetype(str(FONTROOT/family), size)
    except OSError: return ImageFont.truetype(family, size)

def make_pair(seed, family):
    if family not in FAMILIES: raise ValueError("Unknown family")
    rng = random.Random(seed)
    stores = list(STORES)
    rng.shuffle(stores)
    target = rng.choice(("1 m", "2 m"))
    other = "1 m" if target=="2 m" else "2 m"
    base = rng.randrange(200,600,5)
    fee = [rng.randint(2,6),rng.randint(7,12),rng.randint(3,8)]
    scene = {"product":rng.choice(PRODUCTS), "size":target, "cards":[]}
    for index, store in enumerate(stores):
        prices={target:base+[0,15,40][index], other:base+[30,-5,47][index]}
        old={s:v+rng.choice((30,35,45,55)) for s,v in prices.items()}
        scene["cards"].append({"store":store, "prices":prices, "list":old, "available":True,
                               "service":("Delivery","Pickup","Delivery")[index],"fee":fee[index]})
    rng.shuffle(scene["cards"])
    variant=copy.deepcopy(scene)
    by_store={c["store"]:c for c in variant["cards"]}
    best,runner=by_store[stores[0]],by_store[stores[1]]
    if family=="reorder": variant["cards"]=variant["cards"][1:]+variant["cards"][:1]
    if family=="fee": best["fee"] += 55
    if family=="stock": best["available"]=False
    if family=="size": variant["size"]=other
    if family=="sale": best["prices"][target],runner["prices"][target]=runner["prices"][target],best["prices"][target]
    return scene,variant

def solve(scene):
    eligible=[(card["prices"][scene["size"]]+card["fee"],card["store"]) for card in scene["cards"] if card["available"]]
    eligible.sort()
    if len(eligible)>1 and eligible[0][0]==eligible[1][0]: raise ValueError("Ambiguous cheapest price")
    return eligible[0][1]

def render(scene):
    image=Image.new("RGB",(W,H),PAPER)
    d=ImageDraw.Draw(image)
    def text(x,y,v,sz=18,color=INK,bold=False):
        d.text((x,y),str(v),font=font(sz,bold),fill=color,anchor="lt")
    d.rectangle((0,0,W,49),fill=INK)
    text(27,13,"Rack n Room",23,"#ffffff",True)
    text(852,15,"SHOPPING LISTINGS",15,"#d7e8da",True)
    text(28,72,scene["product"],35,INK,True)
    text(28,120,"Match the selected size across the three stores.",18,SECONDARY)
    d.rounded_rectangle((28,166,225,205),radius=8,fill=GREEN)
    text(42,177,"Selected size",16,"#ffffff")
    text(169,176,scene["size"],18,"#ffffff",True)
    text(761,178,"All prices and fees are in INR",17,SECONDARY)
    for index,card in enumerate(scene["cards"]):
        x=28+index*340
        d.rounded_rectangle((x,232,x+324,540),radius=14,fill="#ffffff",outline=GRAY,width=2)
        text(x+16,249,card["store"],25,INK,True)
        label="In stock" if card["available"] else "Sold out"
        text(x+17,289,label,17,GREEN if card["available"] else "#a33c2c",True)
        d.line((x+16,319,x+308,319),fill=GRAY,width=1)
        text(x+16,338,"Size",15,SECONDARY,True)
        text(x+103,338,"Was",15,SECONDARY,True)
        text(x+215,338,"Now",15,SECONDARY,True)
        for row,size in enumerate(("1 m","2 m")):
            y=371+44*row
            text(x+16,y,size,21,INK)
            was=str(card["list"][size])
            text(x+103,y,was,21,SECONDARY)
            width=d.textlength(was,font=font(21))
            d.line((x+100,y+10,x+106+width,y+10),fill=SECONDARY,width=2)
            text(x+215,y,card["prices"][size],22,INK,True)
        d.line((x+16,463,x+308,463),fill=GRAY,width=1)
        text(x+16,489,card["service"]+" fee",17,SECONDARY)
        text(x+215,486,card["fee"],22,INK,True)
    return image

def dump(p,data): p.write_text(json.dumps(data,indent=2)+"\n")
def generate(dest,pairs,seed):
    if not 1<=pairs<=1000: raise ValueError("Choose 1–1000 pairs.")
    dest.mkdir(parents=True,exist_ok=True)
    image_dir=dest/"images";image_dir.mkdir(exist_ok=True)
    tasks=[]; keys=[]; groups=[]
    for n in range(pairs):
        family=FAMILIES[n%len(FAMILIES)]
        s=seed+n; group="P"+str(n+1).zfill(3);ids=[]
        for side,scene in enumerate(make_pair(s,family)):
            uid=hashlib.sha256(f"CartScout::visuals::{s}/{family}/{side}".encode()).hexdigest()[:13]
            path=image_dir/(uid+".png");render(scene).save(path,compress_level=8)
            ids.append(uid)
            tasks.append({"id":uid,"image":"images/"+path.name,"sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"question":QUESTION})
            keys.append({"id":uid,"pair":group,"side":side,"scene":scene,"expected":solve(scene)})
        groups.append({"pair":group,"seed":s,"family":family,"ids":ids})
    dump(dest/"tasks.json",sorted(tasks,key=lambda t:t["id"]))
    dump(dest/"key.json",{"pairs":groups,"records":keys})
    return len(tasks)

if __name__=="__main__":
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument("directory",type=Path);a.add_argument("--pairs",type=int,default=5);a.add_argument("--seed",type=int,default=261)
    args=a.parse_args();print("Generated", generate(args.directory,args.pairs,args.seed),"shopping images.")
