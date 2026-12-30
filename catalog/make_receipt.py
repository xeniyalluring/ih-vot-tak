#!/usr/bin/env python3
"""Чек об оплате карточки (PDF) + запись в журнал чеков.

    python3 make_receipt.py --card 607092366800563 --payer "Аня" --email anya@example.com
    python3 make_receipt.py --card 607092366800563 --payer "Аня" --email anya@example.com

Что делает:
  • берёт карточку из temu_products.json (ключевое название, ID);
  • рисует PDF-чек: номер, дата (UTC+5), плательщик, название карточки, ID, сумма 445 ₸,
    реквизиты получателя, статус (ОПЛАЧЕНО / ОПЛАТА НЕ ТРЕБУЕТСЯ), миниатюра карточки;
  • кладёт PDF в catalog/receipts/ и дописывает строку в catalog/receipts/receipts.csv.

Карточки платные: чек бывает только «ОПЛАЧЕНО». Бесплатный пропуск аннулирован.
"""
import argparse, csv, datetime as dt, json, os, sys

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "receipts")
CARDS = os.path.join(HERE, "temu_cards")
LOG = os.path.join(OUT, "receipts.csv")
TZ = dt.timezone(dt.timedelta(hours=5))          # Asia/Qyzylorda

PRICE = 445
GENITIVE = {"card": "карточки", "story": "карточки с повестью", "game": "игры", "poem": "поэмы"}
AFTER = {
    "card": "После оплаты пришлём чек «ОПЛАЧЕНО» и откроем доступ к карточке 1920×1080.",
    "story": "После оплаты пришлём чек «ОПЛАЧЕНО» и откроем доступ к карточке с повестью.",
    "game": "После оплаты пришлём чек «ОПЛАЧЕНО» и код доступа к игре.",
    "poem": "После оплаты пришлём чек «ОПЛАЧЕНО» и PDF поэмы.",
}
ITEM_TITLE = {
    "card": "Карточка товара «{key}», 1920×1080, JPG",
    "story": "Карточка с повестью «{key}», 1920×1080, JPG",
    "game": "Игра «{key}»",
    "poem": "Поэма «{key}» в PDF",
}
KASPI = "+7 771 834 4274"
HOLDER = "ЛАРИНА КСЕНИЯ АЛЕКСАНДРОВНА"
BANK = "AO Kaspi Bank, БИК CASPKZKA"
IBAN = "KZ23722C000055981838"
MAIL = "xeniyalluring@gmail.com"

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
pdfmetrics.registerFont(TTFont("DejaVu", FONT))
pdfmetrics.registerFont(TTFont("DejaVuB", FONT_B))

DARK = HexColor("#1b1033")
GOLD = HexColor("#b8860b")
GREY = HexColor("#666666")


def card_by_id(gid):
    items = json.load(open(os.path.join(HERE, "temu_products.json"), encoding="utf-8"))
    for it in items:
        if str(it["id"]) == str(gid):
            return it
    return None


def card_file(gid):
    for f in os.listdir(CARDS):
        if f.startswith(f"temu_{gid}_") and f.endswith(".jpg"):
            return os.path.join(CARDS, f)
    return None


def slug(text):
    import re
    return re.sub(r"[^0-9a-zA-Zа-яА-ЯёЁ]+", "_", text).strip("_")[:40] or "item"


def money(n):
    return f"{n:,}".replace(",", " ") + " ₸"


def draw(c, gid, key, payer, email, when, number, img, kind="card", price=PRICE):
    W, H = A4
    m = 18 * mm
    y = H - m

    c.setFillColor(DARK)
    c.setFont("DejaVuB", 20)
    c.drawString(m, y, f"Чек об оплате {GENITIVE.get(kind, GENITIVE['card'])}")
    y -= 7 * mm
    c.setFont("DejaVu", 10)
    c.setFillColor(GREY)
    c.drawString(m, y, f"№ {number}   •   {when.strftime('%d.%m.%Y %H:%M')} (UTC+5)")
    y -= 6 * mm
    c.setStrokeColor(GOLD)
    c.setLineWidth(1.2)
    c.line(m, y, W - m, y)
    y -= 10 * mm

    def wrap(text, font, size, maxw):
        words, lines, cur = text.split(), [], ""
        for w in words:
            t = (cur + " " + w).strip()
            if pdfmetrics.stringWidth(t, font, size) <= maxw:
                cur = t
            else:
                if cur:
                    lines.append(cur)
                cur = w
        if cur:
            lines.append(cur)
        return lines

    def row(label, value, bold=False, size=11, wrapw=None):
        nonlocal y
        c.setFillColor(GREY)
        c.setFont("DejaVu", 9.5)
        c.drawString(m, y, label)
        c.setFillColor(DARK)
        font = "DejaVuB" if bold else "DejaVu"
        c.setFont(font, size)
        lines = wrap(value, font, size, wrapw) if wrapw else [value]
        for ln in lines:
            c.drawString(m + 42 * mm, y, ln)
            y -= (size * 0.52) * mm
        y -= 8 * mm - (size * 0.52) * mm

    row("Плательщик:", payer or "—")
    row("Почта:", email or "—")
    row("Наименование:", ITEM_TITLE.get(kind, ITEM_TITLE["card"]).format(key=key), size=10.5, wrapw=118 * mm)
    row("ID карточки:" if kind == "card" else "ID:", str(gid), bold=True)
    row("Сумма:", money(price), bold=True, size=13)
    row("Статус:", "ОПЛАЧЕНО", bold=True, size=12)
    row("Способ оплаты:", f"Kaspi Gold {KASPI}")

    y -= 2 * mm
    c.setStrokeColor(HexColor("#cccccc"))
    c.setLineWidth(0.6)
    c.line(m, y, W - m, y)
    y -= 8 * mm

    top = y
    c.setFillColor(GREY)
    c.setFont("DejaVu", 9.5)
    c.drawString(m, y, "Получатель платежа")
    y -= 6 * mm
    c.setFillColor(DARK)
    c.setFont("DejaVu", 10.5)
    for line in (f"{HOLDER}", f"Kaspi Gold {KASPI}", BANK, f"IBAN {IBAN}"):
        c.drawString(m, y, line)
        y -= 5.5 * mm

    if img and os.path.exists(img):
        iw = 78 * mm
        ih = iw * 9 / 16
        ix = W - m - iw
        iy = top - ih + 2 * mm
        c.drawImage(img, ix, iy, width=iw, height=ih, preserveAspectRatio=True, anchor="n")
        c.setStrokeColor(HexColor("#cccccc"))
        c.rect(ix, iy, iw, ih)
        y = min(y, iy - 8 * mm)

    y -= 6 * mm
    c.setFillColor(GREY)
    c.setFont("DejaVu", 9)
    c.drawString(m, y, f"Файл отправлен на {email or 'почту покупателя'}. Вопросы: {MAIL}")
    y -= 5 * mm
    c.drawString(m, y, "Чек сформирован автоматически; оплата подтверждена получателем.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--card", default="", help="ID карточки (goods_id)")
    ap.add_argument("--payer", default="", help="имя плательщика")
    ap.add_argument("--email", default="", help="почта плательщика (куда слать обратный чек)")
    ap.add_argument("--title", default="", help="название товара/игры/поэмы (если не карточка из каталога)")
    ap.add_argument("--price", type=int, default=PRICE, help="сумма в ₸ (445 карточка в Telegram, 990 повесть/игра/Facebook, 1500 поэма)")
    ap.add_argument("--kind", choices=["card", "story", "game", "poem"], default="card", help="тип: карточка, карточка с повестью, игра, поэма")
    ap.add_argument("--date", default="", help="дата чека ГГГГ-ММ-ДД ЧЧ:ММ (UTC+5), по умолчанию сейчас")
    a = ap.parse_args()

    it = card_by_id(a.card) if a.card else None
    if a.card and not it and not a.title:
        sys.exit(f"нет карточки с ID {a.card}")
    key = a.title or (it.get("key") or it.get("name") if it else "") or a.card
    gid = a.card or slug(key)
    price = a.price

    when = dt.datetime.now(TZ).replace(microsecond=0)
    if a.date:
        when = dt.datetime.strptime(a.date, "%Y-%m-%d %H:%M").replace(tzinfo=TZ)

    os.makedirs(OUT, exist_ok=True)
    number = f"ЧК-{when.strftime('%Y%m%d')}-{gid}"
    name = f"чек_{gid}_{when.strftime('%Y%m%d-%H%M')}.pdf"
    path = os.path.join(OUT, name)

    c = canvas.Canvas(path, pagesize=A4)
    c.setTitle(f"Чек об оплате: {key}")
    c.setAuthor("IH VOT TAK")
    draw(c, gid, key, a.payer, a.email, when, number, card_file(a.card) if a.card else None,
         kind=a.kind, price=price)
    c.showPage()
    c.save()

    new = not os.path.exists(LOG)
    with open(LOG, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter=";")
        if new:
            w.writerow(["номер", "дата (UTC+5)", "ID карточки", "название", "плательщик", "email",
                        "сумма", "статус", "основание", "файл"])
        w.writerow([number, when.strftime("%d.%m.%Y %H:%M"), gid, key, a.payer, a.email,
                    str(price), "оплачено", "", name])

    print("чек:", path)
    print("номер:", number)
    print("сумма:", money(price))
    print("статус: оплачено")


if __name__ == "__main__":
    main()
