import React from "react";
import { useState } from "react";
import { request } from "../services/api.js";
export default function ChatPanel({spatialSelection,onClose,onSettings}) {
 const [messages,setMessages]=useState([{role:"assistant",text:"Select a location, variable and temporal range, then ask a question about the weather."}]);
 const [input,setInput]=useState("");const [busy,setBusy]=useState(false);
 async function send(e){e.preventDefault();const text=input.trim();if(!text||busy)return;setInput("");setMessages(m=>[...m,{role:"user",text}]);setBusy(true);
 try{const data=await request("/api/chat",{message:text,spatialSelection});setMessages(m=>[...m,{role:"assistant",text:typeof data==="string"?data:data.answer||data.response||JSON.stringify(data)}]);}
 catch(err){setMessages(m=>[...m,{role:"assistant",text:"Unable to reach the research API: "+err.message}]);}finally{setBusy(false);}}
 return <><header className="chat-header"><div><h2>Weather Assistant</h2><p>Multi-agent meteorological research</p></div><div className="chat-window-controls"><button title="Connection settings" onClick={onSettings}>?</button><button title="New chat" onClick={()=>setMessages([{role:"assistant",text:"How can I help with meteorological analysis?"}])}>↻</button><button title="Close chat" onClick={onClose}>×</button></div></header><div className="chat-messages">{messages.map((m,i)=><article key={i} className={"message "+m.role+"-message"}><small>{m.role==="user"?"You":"Weather Assistant"}</small><p>{m.text}</p></article>)}{busy&&<p>Waiting for research backend…</p>}</div><form className="chat-form" onSubmit={send}><textarea value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask about weather…" rows="3"/><button disabled={busy||!input.trim()} title="Send message">↑</button></form></>;
}
