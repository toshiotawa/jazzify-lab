import hashlib,json,os,zipfile,subprocess,math,struct
root=os.environ["GUITARSET_DIR"]
archive=root+"/audio_mono-mic.zip"
h=hashlib.md5()
with open(archive,"rb") as f:
    for block in iter(lambda:f.read(1048576),b""):h.update(block)
if h.hexdigest()!="275966d6610ac34999b58426beb119c3":raise ValueError("audio archive MD5 mismatch")
with open(root+"/panel.json") as f:p=json.load(f)
selected=[]
for group,players in [("first-per-player",["00","01","02"]),("fast-93ms",["00","02","04"])]:
    key="selected_by_annotation" if group=="first-per-player" else "fast_by_annotation"
    for player in players:
        a=next((x for x in p[key] if x["player"]==player),None)
        if a is not None:selected.append((group,a))
if len(selected)<4 or len({a["player"] for _,a in selected})<2:raise RuntimeError("too few preselected independent players")
expected={
 '00_Funk1-114-Ab_solo':'a3de6523399ff052aa54479b72a5584f757f7efdff53f7993c66cfe679e831a0',
 '01_Funk2-108-Eb_solo':'fb2b6044f99b615c89b4f6b1093c54ac6c7f5e71a89d49fbf0f7e95d4bde5056',
 '02_BN2-131-B_solo':'5fbec1a2812360183811773320e7ad05016be2ab5af1dbcab09dd5f540511081',
 '00_Funk2-108-Eb_solo':'87bf9ef1a8ba9809cd4831c47ddd34bcca180c7c1226d36c0ae42ee871cc5717',
 '04_SS3-84-Bb_solo':'b561865c4b8d541d80e3183ba43cc0fa096fbbe426cd0e21b4b4c807577d34e9'
}
rows=[]
with zipfile.ZipFile(archive) as z:
  for idx,(group,a) in enumerate(selected):
    suffix=a["track"]+"_mic.wav"
    names=[x for x in z.namelist() if x.endswith(suffix)]
    if len(names)!=1:raise RuntimeError("audio member lookup ambiguous: "+suffix+" "+str(names))
    raw=z.read(names[0]);sha=hashlib.sha256(raw).hexdigest()
    if expected.get(a["track"])!=sha:raise ValueError("recording SHA mismatch or selected track changed "+a["track"])
    wav=f"{root}/selected-{idx}.wav";open(wav,"wb").write(raw)
    start=max(0,a["first_s"]-.35);dur=a["second_s"]-start+.23
    out=f"{root}/clip-{idx}.f32"
    subprocess.run(["ffmpeg","-v","error","-i",wav,"-ss",str(start),"-t",str(dur),"-ar","48000","-ac","1","-c:a","pcm_f32le","-f","f32le",out],check=True)
    values=[v[0] for v in struct.iter_unpack("<f",open(out,"rb").read())]
    relative=(a["second_s"]-start)*48000
    def rms(a,b):
      chunk=values[max(0,int(relative+a*48)):min(len(values),int(relative+b*48))]
      return math.sqrt(sum(x*x for x in chunk)/len(chunk)) if chunk else 0
    # This is amplitude evidence, not conclusive attack or annotation verification.
    before=rms(-30,-10);after=rms(0,20)
    a.update({"group":group,"recording_sha256":sha,"raw_name":f"clip-{idx}.f32","clip_start_s":start,"rms_before20ms":before,"rms_after20ms":after,
      "observed_rms_change_db":20*math.log10(max(after,1e-12)/max(before,1e-12))})
    rows.append(a);os.remove(wav)
with open(root+"/selected.json","w") as f:json.dump(rows,f)
print(json.dumps({"official_audio_archive_md5":h.hexdigest(),"selected":rows},sort_keys=True))
