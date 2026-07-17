#!/usr/bin/env python3
"""Smart Home services server: dashboard + JSON API + self-contained Claude usage fetch."""
import os, subprocess, time, json, threading, urllib.request
from flask import Flask, jsonify, request, send_from_directory

BASE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(BASE, "static")
DATA = os.path.join(BASE, "data")
TOKEN_FILE = os.path.join(BASE, ".cc_token")   # Claude OAuth token (from `claude setup-token`)
os.makedirs(DATA, exist_ok=True)
app = Flask(__name__, static_folder=None)

# ---------- Mac-independent live usage: the Pi fetches /api/oauth/usage itself ----------
def _read_token():
    for src in (os.environ.get("CLAUDE_CODE_OAUTH_TOKEN"),
                (open(TOKEN_FILE).read().strip() if os.path.exists(TOKEN_FILE) else None)):
        if src: return src
    return None

def _oauth(path, tok):
    req = urllib.request.Request("https://api.anthropic.com" + path, headers={
        "Authorization": "Bearer " + tok, "anthropic-beta": "oauth-2025-04-20",
        "anthropic-version": "2023-06-01"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.load(r)

def fetch_usage_once():
    tok = _read_token()
    if not tok:
        return "no token"
    try:
        u = _oauth("/api/oauth/usage", tok)
    except Exception as e:
        return "usage fetch failed: %s" % e     # keep last good usage.json
    plan = "Max"
    try:
        tier = (_oauth("/api/oauth/profile", tok).get("organization") or {}).get("rate_limit_tier", "")
        plan = {"default_claude_max_5x": "Max 5x", "default_claude_max_20x": "Max 20x",
                "default_claude_pro": "Pro"}.get(tier, (tier.replace("default_claude_", "").replace("_", " ").title() or "Max"))
    except Exception:
        pass
    def win(k):
        x = u.get(k) or {}
        return {"util": x.get("utilization"), "resets_at": x.get("resets_at")} if x else None
    eu = u.get("extra_usage") or {}
    lim = eu.get("monthly_limit") or 0; used = eu.get("used_credits") or 0
    out = {"source": "pi", "fetched_at": time.time(),
           "live": {"plan": plan, "five_hour": win("five_hour"), "seven_day": win("seven_day"),
                    "seven_day_opus": win("seven_day_opus"),
                    "monthly": {"limit": lim, "used": used, "currency": eu.get("currency", "USD"),
                                "util": (round(100 * used / lim, 1) if lim else None), "enabled": eu.get("is_enabled")}}}
    tmp = os.path.join(DATA, "usage.json.tmp")
    with open(tmp, "w") as f: json.dump(out, f)
    os.replace(tmp, os.path.join(DATA, "usage.json"))
    return "ok"

def _fetch_loop():
    while True:
        try: fetch_usage_once()
        except Exception: pass
        time.sleep(120)

threading.Thread(target=_fetch_loop, daemon=True).start()

def sh(cmd):
    try:
        return subprocess.check_output(cmd, shell=True, timeout=5).decode().strip()
    except Exception:
        return ""

def throttle():
    raw = sh("vcgencmd get_throttled")            # throttled=0x50005
    val = 0
    if "=" in raw:
        try: val = int(raw.split("=")[1], 16)
        except Exception: val = 0
    return {
        "undervoltage_now": bool(val & 0x1),
        "throttled_now": bool(val & 0x4),
        "undervoltage_since_boot": bool(val & 0x10000),
        "raw": raw.split("=")[-1] if "=" in raw else raw,
    }

# in-memory assistant state (extend when wiring Alexa)
ASSISTANT = {"last_command": None, "last_command_at": None, "devices": []}

@app.route("/api/health")
def health():
    return jsonify(ok=True, ts=time.time())

@app.route("/api/usage")
def usage():
    p = os.path.join(DATA, "usage.json")
    try:
        with open(p) as fh:
            return app.response_class(fh.read(), mimetype="application/json")
    except Exception:
        return jsonify(error="no usage data yet")

@app.route("/api/state")
def state():
    temp = sh("vcgencmd measure_temp").replace("temp=", "").replace("'C", "")
    try: load1 = open("/proc/loadavg").read().split()[0]
    except Exception: load1 = ""
    return jsonify(
        system={
            "hostname": sh("hostname"),
            "cpu_temp_c": temp,
            "uptime": sh("uptime -p"),
            "mem_used": sh("free -m | awk '/Mem:/{print $3\"/\"$2\" MB\"}'"),
            "load1": load1,
            "throttle": throttle(),
        },
        assistant={
            "status": "online",
            "last_command": ASSISTANT["last_command"],
            "last_command_at": ASSISTANT["last_command_at"],
            "device_count": len(ASSISTANT["devices"]),
        },
    )

# ---- Alexa integration hook (to be completed per your setup) ----
@app.route("/api/alexa/command", methods=["POST"])
def alexa_command():
    data = request.get_json(silent=True) or {}
    ASSISTANT["last_command"] = data.get("command", "unknown")
    ASSISTANT["last_command_at"] = time.time()
    return jsonify(ok=True, received=ASSISTANT["last_command"])

# ---- static React app ----
@app.route("/")
def index():
    # inline the latest usage snapshot so the dashboard renders instantly on
    # load (the kiosk browser runs incognito, so localStorage can't help it)
    html = open(os.path.join(STATIC, "index.html")).read()
    try:
        snap = open(os.path.join(DATA, "usage.json")).read()
        html = html.replace("</head>",
                            "<script>window.__CC_BOOT = %s;</script></head>" % snap, 1)
    except Exception:
        pass
    return app.response_class(html, mimetype="text/html")

@app.route("/<path:p>")
def assets(p):
    return send_from_directory(STATIC, p)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080, threaded=True)
