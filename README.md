# CrowdBench

[Open CrowdBench](https://fractalengineer.github.io/CrowdBench/) in the Chrome profile you use for [BetaBench](https://fractalengineer.github.io/Betabench/).

1. Choose **Find local runs** to copy a saved recording from BetaBench on this origin. For recordings from another device or origin, use **Import runs** with BetaBench CSV or JSON exports. Multiple files can be reviewed in sequence.
2. Fill out Motor, Propeller, ESC, FC and Test. Only motor model, propeller model and notes are optional. Changing either prop unit converts its value. AIO links the FC brand and model to the ESC while keeping firmware independent. Unchecked boxes mean No. Reuse a previous setup to save typing.
3. Use **Filters** to combine equipment, voltage, AIO, load cell and notes criteria. Equivalent prop dimensions share a filter value. Older entries can be edited to fill in previously unrecorded fields. Click column headings to sort. Select up to three runs to overlay by elapsed time. The first selection is the baseline for hover deltas. The chart samples long traces for display. Peak values use all samples. Efficiency is thrust in grams divided by positive electrical power in watts.

The example traces are synthetic. CrowdBench stores copies of measurement channels and setup details in its own browser IndexedDB. Runs stay local until you open a GitHub submission. Other pages on the same origin share browser storage access. Download JSON from each row before clearing site data. Keep original BetaBench logs for raw device and calibration data.

## Submitting a run

Each import adds searchable suggestions to the setup editor. The BetaBench history picker marks earlier imports by run ID, falling back to exact trace comparison for older records and CSV files.

1. Choose **Review & submit** on your saved run. Check your name, notes and attachment for private information. Issues and uploaded files are public before review.
2. Choose **Submit via GitHub**. Sign in if prompted. The issue title and description start with the motor manufacturer and model. Short recordings are embedded in a review link as losslessly compressed JSON. The complete recording travels in the URL to GitHub and may remain in your browser history. For longer recordings, CrowdBench downloads a file instead. Drag that file into the issue and wait for the upload to finish. Choose **Create issue**. Only submit completed hardware tests you can publish.
3. Follow the issue for review feedback. The GitHub account that creates the issue is automatically credited under **Submitted by** on publication. Approved tests appear as community rows in the library and populate the setup suggestions. Your local copy remains editable.

## Maintainer review

Inspect the setup and trace for duplicates, personal information and consistent hardware naming. Ask for a new draft if the recording needs correction.

- For embedded runs, follow **Review the full run in CrowdBench**. The preview shows the chart, hardware and JSON without saving anything to your library. To approve, copy the exact approval command shown below the chart into a comment on the original issue.
- For files, import the attached JSON in CrowdBench. To approve, copy the GitHub attachment link and post a comment containing only the following command with the actual link.

```text
/publish https://github.com/user-attachments/files/12345678/CrowdBench-example.json
```

Only maintainers with write access can approve. The workflow verifies the approved recording against its SHA-256 checksum (older file submissions use the exact attachment URL), sets attribution from the issue author regardless of any username in an older file and runs the validation suite and build. On success it adds a new record to main with a closing reference to the issue and deploys the updated library. It cannot replace an existing record. Check [publication runs](https://github.com/FractalEngineer/CrowdBench/actions/workflows/review.yml) for errors.

## Development

Use Node 22 or newer. Run `npm ci`, then `npm run dev -- --port 5192`. Run `npm test` and `npm run build`. With the dev server running and Chrome installed, run `npm run test:e2e` in a separate terminal. Tests use an isolated browser context and generated recordings.

GitHub Actions builds and deploys main to Pages. Adapted from [BetaBench](https://github.com/FractalEngineer/Betabench) under the MIT license, including its interface styles, branding and measurement chart.
