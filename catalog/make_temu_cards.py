#!/usr/bin/env python3
"""Карточки для постов в «Сообщество» YouTube из товаров Temu (посты Telegram-канала).

Для каждого товара из catalog/temu_products.json берётся фото с Temu и собирается
картинка 1920x1080: размытый фон из того же фото + сам товар по центру в рамке.
Итог: catalog/temu_cards/temu_<goods_id>_<slug>.jpg
"""
import json, os, re, urllib.request, io, hashlib
from PIL import Image, ImageDraw, ImageFilter

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, 'temu_cards', 'src')
OUT = os.path.join(BASE, 'temu_cards')
os.makedirs(SRC, exist_ok=True)
os.makedirs(OUT, exist_ok=True)

W, H = 1920, 1080

TR = {
 'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z','и':'i','й':'y',
 'к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f',
 'х':'h','ц':'ts','ч':'ch','ш':'sh','щ':'sch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya',
}

def slug(name, maxlen=60):
    """Имя файла из названия товара: по-русски, строчными, пробелы → '_'."""
    s = (name or '').lower().strip().replace('×', 'x')
    s = re.sub(r'[\\/:*?"<>|]', '-', s)
    s = re.sub(r'\s+', '_', s)
    s = re.sub(r'_+', '_', s).strip('._-')
    if len(s) > maxlen:
        cut = s[:maxlen]
        s = cut[:cut.rfind('_')] if '_' in cut else cut
    return s or 'tovar'

def fetch(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 5000:
        return Image.open(path).convert('RGB')
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    data = urllib.request.urlopen(req, timeout=40).read()
    open(path, 'wb').write(data)
    return Image.open(io.BytesIO(data)).convert('RGB')

def contain(im, box_w, box_h):
    im = im.copy()
    im.thumbnail((box_w, box_h), Image.LANCZOS)
    return im

def rounded(im, radius=36):
    mask = Image.new('L', im.size, 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, im.size[0]-1, im.size[1]-1], radius=radius, fill=255)
    return im, mask

def make_card(photo):
    # фон: cover + blur + затемнение
    bg = photo.copy()
    bw, bh = bg.size
    k = max(W / bw, H / bh)
    bg = bg.resize((int(bw * k) + 1, int(bh * k) + 1), Image.LANCZOS)
    l = (bg.size[0] - W) // 2
    t = (bg.size[1] - H) // 2
    bg = bg.crop((l, t, l + W, t + H)).filter(ImageFilter.GaussianBlur(38))
    dark = Image.new('RGB', (W, H), (11, 17, 22))
    bg = Image.blend(bg, dark, 0.62)

    # товар в рамке по центру
    fg = contain(photo, int(W * 0.58), int(H * 0.86))
    fw, fh = fg.size
    fg_r, mask = rounded(fg, 36)

    pad = 22
    x = (W - fw) // 2
    y = (H - fh) // 2
    # тень
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle([x - pad + 10, y - pad + 18, x + fw + pad + 10, y + fh + pad + 18],
                         radius=52, fill=(0, 0, 0, 150))
    shadow = shadow.filter(ImageFilter.GaussianBlur(28))
    bg = Image.alpha_composite(bg.convert('RGBA'), shadow)
    # белая подложка
    d = ImageDraw.Draw(bg)
    d.rounded_rectangle([x - pad, y - pad, x + fw + pad, y + fh + pad], radius=52,
                        fill=(246, 239, 228, 255))
    bg.paste(fg_r, (x, y), mask)
    return bg.convert('RGB')

def main():
    items = json.load(open(os.path.join(BASE, 'temu_products.json')))
    done = []
    for it in items:
        gid = it['id']
        name = it.get('name') or ''
        sl = slug(name)
        out = os.path.join(OUT, f'temu_{gid}_{sl}.jpg')
        if os.path.exists(out):
            done.append((it, out))
            continue
        img_url = it.get('image') or ''
        if not img_url:
            continue
        try:
            photo = fetch(img_url, os.path.join(SRC, gid + '.jpg'))
            card = make_card(photo)
            card.save(out, 'JPEG', quality=88, optimize=True)
            done.append((it, out))
            print('ok', gid, os.path.basename(out), os.path.getsize(out) // 1024, 'KB')
        except Exception as e:
            print('fail', gid, e)
    print('total', len(done), 'of', len(items))

if __name__ == '__main__':
    main()
