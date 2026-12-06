"""Малює власну іконку акордеона (python tools/make_icons.py, потрібен Pillow)."""
import os
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
S = 1024


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw(full_bleed=True):
    img = Image.new("RGB", (S, S), (20, 20, 20))
    d = ImageDraw.Draw(img)
    # фон: темний радіальний градієнт
    for r in range(S, 0, -8):
        t = r / S
        c = lerp((58, 58, 62), (16, 16, 18), t)
        d.ellipse([S / 2 - r, S * 0.42 - r, S / 2 + r, S * 0.42 + r], fill=c)

    sc = 0.86 if full_bleed else 0.72        # maskable: залишаємо безпечну зону
    ox = S * (1 - sc) / 2
    oy = S * (1 - sc) / 2

    def P(x, y):
        return (ox + x * sc, oy + y * sc)

    def R(x0, y0, x1, y1):
        a, b = P(x0, y0), P(x1, y1)
        return [a[0], a[1], b[0], b[1]]

    # тінь
    sh = Image.new("L", (S, S), 0)
    ImageDraw.Draw(sh).rounded_rectangle(R(130, 250, 900, 860), radius=60 * sc, fill=150)
    sh = sh.filter(ImageFilter.GaussianBlur(30))
    img.paste((0, 0, 0), (0, 0), sh)

    # ліва частина (клавіатура) — червоний корпус
    d.rounded_rectangle(R(110, 200, 400, 820), radius=40 * sc, fill=(150, 22, 32))
    d.rounded_rectangle(R(120, 210, 390, 810), radius=34 * sc, fill=(190, 34, 44))
    # клавіші
    d.rounded_rectangle(R(150, 240, 300, 790), radius=12 * sc, fill=(245, 245, 245))
    n = 9
    for i in range(1, n):
        y = 240 + i * (550 / n)
        d.line([P(150, y), P(300, y)], fill=(150, 150, 150), width=max(2, int(4 * sc)))
    for i in (1, 2, 4, 5, 6, 8):
        y = 240 + i * (550 / n)
        d.rounded_rectangle(R(220, y - 20, 300, y + 20), radius=6 * sc, fill=(25, 25, 25))
    # гриль
    for i in range(5):
        y = 300 + i * 100
        d.rounded_rectangle(R(325, y, 370, y + 60), radius=8 * sc, fill=(120, 16, 24))

    # міх (bellows)
    bx0, bx1 = 400, 640
    folds = 7
    w = (bx1 - bx0) / folds
    for i in range(folds):
        x0 = bx0 + i * w
        col = (40, 40, 44) if i % 2 == 0 else (70, 70, 76)
        d.polygon([P(x0, 235), P(x0 + w, 235), P(x0 + w, 785), P(x0, 785)], fill=col)
        d.polygon([P(x0, 235), P(x0 + w / 2, 215), P(x0 + w, 235)], fill=(230, 230, 230))
        d.polygon([P(x0, 785), P(x0 + w / 2, 805), P(x0 + w, 785)], fill=(230, 230, 230))
        d.line([P(x0, 235), P(x0, 785)], fill=(200, 200, 200), width=max(2, int(3 * sc)))
    # права частина (баси)
    d.rounded_rectangle(R(640, 200, 900, 820), radius=40 * sc, fill=(150, 22, 32))
    d.rounded_rectangle(R(650, 210, 890, 810), radius=34 * sc, fill=(190, 34, 44))
    for row in range(8):
        for col in range(3):
            cx = 700 + col * 70
            cy = 270 + row * 66 + (33 if col % 2 else 0)
            if cy > 770:
                continue
            r = 22
            fill = (235, 235, 235) if (row == 3 and col == 0) else (35, 35, 38)
            d.ellipse(R(cx - r, cy - r, cx + r, cy + r), fill=fill)
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    full = draw(True)
    mask = draw(False)
    for size, name, im in [
        (512, "icon-512.png", full), (192, "icon-192.png", full), (180, "apple-touch-icon.png", full),
        (512, "maskable-512.png", mask), (32, "favicon-32.png", full),
    ]:
        im.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name), optimize=True)
    print("icons ok")


if __name__ == "__main__":
    main()
