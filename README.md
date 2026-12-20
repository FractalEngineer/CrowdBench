# CrowdBench

[Open CrowdBench](https://fractalengineer.github.io/CrowdBench/) in the Chrome profile you use for [BetaBench](https://fractalengineer.github.io/Betabench/).

1. Choose **Find local runs** to copy a saved recording from BetaBench on this origin. For recordings from another device or origin, use **Import runs** with BetaBench CSV or JSON exports. Multiple files can be reviewed in sequence.
2. Enter stator dimensions in mm, KV, prop diameter and pitch in inches, pack cell count and ESC. Add an AIO board, model names and notes if applicable. Reuse a previous setup to save typing.
3. Click column headings to sort. Select up to three runs to overlay by elapsed time. The first selection is the baseline for hover deltas. The chart samples long traces for display. Peak values use all samples. Efficiency is thrust in grams divided by positive electrical power in watts.

The example traces are synthetic. CrowdBench stores copies of measurement channels and setup details in its own browser IndexedDB. The site has no submission server or public dataset. Other pages on the same origin share browser storage access. Download JSON from each row before clearing site data. Keep original BetaBench logs for raw device and calibration data.

## Development

Use Node 22 or newer. Run `npm ci`, then `npm run dev -- --port 5192`. Run `npm test` and `npm run build`. With the dev server running and Chrome installed, run `npm run test:e2e` in a separate terminal. Tests use an isolated browser context and generated recordings.

GitHub Actions builds and deploys main to Pages. Adapted from [BetaBench](https://github.com/FractalEngineer/Betabench) under the MIT license, including its interface styles, branding and measurement chart.
