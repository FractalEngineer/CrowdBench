<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/crowdbench-wordmark.svg">
  <img src="public/brand/crowdbench-wordmark-light.svg" alt="CrowdBench" width="360">
</picture>

A browser-based library for comparing BetaBench motor and ESC test runs.

**[Open CrowdBench](https://fractalengineer.github.io/CrowdBench/)** | [Open BetaBench](https://fractalengineer.github.io/Betabench/) | [Submit a run](https://github.com/FractalEngineer/CrowdBench/issues/new?template=run.md) | [Submission checks](https://github.com/FractalEngineer/CrowdBench/actions/workflows/check-run.yml) | [Publication workflow](https://github.com/FractalEngineer/CrowdBench/actions/workflows/review.yml)

![CrowdBench comparing throttle, current, power and efficiency across three community runs](docs/images/run-comparison.png)

_Three published hardware runs compared in the browser. The first selected run is the baseline for hover deltas._

## Use

Open CrowdBench in the Chrome profile you use for BetaBench. The community library is read-only and works without a flight controller. Use **Run library** to browse it or **Import runs** to add your own recordings. The theme switcher sits in the sidebar footer.

To bring in a recording, choose **Find local runs and charts** to copy a saved BetaBench run from the same browser profile and origin. Originals are left unchanged. For recordings from another device or origin, choose **Choose files** and add BetaBench CSV or JSON exports. Drop one or more files, or select them together. Runs and 3D charts can be imported together and reviewed in sequence.

After import, complete **Test setup** before saving. Only motor model, propeller model and notes are optional. **Reuse setup** copies matching hardware and test details from earlier runs, while suggestions in each field come from the existing library. Changing a propeller unit converts the value. Checking **AIO** links the ESC and FC brand and model while keeping their firmware fields independent.

![CrowdBench Test setup form for an imported BetaBench recording](docs/images/import-setup.png)

_Imported run showing the hardware, ESC, FC and test setup fields. Suggestions come from existing imports and published runs._

Runs remain in this browser until opened as a GitHub submission. CrowdBench stores measurement channels, setup details and local edits in IndexedDB on its own origin. Other pages on the same origin share browser storage access. Download JSON from a local row before clearing site data, and keep the original BetaBench logs for raw device and calibration data.

## 3D voltage charts

Open **Import runs** and choose **Find local runs and charts**, then **Use chart** to copy a saved BetaBench chart from the same browser profile and origin. For a different device or origin, use **JSON** on the BetaBench chart row and drop that file into CrowdBench. Preview the sweep, complete the hardware setup shared by its runs and choose **Save chart**. Only group runs made with the same setup.

The **3D charts** tab uses the same split workspace and list controls as the Run Library, with local and community charts stored separately from individual runs. The newest two community charts compare by default, with the TEBS Lucid chart first, and Thrust plus Efficiency are selected by default when both are recorded. Click a local title to rename it. Enter or clicking away saves it, and Escape cancels. Check up to two charts in the table to overlay them. A single surface uses a heatmap. Multiple measurements share a peak scale per metric and keep their measurement color. Compared charts share those colors. The first chart keeps its semi-transparent 34%-opacity fill and solid 90%-opacity grid, while the second chart uses a 1%-opacity fill and a continuous full-opacity solid grid, with evenly sampled rows and columns across the shared voltage range. Wire traces draw after every surface and sit 0.5% above the local z-range to avoid depth-buffer flicker while measurements and cursor values remain unchanged. The comparison legend keeps the dotted second-chart key for identification. Motor telemetry surfaces follow each layer's selected channel rather than its physical motor number, so enabling RPM or ESC temperature displays every single-motor layer even when the recordings used different motor indices. Hover to see original values and deltas relative to the first chart; the comparison table and percentage colors match run comparison. Drag to rotate, scroll to zoom, Shift-drag to pan, or use **Reset view** to restore the default camera; the controls hint sits beside the chart title. Rotation uses Plotly's turntable mode so the vertical VBat axis stays upright instead of allowing free orbital roll. Plotly's built-in hover modebar is disabled so it does not add a duplicate toolbar over the chart. **Sweep only** clips every surface to the 15–25 s sweep and locks the X axis to that range; toggling it off restores the full profile, and changing measurements or selected charts preserves the current camera. **Smoothing** applies the same 0–10 radius to every surface across profile time, including throttle, defaulting to ±1; 0 stays raw, while ±1 through ±10 apply a centered Gaussian average before clipping and cursor display. The **VBat Extrapolation** slider has four stops: Off, 0.20 V, 0.10 V and 0.01 V. Off keeps the measured layers; enabled values resample every surface onto one shared starting-voltage grid so linear extrapolation bridges small differences between nearly identical start voltages and gives the cursor consistent voltage steps.

Choose **Publish** on a local chart to review its public JSON and prepare one GitHub submission covering all voltage layers. The same review, attribution and 25 MB file limit apply as for individual runs. The chart title, setup, setup notes, profiles and measurements are public. Original run notes, device IDs and calibration records are excluded. After approval the chart appears in **3D charts**.

## Library and comparison

The library separates browser copies from **Community** records published in this repository. Use **Source** to filter Local and Community runs, and **Status** to distinguish Published and Unpublished entries. The remaining filter groups cover motor, propeller, ESC, FC, test conditions and notes. Equivalent propeller dimensions share a filter value. **Fields** controls which table columns are shown, column headings sort the table, and the newest submissions appear first. Search matches run names, hardware and setup text. The **Fields** and funnel-marked **Filters** controls and their search field use a compact 18 px toolbar row to leave more vertical room for the table.

![CrowdBench library filters grouped by Library, Motor, Propeller, ESC, FC and Test](docs/images/filters.png)

_Grouped library filters. Drag the separator above the table to give more or less space to the comparison and run list._

Select up to three runs to overlay them by elapsed time; the selected count sits beside the **Test runs** title. The default run view enables Throttle, Current, Power, Thrust and Efficiency. The first selection is solid and the hover baseline; the second is dashed and the third dotted. Hover the graph for run details and changes relative to the baseline. Click the plot to pin that readout; while pinned, a compact readout magnetizes to the nearest plotted sample under the free pointer. Click again to release it. Scroll over the graph to zoom horizontally around the pointer; **Reset view** restores the full time range and exits **Sweep only**. **Sweep only** trims the plotted traces to the 15–25 s sweep for higher horizontal resolution. **Smoothing** is a 0–10 slider that changes only the plotted traces and readouts, including throttle. At 0 sensor readings join with straight lines and throttle stays stepped; ±1 shapes monotone curves through the raw samples; ±2 through ±10 apply a centered Gaussian average on each trace's own clock without shifting timestamps, and ±1 is the default. Sensor smoothing breaks at throttle edges and missing data. The axes, recordings and exports remain raw.

Both the 2D and 3D comparison headers include **Full screen** and a right-aligned **Share** button, and the chart selection count sits beside the **3D charts** list title in the same way. Share copies a compact `#r=` or `#c=` link to the current setup: the active view, selected run or chart IDs, enabled measurements, **Sweep only**, **Smoothing** radius, zoom in 2D, **VBat Extrapolation**, channel and camera state, and the pinned 2D or locked 3D cursor point when present. Defaults are omitted, public IDs drop their `public-` prefix, and measurements use a bitmask to keep links short. Community IDs open anywhere; local IDs resolve in the browser profile that holds those recordings. Full screen expands the active chart panel to fill the viewport so the graph gets the available space; choose **Exit full screen** or press Escape to restore the split workspace.

**Sweep only** is available in standalone run previews as well. In 2D run charts, samples outside 15–25 s are removed before the Recharts lines, axes, tooltip, and cursor are built. In 3D charts, out-of-range time columns are removed before surface meshes and wire-grid overlays are sent to Plotly. At the current 50 Hz sample rate this reduces a typical surface from about 1,400 time columns to 501, roughly 64% fewer rendered points per measurement and chart while leaving the extrapolated voltage resolution unchanged. Clipping happens after full-log smoothing and surface preparation, so it reduces rendering and interaction cost rather than initial import processing.

Throttle, voltage, current, power, thrust, efficiency, RPM and ESC temperature curves can be enabled independently. Long traces are sampled for display while battery, motor telemetry and load-cell streams remain at their own acquisition times. Motor telemetry is compared by selected channel rather than physical motor number, so every single-motor recording displays RPM and ESC temperature on the same logical channel regardless of whether it was recorded on motor 1, 2, 3 or 4. Multi-motor recordings retain additional numbered channels. Efficiency is calculated as thrust in grams divided by positive electrical power in watts, sampling the latest power reading available at or before the load-cell timestamp and fading smoothly to zero below 2 W to suppress low-power division spikes without a hard cutoff. The **Smoothing** radius shapes or averages efficiency for display like the other sensor traces.

Legacy recordings published before per-source clocks align their load-cell timestamps per run to the current rise on throttle steps. The detected offset is capped so thrust does not start before the ramp command, with a 50 ms fallback when a recording has no usable rise. Table summaries average +/-100 ms around the midpoint of the last full-throttle hold using each stream's acquisition time, then calculate efficiency from the averaged thrust and power. Profiles without a usable hold fall back to the peak-thrust sample and sample electrical power at the peak's aligned time.

**Community** rows link to their published JSON in the repository. Hover or focus **Published** on a local copy to remove only the local copy after confirmation; the community record remains available. **Local edits** marks setup changes that differ from the published copy. Local rows can still be edited, downloaded or deleted from the name column.

The bundled example traces are synthetic. They disappear when you save your first imported run.

## Submitting a run

1. Choose **Submit** on the yellow **Unpublished** button in your local row. CrowdBench opens a review dialog with the public JSON and warns that issues and uploaded files become public before review. Confirm the run name, notes and setup contain no private information.
2. Choose **Submit via GitHub**. Sign in if prompted. Short recordings are embedded in a review link inside the issue as losslessly compressed JSON. The complete recording travels in that URL and may remain in browser history. For longer recordings, CrowdBench downloads a `CrowdBench JSON` file to drag into the issue and wait for the upload to finish. Then choose **Create issue**.
3. Follow the issue for automated checks and maintainer review. The GitHub account that creates the issue is credited under **Submitted by** when the run is published. Approved runs appear as Community rows; your local copy stays editable.

Only completed hardware runs can be submitted. CrowdBench rejects synthetic, simulator, aborted and interrupted recordings, and it blocks recordings that exceed GitHub's 25 MB attachment limit. The complete public record is shown before submission.

GitHub checks an issue when it opens, reopens or changes. **Missing attachment** means the issue description has no recording. **Multiple recordings** means more than one file or review link is present. **File mismatch** means the JSON does not match the prepared run. **Attachment unavailable** means GitHub could not retrieve the file. **Already published** means the run ID is already in the library. A valid new recording becomes **Ready for review**. Edit the issue description to replace a bad or missing file; an attachment placed in a comment is not checked. Keep the hidden checksum in the issue body intact.

## Maintainer review

1. Look for **Ready for review** and open the [submission check summary](https://github.com/FractalEngineer/CrowdBench/actions/workflows/check-run.yml). The bot summary includes sample count, duration, cell count, KV and measurement ranges. The workflow can also be run manually for an existing issue number.
2. Open the embedded review link or import the attached JSON into CrowdBench. Check the hardware labels, setup, measurement trace, private information and duplicates. Run review includes the full JSON and an approval command.
3. Comment `/approve` on the original issue to publish. Only maintainers with write access can approve. The workflow rechecks the recording, verifies the attachment or embedded checksum, credits the issue author, runs the tests and production build, adds a new record under `runs/`, deploys Pages and closes the issue as completed.

Existing records cannot be overwritten. Check the [publication runs](https://github.com/FractalEngineer/CrowdBench/actions/workflows/review.yml) for workflow errors.

## Development

Use Node 22 or newer:

```sh
npm ci
npm run dev -- --port 5192
npm test
npm run build
npm run test:e2e
```

The dev URL is `http://127.0.0.1:5192/CrowdBench/`. Run `npm run test:e2e` in a separate terminal while the dev server is running and Google Chrome is installed. The browser suite uses an isolated context and generated recordings, and accepts another deployment URL as its first argument. The production build is written to `dist/`.

GitHub Actions runs `npm test` and `npm run build` on pull requests and deploys `main` to GitHub Pages. Submission checks run from `scripts/check-run.mjs`; publication of accepted records is handled by `scripts/submission.mjs`.

## Validation

Unit tests cover log import, summary calculations, chart transforms, sweep-only sample and surface clipping, library matching, community record validation and submission handling. The Chrome browser suite exercises library controls, setup editing, filters, comparison smoothing, hover pinning, run and 3D sweep clipping, 3D view preservation, the hidden Plotly modebar, submission, published-copy behavior and the narrow mobile layout. No flight controller is required to run either suite.

## Attribution and licensing

The web application is MIT licensed; see [LICENSE](LICENSE). CrowdBench is adapted from [BetaBench](https://github.com/FractalEngineer/Betabench) under the same license, including its interface styles, branding and measurement chart.
