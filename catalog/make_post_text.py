#!/usr/bin/env python3
"""Текст поста с кнопкой «Получить счёт» — под площадку и тип товара.

    python3 make_post_text.py --card 607092366800563 --channel tg
    python3 make_post_text.py --card 607092366800563 --channel fb --kind story
    python3 make_post_text.py --title "Еда-бой" --channel yt --kind game
    python3 make_post_text.py --title "Отец" --channel fb --kind poem

Цены берутся из catalog/prices.json:
  tg, card  — 445 ₸ (Telegram, карточка без повести)
  yt, story — 990 ₸ (сообщество YouTube, карточка с повестью/текстом)
  yt, game  — 990 ₸ (сообщество YouTube, плейлист «Еда-бой»)
  fb        — 990 ₸ (профиль Xeniya Larina и страница Xeniy Alluring)
  fb, poem  — 1500 ₸ (как в постах Facebook)

Ссылка на страницу карточек — catalog/cards_url.txt (адрес опубликованной страницы).
"""
import argparse, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
URL_FILE = os.path.join(HERE, "cards_url.txt")
PRICES = json.load(open(os.path.join(HERE, "prices.json"), encoding="utf-8"))["items"]
KASPI = "+7 771 834 4274"
HOLDER = "Ларина Ксения Александровна"
YT_COMMUNITY = "https://www.youtube.com/@Xeniy-g6i9m/community"


def card_by_id(gid):
    for it in json.load(open(os.path.join(HERE, "temu_products.json"), encoding="utf-8")):
        if str(it["id"]) == str(gid):
            return it
    return None


def price_for(channel, kind):
    if kind == "poem":
        return PRICES["poem"]["price"]
    if kind == "game":
        return PRICES["game"]["price"]
    if channel == "tg":
        return PRICES["card_telegram"]["price"]
    if channel == "yt":
        return PRICES["card_story_youtube"]["price"]
    return PRICES["post_facebook"]["price"]


def base_url():
    """Адрес страницы карточек без ?card= (для игр и поэм)."""
    base = ""
    if os.path.exists(URL_FILE):
        base = open(URL_FILE, encoding="utf-8").read().strip()
    if not base:
        return "<ОПУБЛИКУЙТЕ СТРАНИЦУ>", False
    return base.rstrip("/") + "/", True


def cards_url(gid):
    base, ok = base_url()
    if not ok:
        return f"{base}?card={gid}", False
    return f"{base}?card={gid}", True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--card", default="", help="ID карточки из каталога")
    ap.add_argument("--title", default="", help="название, если это не карточка из каталога (игра, поэма)")
    ap.add_argument("--channel", choices=["tg", "fb", "yt"], required=True)
    ap.add_argument("--kind", choices=["card", "story", "game", "poem"], default="card")
    a = ap.parse_args()

    it = card_by_id(a.card) if a.card else None
    key = a.title or (it.get("key") or it.get("name") if it else "") or a.card
    if not key:
        sys.exit("нужен --card или --title")
    price = price_for(a.channel, a.kind)
    url, ok = cards_url(a.card) if a.card else base_url()

    if a.channel == "tg":
        text = (
            f"{key} — карточка 1920×1080\n"
            f"Скачать: {price} ₸\n"
            f"Kaspi Gold: {KASPI} — {HOLDER}\n"
            f"ID: {a.card}\n\n"
            f"👉 Получить счёт: {url}"
        )
    elif a.channel == "fb":
        if a.kind == "poem":
            text = (
                f"Поэма «{key}»\n\n"
                f"Полный текст в PDF. Цена: {price} тенге.\n\n"
                f"👉 Получить счёт: {url}\n\n"
                f"После оплаты пришлём чек «ОПЛАЧЕНО» и PDF.\n"
                f"Kaspi Gold: {KASPI} — {HOLDER}"
            )
        else:
            text = (
                f"Карточка 1920×1080 — «{key}»\n\n"
                f"Готовая карточка для поста: 1920×1080, JPG.\n"
                f"Цена — {price} ₸.\n"
                f"ID: {a.card}\n\n"
                f"👉 Получить счёт: {url}\n\n"
                f"На странице нажмите «Получить счёт на почту» — пришлём счёт с реквизитами Kaspi.\n"
                f"После оплаты — чек «ОПЛАЧЕНО» и файл карточки.\n\n"
                f"Kaspi Gold: {KASPI} — {HOLDER}\n"
                f"В переводе укажите ID: {a.card}"
            )
    else:  # yt
        if a.kind == "game":
            text = (
                f"Игра «{key}»\n\n"
                f"Цена — {price} ₸ один раз, без подписки. Демо бесплатно.\n\n"
                f"👉 Получить счёт: {url}\n\n"
                f"После оплаты пришлём чек «ОПЛАЧЕНО» и код доступа.\n"
                f"Kaspi Gold: {KASPI} — {HOLDER}"
            )
        else:
            text = (
                f"Карточка 1920×1080 — «{key}»\n\n"
                f"Карточка с повестью: 1920×1080, JPG + текст.\n"
                f"Цена — {price} ₸. ID: {a.card}\n\n"
                f"👉 Получить счёт: {url}\n\n"
                f"После оплаты пришлём чек «ОПЛАЧЕНО» и файл карточки.\n"
                f"Сообщество: {YT_COMMUNITY}"
            )

    print(text)
    if not ok:
        print("\n[!] Нет catalog/cards_url.txt — опубликуйте страницу карточек и впишите её адрес.", file=sys.stderr)


if __name__ == "__main__":
    main()
