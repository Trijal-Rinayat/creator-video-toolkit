# Creator Video Toolkit

[**Check a batch**](https://trijal-rinayat.github.io/creator-video-toolkit/#batch) · [Try the 10-second demo](https://trijal-rinayat.github.io/creator-video-toolkit/?demo=1) · [Open one video](https://trijal-rinayat.github.io/creator-video-toolkit/) · [Download the offline app](https://github.com/Trijal-Rinayat/creator-video-toolkit/releases/latest/download/index.html)

A local video checker for people delivering the same story in several formats. Check a feature, a short and a reel together. Review the end of the picture, find quiet passages, fix caption timing and make a smaller copy. No account or file upload is required.

[![Creator Video Toolkit with a sunset scene and the first two subtitle intervals](preview.jpg)](https://trijal-rinayat.github.io/creator-video-toolkit/?demo=1)

## Check several exports at once

1. Open [Batch](https://trijal-rinayat.github.io/creator-video-toolkit/#batch) and select up to 12 videos. You can also drop a group of files onto the main video picker.
2. Confirm each suggested target. Portrait starts with Short / Reel, landscape starts with Long video, and square clips start with Custom. **Edit limits** changes just that clip. An unreadable file has its own retry button and other checks continue.
3. **Open clip** takes the chosen video and its limits into Video check. Inspect audio there, then return to Batch to continue. Batch checks metadata only.
4. **Save summary** downloads JSON with numbered clips. It excludes filenames, video frames, device identifiers and caption text. Keep the original order to match entries to files.

### Why picture duration matters

A 59-second video track with a 60-second soundtrack can look like a minute-long file. With a 60-second target, the checker flags the missing second of picture. It also uses the picture boundary for subtitle repair. Where a separate video duration cannot be established, the app labels the playback duration used. It cannot identify a freeze frame or tell where a story ends.

### Test your phone

Open **Guide → Check this browser**. The app tests the bundled WebM picture and an intentional gap in the soundtrack. It lists recording formats advertised by your browser. Always play a saved copy to check encoding and sync. Optional test results contain the app version, two checks and the format names. Nothing is sent automatically.

**हिन्दी** — फ़ोन पर **Guide → हिन्दी → ब्राउज़र जाँचें** दबाएँ। **Batch → Choose videos** से कई वीडियो एक साथ चुन सकते हैं। **Open clip** से आवाज़ जाँचें। फ़ाइलें आपके डिवाइस पर ही रहती हैं।


## Fix your first overlap

1. [Open the demo](https://trijal-rinayat.github.io/creator-video-toolkit/?demo=1). The second caption starts at 2.550 seconds, while the first stays on screen until 3 seconds.
2. Tap **Fix overlap** to shorten the first caption by 450 ms. Try **Undo fix** to compare. Save the corrected copy with **Save SRT** or **Save VTT**.
3. Try a **+2500 ms** shift with trimming enabled. This pushes the last caption outside the sample. **Fit to video** finds the nearest offset that keeps all four captions inside the clip. Check the result before saving.

For your own footage, [open the empty toolkit](https://trijal-rinayat.github.io/creator-video-toolkit/). On mobile, tap **Guide** and choose **हिन्दी** for instructions in Hindi. Use **Share demo** to send just the public example.

## Check video and audio

1. Choose **Video check**. If you started with the empty toolkit, choose **Try sample clip**. The built-in landscape scene, *Last light*, is about 10 seconds long. The vertical preset should flag the aspect ratio and duration. Tap the quiet range to hear the change around 4 seconds.
2. Select **Long video** and set **Minimum duration** to 10. All three export targets should pass.
3. Open **Compress** to record a smaller copy. Keep the page visible, check the actual size and play back the result. Browser support varies.

## Work offline

Download the [standalone HTML](https://github.com/Trijal-Rinayat/creator-video-toolkit/releases/latest/download/index.html) and open it in a browser with JavaScript enabled. Use a browser on mobile if the default preview app cannot run HTML. The sample is included. There is no build step.

If local HTML is restricted, serve the folder with an ordinary static host. On a computer with Python, run `python3 -m http.server 8000 --bind 127.0.0.1` and open `http://127.0.0.1:8000/`.

## Set your own targets

| Preset | Frame shape | Minimum duration | Maximum size |
| --- | --- | ---: | ---: |
| Short / Reel | 9∶16 | 60 s | 6 MB |
| Long video | 16∶9 | 480 s | 50 MB |
| Custom | Any | Off | Off |

The presets are examples for a creator's delivery workflow. Change the values to fit your brief. Enter 0 to skip a numeric check. A megabyte means 1,000,000 bytes. The checker compares duration at millisecond precision and allows a 1% difference in aspect ratio. A passing export target says nothing about platform approval or storytelling quality.

## What the app measures

- **Video** — Read the display dimensions, duration and file size. For supported MP4 or MOV files, inspect track tags, average frame rate when the timing table permits it, and whether movie metadata precedes media data. The bounded parser reads headers and up to 16 MiB of movie metadata. Fragmented files can lack a meaningful average rate.
- **Audio** — Scan a 24 kHz analysis copy. Measure sample peak and RMS in dBFS and flag passages lasting at least one second with all channels below −50 dBFS RMS in quarter-second blocks. The waveform is normalized for display. Listen to each flag. These measurements cannot establish integrated LUFS, true peak or dialogue quality. Null dB values indicate digital silence.
- **Captions** — Check UTF-8 SRT and plain WebVTT. Find overlaps, overrun, more than two lines, lines over 42 characters and reading speed over 20 characters per second. Unicode graphemes are counted where supported. These thresholds are review aids and may not suit every language. A positive offset delays captions. Trimming rebuilds the preview from the source, preserving text. **Fit to video** shifts all cues together, keeping the original intervals. It can only help when the full span fits. Trimming separately shortens overlaps and clips partial overruns. With trimming enabled, a cue fully outside the video or two cues with identical starts block export. Without trimming, a past-end cue is a warning. Negative timestamps always block saving.
- **Report** — Export a JSON summary without the file name, subtitle text or video frames. The browser counts export targets separately from sound and subtitle warnings.
- **Compression** — The browser estimates a video bitrate from duration and target size, reserving room for audio and overhead. It records the picture and playback audio using available encoders. The new copy excludes soft subtitles, chapters and alternate tracks. Save captions separately. Neither exact size nor constant frame rate is guaranteed.

## Command line

Use Node.js 20 or newer. Keep `index.html` and `check.mjs` together. Subtitle checks have no external dependencies. Install FFmpeg with `ffprobe` on your PATH for video and audio analysis.

```sh
node check.mjs --help

# Review subtitles without a video
node check.mjs --subs captions.srt

# Shift 250 milliseconds earlier, fix overlaps, and save a new file
node check.mjs --subs captions.srt --shift -250 --trim --out reviewed.vtt

# Prefer a 2.5-second delay, reduce it if needed, then trim overlaps
node check.mjs --video clip.mp4 --subs captions.srt --shift 2500 --fit --trim --out fitted.srt

# Check a local vertical clip, its sound and its captions in one run
node check.mjs --video clip.mp4 --profile short --audio --subs captions.srt

# Save a JSON report for an automated build
node check.mjs --video feature.mp4 --profile wide --min 480 --mb 50 > report.json
```

The `--fit` option needs both a video and subtitles. It returns an error when no single offset within ±1 hour can preserve all original intervals inside the video. See `requestedMs`, `offsetMs`, `trimmed` and `canSave` in the subtitle report. Combine it with `--trim` to shorten overlaps after shifting.

The report includes `media.seconds` for delivery timing, `media.containerSeconds` for playback length and `media.timing` for the source of the measurement. When both duration fields are absent, the CLI inspects video packet timestamps. This estimate is bounded by the probe output limit. The browser and CLI may report slightly different times for WebM.

The default CLI profile is `any`. Use `--profile short` or `--profile wide` for the above presets. Without `--audio`, the CLI reads video metadata without decoding sound. It refuses to overwrite a subtitle destination. Run it on trusted local media only.

| Exit code | Meaning |
| --- | --- |
| 0 | All requested checks passed |
| 1 | Review one or more targets, cues or audio warnings |
| 2 | Invalid input or a processing error |

A valid report goes to standard output, including when the exit code is 1. Errors go to standard error. The `review` count includes failed targets, flagged cues, quiet passages, missing audio when requested, and a peak at or above −0.1 dBFS. A silent scene can be deliberate.

## Practical limits

- The browser uses local file APIs. Processing runs locally with no analytics, external fonts or account requirement. Sharing a link or opening a GitHub issue is optional. It does not save a history. Closing the page discards unsaved work. If a website serves the app, that host still receives ordinary page requests.
- Browser audio scans skip files over 65 MB or 12 minutes to limit memory. The CLI audio scan limits duration to 12 minutes and mixes multichannel sound down to stereo. Browser and CLI decoders can report slightly different durations, levels or rotation.
- Subtitle input supports up to 5,000 cues and 1,000,000 characters. Use plain timing lines, optional numeric cue identifiers and blank lines between cues. Remove advanced WebVTT styles, settings and notes first. The editor does not transcribe speech or determine whether a translation is correct.
- Browser recording can drop or duplicate frames, change timing or exceed the size target. An MP4 container can hold different codecs. For H.264/AAC output, use the generated FFmpeg command on a computer, then recheck the file. Review the last few seconds of every export. Keep the original.
- The HTML includes the source, CSS, original illustrated WebM example and thumbnail. The example has a generated wind-like test sound with an intentional quiet interval. No private user footage is included.

## Development

Node.js 20 or newer can rebuild the self-contained page. No package installation is needed. The checked-in `index.html` is the distributable and works on its own. Keep it in sync with the editable sources.

| File | Purpose |
| --- | --- |
| `index.template`, `style.css`, `icons.json` | Interface, responsive layout and icons |
| `engine.js` | Shared timing, parsing, batch, audio and video checks |
| `client.js`, `batch.js` | Single clip tools, multi-file queue and browser checks |
| `links.js` | Public sample link and editable feedback templates |
| `sunset.webm`, `poster.webp` | Built-in example and poster |
| `build.mjs` | Offline build, syntax and element checks |
| `check.mjs` | Command-line interface using the engine embedded in the page |

```sh
# Rebuild after editing, then confirm the page matches its sources
node build.mjs
node build.mjs --check

# Pure logic, offline packaging, privacy and CLI checks
node --test toolkit.test.mjs

# Also exercise both FFmpeg and ffprobe on synthetic clips
node --test toolkit.test.mjs media.test.mjs
```

The media tests need FFmpeg with the MPEG-4, AAC and libvpx encoders. They create temporary files and remove them after the run. The suite checks rotation, missing audio, encoded silence, a longer soundtrack, subtitle bounds and WebM packet timing.

## Before a release

- Try the sample in Chrome, then test an actual phone you have access to. Record the browser version and any untested device classes in your review.
- Select a batch with a short picture, missing audio and an unreadable clip. Check the order, change one limit and inspect the downloaded summary for private text.
- Fix the sample overlap, compare both subtitle formats and verify the last cue. Try an offset of 2,500 ms with trimming on, then use **Fit to video**.
- Save a compressed copy and play the ending with audio. Check the actual size and the reported codec tags. Browser recording can exceed its budget.
- Verify the HTML attached to the release matches the tested build. Keep older versions available through [Releases](https://github.com/Trijal-Rinayat/creator-video-toolkit/releases).

## Contributing

Use **Give feedback** in the app for an editable bug report or feature suggestion, or [open an issue](https://github.com/Trijal-Rinayat/creator-video-toolkit/issues/new). Include the browser, operating system, steps, expected behavior and actual result. A small, synthetic example is ideal. GitHub issues are public. Leave out personal footage, filenames, contact details and private captions.

For a code contribution, edit the source files, add a regression test, rebuild and include the updated single-file page. Keep processing local and preserve the ability to use the HTML offline.

## License

[MIT](LICENSE.txt) covers the code and bundled example. Files you open remain your own.
