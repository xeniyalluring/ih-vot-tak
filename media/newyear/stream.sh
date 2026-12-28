#!/usr/bin/env bash
# Запуск новогодней трансляции IH VOT TAK (канал Xeni Y Alluring).
# Ключ трансляции берётся только из переменной окружения LIFEOS_SECRET_YOUTUBE_STREAM_KEY.
set -euo pipefail
cd "$(dirname "$0")"
: "${LIFEOS_SECRET_YOUTUBE_STREAM_KEY:?stream key is not set}"
exec ffmpeg -hide_banner -nostats -re \
  -f concat -safe 0 -stream_loop -1 -i playlist_hourly.txt \
  -c copy -f flv "rtmp://a.rtmp.youtube.com/live2/${LIFEOS_SECRET_YOUTUBE_STREAM_KEY}"
