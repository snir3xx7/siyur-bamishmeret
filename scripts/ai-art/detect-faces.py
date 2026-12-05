import cv2, glob, json, numpy as np, sys
casc=[cv2.CascadeClassifier(cv2.data.haarcascades+n) for n in ('haarcascade_frontalface_default.xml','haarcascade_frontalface_alt2.xml','haarcascade_profileface.xml')]
out={}; miss=[]
for f in sorted(glob.glob('public/img/chars/*.webp')):
    im=cv2.imread(f,cv2.IMREAD_UNCHANGED); h,w=im.shape[:2]
    a=im[:,:,3]/255.0
    bg=np.full((h,w,3),128,np.uint8)
    rgb=(im[:,:,:3]*a[...,None]+bg*(1-a[...,None])).astype(np.uint8)
    g=cv2.cvtColor(rgb,cv2.COLOR_BGR2GRAY)
    top=g[:int(h*0.45)]
    best=None
    for c in casc:
        for s in (1,2):
            gg=cv2.resize(top,None,fx=s,fy=s)
            r=c.detectMultiScale(gg,1.05,3,minSize=(int(w*0.12*s),int(w*0.12*s)))
            for (x,y,ww,hh) in r:
                x,y,ww,hh=[v/s for v in (x,y,ww,hh)]
                if best is None or ww*hh>best[2]*best[3]: best=(x,y,ww,hh)
        if best: break
    name=f.split('/')[-1][:-5]
    if best:
        x,y,ww,hh=best
        out[name]={'cx':round((x+ww/2)/w,4),'cy':round((y+hh/2)/h,4),'s':round(hh/h,4),'w':w,'h':h,'how':'haar'}
    else:
        miss.append(name)
print(len(out),'found',len(miss),'miss',miss)
json.dump(out,open(sys.argv[1],'w'),indent=0)
