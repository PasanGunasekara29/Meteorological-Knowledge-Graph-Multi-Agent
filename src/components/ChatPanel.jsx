import React, {useEffect, useRef, useState} from "react";
import {apiUrl, backendBase, isVpnMode, sendChatMessage} from "../services/api.js";

// Keep the browser history separate for each backend and VPN/public mode.
function storageKey() {
  let address = "unconfigured";
  try { address = backendBase(); } catch { /* Connection settings can be added later. */ }
  return "meteo-chat-threads-v1:" + (isVpnMode() ? "vpn:" : "public:") + address;
}

function newThread() {
  return {id: crypto.randomUUID(), title: "New chat", messages: [], updatedAt: Date.now()};
}

// Removing a thread never changes another thread's messages. If the
// selected thread is removed, reopen the most recently updated one.
function removeThread(current, threadId, replacement) {
  const remaining = current.threads.filter(thread => thread.id !== threadId);
  if (remaining.length === current.threads.length) return current;
  if (!remaining.length) return {active: replacement.id, threads: [replacement]};
  if (current.active !== threadId) return {...current, threads: remaining};

  const next = remaining.reduce((newest, thread) =>
    (thread.updatedAt || 0) > (newest.updatedAt || 0) ? thread : newest
  );
  return {active: next.id, threads: remaining};
}

function loadThreads(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    const threads = Array.isArray(saved?.threads) ? saved.threads.filter(thread =>
      typeof thread?.id === "string" && typeof thread.title === "string" &&
      Array.isArray(thread.messages)
    ) : [];
    if (threads.length) {
      const active = threads.some(thread => thread.id === saved.active)
        ? saved.active : threads[0].id;
      return {active, threads};
    }
  } catch {
    // A disabled storage API or damaged entry should not prevent chatting.
  }
  const thread = newThread();
  return {active: thread.id, threads: [thread]};
}

// Older replies can remain in browser history. Protect their visible text
// using the same neutral labels without modifying saved user questions.
function displayMessage(entry) {
  if (entry.role !== "assistant") return entry.text;
  return entry.text
    .replace(/\bweather[_ -]*buffer[_ -]*db\b(?:\.[\w.]+)?/gi, "incoming weather records")
    .replace(/\bweather[_ -]*db\b(?:\.[\w.]+)?/gi, "processed weather records")
    .replace(/\b(?:LangGraph|MCP|orchestrator|data agent|visualization agent)\b/gi, "weather assistant")
    .replace(/\b(?:PostgreSQL|psycopg|FastAPI|Uvicorn)\b/gi, "weather service");
}

// These short replies need no live data and still work if the weather
// service is unreachable. Place-specific and follow-up requests use the agent.
const WELCOME = "Hi, I’m Mete∞pera Lite! I can help you check the weather, explore forecasts, or look back at past conditions. What would you like to know?";

function quickChatReply(message) {
  const text = message.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.!? ]+$/, "");
  if (/^(?:hi|hello|hey|good morning|good afternoon|good evening)$/.test(text)) {
    return WELCOME;
  }
  if (/^(?:(?:i (?:ne+d|want|would like) to know|tell me(?: about)?|can you (?:tell me(?: about)?|check)|show me) )?(?:the )?(?:weather|weather forecast|forecast|weather information|weather info)$/.test(text)) {
    return "Of course. Are you looking for current conditions, a forecast, or past weather? If you have a place in mind, tell me its name.";
  }
  return null;
}

function bridgeArtifacts(data) {
  // Only expose files registered by the configured local bridge.
  if (!Array.isArray(data?.artifacts)) return [];
  return data.artifacts.flatMap(item => {
    if (!item || typeof item.name !== "string" || typeof item.url !== "string") return [];
    try {
      const url = new URL(item.url);
      const trustedOrigins = [new URL(backendBase()).origin, "http://127.0.0.1:9000"];
      if (!isVpnMode() || !trustedOrigins.includes(url.origin) ||
          !/^\/api\/artifacts\/[a-f0-9]{32}$/.test(url.pathname) ||
          url.username || url.password || url.search || url.hash) return [];
      return [{name: item.name, url: apiUrl(url.pathname), kind: item.kind}];
    } catch {
      return [];
    }
  });
}

// Persist layout preferences independently from the conversation records.
const MIN_SIDEBAR_WIDTH = 112;
const MAX_SIDEBAR_WIDTH = 320;
const SIDEBAR_CLOSE_THRESHOLD = 64;
const clampSidebarWidth = width =>
  Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, width));

function sidebarPreferences(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key + ":layout") || "{}");
    return {
      open: value.open !== false,
      width: Number.isFinite(value.width) ? clampSidebarWidth(value.width) : 176,
    };
  } catch {
    return {open: true, width: 176};
  }
}

// Reports stay attached to the assistant turn in the current chat.
const METRIC_FIELDS = [
  "model_calls", "tool_calls", "cached_tool_calls", "errors", "input_tokens",
  "output_tokens", "total_tokens", "token_reports", "estimated_calls",
  "estimated_input_tokens", "estimated_output_tokens", "cached_input_tokens",
  "reasoning_tokens", "model_ms", "tool_ms",
];

function metricAgent(label) {
  // Older notebooks recorded General answer's tools under a separate Web label.
  return label === "Web" ? "General answer" : label;
}

function summarizeUsage(reports) {
  const roles = new Map();
  const rowFor = name => {
    const role = metricAgent(name);
    if (!roles.has(role)) roles.set(role, Object.fromEntries(METRIC_FIELDS.map(field => [field, 0])));
    return roles.get(role);
  };
  for (const report of reports) {
    for (const [name, row] of Object.entries(report.agents || {})) {
      const total = rowFor(name);
      for (const field of METRIC_FIELDS) {
        const fallback = field === "total_tokens" ? (Number(row.input_tokens) || 0) + (Number(row.output_tokens) || 0) : 0;
        total[field] += Number(row[field] ?? fallback) || 0;
      }
    }
    if (!(report.version >= 2) && Array.isArray(report.calls)) {
      for (const call of report.calls) {
        if (call.status === "cached" && call.agent) rowFor(call.agent).cached_tool_calls += 1;
      }
    }
  }
  return [...roles];
}

const metricNumber = value => Number(value ?? 0).toLocaleString();
const metricToken = value => value == null ? "—" : metricNumber(value);

function metricTime(value, measured = true) {
  if (!measured || value == null || !Number.isFinite(Number(value))) return "—";
  const time = Number(value);
  return time < 1 ? "<1 ms" : time.toLocaleString(undefined, {maximumFractionDigits: 2}) + " ms";
}

const METRIC_ROUTE_LABELS = {
  data: "Data lookup", visualization: "Visualization", both: "Data lookup → visualization",
  clarify: "Clarifying question", greeting: "Greeting", clarify_weather: "Clarifying question",
  weather_coverage: "Location coverage", coverage: "Location coverage", current_time: "Clock lookup",
  latest_temperature: "Latest recorded temperature", records: "Weather records lookup",
  records_fast: "Weather records lookup", plot_fast: "Weather chart", general: "General question",
  workflow: "Routing attempted",
};

function ChatMetricsView({messages}) {
  const reports = messages.map(message => message.metrics).filter(Boolean);
  if (!reports.length) return <p>No usage has been recorded for this chat yet.</p>;
  const roles = summarizeUsage(reports);
  const total = field => roles.reduce((sum, [, row]) => sum + row[field], 0);
  const reported = total("token_reports");

  function callsTable(calls) {
    return <div className="chat-metrics-table"><table>
      <thead><tr><th>Agent</th><th>Call</th><th>Status</th><th>Start</th><th>Duration</th><th>Input</th><th>Output</th><th>Total</th><th>Cached input</th><th>Reasoning</th></tr></thead>
      <tbody>{calls.map((call, index) => <tr key={index}>
        <th scope="row">{metricAgent(call.agent)}</th>
        <td>{call.kind}{call.label ? " · " + call.label : ""}</td><td>{call.status}</td>
        <td>{metricTime(call.start_ms)}</td><td>{metricTime(call.duration_ms, call.status !== "cached")}</td>
        <td>{call.estimated ? "≈" + metricToken(call.estimated_input_tokens) : metricToken(call.input_tokens)}</td>
        <td>{call.estimated ? "≈" + metricToken(call.estimated_output_tokens) : metricToken(call.output_tokens)}</td>
        <td>{metricToken(call.total_tokens)}</td><td>{metricToken(call.cached_input_tokens)}</td><td>{metricToken(call.reasoning_tokens)}</td>
      </tr>)}</tbody>
    </table></div>;
  }

  function table(entries) {
    return <div className="chat-metrics-table"><table>
      <thead><tr>
        <th>Agent</th><th>Model calls</th><th>Tool runs</th><th>Tool cache hits</th><th>Errors</th>
        <th>Input tokens</th><th>Output tokens</th><th>Total tokens</th><th>Model usage reports</th>
        <th>Model time</th><th>Tool time</th>
      </tr></thead>
      <tbody>{entries.map(([role, row]) => <tr key={role}><th scope="row">{role}</th>
        <td>{metricNumber(row.model_calls)}</td><td>{metricNumber(row.tool_calls)}</td>
        <td>{metricNumber(row.cached_tool_calls)}</td><td>{metricNumber(row.errors)}</td>
        <td>{row.token_reports ? metricNumber(row.input_tokens) : "—"}</td>
        <td>{row.token_reports ? metricNumber(row.output_tokens) : "—"}</td>
        <td>{row.token_reports ? metricNumber(row.total_tokens) : "—"}</td>
        <td>{row.model_calls ? metricNumber(row.token_reports) + " of " + metricNumber(row.model_calls) : "—"}</td>
        <td>{metricTime(row.model_ms, row.model_calls > 0)}</td>
        <td>{metricTime(row.tool_ms, row.tool_calls > 0)}</td>
      </tr>)}</tbody>
    </table></div>;
  }

  return <>
    <p>{metricNumber(reports.length)} recorded requests in this chat</p>
    {reported > 0 && <p><strong>Reported tokens</strong> {metricNumber(total("input_tokens"))} input · {metricNumber(total("output_tokens"))} output · {metricNumber(total("total_tokens"))} total</p>}
    {total("estimated_calls") > 0 && <p><strong>Estimated usage</strong> {metricNumber(total("estimated_input_tokens"))} input · {metricNumber(total("estimated_output_tokens"))} output across {metricNumber(total("estimated_calls"))} model calls</p>}
    {roles.length ? table(roles) : <p>No agent calls recorded for these replies.</p>}
    <p>Only model calls use tokens. Tool runs and cache hits are counted separately. Parallel calls can overlap in time.</p>
    {reports.map((report, index) => {
      const reportRoles = summarizeUsage([report]);
      return <details key={index}>
        <summary>Request {index + 1} · {report.outcome} · {metricTime(report.elapsed_ms)}</summary>
        {report.route && <p><strong>Route</strong> {METRIC_ROUTE_LABELS[report.route] || report.route.replaceAll("_", " ")}</p>}
        {report.validation?.length > 0 && <p><strong>Review</strong> {report.validation.join(" → ")}</p>}
        {reportRoles.length ? table(reportRoles) : <p>No agent calls recorded.</p>}
        {Array.isArray(report.calls) && report.calls.length > 0 && <><h4>Call timeline</h4>{callsTable(report.calls)}</>}
      </details>;
    })}
  </>;
}

// The bridge assigns a random filename to each explanation. Keep ordinary
// plots and exports in Chat even when they also contain HTML.
const XAI_IMAGE_TITLES = {
  "01_decision_tree":"Decision tree — selected and non-selected options",
  "02_agent_input_components":"Agent input-to-output attention",
  "03_tool_execution_flow":"Tool execution flow",
  "04_selected_vs_shadow":"Selected vs. executed shadow paths and routing attention",
  "05_ablation_sensitivity":"Actual report-removal and surrogate phrase ablation",
  "06_output_lengths":"Agent output lengths",
  "07_question_attribution":"Original question attribution by attention pathway",
  "08_question_route_attention":"Original question phrases vs. routing options",
  "all_visualizations":"All visualizations together"
};
function xaiImageKey(file) {
  if(file?.kind!=="png")return null;
  const m=/^xai_[a-f0-9]{32}_([a-z0-9_]+)\.png$/.exec(file.name);
  return m && Object.hasOwn(XAI_IMAGE_TITLES,m[1]) ? m[1] : null;
}
function isExplanation(file) {
  return Boolean(xaiImageKey(file)) || (file?.kind==="html" && /^attention_(?:path_)?[a-f0-9]{32}\.html$/.test(file.name));
}

// Pair turns by position, never by text. Two identical questions may have
// different answers and a missing reply must not shift subsequent reports.
function questionTurns(messages) {
  const turns = [];
  messages.forEach((message, index) => {
    if (message.role === "user") {
      const next = messages[index + 1];
      turns.push({index, question: message.text,
        reply: ["assistant","error"].includes(next?.role) ? next : null});
    }
  });
  return turns;
}

// Per-turn evidence only: never load shared files from a different request.
function EvidenceGallery({metrics}) {
  const calls = Array.isArray(metrics.calls) ? metrics.calls : [];
  const trace = metrics.explainability || {};
  const rows = Object.entries(metrics.agents || {});
  const edges = Array.isArray(trace.handoffs) ? trace.handoffs : [];
  const tools = calls.filter(c => String(c.kind).toLowerCase() === "tool");
  const palette = ["#7048e8","#e8590c","#1c7ed6","#2f9e44"];
  const panel = {border:"1px solid #8885",borderRadius:10,padding:14,minWidth:0};
  const maxTokens = Math.max(1,...rows.map(([,r]) => Math.max(Number(r.input_tokens)||0,Number(r.output_tokens)||0)));
  const bar = (v,color,max) => <div style={{height:12,width:Math.min(100,Math.max(0,Number(v)||0)/max*100)+"%",background:color,borderRadius:3}}/>;
  const hasUsage = rows.some(([,r]) => r.token_reports > 0);
  return <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,290px),1fr))",gap:12,margin:"16px 0"}}>
    <section style={panel}>
      <h3>1. Executed route</h3>
      <p><strong>Question → {METRIC_ROUTE_LABELS[metrics.route] || metrics.route || "Route not recorded"}</strong></p>
      {rows.length ? <ul>{rows.map(([name,r]) => <li key={name}>{name} · {r.model_calls||0} model / {r.tool_calls||0} tool calls</li>)}</ul> : <p>No agent execution recorded.</p>}
      <small>Observed participants, not a claim that every agent was selected optimally.</small>
    </section>
    <section style={panel}>
      <h3>2. Observed agent handoffs</h3>
      {edges.length ? <ol>{edges.map((e,i)=><li key={i} style={{marginBottom:8}}>{e.source} → {e.target} <small>({e.from} → {e.to})</small></li>)}</ol> : <p>No explicit handoff edges were returned by this backend version.</p>}
      <small>One-hop links only; no inferred tool-to-answer attention.</small>
    </section>
    <section style={panel}>
      <h3>3. Tool execution</h3>
      {tools.length ? <ol>{tools.map((t,i)=><li key={i} style={{marginBottom:8}}><strong>{t.agent}</strong> → {t.label || "Tool"} → {t.status || "Unknown"} {Number.isFinite(t.duration_ms) ? "· "+t.duration_ms+" ms" : ""}</li>)}</ol> : <p>No recorded tool calls.</p>}
      <small>Execution provenance, not model attention.</small>
    </section>
    <section style={panel}>
      <h3>4. Input and output token usage</h3>
      {hasUsage ? <><p><span style={{color:palette[0]}}>■ Input</span> · <span style={{color:palette[1]}}>■ Output</span></p>
      {rows.filter(([,r])=>r.token_reports>0).map(([name,r])=><div key={name} style={{marginBottom:12}}><strong>{name}</strong>
        <div>{bar(r.input_tokens,palette[0],maxTokens)}<small>{metricNumber(r.input_tokens)} input</small></div>
        <div>{bar(r.output_tokens,palette[1],maxTokens)}<small>{metricNumber(r.output_tokens)} output</small></div>
        {r.estimated_calls>0 && <small>Partial provider coverage; {r.estimated_calls} estimated calls excluded.</small>}
      </div>)}</> : <p>No provider-reported token usage.</p>}
      <small>Token volume is not attribution.</small>
    </section>

  </div>;
}

// Numeric values arrive with the original response, so old chat turns retain
// their own chart even after temporary HTML artifact links expire.
const XAI_PALETTE = ["#7048e8","#e8590c","#1c7ed6","#2f9e44","#b7499f","#d7a321","#087f8c","#777777"];
const isShare = v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1.000001;
const percent = v => (v * 100).toFixed(1) + "%";
const xaiPanel = {border:"1px solid #8885",borderRadius:10,padding:16,margin:"16px 0",minWidth:0};
function AttentionPathChart({data}) {
  if (!Array.isArray(data?.question_phrases) || !data.question_phrases.length ||
      !Array.isArray(data.paths) || !data.paths.length ||
      !data.paths.every(p=>typeof p.label==="string" && Array.isArray(p.values) &&
        p.values.length===data.question_phrases.length && p.values.every(isShare))) return null;
  const phrases=data.question_phrases;
  const totals=phrases.map((_,i)=>data.paths.reduce((n,p)=>n+p.values[i],0));
  const coverage=totals.reduce((n,v)=>n+v,0);
  if (!Number.isFinite(coverage) || coverage>1.00001) return <p>Invalid attribution data; chart not drawn.</p>;
  const maximum=Math.min(100,Math.max(5,Math.ceil(Math.max(...totals)*100*1.18/5)*5));
  return <section style={xaiPanel} aria-label="Original question attribution by attention pathway">
    <h3 style={{marginTop:0}}>Original question attribution by attention pathway</h3>
    <p>Share of final traced attention reaching each original question phrase.</p>
    <div style={{display:"grid",gridTemplateColumns:"minmax(80px, 30%) minmax(90px, 1fr) 52px",gap:"9px 8px",alignItems:"center",fontSize:12}}>
      {phrases.map((phrase,i)=><React.Fragment key={i}>
        <span style={{textAlign:"right",overflowWrap:"anywhere"}}>{phrase}</span>
        <div role="img" aria-label={String(phrase)+": "+data.paths.map(p=>p.label+" "+percent(p.values[i])).join("; ")}
          style={{height:27,minWidth:0,borderRadius:3,overflow:"hidden",background:"#8881"}}>
          <svg viewBox="0 0 100 27" preserveAspectRatio="none" style={{display:"block",width:"100%",height:27}} aria-hidden="true">
            {data.paths.map((p,j)=><rect key={j} x={data.paths.slice(0,j).reduce((n,x)=>n+x.values[i],0)*10000/maximum} y={0} width={p.values[i]*10000/maximum} height={27} fill={XAI_PALETTE[j%XAI_PALETTE.length]}><title>{p.label+" · "+percent(p.values[i])}</title></rect>)}
          </svg>
        </div>
        <strong style={{fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap"}}>{percent(totals[i])}</strong>
      </React.Fragment>)}
      <span/>
      <div style={{display:"flex",justifyContent:"space-between",borderTop:"1px solid #888",paddingTop:5}}>
        {[0,.25,.5,.75,1].map(t=><span key={t}>{(maximum*t).toFixed(1).replace(/\.0$/,"")}</span>)}
      </div><span/>
    </div>
    <p style={{textAlign:"center",fontSize:12}}>Share of final traced attention (%)</p>
    <div style={{display:"flex",flexWrap:"wrap",gap:"8px 16px",fontSize:12}}>
      {data.paths.map((p,i)=><span key={i} style={{display:"inline-flex",alignItems:"center",gap:6}}>
        <svg viewBox="0 0 15 10" style={{display:"block",width:15,height:10,flexShrink:0}} aria-hidden="true"><rect width="15" height="10" fill={XAI_PALETTE[i%XAI_PALETTE.length]}/></svg>{p.label}
      </span>)}
    </div>
    <p><strong>Reached question: {percent(coverage)}</strong> · Other or unscored endpoints: {percent(Math.max(0,1-coverage))}</p>
    <small>{data.note || "Surrogate attention; not production model attention or causal attribution."}</small>
  </section>;
}
function RoutingAttentionChart({data,status}) {
  const options=Array.isArray(data?.options)?data.options:[];
  if (!options.length || !options.every(o=>typeof o.label==="string"&&isShare(o.share)) ||
      Math.abs(options.reduce((n,o)=>n+o.share,0)-1)>0.00001) return <section style={xaiPanel}>
    <h3>Selected vs. non-selected routing options</h3><p>No numerical route comparison available for this question.</p>
    {status && <small>{status}</small>}
  </section>;
  const ordered=[...options].sort((a,b)=>Number(b.selected)-Number(a.selected)||b.share-a.share);
  const max=Math.min(1,Math.max(.05,Math.ceil(Math.max(...options.map(o=>o.share))*20)/20));
  return <section style={xaiPanel} aria-label="Selected and non-selected routing option attention">
    <h3 style={{marginTop:0}}>Selected vs. non-selected routing options</h3>
    <p>Question-conditioned surrogate attention · {data.scope}. The actual executed route is marked independently of its score.</p>
    {data.model_route && <p>Model decision: <strong>{data.model_route}</strong> · Executed: <strong>{data.executed_route}</strong></p>}
    {!data.model_route && <p>Executed route: <strong>{data.executed_route}</strong> · No model route choice was captured.</p>}
    {ordered.map(o=><div key={o.id} style={{marginBottom:12}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:12}}>
        <span>{o.label} <strong style={{color:o.selected?"#2f9e44":"inherit"}}>{o.selected?" · SELECTED":" · Not selected"}</strong>{o.model_selected&&!o.selected?" · Model proposed":""}</span>
        <strong>{percent(o.share)}</strong>
      </div>
      <div role="img" aria-label={o.label+" "+percent(o.share)} style={{height:14,background:"#8882",borderRadius:3,overflow:"hidden",marginTop:4}}>
        <div style={{height:"100%",width:(o.share/max*100)+"%",background:o.selected?"#2f9e44":"#7890b5"}}/>
      </div>
    </div>)}
    {Array.isArray(data.question_phrases) && options.every(o=>Array.isArray(o.phrases)&&o.phrases.length===data.question_phrases.length&&o.phrases.every(isShare)) && <details style={{margin:"12px 0"}}>
      <summary>Compare routing attention for each original question phrase</summary>
      <div style={{overflowX:"auto",marginTop:8}}>
        <table style={{borderCollapse:"collapse",fontSize:12,width:"100%"}}>
          <thead><tr><th scope="col" style={{padding:6,textAlign:"left"}}>Question phrase</th>{ordered.map(o=><th scope="col" key={o.id} style={{padding:6,minWidth:76,color:o.selected?"#2f9e44":"inherit"}}>{o.label}{o.selected?" (selected)":""}</th>)}</tr></thead>
          <tbody>{data.question_phrases.map((phrase,i)=><tr key={i}>
            <th scope="row" style={{textAlign:"left",padding:6}}>{phrase}</th>
            {ordered.map(o=><td key={o.id} style={{textAlign:"center",padding:6,border:"1px solid #8883",background:"rgba(45,133,210,"+Math.min(.65,o.phrases[i]*1.4)+")"}}>{percent(o.phrases[i])}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <small>Each phrase distributes 100% of its tracked surrogate attention across the candidate descriptions. It does not measure the actual router's internal reasoning.</small>
    </details>}
    <small>{data.note || "Comparative surrogate scores; not selection probabilities or shadow executions."}</small>
  </section>;
}

// Render question-scoped PNGs registered by the trusted bridge. The two
// numerical charts have a native fallback when temporary files expire.
// Exactly three per-question visualizations. PNGs are preferred; the
// numerical SVG fallbacks remain usable when registered file links expire.
function RoutePhraseChart({data}) {
  const phrases=data?.question_phrases;
  const options=data?.options;
  if(!Array.isArray(phrases)||!phrases.length||!Array.isArray(options)||!options.length||
     !options.every(o=>Array.isArray(o.phrases)&&o.phrases.length===phrases.length&&o.phrases.every(isShare))||
     !phrases.every((_,i)=>Math.abs(options.reduce((n,o)=>n+o.phrases[i],0)-1)<.00001))
    return <p>No numerical question-to-route attention was scored for this answer.</p>;
  return <div style={{minWidth:0}}>
    <div style={{display:"grid",gridTemplateColumns:"minmax(80px,30%) minmax(90px,1fr)",gap:"10px 8px",alignItems:"center",fontSize:12}}>
      {phrases.map((phrase,i)=><React.Fragment key={i}>
        <span style={{textAlign:"right",overflowWrap:"anywhere"}}>{phrase}</span>
        <svg viewBox="0 0 100 25" preserveAspectRatio="none" role="img"
          aria-label={String(phrase)+": "+options.map(o=>o.label+" "+percent(o.phrases[i])).join("; ")}
          style={{display:"block",width:"100%",height:25}}>
          {options.map((o,j)=><rect key={j} x={options.slice(0,j).reduce((n,x)=>n+x.phrases[i],0)*100} y={0} width={o.phrases[i]*100} height={25} fill={XAI_PALETTE[j%XAI_PALETTE.length]}><title>{o.label+" · "+percent(o.phrases[i])}</title></rect>)}
        </svg>
      </React.Fragment>)}
      <span/><div style={{display:"flex",justifyContent:"space-between",fontSize:11,borderTop:"1px solid #888",paddingTop:5}}>{[0,25,50,75,100].map(x=><span key={x}>{x}</span>)}</div>
    </div>
    <p style={{textAlign:"center",fontSize:12}}>Conditional surrogate attention to routing options (%)</p>
    <div style={{display:"flex",flexWrap:"wrap",gap:"8px 12px",fontSize:12}}>
      {options.map((o,j)=><span key={o.id||j} style={{display:"inline-flex",gap:5,alignItems:"center"}}>
        <svg viewBox="0 0 15 10" style={{width:15,height:10,display:"block",flexShrink:0}} aria-hidden="true"><rect width="15" height="10" fill={XAI_PALETTE[j%XAI_PALETTE.length]}/></svg>{o.label}{o.selected?" (selected)":""}
      </span>)}
    </div>
    <small>Each phrase sums to 100% over scored candidate descriptions. These are not production routing probabilities.</small>
  </div>;
}

function DecisionTreeFallback({trace,metrics,question}) {
  const route=trace?.executed_route||metrics.route;
  if(!route) return <p>No routing decision was recorded for this question.</p>;
  const options=Array.isArray(trace?.routing_attribution?.options)?trace.routing_attribution.options:[{id:route,label:METRIC_ROUTE_LABELS[route]||route,selected:true}];
  const selected=options.filter(o=>o.selected), others=options.filter(o=>!o.selected);
  const box={border:"1px solid #8090a0",borderRadius:6,padding:10,textAlign:"center",fontSize:12};
  const shadows=Array.isArray(trace?.shadow_executions)?trace.shadow_executions:[];
  return <div style={{textAlign:"center"}}>
    <div style={{...box,background:"#dbeafe",color:"#183b60"}}><strong>USER QUESTION</strong><div>{question}</div></div>
    <div aria-hidden="true">↓</div>
    <div style={{...box,background:"#fff1c5",color:"#604b14"}}><strong>ROUTING DECISION</strong><div>{trace?.model_route?"Model decision: "+trace.model_route:"Recorded route: "+route}</div></div>
    <div aria-hidden="true">↓</div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,130px),1fr))",gap:8,margin:"8px 0"}}>
      {[...selected,...others].map((o,i)=><div key={o.id||i} style={{...box,borderStyle:o.selected?"solid":"dashed",background:o.selected?"#c9f0d4":"#ffe5c2",color:"#24352b"}}>
        <strong>{o.label}</strong><div>{o.selected?"SELECTED":"NOT SELECTED"}</div>
        {isShare(o.share)&&<div>{percent(o.share)} surrogate</div>}
        {!o.selected&&<small>{shadows.find(s=>s.route===o.id)?.status||"Not executed"}</small>}
      </div>)}
    </div>
    <div aria-hidden="true">↓ Selected workflow only</div>
    <div style={{...box,background:"#edf2f7",color:"#243548"}}>{Object.keys(metrics.agents||{}).join(" · ")||"No recorded agent calls"}</div>
    <div aria-hidden="true">↓</div>
    <div style={{...box,background:"#b9dcfa",color:"#183b60"}}><strong>PUBLISHED ANSWER</strong><div>Actual selected workflow only</div></div>
    {!others.length&&<p style={{fontSize:12}}>Non-selected options were not recorded for this answer.</p>}
  </div>;
}

function XaiImage({file,chartKey,fallback}) {
  const [failed,setFailed]=useState(false);
  return <figure style={{margin:0,minWidth:0}}>
    {!file||failed ? fallback : <>
      <img src={file.url} alt={XAI_IMAGE_TITLES[chartKey]} loading="lazy" referrerPolicy="no-referrer"
        onError={()=>setFailed(true)} style={{display:"block",width:"100%",maxWidth:"100%",height:"auto",borderRadius:5,background:"white"}}/>
      <p style={{fontSize:12,marginBottom:0}}><a href={file.url} target="_blank" rel="noopener noreferrer" style={{color:"inherit"}}>Open full-size PNG ↗</a></p>
    </>}
  </figure>;
}
function QuestionImageGallery({files,trace,metrics,question}) {
  const byKey=new Map(files.map(f=>[xaiImageKey(f),f]));
  const items=[
    ["01_decision_tree",<DecisionTreeFallback trace={trace} metrics={metrics} question={question}/>],
    ["08_question_route_attention",<RoutePhraseChart data={trace?.routing_attribution}/>],
    ["07_question_attribution",trace?.path_attribution?.paths?.length?<AttentionPathChart data={trace.path_attribution}/>:<p>No attributable final-answer path was scored. Deterministic answers and unmatched handoffs do not have measured attention.</p>]
  ];
  return <section aria-label="Three question-specific explainability charts">
    {items.map(([k,fallback])=><section key={k} style={xaiPanel}>
      <h3 style={{marginTop:0}}>{XAI_IMAGE_TITLES[k]}</h3>
      <XaiImage key={byKey.get(k)?.url||k} file={byKey.get(k)} chartKey={k} fallback={fallback}/>
    </section>)}
    <p style={{fontSize:12}}>Attention is estimated by the GPT-2 ensemble over recorded public inputs and outputs. Untraced mass is retained as unscored evidence. Routing comparison is not a causal or factual-quality test.</p>
  </section>;
}

function ExplanationView({messages, selectedIndex, select, busy}) {
  const turns = questionTurns(messages);
  const turn = turns.find(t => t.index === selectedIndex) || turns[turns.length - 1];
  if (!turn) return <section className="chat-metrics-panel">Ask a question in Chat to see how it was answered.</section>;
  const {reply, question} = turn;
  const metrics = reply?.metrics || {};
  const trace = metrics.explainability;
  const calls = Array.isArray(metrics.calls) ? metrics.calls : [];
  // Recheck saved URLs before loading a script-enabled, isolated document.
  const trustedFiles = bridgeArtifacts(reply);
  const gallery = trustedFiles.filter(f=>["01_decision_tree","08_question_route_attention","07_question_attribution"].includes(xaiImageKey(f)));
  const report = trustedFiles.find(f=>f.kind==="html"&&isExplanation(f));
  const inlineSchema = trace != null && Object.prototype.hasOwnProperty.call(trace,"path_attribution");
  const handoffs = Array.isArray(trace?.handoffs) ? trace.handoffs : [];
  const deferred = trace?.status === "execution trace only: Preparing attention charts";
  const scored = trace?.status === "surrogate attention scored";
  const status = !reply ? (busy && turn === turns.at(-1) ? "Waiting for the answer…" : "No reply was saved.")
    : reply.role === "error" ? "Request failed. Only completed steps may be available."
    : metrics.outcome === "local reply" ? "Answered locally. No agents were called."
    : deferred ? "Execution recorded · Submit a new question using the updated backend for numerical charts."
    : scored ? "GPT-2 surrogate attention available"
    : trace?.status === "not requested" ? "Attention reporting was disabled."
    : trace || calls.length ? "Execution trace only" : "No trace was saved for this answer.";
  return <section className="chat-metrics-panel" aria-label="Explainability for this chat" style={{overflowWrap:"anywhere"}}>
    <label>Question · {turns.indexOf(turn)+1} of {turns.length}
      <select style={{display:"block",width:"100%",padding:9,marginTop:6,borderRadius:6,font:"inherit",background:"Canvas",colorScheme:document.documentElement.dataset.theme==="light"?"light":"dark",color:"CanvasText"}}
        value={turn.index} onChange={event => select(Number(event.target.value))}>
        {turns.map((t,i) => <option key={t.index} value={t.index}>{i+1}. {t.question}</option>)}
      </select>
    </label>
    <div key={turn.index}>
      <h3>{question}</h3>
      {reply && <details><summary>View answer</summary><p style={{whiteSpace:"pre-wrap"}}>{displayMessage(reply)}</p></details>}
      <p role="status"><strong>{status}</strong></p>
      {metrics.route && <p>Route · {METRIC_ROUTE_LABELS[metrics.route] || String(metrics.route).replaceAll("_"," ")}</p>}
      {metrics.validation?.length > 0 && <p>Review · {metrics.validation.join(" → ")}</p>}
      {Number.isInteger(trace?.observed_nodes) && <p>{trace.observed_nodes} observed nodes · {calls.length} calls</p>}
      {reply && <QuestionImageGallery key={turn.index} files={gallery} trace={trace} metrics={metrics} question={question}/>}

    </div>
  </section>;
}

export default function ChatPanel({onSettings, onPlot, theme, onToggleTheme}) {
  const [key] = useState(storageKey);
  const [chat, setChat] = useState(() => loadThreads(key));
  const [input, setInput] = useState("");
  const [files, setFiles] = useState([]);
  const [focusTurn, setFocusTurn] = useState(null);
  const [conversationView, setConversationView] = useState("chat");
  const [storageError, setStorageError] = useState(false);
  const [sidebar, setSidebar] = useState(() => sidebarPreferences(key));
  const drag = useRef(null);
  const [dragWidth, setDragWidth] = useState(null);
  const [pending, setPending] = useState({});
  const picker = useRef(null);
  const busyThreads = useRef(new Set());

  const selected = chat.threads.find(thread => thread.id === chat.active);
  const busy = Boolean(pending[chat.active]);
  // Sort a copy so older saved conversations keep their original IDs and messages.
  const recentThreads = [...chat.threads].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  useEffect(() => {
    // Save displayed history after each change. The recent model context
    // is chosen separately when the user sends the next question.
    try {
      localStorage.setItem(key, JSON.stringify(chat));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [chat, key]);

  useEffect(() => {
    try {
      localStorage.setItem(key + ":layout", JSON.stringify(sidebar));
    } catch {
      // The controls still work if the browser cannot persist preferences.
    }
  }, [key, sidebar]);

  function sidebarAtWidth(width) {
    // A release near the left edge closes the drawer. Preserve its
    // previous open width for keyboard reopening.
    setSidebar(current => width < SIDEBAR_CLOSE_THRESHOLD
      ? {...current, open: false}
      : {open: true, width: clampSidebarWidth(width)});
  }

  function beginSidebarDrag(event) {
    if (!event.isPrimary || event.button !== 0) return;
    // The rail stays mounted when the drawer closes, so it can capture
    // the pointer while it opens or closes the same sidebar.
    const currentWidth = event.currentTarget.previousElementSibling.getBoundingClientRect().width;
    drag.current = {id: event.pointerId, x: event.clientX, width: currentWidth};
    setDragWidth(currentWidth);
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function widthFromPointer(event) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return null;
    return Math.min(MAX_SIDEBAR_WIDTH, Math.max(0, current.width + event.clientX - current.x));
  }

  function moveSidebarDrag(event) {
    const width = widthFromPointer(event);
    if (width !== null) setDragWidth(width);
  }

  function cancelSidebarDrag(event) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setDragWidth(null);
  }

  function finishSidebarDrag(event) {
    const width = widthFromPointer(event);
    if (width === null) return;
    const moved = Math.abs(event.clientX - drag.current.x) >= 3;
    cancelSidebarDrag(event);
    if (moved) sidebarAtWidth(width);
  }

  function resizeByKeyboard(event) {
    const steps = {
      ArrowLeft: sidebar.open ? sidebar.width - (sidebar.width <= MIN_SIDEBAR_WIDTH ? MIN_SIDEBAR_WIDTH : 16) : 0,
      ArrowRight: sidebar.open ? sidebar.width + 16 : sidebar.width,
      Home: 0,
      End: MAX_SIDEBAR_WIDTH,
    };
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    sidebarAtWidth(steps[event.key]);
  }

  function clearComposer() {
    setInput("");
    setFiles([]);
    if (picker.current) picker.current.value = "";
  }

  function selectThread(id) {
    clearComposer();
    onPlot?.(null);
    setChat(current => ({...current, active: id}));
  }

  function startThread() {
    setConversationView("chat");
    // A new chat starts with no prior messages. Existing chats stay in
    // the chooser so a user can return to them later.
    const thread = newThread();
    clearComposer();
    onPlot?.(null);
    setChat(current => ({active: thread.id, threads: [thread, ...current.threads]}));
  }

  function deleteSelectedThread() {
    // Confirm before losing the transcript. The persistence effect saves
    // the updated thread list under the existing browser storage key.
    if (!selected || !window.confirm('Delete "' + selected.title + '"? This removes its saved messages.')) {
      return;
    }
    const threadId = selected.id;
    const replacement = newThread();
    clearComposer();
    onPlot?.(null);
    setChat(current => removeThread(current, threadId, replacement));
  }

  function appendMessage(threadId, entry) {
    // Always update the ID captured at send time. A late response must
    // go back to its original chat even if the user switches threads.
    const updatedAt = Date.now();
    setChat(current => ({
      ...current,
      threads: current.threads.map(thread => thread.id === threadId ? {
        ...thread,
        updatedAt,
        title: thread.messages.length === 0 && entry.role === "user"
          ? entry.text.replace(/\s+/g, " ").slice(0, 64)
          : thread.title,
        messages: [...thread.messages, entry],
      } : thread),
    }));
  }

  async function send(event) {
    event.preventDefault();
    const message = input.trim();
    const threadId = selected.id;
    if ((!message && !files.length) || busyThreads.current.has(threadId)) return;

    // Send only the recent user/assistant messages from this thread.
    // Exclude display errors and artifact URLs from the memory payload.
    const history = selected.messages
      .filter(entry => entry.role === "user" || entry.role === "assistant")
      .slice(-12)
      .map(entry => ({role: entry.role, content: (entry.memoryText ?? entry.text).slice(0, 1500)}));

    const attachments = files;
    const requestStarted = performance.now();
    busyThreads.current.add(threadId);
    setPending(current => ({...current, [threadId]: true}));
    clearComposer();
    appendMessage(threadId, {
      role: "user",
      text: [message, ...attachments.map(file => file.name)].filter(Boolean).join("\n"),
      memoryText: message,
    });

    try {
      const quickReply = attachments.length ? null : quickChatReply(message);
      const data = quickReply ?? await sendChatMessage({message, files: attachments, threadId, history});
      const answer = typeof data === "string"
        ? data : data.answer || data.response || data.message || JSON.stringify(data);
      appendMessage(threadId, {
        role: "assistant", text: answer,
        memoryText: typeof data?.memory_answer === "string" ? data.memory_answer : answer,
        artifacts: bridgeArtifacts(data),
        metrics: data?.metrics ?? (quickReply ? {agents: {}, outcome: "local reply", elapsed_ms: Math.round(performance.now() - requestStarted)} : undefined),
      });
    } catch (error) {
      appendMessage(threadId, {role: "error",
        metrics: error.metrics ?? {agents: {}, outcome: "failed", elapsed_ms: Math.round(performance.now() - requestStarted)},
        text: (/^Cannot reach /.test(error.message) ?
        "I can’t reach the weather service right now. Check the connection settings and try again." :
        "I couldn’t complete that request. " + error.message)});
    } finally {
      busyThreads.current.delete(threadId);
      setPending(current => {
        const next = {...current};
        delete next[threadId];
        return next;
      });
    }
  }

  return <>
    <header className="chat-header">
      <div className="chat-header-copy"><h2 className="meteoopera-wordmark" aria-label="Meteoopera Lite">Mete<span className="meteoopera-infinity" aria-hidden="true">∞</span>pera Lite</h2><p>Weather research and multi-agent analysis</p></div>
      <div className="chat-window-controls">
        <button type="button" className="theme-toggle" onClick={onToggleTheme}>
          {theme === "light" ? "Dark mode" : "Light mode"}
        </button>
        <button type="button" className="chat-window-button" title="Connection settings" onClick={onSettings}>?</button>
        {!sidebar.open && <button type="button" className="chat-history-new-header" onClick={startThread}>New chat</button>}
      </div>
    </header>
    <div className="chat-weather-background"/>
    <div className="chat-weather-overlay"/>
    {/* The sidebar reuses the saved thread state; switching threads never clears history. */}
    <div className="chat-thread-layout" data-dragging={dragWidth !== null}
      style={{"--chat-sidebar-width": (dragWidth ?? (sidebar.open ? sidebar.width : 0)) + "px"}}>
      <div className="chat-history-drawer">
        {sidebar.open || dragWidth > 0 ? (
        <aside id="weather-chat-history" className="chat-history-sidebar" aria-label="Chat history">

        <div className="chat-history-heading">
          <h3>Chats</h3>
          <button type="button" className="chat-history-new" onClick={startThread}>New chat</button>
        </div>
        <ul className="chat-history-list">
          {recentThreads.map(thread => (
            <li key={thread.id}>
              <button type="button" aria-current={thread.id === chat.active ? "true" : undefined}
                title={thread.title} onClick={() => selectThread(thread.id)}>
                {thread.title}
              </button>
            </li>
          ))}
        </ul>
        <div className="chat-history-footer">
          <button type="button" className="chat-history-delete" onClick={deleteSelectedThread}>
            Delete selected chat
          </button>
        </div>
        {storageError && <p role="status">This browser could not save chat history.</p>}
        </aside>
        ) : null}
      </div>
      {/* Drag left to close or right to open. The rail stays available at zero width. */}
      <div className="chat-history-resize" role="separator" tabIndex={0}
        aria-label="Chat sidebar width. Drag left to close or right to open."
        aria-orientation="vertical" aria-controls={sidebar.open ? "weather-chat-history" : undefined}
        aria-valuemin={0} aria-valuemax={MAX_SIDEBAR_WIDTH}
        aria-valuenow={Math.round(dragWidth ?? (sidebar.open ? sidebar.width : 0))}
        data-closed={!sidebar.open && !(dragWidth > 0)}
        title={sidebar.open ? "Drag left to close chats" : "Drag right to open chats"}
        onPointerDown={beginSidebarDrag} onPointerMove={moveSidebarDrag}
        onPointerUp={finishSidebarDrag} onPointerCancel={cancelSidebarDrag}
        onLostPointerCapture={cancelSidebarDrag} onKeyDown={resizeByKeyboard}>
        <span aria-hidden="true">{sidebar.open ? "‹" : "›"}</span>
      </div>
      <div className="chat-thread-conversation">
        <nav className="chat-metrics-tabs" style={{flexWrap:"wrap"}} aria-label="Conversation view">
          <button type="button" aria-pressed={conversationView === "chat"} onClick={() => setConversationView("chat")}>Chat</button>
          <button type="button" aria-pressed={conversationView === "metrics"} onClick={() => setConversationView("metrics")}>Metrics</button>
          <button type="button" aria-pressed={conversationView === "explain"} onClick={() => {
            setFocusTurn(null);
            setConversationView("explain");
          }}>Explainability</button>
        </nav>
        {conversationView === "explain" ?
          <ExplanationView key={selected.id} messages={selected.messages} busy={busy}
            selectedIndex={focusTurn?.id === selected.id ? focusTurn.index : null}
            select={index => setFocusTurn({id:selected.id,index})}/> :
          conversationView === "metrics" ? <section className="chat-metrics-panel" aria-label="Metrics for this chat">
          <ChatMetricsView messages={selected.messages}/>
        </section> : <>
        {!sidebar.open && storageError && <p role="status">This browser could not save chat history.</p>}
        <div className="chat-messages">
          {!selected.messages.length && <p>{WELCOME}</p>}
          {selected.messages.map((message, index) => <div key={index} className={"message " + message.role + "-message"}>
            <div className="message-label">{message.role === "user" ? "You" : "Mete∞pera Lite"}</div>
            <div className="message-content">{displayMessage(message)}</div>
            {message.role !== "user" && selected.messages[index-1]?.role === "user" &&
              <button type="button" style={{color:"inherit",background:"transparent",border:"1px solid currentColor",borderRadius:5,padding:"4px 9px",marginTop:6,cursor:"pointer"}}
                onClick={() => {setFocusTurn({id:selected.id,index:index-1});setConversationView("explain");}}>Explain this answer</button>}
            {message.artifacts?.some(file => !isExplanation(file)) && <ul aria-label="Files from this request">
              {message.artifacts.filter(file => !isExplanation(file)).map(artifact => <li key={artifact.url}>
                {(artifact.kind === "html" || artifact.kind === "png") && onPlot &&
                  <button type="button" onClick={() => onPlot(artifact)}>Show in graph</button>}{" "}
                <a href={artifact.url} target="_blank" rel="noopener noreferrer">{artifact.name}</a>
              </li>)}
            </ul>}
          </div>)}
          {busy && <p>Waiting for research backend…</p>}
        </div>
        {files.length > 0 && <div className="web-files">
          {files.map(file => file.name).join(", ")}{" "}
          <button type="button" onClick={() => {setFiles([]); if (picker.current) picker.current.value = "";}}>Remove</button>
        </div>}
        <form className="chat-form" onSubmit={send}>
          <input type="file" ref={picker} multiple accept="image/*,application/pdf" hidden
            onChange={event => setFiles(Array.from(event.target.files))}/>
          <button className="chat-attach-button" type="button" onClick={() => picker.current.click()} title="Attach files"><span>+</span></button>
          <textarea value={input} onChange={event => setInput(event.target.value)}
            placeholder="Ask a question in this thread…" rows="4"/>
          <button className="chat-send-button" disabled={busy || (!input.trim() && !files.length)}
            title="Send message"><span>↑</span></button>
        </form>
        </>}
      </div>
    </div>
  </>;
}
