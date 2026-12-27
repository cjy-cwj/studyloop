# Contributing

Reproduce the issue with a tiny synthetic bank or the sample lessons. Please avoid posting course files, real answer sheets, local backups, school URLs, API keys, or personal paths. Playback reports are most useful with the browser version, media container and operating system.

## Local checks

Use Node.js 22 or 24. The project has no third-party runtime dependencies.

```sh
node scripts/build.mjs
node scripts/build.mjs --check
node --test
node scripts/preview.mjs
```

The preview serves only the offline app and its media test on loopback. Open the printed test URL and press the test button. It uses short generated silent WAV files and an invalid input. Type `stop` in the terminal to exit.

Make changes in `lib/`, `app/`, `bin/` or `scripts/`. The build bundles named exports and one-line relative imports. Run it again after editing source files. Include the resulting `StudyLoop.html` and bundled Skill files when they change. Leave `dist/` out of source control.

- Keep solution previews separate from scored responses. Test a second click, skipping, and an empty answer.
- For changes to imports or storage, add a valid example, a malformed example, and a round trip. A storage failure must not erase an earlier successful save.
- For backup recovery, use `#recover` or `sampleRecovery()` and two tabs on a disposable local origin. Test unchecked categories, a change in another tab between preview and confirmation, reimport and a simulated quota error. Do not attach browser backups to reports.
- For exercise exports, count UTF-8 bytes after JSON serialization. Read every part back, compare the original order and keys, and check both the CLI and the bundled Skill.
- For playback changes, test pause, resume, switching away and a file that cannot be decoded.
- For subtitle changes, run the media checks with the tab visible. Verify a line that overlaps the media end, a manual seek, an interrupted replay and a return to an earlier position. Report the smallest synthetic cue that shows the issue. Keep private recordings and transcripts local.
- Use text nodes for imported data. The offline page must work without a network connection.

A useful pull request describes the observable behavior, the input used and the checks performed.
