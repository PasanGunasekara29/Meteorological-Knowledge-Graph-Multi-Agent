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

// Saved replies carry only aggregate usage, with no tool arguments or prompts.
const METRIC_FIELDS = ["model_calls", "tool_calls", "errors", "input_tokens", "output_tokens", "token_reports", "model_ms", "tool_ms"];

function summarizeUsage(reports) {
  const roles = new Map();
  for (const report of reports) {
    for (const [role, row] of Object.entries(report.agents || {})) {
      const total = roles.get(role) || Object.fromEntries(METRIC_FIELDS.map(field => [field, 0]));
      for (const field of METRIC_FIELDS) total[field] += Number(row[field]) || 0;
      roles.set(role, total);
    }
  }
  return [...roles];
}

function ChatMetricsView({messages}) {
  const reports = messages.map(message => message.metrics).filter(Boolean);
  if (!reports.length) return <p>No usage has been recorded for this chat yet.</p>;
  const roles = summarizeUsage(reports);
  const number = value => Number(value || 0).toLocaleString();
  const reported = roles.reduce((sum, [, row]) => sum + row.token_reports, 0);
  const inputTokens = roles.reduce((sum, [, row]) => sum + row.input_tokens, 0);
  const outputTokens = roles.reduce((sum, [, row]) => sum + row.output_tokens, 0);
  const routeLabels = {
    data: "Data lookup", visualization: "Visualization", both: "Data lookup → visualization",
    clarify: "Clarifying question", greeting: "Greeting", clarify_weather: "Clarifying question",
    weather_coverage: "Location coverage", coverage: "Location coverage",
    latest_temperature: "Latest recorded temperature", all_temperature: "Complete temperature records", records: "Weather records lookup",
    general: "General question", workflow: "Routing attempted",
  };
  const token = value => value == null ? "—" : number(value);
  function callsTable(calls) {
    return <div className="chat-metrics-table"><table>
      <thead><tr><th>#</th><th>Agent</th><th>Call</th><th>Status</th><th>Start</th><th>Duration</th><th>Input</th><th>Output</th><th>Total</th><th>Cached input</th><th>Reasoning</th></tr></thead>
      <tbody>{calls.map((call, index) => <tr key={index}>
        <td>{index + 1}</td><th scope="row">{call.agent}</th><td>{call.kind}</td><td>{call.status}</td>
        <td>{number(call.start_ms)} ms</td><td>{call.duration_ms == null ? "—" : number(call.duration_ms) + " ms"}</td>
        <td>{token(call.input_tokens)}</td><td>{token(call.output_tokens)}</td><td>{token(call.total_tokens)}</td>
        <td>{token(call.cached_input_tokens)}</td><td>{token(call.reasoning_tokens)}</td>
      </tr>)}</tbody>
    </table></div>;
  }
  function table(entries) {
    return <div className="chat-metrics-table"><table>
      <thead><tr><th>Agent</th><th>Model calls</th><th>Tool calls</th><th>Errors</th><th>Input tokens</th><th>Output tokens</th><th>Tokens reported</th><th>Model time</th><th>Tool time</th></tr></thead>
      <tbody>{entries.map(([role, row]) => <tr key={role}><th scope="row">{role}</th>
        <td>{number(row.model_calls)}</td><td>{number(row.tool_calls)}</td><td>{number(row.errors)}</td>
        <td>{row.token_reports ? number(row.input_tokens) : "—"}</td>
        <td>{row.token_reports ? number(row.output_tokens) : "—"}</td>
        <td>{number(row.token_reports)} / {number(row.model_calls)}</td>
        <td>{number(row.model_ms)} ms</td><td>{number(row.tool_ms)} ms</td>
      </tr>)}</tbody>
    </table></div>;
  }
  return <>
    <p>{number(reports.length)} recorded requests in this chat</p>
    <p><strong>Tokens for this chat:</strong> {reported ? number(inputTokens) : "—"} input · {reported ? number(outputTokens) : "—"} output · {reported ? number(inputTokens + outputTokens) : "—"} total</p>
    {roles.length ? table(roles) : <p>Only local replies recorded so far. They use no model tokens.</p>}
    <p>Unreported usage is shown as —. Cached and reasoning tokens are included in their respective totals when reported. Parallel calls can overlap in time.</p>
    {reports.map((report, index) => <details key={index}>
      <summary>Request {index + 1} · {report.outcome} · {number(report.elapsed_ms)} ms</summary>
      <p><strong>Route:</strong> {routeLabels[report.route] || "Not recorded"}</p>
      {!!report.validation?.length && <p><strong>Review:</strong> {report.validation.map(value => ({approve:"Approved", revise:"Revision requested", insufficient:"Insufficient evidence"}[value] || value)).join(" → ")}</p>}
      {Object.keys(report.agents || {}).length ? table(summarizeUsage([report])) : <p>No agent calls recorded.</p>}
      {!!report.calls?.length && <><h4>Call timeline</h4>{callsTable(report.calls)}</>}
    </details>)}
  </>;
}

export default function ChatPanel({onSettings, onPlot}) {
  const [key] = useState(storageKey);
  const [chat, setChat] = useState(() => loadThreads(key));
  const [input, setInput] = useState("");
  const [files, setFiles] = useState([]);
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
        metrics: data?.metrics ?? (quickReply ? {agents: {}, outcome: "local reply", route: quickReply === WELCOME ? "greeting" : "clarify_weather", elapsed_ms: Math.round(performance.now() - requestStarted)} : undefined),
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
        <nav className="chat-metrics-tabs" aria-label="Conversation view">
          <button type="button" aria-pressed={conversationView === "chat"} onClick={() => setConversationView("chat")}>Chat</button>
          <button type="button" aria-pressed={conversationView === "metrics"} onClick={() => setConversationView("metrics")}>Metrics</button>
        </nav>
        {conversationView === "metrics" ? <section className="chat-metrics-panel" aria-label="Metrics for this chat">
          <ChatMetricsView messages={selected.messages}/>
        </section> : <>
        {!sidebar.open && storageError && <p role="status">This browser could not save chat history.</p>}
        <div className="chat-messages">
          {!selected.messages.length && <p>{WELCOME}</p>}
          {selected.messages.map((message, index) => <div key={index} className={"message " + message.role + "-message"}>
            <div className="message-label">{message.role === "user" ? "You" : "Mete∞pera Lite"}</div>
            <div className="message-content">{displayMessage(message)}</div>
            {message.artifacts?.length > 0 && <ul aria-label="Files from this request">
              {message.artifacts.map(artifact => <li key={artifact.url}>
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
