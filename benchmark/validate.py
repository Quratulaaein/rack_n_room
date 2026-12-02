#!/usr/bin/env python3
"""Independently read rendered listing pixels, recover eligible totals, and verify the labels."""
import argparse, hashlib, io, json, os, re, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageOps

def image_fields(image):
    # OCR one vertical sheet so field order comes only from the template and PNG.
    fields=[]
    def add(tag,box,negative=False):
        crop=image.crop(box).convert("L")
        if negative:crop=ImageOps.invert(crop)
        crop=ImageOps.autocontrast(crop)
        fields.append((tag,crop))
    add("target",(162,169,221,200),True)
    for i,x in enumerate((28,368,708)):
        add((i,"store"),(x+12,242,x+283,280))
        add((i,"availability"),(x+12,281,x+283,313))
        for j,y in enumerate((371,415)):
            add((i,j,"size"),(x+12,y-5,x+79,y+26))
            add((i,j,"price"),(x+209,y-4,x+290,y+29))
        add((i,"service"),(x+10,478,x+180,519))
        add((i,"fee"),(x+201,479,x+298,523))
    cell_height=64
    sheet=Image.new("L",(410,len(fields)*cell_height),255)
    for index,(name,crop) in enumerate(fields):
        sheet.paste(crop,(16,index*cell_height+(cell_height-crop.height)//2))
    sheet=sheet.resize((sheet.width*2,sheet.height*2))
    content=io.BytesIO();sheet.save(content,format="PNG")
    res=subprocess.run(["tesseract","stdin","stdout","--psm","6","-l","eng","tsv"],input=content.getvalue(),capture_output=True,check=True,env={**os.environ,"OMP_THREAD_LIMIT":"1"})
    lines={name:[] for name,crop in fields}
    for line in res.stdout.decode().splitlines()[1:]:
        col=line.split("\t")
        if len(col)!=12 or col[0]!="5" or not col[-1].strip():continue
        number=(int(col[7])+int(col[9])//2)//(2*cell_height)
        lines[fields[number][0]].append(col[-1])
    return {key:" ".join(value) for key,value in lines.items()}

def parse_size(s):
    normal=s.replace(" ","").casefold()
    if normal not in ("1m","2m"):raise ValueError("Unreadable cable size "+repr(s))
    return normal[0]+" m"

def recover(image):
    fields=image_fields(image)
    size=parse_size(fields["target"])
    candidates=[]
    for i in range(3):
        amounts={parse_size(fields[i,k,"size"]):int(fields[i,k,"price"]) for k in range(2)}
        if set(amounts)!={"1 m","2 m"}:raise ValueError("Invalid size labels")
        store=fields[i,"store"].strip()
        status=fields[i,"availability"].strip().lower()
        if status not in {"in stock","sold out"}:raise ValueError("Unreadable availability: "+repr(status))
        service=fields[i,"service"].lower()
        if service not in {"delivery fee","pickup fee"}:raise ValueError("Unreadable service: "+repr(service))
        fee=int(fields[i,"fee"])
        candidates.append({"store":store,"available":status=="in stock","service":service.split()[0].title(),
                           "prices":amounts,"fee":fee,"total":amounts[size]+fee})
    eligible=sorted((c["total"],c["store"]) for c in candidates if c["available"])
    if len(eligible)>1 and eligible[0][0]==eligible[1][0]:raise ValueError("Ambiguous minimum")
    return {"size":size,"offers":candidates,"answer":eligible[0][1]}

def scan(args):
    root,task,k=args
    b=(root/task["image"]).read_bytes()
    if hashlib.sha256(b).hexdigest()!=task["sha256"]:raise ValueError("PNG digest differs for "+task["id"])
    with Image.open(io.BytesIO(b)) as img:r=recover(img.convert("RGB"))
    scene=k["scene"]
    matched=r["size"]==scene["size"] and r["answer"]==k["expected"]
    for ref,read in zip(scene["cards"],r["offers"]):
        matched=matched and all(ref[name]==read[name] for name in ("store","available","service","prices","fee"))
    usable=[c for c in r["offers"] if c["available"]]
    # Shelf-price baseline still respects availability and selected size, but ignores fulfilment fees.
    no_fee=min(usable,key=lambda c:c["prices"][r["size"]])["store"]
    return {"id":task["id"],"sha256":task["sha256"],"matchesRecord":matched,"readback":r,"shelfPriceOnlyBaseline":no_fee}

def validate(root):
    tasks=json.loads((root/"tasks.json").read_text()); key=json.loads((root/"key.json").read_text())
    refs={r["id"]:r for r in key["records"]}
    if len(tasks)!=len(refs) or set(refs)!={t["id"] for t in tasks}:raise ValueError("Key mismatch")
    with ThreadPoolExecutor(max_workers=4) as pool:rows=list(pool.map(scan,[(root,t,refs[t["id"]]) for t in tasks]))
    return {"images":len(tasks),"passed":sum(r["matchesRecord"] for r in rows),"records":rows}
if __name__=="__main__":
    a=argparse.ArgumentParser(description=__doc__);a.add_argument("directory",type=Path);args=a.parse_args()
    report=validate(args.directory);(args.directory/"validation.json").write_text(json.dumps(report,indent=2)+"\n")
    print(report["passed"],"of",report["images"],"rendered forms verified.");raise SystemExit(0 if report["passed"]==report["images"] else 1)
