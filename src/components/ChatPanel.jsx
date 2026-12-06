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

export default function ChatPanel({onSettings, onPlot}) {
  const [key] = useState(storageKey);
  const [chat, setChat] = useState(() => loadThreads(key));
  const [input, setInput] = useState("");
  const [files, setFiles] = useState([]);
  const [storageError, setStorageError] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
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
    busyThreads.current.add(threadId);
    setPending(current => ({...current, [threadId]: true}));
    clearComposer();
    appendMessage(threadId, {
      role: "user",
      text: [message, ...attachments.map(file => file.name)].filter(Boolean).join("\n"),
      memoryText: message,
    });

    try {
      const data = await sendChatMessage({message, files: attachments, threadId, history});
      const answer = typeof data === "string"
        ? data : data.answer || data.response || data.message || JSON.stringify(data);
      appendMessage(threadId, {
        role: "assistant", text: answer,
        memoryText: typeof data?.memory_answer === "string" ? data.memory_answer : answer,
        artifacts: bridgeArtifacts(data),
      });
    } catch (error) {
      appendMessage(threadId, {role: "error", text: "Unable to complete request: " + error.message});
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
      <div className="chat-header-copy"><h2>Weather Assistant</h2><p>Weather research and multi-agent analysis</p></div>
      <div className="chat-window-controls">
        <button type="button" className="chat-window-button" title="Connection settings" onClick={onSettings}>?</button>
        <button type="button" className="chat-history-toggle" aria-expanded={sidebarOpen}
          aria-controls="weather-chat-history" onClick={() => setSidebarOpen(open => !open)}>
          {sidebarOpen ? "Hide chats" : "Show chats"}
        </button>
        {!sidebarOpen && <button type="button" className="chat-history-toggle" onClick={startThread}>New chat</button>}
      </div>
    </header>
    <div className="chat-weather-background"/>
    <div className="chat-weather-overlay"/>
    {/* The sidebar reuses the saved thread state; switching threads never clears history. */}
    <div className="chat-thread-layout">
      <aside id="weather-chat-history" className="chat-history-sidebar" aria-label="Chat history" hidden={!sidebarOpen}>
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
        {storageError && <p role="status">This browser could not save chat history.</p>}
      </aside>
      <div className="chat-thread-conversation">
        {!sidebarOpen && storageError && <p role="status">This browser could not save chat history.</p>}
        <div className="chat-messages">
          {!selected.messages.length && <p>Ask about weather, satellite imagery, or radar.</p>}
          {selected.messages.map((message, index) => <div key={index} className={"message " + message.role + "-message"}>
            <div className="message-label">{message.role === "user" ? "You" : "Weather Assistant"}</div>
            <div className="message-content">{message.text}</div>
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
      </div>
    </div>
  </>;
}
