# Creator Video Toolkit

Check a cut before sharing it. Catch a vertical video that ends a millisecond early, jump to a quiet passage and repair captions without uploading the footage. The browser app and the optional command line use the same checks.

**[Get the standalone app](index.html)** · [Command line](#command-line) · [Testing](#testing) · [MIT license](LICENSE.txt)

## Try it in a minute

1. Open [index.html](index.html) on GitHub and choose **Download raw file**. Open the saved HTML in a browser with JavaScript enabled. On a phone, use a browser instead of a file previewer. There is no build step.
2. Choose **Try sample clip**. The built-in landscape scene, *Last light*, is about 10 seconds long. The vertical preset should flag the aspect ratio and duration. Tap the quiet range to hear the change around 4 seconds.
3. Select **Long video** and set **Minimum duration** to 10. All three export targets should pass.
4. Open **Subtitles**. The first two captions overlap by 450 ms. Enable **Trim overlaps and clip to video bounds**. The first caption now ends at 2.550 seconds. Save the SRT or VTT copy.
5. Open **Compress** to record a smaller copy. Keep the page visible, check the actual size and play back the result. Browser support varies.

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
- **Captions** — Check UTF-8 SRT and plain WebVTT. Find overlaps, overrun, more than two lines, lines over 42 characters and reading speed over 20 characters per second. Unicode graphemes are counted where supported. These thresholds are review aids and may not suit every language. A positive offset delays captions. Trimming rebuilds the preview from the source, preserving text. Impossible boundaries remain flagged for manual review. Negative timestamps block saving.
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

# Check a local vertical clip, its sound and its captions in one run
node check.mjs --video clip.mp4 --profile short --audio --subs captions.srt

# Save a JSON report for an automated build
node check.mjs --video feature.mp4 --profile wide --min 480 --mb 50 > report.json
```

The default CLI profile is `any`. Use `--profile short` or `--profile wide` for the above presets. Without `--audio`, the CLI reads video metadata without decoding sound. It refuses to overwrite a subtitle destination. Run it on trusted local media only.

| Exit code | Meaning |
| --- | --- |
| 0 | All requested checks passed |
| 1 | Review one or more targets, cues or audio warnings |
| 2 | Invalid input or a processing error |

A valid report goes to standard output, including when the exit code is 1. Errors go to standard error. The `review` count includes failed targets, flagged cues, quiet passages, missing audio when requested, and a peak at or above −0.1 dBFS. A silent scene can be deliberate.

## Practical limits

- The browser uses local file APIs. The application contains no analytics, network requests, external fonts or account system. It does not save a history. Closing the page discards unsaved work. If a website serves the app, that host still receives ordinary page requests.
- Browser audio scans skip files over 65 MB or 12 minutes to limit memory. The CLI audio scan limits duration to 12 minutes and mixes multichannel sound down to stereo. Browser and CLI decoders can report slightly different durations, levels or rotation.
- Subtitle input supports up to 5,000 cues and 1,000,000 characters. Use plain timing lines, optional numeric cue identifiers and blank lines between cues. Remove advanced WebVTT styles, settings and notes first. The editor does not transcribe speech or determine whether a translation is correct.
- Browser recording can drop or duplicate frames, change timing or exceed the size target. An MP4 container can hold different codecs. For H.264/AAC output, use the generated FFmpeg command on a computer, then recheck the file. Review the last few seconds of every export. Keep the original.
- The HTML includes the source, CSS, original illustrated WebM example and thumbnail. The example has a generated wind-like test sound with an intentional quiet interval. No private user footage is included.

## Testing

```sh
node --test toolkit.test.mjs
```

The test suite loads the engine embedded in the standalone file, runs sample-based timing, audio and MP4 checks, and exercises the command line on temporary files. No npm install is required. The tests do not replace device playback checks.

For manual regression testing, follow the example above, try an actual phone recording, check a video with no audio and save both subtitle formats. Reopen the saved files and verify duration, the last cue, and whether the audio stays in sync.

## Contributing

Report one reproducible problem per issue. Include browser and OS versions, expected and actual behavior, and the smallest synthetic example that reproduces the issue. Keep personal footage, private captions and credentials out of issues. A useful first contribution is a test case for a language, device or export format that behaves differently.

For code changes, edit the `engine` script in `index.html` for shared logic, the following script for browser behavior, or `check.mjs` for CLI behavior. Add a regression test and run the suite before opening a pull request. Preserve the standalone offline workflow.

## License

[MIT](LICENSE.txt) covers the code and included example. Media you open remains your own.
