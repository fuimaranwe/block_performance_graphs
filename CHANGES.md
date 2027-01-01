# Change log

## 0.4.0 - 2027-01-01

- Fixed Chart.js `'area'` chart type mapping so area charts render reliably on Moodle 5.2's bundled Chart.js 4.5.1.
- Upgraded Chart.js visuals with vertical gradients, rounded bar caps, smooth monotone splines, hollow markers, dashed hover crosshairs, themed tooltips, and a PNG export button.
- Added dashed passing-threshold reference lines with margin badges, bar/pie data labels, and separated rounded-cap concentric radial progress rings.
- Distinguished percentage and count metrics (`value_suffix`) so count charts auto-scale cleanly instead of using a 0–100 axis.
- Added live Moodle Boost preview screenshots to the documentation.

## 0.3.3 - 2026-08-18

- Fixed course and student dropdown change handlers after the chart loading wrapper was introduced.

## 0.3.2 - 2026-08-18

- Expanded compatibility from Moodle 5.2.2 to the complete Moodle 5.2.x branch.

## 0.3.1 - 2026-08-17

- Targeted Moodle 5.2.2 and its bundled Chart.js 4.5.1 API.
- Corrected multi-value radial rings and the class-average line overlay.
- Added theme-aware area gradients and a contained loading overlay.
- Added a localised accessible AJAX error state while preserving the last valid chart.

## 0.3.0 - 2026-08-17

- Replaced the native SVG renderer with Moodle core's MIT-licensed Chart.js integration.
- Added a responsive modern dashboard presentation with tooltips, rounded bars, progress rings and reduced-motion support.
- Preserved the accessible HTML data table and all existing security and AJAX behaviour.

## 0.2.0 - 2026-08-17

- Replaced ApexCharts with a GPL-compatible, dependency-free SVG renderer.
- Enforced block, course, enrolment, grade visibility, group and student access rules.
- Escaped template output and removed JavaScript/HTML injection sinks.
- Corrected line, area, radial and completion-percentage calculations.
- Limited class analytics to authorised active students and visible activities.
- Added required block capabilities, privacy metadata, localisation and regression tests.
