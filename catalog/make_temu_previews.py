#!/usr/bin/env python3
"""Обзорные листы и README для карточек Temu.

Берёт все temu_*.jpg из catalog/temu_cards, собирает листы _preview_N.jpg
(сетка 4 столбца, плитка 480x270, до 24 карточек на лист) и переписывает
README.md в той же папке со списком файлов.
Запуск: python3 make_temu_previews.py
"""
import glob, os, re, json
from PIL import Image

BASE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE, 'temu_cards')
TW, TH = 480, 270
COLS, PER_SHEET = 4, 24


def cards():
    files = [f for f in glob.glob(os.path.join(OUT, 'temu_*.jpg'))]
    return sorted(files, key=os.path.basename)


def build_previews(files):
    # убираем старые листы
    for old in glob.glob(os.path.join(OUT, '_preview_*.jpg')):
        os.remove(old)
    sheets = [files[i:i + PER_SHEET] for i in range(0, len(files), PER_SHEET)]
    for n, chunk in enumerate(sheets, 1):
        rows = (len(chunk) + COLS - 1) // COLS
        canvas = Image.new('RGB', (COLS * TW, rows * TH), (11, 17, 22))
        for i, f in enumerate(chunk):
            im = Image.open(f).convert('RGB').resize((TW, TH), Image.LANCZOS)
            canvas.paste(im, ((i % COLS) * TW, (i // COLS) * TH))
        canvas.save(os.path.join(OUT, f'_preview_{n}.jpg'), 'JPEG', quality=86, optimize=True)
    return len(sheets)


def build_readme(files):
    items = json.load(open(os.path.join(BASE, 'temu_products.json')))
    names = {str(it['id']): it.get('name') or '' for it in items}
    lines = [
        '# Карточки Temu для «Сообщества» YouTube',
        '',
        f'Всего: {len(files)} карточек 1920×1080 (JPG). Источник — посты Telegram-канала (temu_products.json).',
        '',
        'Обзорные листы: _preview_1.jpg … (по 24 карточки на лист).',
        '',
    ]
    for f in files:
        lines.append('- ' + os.path.basename(f))
    open(os.path.join(OUT, 'README.md'), 'w').write('\n'.join(lines) + '\n')


def main():
    files = cards()
    n = build_previews(files)
    build_readme(files)
    print('cards', len(files), 'previews', n)


if __name__ == '__main__':
    main()
