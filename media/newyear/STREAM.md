# Плейлист для трансляции (28.12.2026)

Все пять мультфильмов приведены к одному формату (640×480, 30 fps, H.264 + AAC 96k) в `normalized/`
скриптом `normalize.sh`; там же лежат исходники. Проверено склейкой: `ffmpeg -f concat` читает список без ошибок.

## Плейлист «сейчас» — `playlist.txt` (4 мультфильма, 31:04)

1. Jack Frost (1934) — 8:31
2. Christmas Comes But Once a Year (1936) — 8:21
3. Santa's Surprise (1947) — 7:46
4. Snow Foolin' (1949) — 6:26

## Плейлист «с 1 января 2027» — `playlist_from_2027.txt` (5 мультфильмов, 38:14)

Тот же набор с добавленным первым The Shanty Where Santy Claus Lives (1932/33, 7:10) — песня в нём
в США под охраной до 31.12.2026, см. LEGAL.md.

## Запуск трансляции

```
cd /opt/workspace/ih-vot-tak/media/newyear
ffmpeg -re -f concat -safe 0 -stream_loop -1 -i playlist.txt -c copy \
  -f flv "rtmp://a.rtmp.youtube.com/live2/<КЛЮЧ ТРАНСЛЯЦИИ>"
```

Ключ трансляции берётся в YouTube Studio → «Прямые трансляции» → «Настройки трансляции»; в файл его не пишем.

- `-stream_loop -1` крутит список бесконечно, `-re` держит реальную скорость, `-c copy` не пережимает.

## Эфир с паузой каждый час — `playlist_hourly.txt`, `pause.mp4`, `stream.sh`

`playlist_hourly.txt` — список из 212 строк на ~24 часа: те же 5 мультфильмов по кругу, а раз в час
(после фильма, на котором прошла отметка 60 минут; выходит 60–65 минут) — 15-секундная пауза
`pause.mp4` (карточка «Перерыв 15 секунд / Ant Cargo Rush», 640×480, 30 fps, H.264+AAC как у фильмов).

Запуск 1 января 2027 в 12:00 (Кызылорда):

```
cd /opt/workspace/ih-vot-tak/media/newyear
LIFEOS_SECRET_YOUTUBE_STREAM_KEY=... bash stream.sh
```

`stream.sh` берёт ключ только из переменной окружения, в файлах ключа нет.
- Проверка без эфира: `ffmpeg -re -f concat -safe 0 -i playlist.txt -c copy -f null -` (длится 31 мин).
- Перезапуск на 1 января 2027: подставить `playlist_from_2027.txt`.
