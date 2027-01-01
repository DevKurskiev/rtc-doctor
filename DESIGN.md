---
name: RTC Doctor
description: A browser test sheet for WebRTC connectivity and media quality.
colors:
  paper: '#f6f8f9'
  panel: '#fff'
  ink: '#172a2c'
  soft: '#516567'
  edge: '#dce4e5'
  accent: '#087662'
  tint: '#e5f6ef'
  fail: '#ad343b'
  warn: '#946009'
  wave: '#109d84'
  primary-hover: '#055b4b'
typography:
  headline:
    fontSize: '38px'
    fontWeight: 680
    lineHeight: 1.18
    letterSpacing: '-1.35px'
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '15px'
    lineHeight: 1.5
  state:
    fontSize: '13px'
    fontWeight: 550
rounded:
  metric: '4px'
  field: '7px'
  button: '9px'
  sheet: '15px'
  dialog: '16px'
spacing:
  action-gap: '10px'
  column-gap: '14px'
  inset: '24px'
components:
  button-primary:
    backgroundColor: '{colors.accent}'
    textColor: '#fff'
    rounded: '{rounded.button}'
    padding: '0 16px'
  button-primary-hover:
    backgroundColor: '{colors.primary-hover}'
  button-secondary:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '{rounded.button}'
    padding: '0 16px'
  button-icon:
    width: '38px'
    rounded: '{rounded.button}'
  field:
    backgroundColor: '{colors.paper}'
    rounded: '{rounded.field}'
    padding: '9px'
  check:
    backgroundColor: '{colors.panel}'
    padding: '18px 24px'
  metric:
    backgroundColor: '{colors.paper}'
    rounded: '{rounded.metric}'
    padding: '4px 8px'
---

# Design System: RTC Doctor

## Overview

**Creative North Star: "The developer’s test sheet"**

Put the controls and a short summary above a single list of checks. Developers can scan the status column, open a row and read the next step beside the evidence.

The teal waveform identifies the tool. Its motion signals a running test. The summary and rows carry the measurements.

**Key Characteristics**

- Stable positions for actions and status labels
- One expandable row per check
- A quiet background with thin separators

## Colors

Use ink for names and soft text for explanations. Teal marks actions, icons and passing checks. Running checks also have a tinted background. Use amber for warnings and red for failures and form errors. Pending and skipped checks have hollow dots.

Dark mode changes the page, panel, text and status colors through the same CSS variables. Filled buttons retain white text on deep teal in both themes.

## Typography

Use system sans with tabular figures to keep changing numbers aligned. Set section titles at 19px and descriptions at 14px. Reserve monospace for raw metrics and report previews.

## Layout

Center navigation and content at 92% width, capped at 980px. Follow the actions with the target, routing mode and duration. Keep Export report in the results heading.

At 850px and below, move the description under the check name. At 620px and below, hide the wave, reduce the headline to 28px and keep the status beside the name. At 360px and below, allow actions and the results heading to wrap.

## Elevation & Depth

Separate panels with a 1px border. Use a translucent backdrop behind native dialogs. All surfaces are shadowless.

## Shapes

Round the outer sheet and keep adjoining rows square. Use round line caps for icons and small circles for status markers.

## Components

- **Actions** keep Run diagnostics, Stop test and Run again in the same position. Disable Settings while running and Export report until a run completes.
- **Checks** use native disclosures with a rotating chevron. Open the first failure automatically, or the first warning if no check failed. Align metrics and advice with the check name.
- **Dialogs** use visible field labels and inline validation. Cap settings and privacy at 460px and the report at 630px. Wrap long lines in the report preview.

## Do's and Don'ts

### Do

- **Do** pair each status dot with a written label.
- **Do** keep the 3px focus outline visible inside clipped rows.

### Don't

- **Don't** animate the waveform when reduced motion is requested.
- **Don't** give skipped checks the green Passed treatment.
