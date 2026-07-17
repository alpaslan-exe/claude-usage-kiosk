# claude-usage-kiosk

A tiny always-on dashboard for your Claude Code subscription usage, built to
run on a Raspberry Pi driving a spare monitor. One Flask file, one React
file (no build step — React UMD is vendored), and the Claude Code logo
bobbing at a tempo proportional to how hard you're burning your 5-hour
window.

I use a flat-rate Max plan, so dollar figures are meaningless to me — what
matters is *utilization of the rate windows*. The dashboard shows:

- **5-hour window** and **weekly** rings with percent used and reset timers
- **Pace bars**: your usage percent vs. how far the window's clock has run —
  if the bar is past the marker you're on track to hit the limit, and it
  projects when ("limit in ~2h")
- extra-usage credit meter, if enabled on the account
- a mascot that dances faster the busier you are, goes amber at 80 % of any
  limit and full alarm at 95 %

## How it gets data

The server polls Anthropic's OAuth usage endpoint (the same numbers
`/status` shows inside Claude Code) every two minutes and caches to
`data/usage.json`. Serving and fetching are decoupled, so a fetch hiccup
never blanks the screen; the last snapshot is also inlined into the page
HTML, so even a fresh kiosk boot renders instantly instead of flashing
"connecting".

It needs a Claude Code OAuth access token, read from `.cc_token` next to
`server.py` (or the `CLAUDE_CODE_OAUTH_TOKEN` env var). Access tokens
expire after hours, not months — the practical setup is a cron/launchd job
on the machine where you actually use Claude Code that pushes the current
token from its credential store to the Pi. On macOS the token lives in the
Keychain:

```bash
security find-generic-password -s "Claude Code-credentials" -w \
  | python3 -c "import json,sys; print(json.load(sys.stdin)['claudeAiOauth']['accessToken'])" \
  | ssh pi@<pi-host> "cat > ~/claude-usage-kiosk/.cc_token"
```

Run that hourly from launchd and forget about it. **Never commit
`.cc_token`** — it's in `.gitignore` for a reason.

## Run

```bash
python3 server.py          # http://0.0.0.0:8080
```

Kiosk mode: point Chromium at it fullscreen —

```bash
chromium-browser --kiosk --noerrdialogs --incognito http://localhost:8080
```

and keep it alive with a systemd unit or a relaunch loop. Works fine on a
Pi 3B with the stock browser.

Demo states without burning tokens: `?demo=warn`, `?demo=panic`.

## License

MIT
