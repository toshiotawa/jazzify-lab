# Inspect unmodified GuitarSet v1.1 official annotations (CC BY 4.0).
# No audio or dataset contents are committed/uploaded. Only a minimal summary is printed.
import hashlib,json,zipfile,os,collections
p=os.environ["GUITARSET_ANNOTATIONS"]
h=hashlib.md5()
with open(p,"rb") as f:
    for chunk in iter(lambda:f.read(1048576),b""):h.update(chunk)
if h.hexdigest()!="b39b78e63d3446f2e54ddb7a54df9b10": raise ValueError("archive md5 mismatch")
excluded=("04_BN3-154-E_comp","04_Jazz1-200-B_comp","02_Funk2-119-G_comp")
candidates=[]; tracks=0; players=set()
with zipfile.ZipFile(p) as z:
    for name in sorted(z.namelist()):
        if not name.endswith(".jams") or "_solo" not in name or any(x in name for x in excluded):continue
        j=json.loads(z.read(name)); events=[]
        for a in j.get("annotations",[]):
            if a.get("namespace")!="note_midi":continue
            st=a.get("annotation_metadata",{}).get("data_source","")
            for v in a.get("data",[]):
                if not isinstance(v.get("value"),(float,int)):continue
                events.append({"t":float(v["time"]),"dur":float(v.get("duration",0)),"midi":float(v["value"]),"string":str(st)})
        if not events:continue
        events.sort(key=lambda e:e["t"]);tracks+=1
        track=name.split("/")[-1].removesuffix(".jams")
        players.add(track.split("_")[0])
        for x,y in zip(events,events[1:]):
            dt=y["t"]-x["t"]
            if 0.085<=dt<=0.105 and y["dur"]>=0.075 and abs(x["midi"]-y["midi"])<0.05 and round(x["midi"])==round(y["midi"]) and x["string"]==y["string"]:
                # Reject an overlapping different string for a monophonic note test.
                if any(q["string"]!=x["string"] and q["t"]<y["t"]+0.09375 and q["t"]+q["dur"]>x["t"]-0.01 for q in events):continue
                following=next((q["t"] for q in events if q["string"]==y["string"] and q["t"]>y["t"]+0.000001),None)
                candidates.append({"next_s":following,"track":track,"player":track.split("_")[0],"string":x["string"],"midi":x["midi"],"first_s":round(x["t"],6),"second_s":round(y["t"],6),"interval_ms":round(dt*1000,3),"durations_ms":[round(x["dur"]*1000,3),round(y["dur"]*1000,3)]})
panel=[]
for player in sorted(players):
    a=next((x for x in candidates if x["player"]==player),None)
    if a:panel.append(a)
fast=[]
for player in sorted(players):
    opts=[x for x in candidates if x["player"]==player and x["interval_ms"]<=93.75]
    if opts:fast.append(min(opts,key=lambda x:(abs(x["interval_ms"]-93.75),x["track"],x["first_s"])))
out={"fast_by_annotation":fast,"selected_by_annotation":panel,"archive_md5":h.hexdigest(),"solo_tracks":tracks,"players":sorted(players),"repeat_candidates":len(candidates),"first_candidates":candidates[:60]}
if os.environ.get("GUITARSET_PANEL_JSON"):
    with open(os.environ["GUITARSET_PANEL_JSON"],"w") as f: json.dump(out,f,sort_keys=True)
print(json.dumps({"fast_by_annotation":fast,"selected_by_annotation":panel,"archive_md5":h.hexdigest(),"solo_tracks":tracks,"players":sorted(players),"repeat_candidates":len(candidates),"first_candidates":candidates[:60]},sort_keys=True))
