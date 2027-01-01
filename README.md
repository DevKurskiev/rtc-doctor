# RTC Doctor

**[Open the live demo](https://devkurskiev.github.io/rtc-doctor/)** · [Tests and deployments](https://github.com/DevKurskiev/rtc-doctor/actions/workflows/checks.yml)

Diagnose a WebRTC call from a static web page or the command line. Check DNS, HTTPS, STUN, TURN and ICE, then send a generated tone and moving video frames through two real browser peers. Expand any failed check for a suggested next step.

Both peers run on the same device. The default run isolates the local browser pipeline. Relay-only mode also measures the path to your TURN service. Neither mode measures a remote caller's last mile, microphone, camera, signaling server or SFU.

## Quick start

Use Node.js 22.18+ and npm.

```sh
git clone https://github.com/DevKurskiev/rtc-doctor.git
cd rtc-doctor
npm ci
npm start
```

Open [localhost](http://127.0.0.1:4173) in a recent Chromium browser and select **Run diagnostics**. Keep the tab visible during the media test. Open **Settings** to choose a hostname, STUN or TURN service and a 3–30 second media sample. **Export report** lets you copy plain text or download JSON.

### Static hosting

Run `npm run build` and upload **only the contents of `dist/web/`** to an HTTPS host. All assets use relative paths. No backend, account, API key or browser installation on the server is required. If the host enforces a Content Security Policy, allow connections to the configured HTTPS host and Google Public DNS.

## Compare two reports

1. Open the [demo](https://devkurskiev.github.io/rtc-doctor/) and select **Run diagnostics**. This is your baseline (A).
2. Change one thing, such as switching from Wi-Fi to a mobile hotspot. In the same tab, select **Run again** (B).
3. Select **Compare reports**. The two most recent completed runs appear side by side. To compare older runs, select a JSON file for each column. Use **Export report → Download JSON** to save a run.

The table shows B minus A. For example, going from 3% loss to 1% gives **−2 percentage points**. A check moving from failed to passed counts as improved. Checks added or skipped are counted separately. Missing measurements appear as a dash. Compare like settings whenever possible, especially the DNS method, relay mode and test duration.

The CLI can also compare two saved files offline without launching Chromium.

```sh
node dist/cli.js compare before.json after.json
node dist/cli.js compare before.json after.json --json > changes.json
```

Both interfaces accept RTC Doctor v1 JSON reports up to 256 KiB each. The comparison command exits with 0 for a valid comparison, including regressions, and 2 for invalid input.

## CLI

The CLI uses Node for DNS and HTTPS, then runs the same WebRTC code as the page in headless Chromium. It does not need the web server.

```sh
npm run build
npx playwright install chromium --only-shell
node dist/cli.js
node dist/cli.js --target example.com --seconds 10 --json > report.json
node dist/cli.js --help
```

For a system Chromium binary, set `RTC_CHROMIUM_PATH` to its absolute path. On Linux, Playwright may also need system libraries. Use `npx playwright install --with-deps chromium --only-shell` in a suitable build environment.

| Option          | Default                        | Meaning                                                       |
| --------------- | ------------------------------ | ------------------------------------------------------------- |
| `--target HOST` | `example.com`                  | Hostname for DNS and HTTPS only                               |
| `--stun URI`    | `stun:stun.l.google.com:19302` | Independent STUN discovery                                    |
| `--turn URI`    | unset                          | Request a relay allocation using temporary credentials        |
| `--relay`       | off                            | Require TURN for both peers and all test traffic between them |
| `--seconds N`   | 5                              | Media sample length, integer from 3 to 30                     |
| `--json`        | off                            | Write a versioned report to stdout                            |

Use ASCII hostnames or IPv4 addresses without a URL path. Literal IPv6 server addresses are currently unsupported. Exit code **0** means no failed checks, including runs with warnings or skips. **1** means at least one check failed. **2** indicates invalid arguments or a browser startup or execution error.

### Verify a TURN deployment

Supply short-lived credentials through `RTC_TURN_USER` and `RTC_TURN_PASSWORD` in the process environment. Replace the placeholder host with your own TURN service.

```sh
node dist/cli.js --turn 'turn:turn.example.org:3478?transport=udp' --relay
node dist/cli.js --turn 'turns:turn.example.org:5349?transport=tcp' --relay --json
```

Without `--relay`, the TURN check only tests allocation. With it, both peers use relay-only ICE, exchange a data-channel echo and send synthetic media. The server must allow two allocations to communicate with each other. A server policy that blocks this path can fail this test even when other calls work. Without credentials, leave TURN unconfigured. Its status will be **skipped**.

## Read the results

| Check | Evidence                                                                                                                                                    | What to investigate                                                                                                                                               |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DNS   | The CLI uses the OS resolver. The page queries Google DNS over HTTPS for A, then AAAA if needed.                                                            | Compare public and local answers for VPN or split-DNS issues.                                                                                                     |
| HTTPS | A HEAD request reaches the host on port 443. The CLI reports the first status and warns on 5xx. The browser follows redirects and usually hides the status. | Check TLS trust, proxy and policy restrictions. Even a 404 demonstrates reachability.                                                                             |
| STUN  | A server-reflexive candidate appears.                                                                                                                       | Check UDP access and the STUN URI. Browsers can hide or deduplicate candidates.                                                                                   |
| TURN  | A relay candidate appears.                                                                                                                                  | Check allocation limits, temporary credentials and transport.                                                                                                     |
| ICE   | A ping returns over the negotiated data channel. Where available, the report includes candidate type, protocol and RTT.                                     | Local mode retries advertised UDP ports on loopback after 1.5 s and warns if a retry was needed. Check firewall or VPN routing. Relay mode never uses this retry. |
| Audio | Inbound RTP and a non-silent decoded signal from a generated tone.                                                                                          | Check jitter, loss, suspended audio and decoder access.                                                                                                           |
| Video | Decoded frames from a 640 × 360 canvas targeting 25 fps.                                                                                                    | Check CPU load, tab throttling and the network path.                                                                                                              |

Loss is the nonnegative lost packet count divided by received plus lost packets. Jitter is the receiver's latest RTP estimate in milliseconds. Bitrate and decoded frame rate are approximate session averages over the sample. Warnings begin at **2% loss**, **30 ms jitter** or **below 12 decoded fps**. These are troubleshooting heuristics. Missing packets or missing decoded video fail the check. Missing timing data or a silent audio signal triggers a warning.

JSON includes a schema version, completion time, source, mode, sample duration, ordered results and summary counts. Each result includes an ID, status and explanation, plus metrics and advice where available. To compare runs, record your endpoint labels separately.

## Privacy

- Tests start on demand. No camera, microphone, recording upload, analytics or persistent report storage.
- The last two completed runs stay in memory until the tab reloads or closes. Comparison files are processed locally and cleared when you close the dialog.
- The web page sends your selected hostname to Google Public DNS and contacts the HTTPS target. Use the CLI for private DNS names. The default STUN service is operated by Google.
- Network services see the source address. A configured TURN server receives an allocation request and can relay encrypted test traffic. Use a trusted host and short-lived credentials.
- Generated reports omit server names, credentials, raw ICE candidates, IP addresses and session descriptions. Keep debug traces and shell history private.

## Development

GitHub Actions runs type checking, linting, unit tests, CLI tests and the Chromium browser test on pushes and pull requests. After a successful run on `main`, the workflow deploys the tested `dist/web/` directory to GitHub Pages. Pull requests cannot deploy.

```sh
npm run typecheck
npm run lint
npm test
npm run test:browser
```

The browser test requires Playwright Chromium. It intercepts HTTP requests, uses a deliberately unavailable local STUN endpoint, and exercises real ICE, audio, video, cancellation, settings and JSON download. Unit tests cover configuration, resolver responses, report redaction and media thresholds.

The static UI lives in `src/web`, the CLI in `src/cli`, and the shared probes and report logic in `src/features` and `src/shared`. Run `npm run format` before submitting a change. Include tests and avoid attaching raw network logs or credentials to issues.

## License

[MIT](LICENSE)
