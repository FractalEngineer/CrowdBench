# CrowdBench

[Open CrowdBench](https://fractalengineer.github.io/CrowdBench/) in the Chrome profile you use for [BetaBench](https://fractalengineer.github.io/Betabench/).

1. Choose **Find local runs** to copy a saved recording from BetaBench on this origin. For recordings from another device or origin, use **Import runs** with BetaBench CSV or JSON exports. Multiple files can be reviewed in sequence.
2. Fill out Motor, Propeller, ESC, FC and Test. Choose whether the motor connection is Plugged or Soldered. Only motor model, propeller model and notes are optional. Changing either prop unit converts its value. AIO links the FC brand and model to the ESC while keeping firmware independent. An unchecked AIO box means No. Load cell is a required text field. Reuse a previous setup to save typing.
3. Use **Filters** to combine equipment, voltage, AIO, load cell and notes criteria. Brand and model appear first in each filter group. Equivalent prop dimensions share a filter value. Older entries can be edited to fill in previously unrecorded fields. Use **Fields** to choose which columns appear in the table; Run is hidden by default and Submitted date is at the end. Newest submissions are shown first. Click column headings to sort. Drag the separator between comparison and test runs to adjust their vertical space. Select up to three runs to overlay by elapsed time; the checkbox above run selection clears the selection. The first selection is the baseline for hover deltas. The chart samples long traces for display and places each stream at its own acquisition time. **Smooth** toggles a centered 250 ms time-weighted moving average on sensor traces without shifting their timing; the throttle command stays raw, and tooltips show the filtered values. Click the plot to pin the hover readout while moving the pointer away, and click again to release it. The mouse wheel zooms horizontally around the pointer; a **Reset view** button appears while zoomed. Legacy recordings published before per-source clocks align their load-cell timestamps per run to the current rise on the throttle steps, capped so the load-cell rise never starts before the ramp command; a 50 ms offset is used if a recording has no usable rise. Summary columns average +/-100 ms around the midpoint of the last full-throttle hold using each stream's acquisition time, then calculate efficiency from the averaged thrust and power; profiles without a usable hold fall back to the peak-thrust sample and sample electrical power at the peak's aligned time. Efficiency is thrust in grams divided by positive electrical power in watts, with electrical power interpolated at the load-cell timestamp. The chart smooths efficiency over a centered 400 ms window and fades it smoothly to zero below 2 W to suppress low-power division spikes without a hard cutoff.

### Local and community runs

**Source** distinguishes browser copies from read-only community records. Use **Filters → Library** to combine source, publication status and GitHub submitter. Hover or focus **Unpublished** to submit a run. Once the community copy is available, refresh the library to see **Published** on your local row. Hover or focus it to delete the local copy after confirmation. The community version remains available. **Local edits** indicates differences that have not been published.

The example traces are synthetic. CrowdBench stores copies of measurement channels and setup details in its own browser IndexedDB. Runs stay local until you open a GitHub submission. Other pages on the same origin share browser storage access. Download JSON from each row before clearing site data. Keep original BetaBench logs for raw device and calibration data. Table field visibility and comparison height are saved in the browser.

## Submitting a run

Each import adds searchable suggestions to the setup editor. The BetaBench history picker marks earlier imports by run ID, falling back to exact trace comparison for older records and CSV files.

1. Choose **Submit** on the yellow **Unpublished** button. Check your name, notes and attachment for private information. Issues and uploaded files are public before review.
2. Choose **Submit via GitHub**. Sign in if prompted. The issue title and description start with the motor manufacturer and model. Short recordings are embedded in a review link as losslessly compressed JSON. The complete recording travels in the URL to GitHub and may remain in your browser history. For longer recordings, CrowdBench downloads a file instead. Drag that file into the issue and wait for the upload to finish. Choose **Create issue**. Only submit completed hardware tests you can publish.
3. Follow the issue for review feedback. The GitHub account that creates the issue is automatically credited under **Submitted by** on publication. Approved tests appear as community rows in the library and populate the setup suggestions. Your local copy remains editable.

GitHub checks the issue when it opens, reopens or changes. **Missing attachment** means the original issue description needs a file. **File mismatch** means the JSON differs from the prepared run. Edit the issue description and replace the file with the exact download. An attachment in a comment is not checked. Keep the hidden checksum in place.

## Maintainer review

1. Look for **Ready for review**. The [check summary](https://github.com/FractalEngineer/CrowdBench/actions/workflows/check-run.yml) shows the sample count, duration and measurement ranges. You can also run the check manually for an existing issue by entering its number.
2. Open the embedded review link or import the attached JSON into CrowdBench. Check the hardware, measurements, private information and duplicates.
3. To publish, comment `/approve` on the original issue. Only a maintainer with write access can approve. The workflow rechecks the issue, verifies its recording, credits the issue author, runs the tests and build, and adds a new record to main. Once the reviewed run is published, the workflow closes the issue as completed. Existing records cannot be overwritten. Check [publication runs](https://github.com/FractalEngineer/CrowdBench/actions/workflows/review.yml) for errors.

## Development

Use Node 22 or newer. Run `npm ci`, then `npm run dev -- --port 5192`. Run `npm test` and `npm run build`. With the dev server running and Chrome installed, run `npm run test:e2e` in a separate terminal. Tests use an isolated browser context and generated recordings.

GitHub Actions builds and deploys main to Pages. Adapted from [BetaBench](https://github.com/FractalEngineer/Betabench) under the MIT license, including its interface styles, branding and measurement chart.
