# -*- coding: utf-8 -*-
"""Ключевое название карточки из прежнего описания Temu (поле name)."""
import re

GENERIC = [
    r'^набор для алмазной вышивки', r'^набор для 5d алмазной живописи',
    r'^набор для алмазной живописи', r'^набор для ', r'^набор ',
    r'^2d плоская печать', r'^2d плоский ', r'^2d плоская ', r'^2d плоской ',
    r'^плоский 2d фоновый баннер', r'^плоский 2d фон баннер', r'^2d ', r'^плоский 2d ',
    r'^алмазная живопись', r'^2d алмазная мозаика', r'^алмазная мозаика',
    r'^2d плоская печать 5d частичная', r'^2d плоская печать diy',
    r'^\d+\s*(шт\.?|см|мм|г|рулон[а-я]*|м)?\s*', r'^1\s*шт\.?\s*',
]
STOP = set('с и в для на из под по к о со без а также это'.split())


def keyname(name: str, max_words: int = 4, max_len: int = 34) -> str:
    s = (name or '').lower().replace('ё', 'е').strip()
    for p in GENERIC:
        s2 = re.sub(p, ' ', s).strip()
        if s2:
            s = s2
    words = [w for w in re.split(r'[^0-9a-zа-я%+.]+', s) if w and w not in STOP]
    out = []
    for w in words:
        cand = ' '.join(out + [w])
        if len(out) >= max_words or len(cand) > max_len:
            break
        out.append(w)
    return ' '.join(out) or s[:max_len] or 'товар'
