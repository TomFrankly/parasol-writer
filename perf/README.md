# Speed runs

How long Writer takes to answer, measured on the production build in headless Chrome. Each
interaction is timed inside the page, from the key or pointer press to the frame after what it
opens has drawn. A long note with four pictures, a 6-page PDF, a table and a code block is seeded
first (`fixture.ts`).

```bash
cd perf
PERF_CHANNEL=chrome PERF_RUNS=5 PERF_LABEL=after npx playwright test -c playwright.config.ts interactions
PERF_CHANNEL=chrome PERF_PROFILE=slow PERF_RUNS=5 PERF_LABEL=after npx playwright test -c playwright.config.ts interactions
node report.mjs before after slow
```

- `PERF_PROFILE=slow` adds a slower machine and network: CPU 4× slower, 70 ms latency, 12 Mbps.
- `PERF_CHANNEL=chrome` uses the installed Chrome (it has the PDF viewer); leave it out for Playwright's Chromium.
- `PERF_PORT` moves the preview server (5499 by default).
- Results are the median of the runs, in `results/<label>-<profile>.json` (not committed).

Finding where the time goes:

- `profile.perf.ts` (with `PERF_SOURCEMAP=1`): a CPU profile of each slow first open, its time summed by source file and function.
- `trace.perf.ts` (`PERF_STEP=command-bar|settings|theme|long-note`): the browser's style and layout passes for one interaction.
- `typing.perf.ts`: typing, New Note and coming back to the window in a workspace of 500 notes (`PERF_NOTES`, `PERF_FOLDERS`): the storage calls each makes, DOM changes outside the editor, and long tasks. With `PERF_SOURCEMAP=1` it also profiles New Note.
- `pdf.perf.ts`: whether the PDF viewer starts when the note opens or when you scroll near it.

The report from the first round is `docs/speed-report.md`.
