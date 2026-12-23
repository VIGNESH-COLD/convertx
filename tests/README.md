Android offline smoke checks use `android-offline-smoke.sh` and the synthetic
sample files in `fixtures/android-offline`. The runner targets ConvertX's
English UI and was exercised on BlueStacks Pie64 (Android 9).

Install the APK, connect ADB, and push each fixture into `/sdcard/Download/`.
Push the script to `/data/local/tmp/android-offline-smoke.sh`, then run:

```sh
adb -s SERIAL shell 'nohup sh /data/local/tmp/android-offline-smoke.sh >/data/local/tmp/convertx-offline-suite.log 2>&1 </dev/null &'
```

Enable **BlueStacks airplane mode from its side toolbar**. Android's Wi-Fi
switch alone does not disconnect BlueStacks. The runner waits until the emulator
has no route to the Internet and its ping probe fails. It cold-starts ConvertX
and checks both conditions again before each test. It checks WAV → MP3,
MP4 → WebM, ZIP → 7Z, TXT → PDF, CSV → XLSX, CSV → JSON, PNG → JPG, and
PDF → TXT. Video uses the 360p preset.

After the runner finishes, restore BlueStacks networking and read
`/data/local/tmp/convertx-offline-suite.log`. Its `EVIDENCE_DIR` line identifies
the unique directory containing the network probe, app version, result
screenshots, and UI XML for that run. Pull that directory with ADB.

The generated files also need content checks: a completed UI alone does not
prove an image decodes, a document retains text, or an archive contains its inputs.
The verification report in `docs/android-verification` records those checks.
