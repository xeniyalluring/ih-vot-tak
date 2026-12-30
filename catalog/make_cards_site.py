#!/usr/bin/env python3
"""Собирает страницу выбора карточек: сетка карточек + окно оплаты (реквизиты, 445 ₸, ID).

    python3 make_cards_site.py

Результат: ../cards/index.html и ../cards/thumbs/<goods_id>.jpg
"""
import json, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, "..", "cards"))
THUMBS = os.path.join(OUT, "thumbs")
CARDS = os.path.join(HERE, "temu_cards")
PRICE = 445

os.makedirs(THUMBS, exist_ok=True)
items = json.load(open(os.path.join(HERE, "temu_products.json"), encoding="utf-8"))

rows = []
for it in items:
    gid = str(it["id"])
    src = None
    for f in os.listdir(CARDS):
        if f.startswith(f"temu_{gid}_") and f.endswith(".jpg"):
            src = os.path.join(CARDS, f)
            break
    if not src:
        print("нет карточки:", gid)
        continue
    dst = os.path.join(THUMBS, gid + ".jpg")
    if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
        im = Image.open(src).convert("RGB")
        im.thumbnail((720, 720))
        im.save(dst, "JPEG", quality=72, optimize=True)
    rows.append({"id": gid, "key": it.get("key") or it.get("name") or gid})

data = json.dumps(rows, ensure_ascii=False)

HTML = """<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Карточки товаров 1920×1080 — 445 ₸</title>
<meta property="og:title" content="Карточки товаров 1920×1080 — 445 ₸">
<meta property="og:description" content="Смотреть бесплатно. Скачать карточку — 445 ₸, Kaspi Gold +7 771 834 4274.">
<style>
  :root{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;background:#1b1033;color:#f4eefc;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;padding:18px 14px 96px}
  .wrap{max-width:1080px;margin:0 auto}
  h1{font-size:clamp(19px,4.4vw,28px);margin:4px 0 4px;text-align:center}
  .sub{color:#c9b8ea;font-size:14px;text-align:center;margin-bottom:14px}
  .search{display:block;width:100%;max-width:520px;margin:0 auto 16px;padding:12px 14px;border-radius:12px;
          border:1px solid #4a3578;background:#251845;color:#f4eefc;font-size:16px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px}
  .card{background:#251845;border:1px solid #3a2a63;border-radius:12px;overflow:hidden;cursor:pointer;
        text-align:left;padding:0;color:inherit;font:inherit;display:flex;flex-direction:column}
  .card:hover{border-color:#ffd76a}
  .card img{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:#120a24}
  .card .t{padding:8px 10px 4px;font-size:13px;line-height:1.3;flex:1}
  .card .p{padding:0 10px 10px;font-size:13px;color:#ffd76a;font-weight:700}
  .card .i{padding:0 10px 10px;font-size:11px;color:#9d8cc0;word-break:break-all}
  .modal{position:fixed;inset:0;background:rgba(8,4,18,.82);display:none;align-items:flex-start;justify-content:center;
         padding:18px 12px;overflow:auto;z-index:50}
  .modal.on{display:flex}
  .sheet{background:#251845;border:1px solid #4a3578;border-radius:16px;max-width:720px;width:100%;padding:16px 16px 22px}
  .sheet img{width:100%;border-radius:10px;display:block;background:#120a24}
  .sheet h2{font-size:18px;margin:12px 0 4px}
  .price{font-size:20px;font-weight:800;color:#ffd76a;margin:2px 0 10px}
  .req{background:#1b1033;border-radius:12px;padding:12px 14px;font-size:14px;line-height:1.5}
  .req b{color:#ffd76a}
  .idbox{margin-top:10px;background:#1b1033;border-radius:12px;padding:12px 14px;display:flex;gap:10px;
         align-items:center;justify-content:space-between;flex-wrap:wrap}
  .idnum{font-size:19px;font-weight:800;letter-spacing:.4px;font-variant-numeric:tabular-nums}
  .hint{margin-top:10px;font-size:14px;color:#d9ccf5}
  button.btn{background:#ffd76a;color:#1b1033;border:0;border-radius:10px;padding:10px 14px;font-weight:700;
             font-size:14px;cursor:pointer}
  button.btn.ghost{background:transparent;color:#ffd76a;border:1px solid #ffd76a}
  a.btn.wide{display:block;text-align:center;text-decoration:none;margin-top:12px;padding:12px 14px;font-size:15px}
  .close{margin-top:10px;width:100%;background:transparent;color:#c9b8ea;border:1px solid #4a3578;border-radius:10px;
         padding:10px;font-size:14px;cursor:pointer}
  .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#ffd76a;color:#1b1033;
         padding:10px 16px;border-radius:10px;font-weight:700;font-size:14px;opacity:0;transition:opacity .2s;z-index:60}
  .toast.on{opacity:1}
  .foot{margin-top:22px;color:#9d8cc0;font-size:12px;text-align:center}
</style>
</head>
<body>
<div class="wrap">
  <h1>Карточки товаров 1920×1080</h1>
  <div class="sub">Смотреть бесплатно. Скачать карточку — 445 ₸. Нажмите на карточку, чтобы получить реквизиты и ID.</div>
  <input class="search" id="q" placeholder="Поиск по названию или ID">
  <div class="grid" id="grid"></div>
  <div class="foot">Карточка 1920×1080, JPG. После оплаты файл приходит в личные сообщения Telegram.</div>
</div>

<div class="modal" id="modal">
  <div class="sheet" role="dialog" aria-modal="true">
    <img id="mimg" alt="">
    <h2 id="mtitle"></h2>
    <div class="price">Карточка 1920×1080 — 445 ₸</div>
    <div class="req">
      <b>Kaspi Gold +7 771 834 4274</b> — Ларина Ксения Александровна<br>
      Получатель: ЛАРИНА КСЕНИЯ АЛЕКСАНДРОВНА<br>
      Банк: AO Kaspi Bank, БИК CASPKZKA<br>
      IBAN: KZ23722C000055981838
    </div>
    <div class="idbox">
      <div>ID карточки: <span class="idnum" id="mid"></span></div>
      <button class="btn" id="copyid">Скопировать ID</button>
    </div>
    <div class="hint">Переведите 445 ₸ и в сообщении к переводу укажите ID <b id="mid2"></b> — пришлём чек «ОПЛАЧЕНО» и файл карточки.</div>
    <div class="hint">Карточка с повестью или другим текстом — 990 ₸ (сообщество YouTube). Игра — 990 ₸. Поэма — 1500 ₸.</div>
    <a class="btn wide" id="invite" href="#">Получить счёт на почту</a>
    <button class="close" id="mclose">Закрыть</button>
  </div>
</div>

<div class="toast" id="toast">ID скопирован</div>

<script>
const ITEMS = __DATA__;
const grid = document.getElementById('grid');
const modal = document.getElementById('modal');
const q = document.getElementById('q');
const toast = document.getElementById('toast');

function render(list){
  grid.innerHTML = '';
  for (const it of list){
    const b = document.createElement('button');
    b.className = 'card';
    b.innerHTML = '<img loading="lazy" alt="" src="thumbs/' + it.id + '.jpg">' +
      '<div class="t"></div><div class="p">445 ₸</div><div class="i">ID: ' + it.id + '</div>';
    b.querySelector('.t').textContent = it.key;
    b.addEventListener('click', () => open(it));
    grid.appendChild(b);
  }
}

function open(it){
  document.getElementById('mimg').src = 'thumbs/' + it.id + '.jpg';
  document.getElementById('mimg').alt = it.key;
  document.getElementById('mtitle').textContent = it.key;
  document.getElementById('mid').textContent = it.id;
  document.getElementById('mid2').textContent = it.id;
  const subj = 'Счёт на карточку «' + it.key + '» (ID ' + it.id + ')';
  const body = 'Здравствуйте! Выставьте счёт на карточку «' + it.key + '», ID ' + it.id + ', 445 ₸. Моя почта для чека: ';
  document.getElementById('invite').href = 'mailto:xeniyalluring@gmail.com?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body);
  modal.classList.add('on');
  document.body.style.overflow = 'hidden';
}

document.getElementById('mclose').addEventListener('click', () => {
  modal.classList.remove('on');
  document.body.style.overflow = '';
});
modal.addEventListener('click', (e) => { if (e.target === modal){ modal.classList.remove('on'); document.body.style.overflow = ''; } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape'){ modal.classList.remove('on'); document.body.style.overflow = ''; } });

document.getElementById('copyid').addEventListener('click', async () => {
  const id = document.getElementById('mid').textContent;
  try { await navigator.clipboard.writeText(id); } catch(e) {
    const t = document.createElement('textarea'); t.value = id; document.body.appendChild(t); t.select();
    document.execCommand('copy'); t.remove();
  }
  toast.classList.add('on');
  setTimeout(() => toast.classList.remove('on'), 1400);
});

q.addEventListener('input', () => {
  const s = q.value.trim().toLowerCase();
  render(!s ? ITEMS : ITEMS.filter(it => it.key.toLowerCase().includes(s) || it.id.includes(s)));
});

render(ITEMS);

// Прямая ссылка на карточку: index.html?card=<ID> — сразу открывает окно оплаты
(function(){
  const m = location.search.match(/[?&]card=(\\d+)/);
  if (m){ const it = ITEMS.find(x => x.id === m[1]); if (it) open(it); }
})();
</script>
</body>
</html>
"""

open(os.path.join(OUT, "index.html"), "w", encoding="utf-8").write(HTML.replace("__DATA__", data))
print("карточек:", len(rows), "→", os.path.join(OUT, "index.html"))
