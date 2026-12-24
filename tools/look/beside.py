"""Puts our pictures above a reference picture and measures all of them, so that quality is compared and not guessed.
usage: python3 tools/look/beside.py ours.png[,more.png] reference.png out.png      (needs Pillow)
crisp: fine detail. spread: dark to light. empty: share without any detail. mirror: left like right. The limits are in docs/design-system.md."""
import os, sys
from PIL import Image, ImageChops, ImageFilter

def measure(path):
    im = Image.open(path).convert('RGB'); small = im.resize((96, 54), Image.BOX).convert('L'); p = list(small.tobytes()); mean = sum(p) / len(p)
    same = sum((p[y * 96 + x] - mean) * (p[y * 96 + 95 - x] - mean) for y in range(54) for x in range(96)); power = sum((v - mean) ** 2 for v in p) or 1; order = sorted(p)
    grey = im.convert('L').resize((480, 270), Image.BOX); bare = 0
    for y in range(0, 270, 27):
        for x in range(0, 480, 30):
            t = grey.crop((x, y, x + 30, y + 27)).tobytes(); m = sum(t) / len(t); bare += (sum((v - m) ** 2 for v in t) / len(t)) ** 0.5 < 2.2
    big = im.convert('L').resize((960, 540), Image.LANCZOS); fine = sorted(ImageChops.difference(big, big.filter(ImageFilter.GaussianBlur(1.6))).tobytes())
    return dict(crisp=fine[int(0.97 * len(fine))], spread=round((order[int(0.95 * len(p))] - order[int(0.05 * len(p))]) / 255, 2), empty=round(bare / 160, 2), mirror=round(same / power, 2), bright=round(mean / 255, 2))

if __name__ == '__main__':
    files = sys.argv[1].split(',') + [sys.argv[2]]; sheet = Image.new('RGB', (1280, 720 * len(files)))
    for i, f in enumerate(files): sheet.paste(Image.open(f).convert('RGB').resize((1280, 720), Image.LANCZOS), (0, 720 * i)); print(os.path.basename(f)[:28].ljust(30), measure(f))
    sheet.save(sys.argv[3])
