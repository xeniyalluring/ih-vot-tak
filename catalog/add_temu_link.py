#!/usr/bin/env python3
"""Пополнение коллекции карточек: ссылка Temu → запись в каталоге → карточка.

Использование:
  python3 add_temu_link.py <ссылка> [--message-id N] [--name "название"] [--price 3700]

Что делает:
  1. Разворачивает share.temu.com/<код> (редирект 307) и берёт goods_id,
     thumb_url (фото товара), share_img (баннер Temu с ценой) и locale_override.
  2. Если goods_id уже в temu_products.json — ничего не добавляет.
  3. Скачивает баннер в temu_cards/src/share_<goods_id>.png и печатает путь —
     по нему видно товар и цену (для названия и цены; цены Temu без входа не отдаёт).
  4. Дописывает запись в temu_products.json: price по умолчанию null, currency KZT,
     source "telegram_chat".
  5. Если передан --build — запускает make_temu_cards.py и make_temu_previews.py.

Коды возврата: 0 — ок (или товар уже был), 2 — ссылку не удалось развернуть.
"""
import argparse, json, os, re, subprocess, sys, urllib.parse, urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
CATALOG = os.path.join(BASE, 'temu_products.json')
SRC = os.path.join(BASE, 'temu_cards', 'src')
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120 Safari/537.36')


def resolve(url):
    """Возвращает (goods_id, thumb_url, share_img, locale) из редиректа share.temu.com."""
    out = subprocess.run(['curl', '-sIL', '-A', UA, '--max-time', '30', url],
                         capture_output=True, text=True).stdout
    loc = ''
    for line in out.splitlines():
        if line.lower().startswith('location:'):
            loc = line.split(':', 1)[1].strip()
            if 'goods_id=' in loc:
                break
    if 'goods_id=' not in loc:
        raise RuntimeError('нет goods_id в редиректе')
    q = urllib.parse.parse_qs(urllib.parse.urlparse(loc).query)
    gid = q.get('goods_id', [''])[0]
    if not re.fullmatch(r'\d+', gid):
        raise RuntimeError('goods_id не найден')
    return gid, q.get('thumb_url', [''])[0], q.get('share_img', [''])[0], q.get('locale_override', ['102~ru~KZT'])[0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('url')
    ap.add_argument('--message-id', type=int, default=None)
    ap.add_argument('--name', default=None)
    ap.add_argument('--price', type=int, default=None)
    ap.add_argument('--build', action='store_true')
    a = ap.parse_args()

    try:
        gid, thumb, share_img, loc = resolve(a.url)
    except Exception as e:
        print('fail', e)
        return 2

    items = json.load(open(CATALOG))
    if any(str(x.get('id')) == gid for x in items):
        print('exists', gid)
        return 0

    os.makedirs(SRC, exist_ok=True)
    if share_img:
        p = os.path.join(SRC, f'share_{gid}.png')
        if not os.path.exists(p):
            try:
                req = urllib.request.Request(share_img, headers={'User-Agent': UA})
                open(p, 'wb').write(urllib.request.urlopen(req, timeout=40).read())
            except Exception as e:
                print('share_img_fail', e)
        print('banner', p)
    if thumb:
        p = os.path.join(SRC, f'{gid}.jpg')
        if not os.path.exists(p):
            try:
                req = urllib.request.Request(thumb, headers={'User-Agent': UA})
                open(p, 'wb').write(urllib.request.urlopen(req, timeout=40).read())
            except Exception as e:
                print('thumb_fail', e)

    rec = {
        'id': gid,
        'name': a.name or '',
        'price': a.price,
        'currency': 'KZT',
        'url': f'https://www.temu.com/goods.html?goods_id={gid}&locale_override=102%7Eru%7EKZT',
        'image': thumb,
        'source': 'telegram_chat',
        'message_id': a.message_id,
    }
    items.append(rec)
    json.dump(items, open(CATALOG, 'w'), ensure_ascii=False, indent=1)
    print('added', gid, rec['name'])

    if a.build:
        for s in ('make_temu_cards.py', 'make_temu_previews.py'):
            print(subprocess.run([sys.executable, os.path.join(BASE, s)],
                                 capture_output=True, text=True).stdout.strip())
    return 0


if __name__ == '__main__':
    sys.exit(main())
