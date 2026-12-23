#!/system/bin/sh
OUT=/data/local/tmp/convertx-offline-$(date +%Y%m%d-%H%M%S)
mkdir -p "$OUT"
echo "EVIDENCE_DIR=$OUT"
sleep 18
n=0
has_network() {
  ip route get 1.1.1.1 >/dev/null 2>&1 ||
  ping -c 1 -W 2 1.1.1.1 >/dev/null 2>&1
}
while has_network; do
  n=$((n+1))
  [ "$n" -lt 30 ] || { echo 'ABORT: emulator can still reach the Internet'; exit 2; }
  sleep 2
done
date > "$OUT/environment.txt"
getprop ro.build.version.release >> "$OUT/environment.txt"
getprop ro.product.cpu.abilist >> "$OUT/environment.txt"
dumpsys package com.convertx.app | grep -E 'versionName|primaryCpuAbi' >> "$OUT/environment.txt"
ip route get 1.1.1.1 >> "$OUT/environment.txt" 2>&1
ping -c 1 -W 3 1.1.1.1 >> "$OUT/environment.txt" 2>&1
echo "internet_probe_exit=$?" >> "$OUT/environment.txt"

dump() { uiautomator dump "$OUT/current.xml" >/dev/null 2>&1; }
tap() {
  dump
  row=$(tr '<' '\n' < "$OUT/current.xml" | grep -F "text=\"$1\"" | tail -n 1)
  [ -n "$row" ] || row=$(tr '<' '\n' < "$OUT/current.xml" | grep -F "content-desc=\"$1\"" | head -n 1)
  [ -n "$row" ] || { echo "MISSING: $1"; return 1; }
  xy=$(echo "$row" | sed 's/.*bounds="\[\([0-9]*\),\([0-9]*\)\]\[\([0-9]*\),\([0-9]*\)\]".*/\1 \2 \3 \4/')
  set -- $xy
  input tap $((($1+$3)/2)) $((($2+$4)/2))
  sleep 1
}
open_downloads() {
  dump
  if grep -Fq 'text="Open from"' "$OUT/current.xml"; then
    tap 'Downloads' || return 1
  elif ! grep -Fq 'text="Downloads"' "$OUT/current.xml"; then
    tap 'Show roots' && tap 'Downloads' || return 1
  fi
  dump
  if grep -Fq 'content-desc="List view"' "$OUT/current.xml"; then
    tap 'List view' || return 1
  fi
}
test_conversion() {
  file="$1"; format="$2"; label="$3"
  has_network && { echo "ABORT: networking restored before $label"; return 2; }
  echo "START $label"
  tap 'Choose files' || return 1
  open_downloads || return 1
  tap "$file" || return 1
  tap "$format" || return 1
  if [ "$label" = 'mp4-webm' ]; then
    tap 'Advanced settings'
    tap 'Video'
    tap '360p'
    tap 'Apply settings'
  fi
  tap "Convert to $format" || return 1
  n=0
  while [ "$n" -lt 25 ]; do
    dump
    grep -q 'text="Conversion complete"' "$OUT/current.xml" && break
    sleep 1; n=$((n+1))
  done
  cp "$OUT/current.xml" "$OUT/$label.xml"
  screencap -p "$OUT/$label.png"
  if grep -q 'text="Conversion complete"' "$OUT/current.xml"; then
    echo "PASS $label"
    tap 'Convert another' || return 1
  else
    echo "FAIL $label"
    return 1
  fi
}
open_convert() {
  am force-stop com.convertx.app
  monkey -p com.convertx.app -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  sleep 3
  ready=0
  dump
  until grep -q -e 'text="Choose files"' -e 'content-desc="Choose files"' "$OUT/current.xml"; do
    ready=$((ready+1))
    [ "$ready" -lt 20 ] || { echo 'ABORT: app startup screen did not appear'; return 3; }
    sleep 1
    dump
  done
  tap 'Choose files'
}
failures=0
run_case() {
  test_conversion "$@"
  status=$?
  [ "$status" -ne 2 ] || exit 2
  if [ "$status" -ne 0 ]; then
    failures=$((failures+1))
    open_convert || exit 3
  fi
}
open_convert || exit 3
if [ "$1" = 'video-only' ]; then
  test_conversion offline-video.mp4 WEBM mp4-webm
  exit $?
fi
run_case offline-tone.wav MP3 wav-mp3
run_case offline-video.mp4 WEBM mp4-webm
run_case offline-archive.zip 7Z zip-7z
run_case offline-note.txt PDF txt-pdf
run_case offline-data.csv XLSX csv-xlsx
run_case offline-data.csv JSON csv-json
run_case offline-image.png JPG png-jpg
run_case offline-document.pdf TXT pdf-txt
tap 'Home'
tap 'History'
dump
cp "$OUT/current.xml" "$OUT/history.xml"
screencap -p "$OUT/history.png"
echo "SUITE_COMPLETE failures=$failures"
[ "$failures" -eq 0 ]
