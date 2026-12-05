"""מפות עומק לרקעי הזירות (אפקט תלת־ממד / פרלקסה). מודל מקומי: Intel/dpt-hybrid-midas.
פלט: public/img/depth/<name>.webp – אפור 640x360, בהיר = קרוב."""
import glob, os, sys
import numpy as np, torch
from PIL import Image, ImageFilter
from transformers import pipeline

dev = 'mps' if torch.backends.mps.is_available() else 'cpu'
pipe = pipeline('depth-estimation', model='Intel/dpt-hybrid-midas', device=dev)
files = sys.argv[1:] or [f for f in sorted(glob.glob('public/img/*-*.webp')) if not os.path.basename(f).startswith('officer')]
for f in files:
    name = os.path.basename(f)[:-5]
    im = Image.open(f).convert('RGB')
    d = np.array(pipe(im)['predicted_depth'].squeeze().float().cpu())
    lo, hi = np.percentile(d, 2), np.percentile(d, 99.5)
    d = np.clip((d - lo) / (hi - lo), 0, 1)
    out = Image.fromarray((d * 255).astype(np.uint8)).resize((640, 360), Image.BICUBIC)
    # מרחיבים את הקרוב מעט (פחות „קריעה” בשולי דמויות וחפצים) ומחליקים
    out = out.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2.2))
    out.save(f'public/img/depth/{name}.webp', quality=80)
    print(name, flush=True)
