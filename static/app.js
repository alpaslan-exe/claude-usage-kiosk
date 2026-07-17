const html = htm.bind(React.createElement);
const { useState, useEffect } = React;
const CLAY = "#D97757", BLUE = "#7c93ff";
const fmtTok = n => { n = n || 0; return n >= 1e9 ? (n/1e9).toFixed(2)+"B" : n >= 1e6 ? (n/1e6).toFixed(0)+"M" : n >= 1e3 ? (n/1e3).toFixed(0)+"k" : ""+n; };
const shortModel = m => m.replace("claude-", "").replace(/^.*\//, "").slice(0, 22);
const fmtUSD = n => "$" + (n||0).toLocaleString(undefined,{maximumFractionDigits:0});
const utilColor = (u, base) => u == null ? "#334" : u >= 90 ? "#f87171" : u >= 70 ? "#f0a683" : base;
const fmtLeft = iso => { if (!iso) return "—"; let s=(new Date(iso).getTime()-Date.now())/1000; if(s<0)s=0;
  const d=s/86400|0,h=(s%86400)/3600|0,m=(s%3600)/60|0; return d?`${d}d ${h}h`:h?`${h}h ${m}m`:`${m}m`; };
const fmtDurS = s => { s=Math.max(0,s|0); const h=s/3600|0,m=(s%3600)/60|0,d=h/24|0; return d?`${d}d ${h%24}h`:h?`${h}h ${m}m`:`${m}m`; };

// Actual Claude Code logo mark (user-supplied claudecode-color.svg), animated by state.
const CC_PATH = "M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z";
function Mascot({ tempo, state }) {
  const fill = state === "panic" ? "#f26460" : state === "warn" ? "#e0894c" : CLAY;
  return html`<div class="stage">
    <div class="shadow" style=${{ "--tempo": tempo }}></div>
    <svg class=${"crab "+state} style=${{ "--tempo": tempo }} width="112" height="112" viewBox="0 0 24 24">
      <path clip-rule="evenodd" fill-rule="evenodd" fill=${fill} d=${CC_PATH}/>
    </svg>
  </div>`;
}

function Ring({ pct, color, children }) {
  const R = 46, C = 2*Math.PI*R, p = pct==null?null:Math.max(0,Math.min(1,pct));
  return html`<div class="ring"><svg viewBox="0 0 110 110" width="100%" height="100%">
    <circle cx="55" cy="55" r=${R} fill="none" stroke="#0c1322" stroke-width="11"/>
    ${p!=null && html`<circle cx="55" cy="55" r=${R} fill="none" stroke=${color} stroke-width="11" stroke-linecap="round"
      stroke-dasharray=${`${C*p} ${C}`} transform="rotate(-90 55 55)"/>`}
  </svg><div class="center">${children}</div></div>`;
}

function Gauge({ title, util, base, resets, sub }) {
  const live = util != null, col = utilColor(util, base);
  return html`<div class="gcard"><h2>${title}</h2>
    <${Ring} pct=${live?util/100:null} color=${col}>
      ${live ? html`<div class="big" style=${{color:util>=90?"#f87171":"#e6edf3"}}>${Math.round(util)}<span style=${{fontSize:".45em"}}>%</span></div><div class="unit">of limit</div>`
             : html`<div class="pct warn" style=${{fontSize:"1rem"}}>no live data</div>`}
    <//>
    <div class="gfoot">resets in <b>${fmtLeft(resets)}</b>${sub?html`<br/><span class="muted">${sub}</span>`:""}</div>
  </div>`;
}

// Are you burning faster than the clock is ticking toward the reset?
function PaceRow({ label, util, resets, windowSec, color }) {
  if (util == null || !resets) return html`<div class="pace"><div class="lbl">${label}</div><div class="track"></div><div class="verdict muted">—</div></div>`;
  const resetIn = Math.max(0, (new Date(resets).getTime() - Date.now()) / 1000);
  const elapsed = Math.max(0, Math.min(1, (windowSec - resetIn) / windowSec));
  const ePct = elapsed * 100, ahead = util - ePct;
  let vcol, vtxt;
  if (ahead <= 1) { vcol = "#34d399"; vtxt = `on track · ${Math.max(0, Math.round(-ahead))}% headroom`; }
  else if (ahead <= 8) { vcol = "#f0a683"; vtxt = "watch pace"; }
  else { vcol = "#f87171"; vtxt = "slow down"; }
  let extra = "";
  if (elapsed > 0.05 && util < 100) {
    const proj = util / elapsed;
    if (proj > 100) { const t100 = (100 - util) * (elapsed * windowSec) / util; if (t100 < resetIn) extra = ` · limit in ~${fmtDurS(t100)}`; }
    else extra = ` · ~${Math.round(proj)}% by reset`;
  }
  return html`<div class="pace">
    <div class="lbl">${label}</div>
    <div class="track">
      <div class="fill" style=${{ width: Math.min(100, util)+"%", background: vcol }}></div>
      <div class="mark" style=${{ left: Math.min(100, ePct)+"%" }}></div>
    </div>
    <div class="verdict" style=${{ color: vcol }}>${vtxt}${extra}</div>
  </div>`;
}

const WARN_AT = 80, PANIC_AT = 95;

function App() {
  // hydrate from the last snapshot so a page (re)load never blanks the
  // dashboard; fresh data replaces it quietly in the background
  const [u, setU] = useState(() => {
    if (window.__CC_BOOT && window.__CC_BOOT.live) return window.__CC_BOOT;
    try { return JSON.parse(localStorage.getItem("cc_usage_snapshot")) || null; }
    catch { return null; }
  });
  const [, tick] = useState(0);
  useEffect(() => { let on=true;
    const load=()=>fetch("/api/usage").then(r=>r.json()).then(d=>{
      if (on && !d.error) { setU(d); try { localStorage.setItem("cc_usage_snapshot", JSON.stringify(d)); } catch {} }
    }).catch(()=>{});
    load(); const t=setInterval(load,5000); const c=setInterval(()=>tick(x=>x+1),1000);
    return ()=>{on=false;clearInterval(t);clearInterval(c);};
  }, []);
  const demo = new URLSearchParams(location.search).get("demo");
  const live = u && u.live;
  const fh = live && live.five_hour, sd = live && live.seven_day, mo = live && live.monthly;
  const blk = (u && u.block) || { msgs: 0 };
  const utils = [fh,sd,mo].map(w=>w&&w.util).filter(v=>v!=null);
  const maxU = utils.length ? Math.max(...utils) : 0;
  let state = maxU>=PANIC_AT ? "panic" : maxU>=WARN_AT ? "warn" : "ok";
  if (demo==="warn") state="warn"; if (demo==="worried"||demo==="panic") state="panic";
  const busy = fh && fh.util!=null ? Math.min(1,fh.util/100) : Math.min(1,blk.msgs/60);
  const tempo = state==="panic" ? "0.5s" : state==="warn" ? "1.3s" : (1.5-busy*0.9).toFixed(2)+"s";
  const ageS = u && u.fetched_at ? (Date.now()/1000 - u.fetched_at) : null;
  const stale = ageS != null && ageS > 600;
  const mood = !u ? "loading…" : state==="panic" ? "easy there — near your limit!"
    : state==="warn" ? `heads up — ${Math.round(maxU)}% of a limit used`
    : busy>.8?"on fire":busy>.4?"cooking":busy>.05?"vibing":"chilling";
  const badgeCls = state==="panic" ? " alarm" : state==="warn" ? " warn" : "";
  const moPct = mo && mo.limit ? Math.min(100, mo.util||0) : 0;

  return html`<div class="wrap">
    <div class="top">
      <${Mascot} tempo=${tempo} state=${state}/>
      <div>
        <h1>Claude Code Usage</h1>
        <div class="sub">${live ? (stale ? mood + " · data is stale" : mood) : "connecting…"}</div>
      </div>
      <div class="plan">
        <div class=${"badge"+badgeCls}>${live?live.plan:"…"}</div>
        <div class="tiny">${mo&&mo.enabled?`extra usage ${fmtUSD(mo.used)} / ${fmtUSD(mo.limit)} · ${moPct}%`:(u?`${u.all_time.msgs.toLocaleString()} msgs all-time`:"")}</div>
        ${mo&&mo.enabled?html`<div style=${{width:"170px",height:"6px",background:"#0c1322",borderRadius:"4px",marginTop:"6px",marginLeft:"auto",overflow:"hidden"}}>
          <div style=${{width:moPct+"%",height:"100%",background:utilColor(moPct,"#c9a24b"),borderRadius:"4px"}}></div></div>`:""}
      </div>
    </div>

    <div class="gauges">
      <${Gauge} title="5-hour window" util=${fh&&fh.util} base=${CLAY} resets=${fh&&fh.resets_at} sub=${fh?"used of your 5-hour cap":""}/>
      <${Gauge} title="Weekly (7-day)" util=${sd&&sd.util} base=${BLUE} resets=${sd&&sd.resets_at} sub=${sd?"used of your weekly cap":""}/>
    </div>

    <div class="strip">
      <div class="scard">
        <h3>Pace vs. the clock — is the bar past the marker?</h3>
        <${PaceRow} label="5-hour" util=${fh&&fh.util} resets=${fh&&fh.resets_at} windowSec=${18000} color=${CLAY}/>
        <${PaceRow} label="Weekly" util=${sd&&sd.util} resets=${sd&&sd.resets_at} windowSec=${604800} color=${BLUE}/>
      </div>
    </div>
  </div>`;
}
ReactDOM.render(html`<${App}/>`, document.getElementById("root"));
