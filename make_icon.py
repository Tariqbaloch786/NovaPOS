"""Generate icon.ico — run once before building the installer.

Produces a multi-resolution .ico (16/32/48/64/128/256) with the NovaPOS
mark on a rounded indigo background. Re-run to regenerate.
"""
from PIL import Image, ImageDraw, ImageFont


SIZES = [16, 32, 48, 64, 128, 256]
ACCENT = (79, 70, 229, 255)        # --accent
ACCENT_DARK = (67, 56, 202, 255)   # --accent-hover (subtle gradient bottom)


def _try_font(size):
    for name in ('arialbd.ttf', 'segoeuib.ttf', 'arial.ttf'):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _make_image(sz):
    img = Image.new('RGBA', (sz, sz), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = max(2, sz // 5)
    d.rounded_rectangle((0, 0, sz - 1, sz - 1), radius=radius, fill=ACCENT)
    # Subtle bottom-half darken for depth
    overlay = Image.new('RGBA', (sz, sz), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.rounded_rectangle((0, sz // 2, sz - 1, sz - 1), radius=radius, fill=ACCENT_DARK)
    img = Image.alpha_composite(img, overlay)
    d = ImageDraw.Draw(img)

    font = _try_font(int(sz * 0.6))
    text = 'N'
    bbox = d.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (sz - tw) // 2 - bbox[0]
    y = (sz - th) // 2 - bbox[1] - max(1, sz // 32)
    d.text((x, y), text, fill=(255, 255, 255, 255), font=font)
    return img


def main():
    base = _make_image(256)
    base.save('icon.ico', format='ICO', sizes=[(s, s) for s in SIZES])
    print('Wrote icon.ico')


if __name__ == '__main__':
    main()
