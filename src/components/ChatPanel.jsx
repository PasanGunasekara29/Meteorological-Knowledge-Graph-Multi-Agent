import React,{useState,useRef} from "react";
import {apiUrl,backendBase,isVpnMode,sendChatMessage} from "../services/api.js";

function bridgeArtifacts(data) {
  if (!Array.isArray(data?.artifacts)) return [];
  return data.artifacts.flatMap(item => {
    if (!item || typeof item.name !== "string" || typeof item.url !== "string") return [];
    try {
      const url = new URL(item.url);
      const configuredOrigin = new URL(backendBase()).origin;
      if (!isVpnMode() || ![configuredOrigin, "http://127.0.0.1:9000"].includes(url.origin) ||
          !/^\/api\/artifacts\/[a-f0-9]{32}$/.test(url.pathname) ||
          url.username || url.password || url.search || url.hash) return [];
      return [{name: item.name, url: apiUrl(url.pathname), kind: item.kind}];
    } catch {
      return [];
    }
  });
}
export default function ChatPanel({onClose,onSettings,onPlot}) {
 const [messages,setMessages]=useState([{role:"assistant",text:"Select a location, variable and temporal range, then ask a question."}]);
 const [input,setInput]=useState(""),[files,setFiles]=useState([]),[busy,setBusy]=useState(false);
 const picker=useRef(null);
 async function send(e){e.preventDefault();const message=input.trim();if((!message&&!files.length)||busy)return;const attachments=files;setInput("");setFiles([]);if(picker.current)picker.current.value="";setMessages(m=>[...m,{role:"user",text:[message,...attachments.map(f=>f.name)].filter(Boolean).join("\n")}]);setBusy(true);
 try{const data=await sendChatMessage({message,files:attachments});setMessages(m=>[...m,{role:"assistant",text:typeof data==="string"?data:data.answer||data.response||data.message||JSON.stringify(data),artifacts:bridgeArtifacts(data)}]);}
 catch(err){setMessages(m=>[...m,{role:"error",text:"Unable to reach research API: "+err.message}]);}finally{setBusy(false);}}
 return <><header className="chat-header"><div className="chat-header-copy"><h2>Weather Assistant</h2><p>Weather research and multi-agent analysis</p></div><div className="chat-window-controls"><button type="button" className="chat-window-button" title="Connection settings" onClick={onSettings}>?</button><button type="button" className="chat-window-button" title="New chat" onClick={()=>setMessages([{role:"assistant",text:"How can I help?"}])}>↻</button></div></header><div className="chat-weather-background"/><div className="chat-weather-overlay"/><div className="chat-messages">{messages.map((m,i)=><div key={i} className={"message "+m.role+"-message"}><div className="message-label">{m.role==="user"?"You":"Weather Assistant"}</div><div className="message-content">{m.text}</div>{m.artifacts?.length>0&&<ul aria-label="Files from this request">{m.artifacts.map(a=><li key={a.url}>{(a.kind==="html"||a.kind==="png")&&onPlot&&<button type="button" onClick={()=>onPlot(a)}>Show in graph</button>} <a href={a.url} target="_blank" rel="noopener noreferrer">{a.kind==="html"?"Open chart":a.kind==="png"?"Open image":"Download file"} · {a.name}</a></li>)}</ul>}</div>)}{busy&&<p>Waiting for research backend…</p>}</div>{files.length>0&&<div className="web-files">{files.map(f=>f.name).join(", ")} <button onClick={()=>{setFiles([]);if(picker.current)picker.current.value="";}}>Remove</button></div>}<form className="chat-form" onSubmit={send}><input type="file" ref={picker} multiple accept="image/*,application/pdf" hidden onChange={e=>setFiles(Array.from(e.target.files))}/><button className="chat-attach-button" type="button" onClick={()=>picker.current.click()} title="Attach images or PDFs"><span>+</span></button><textarea value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask about weather or attach images/PDF files…" rows="4"/><button className="chat-send-button" disabled={busy||(!input.trim()&&!files.length)} title="Send message"><span>↑</span></button></form></>;
}
