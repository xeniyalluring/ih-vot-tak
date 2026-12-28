#!/bin/sh
# Приводит все мультфильмы к одному формату: 640x480 (4:3, с полями), 30 fps, H.264 + AAC.
# Запуск: sh normalize.sh   (из папки media/newyear)
set -e
cd "$(dirname "$0")"
mkdir -p normalized
for f in *.mp4; do
  out="normalized/$f"
  [ -s "$out" ] && continue
  echo "encoding $f"
  ffmpeg -v error -y -i "$f" \
    -vf "scale=640:480:force_original_aspect_ratio=decrease,pad=640:480:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p" \
    -c:v libx264 -preset veryfast -crf 23 -c:a aac -ar 44100 -ac 2 -b:a 96k \
    "$out"
done
ls -l normalized
