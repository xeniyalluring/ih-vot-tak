#!/usr/bin/env python3
"""Переименовывает карточки Temu под читаемые русские названия.

Было: temu_<goods_id>_<транслит>.jpg  →  Стало: temu_<goods_id>_<русское_название>.jpg
Название берётся из temu_products.json (поле name). После переименования
пересобирает обзорные листы и temu_cards/README.md.
"""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_temu_cards import slug

BASE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE, 'temu_cards')


def main():
    items = json.load(open(os.path.join(BASE, 'temu_products.json')))
    renamed = 0
    for it in items:
        gid = str(it['id'])
        cur = glob.glob(os.path.join(OUT, f'temu_{gid}_*.jpg'))
        if not cur:
            continue
        target = os.path.join(OUT, f'temu_{gid}_{slug(it.get("key") or it.get("name") or "")}.jpg')
        if cur[0] == target:
            continue
        if os.path.exists(target):
            continue
        os.rename(cur[0], target)
        renamed += 1
        print('renamed', os.path.basename(cur[0]), '->', os.path.basename(target))
    print('renamed', renamed, 'of', len(items))


if __name__ == '__main__':
    main()
