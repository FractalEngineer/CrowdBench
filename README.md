# CrowdBench

[Open CrowdBench](https://fractalengineer.github.io/CrowdBench/) in the Chrome profile you use for [BetaBench](https://fractalengineer.github.io/Betabench/).

1. Choose **Find local runs** to copy a saved recording from BetaBench on this origin. For recordings from another device or origin, use **Import runs** with BetaBench CSV or JSON exports. Multiple files can be reviewed in sequence.
2. Fill out Motor, Propeller, ESC, FC and Test. Only motor model, propeller model and notes are optional. Changing either prop unit converts its value. AIO links the FC brand and model to the ESC while keeping firmware independent. Unchecked boxes mean No. Reuse a previous setup to save typing.
3. Use **Filters** to combine equipment, voltage, AIO, load cell and notes criteria. Equivalent prop dimensions share a filter value. Older entries can be edited to fill in previously unrecorded fields. Click column headings to sort. Select up to three runs to overlay by elapsed time. The first selection is the baseline for hover deltas. The chart samples long traces for display. Peak values use all samples. Efficiency is thrust in grams divided by positive electrical power in watts.

The example traces are synthetic. CrowdBench stores copies of measurement channels and setup details in its own browser IndexedDB. Nothing is sent to GitHub automatically. Other pages on the same origin share browser storage access. Download JSON from each row before clearing site data. Keep original BetaBench logs for raw device and calibration data.

## Submitting a run

Each import adds searchable suggestions to the setup editor. The BetaBench history picker marks earlier imports by run ID, falling back to exact trace comparison for older records and CSV files.

1. Choose **Submit for review** in a saved row. Review the public JSON, especially the run name and notes. A pull request is public from creation. Only submit completed hardware tests you can publish.
2. Copy the JSON and choose **Open GitHub**. Paste the JSON into the new file editor. Choose **Commit changes**, create a new branch or fork, and open a pull request to main. If the editor cannot handle the trace size, save the preview as `runs/<id>.json` in a local fork and open a pull request from that branch.
3. GitHub requests the repository maintainer through CODEOWNERS. CI validates submitted records. Maintainers check trace quality, duplicates, privacy and hardware naming before merge. Review is procedural. CODEOWNERS alone does not block direct pushes or enforce approval.
4. The next Pages build includes merged records in the library as read-only community rows and setup suggestions. The original local copy stays editable. The prototype bundles all merged records, so page size grows with the dataset.

## Development

Use Node 22 or newer. Run `npm ci`, then `npm run dev -- --port 5192`. Run `npm test` and `npm run build`. With the dev server running and Chrome installed, run `npm run test:e2e` in a separate terminal. Tests use an isolated browser context and generated recordings.

GitHub Actions builds and deploys main to Pages. Adapted from [BetaBench](https://github.com/FractalEngineer/Betabench) under the MIT license, including its interface styles, branding and measurement chart.
