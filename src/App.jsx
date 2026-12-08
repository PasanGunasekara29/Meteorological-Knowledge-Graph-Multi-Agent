import React,{useState} from "react";
import ChatPanel from "./components/ChatPanel.jsx";
import TimeSeriesPanel from "./components/TimeSeriesPanel.jsx";
import {backendStorageKey,getHealth,isVpnMode,normalizeApiBase} from "./services/api.js";
class Boundary extends React.Component{state={error:null};static getDerivedStateFromError(error){return {error};}render(){return this.state.error?<div className="notice">Panel unavailable: {this.state.error.message}</div>:this.props.children;}}
export default function App(){
 const [plot,setPlot]=useState(null);
 const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "dark");

 function toggleTheme() {
  const nextTheme = theme === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = nextTheme;
  setTheme(nextTheme);
  try {
    localStorage.setItem("meteo-theme", nextTheme);
  } catch {
    // The current page can still use the selected palette.
  }
 }
 const [width,setWidth]=useState(57),[settings,setSettings]=useState(false),[api,setApi]=useState(localStorage.getItem(backendStorageKey())||""),[error,setError]=useState(""),[status,setStatus]=useState(""),[testing,setTesting]=useState(false);
 const vpn=isVpnMode(), defaultBase="http://127.0.0.1:9000";
 function resize(e){const start=e.clientX,initial=width;e.currentTarget.setPointerCapture(e.pointerId);const el=e.currentTarget;el.onpointermove=event=>setWidth(Math.max(30,Math.min(75,initial+(event.clientX-start)/window.innerWidth*100)));el.onpointerup=el.onpointercancel=()=>{el.onpointermove=null;};}
 function save(e){
  e.preventDefault();
  try {
    if(api.trim()) localStorage.setItem(backendStorageKey(),normalizeApiBase(api));
    else localStorage.removeItem(backendStorageKey());
    location.reload();
  } catch(e) {setError(e.message);}
 }
 async function testConnection(){
  setError(""); setStatus(""); setTesting(true);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8000);
  try {
    const base=api.trim()?normalizeApiBase(api):vpn?defaultBase:"";
    if(!base) throw Error("Enter the backend base URL first.");
    await getHealth(base,controller.signal);
    setStatus("Connected to "+base+". Save this address to use it in chat.");
  } catch(e) {
    setError(controller.signal.aborted?"The backend did not respond within 8 seconds.":e.message);
  } finally {
    clearTimeout(timer);
    setTesting(false);
  }
 }
 return <><main className="two-panel-workspace" style={{"--graph-column-width":width+"%"}}>
 <section className="graph-pane">
 {plot ? <div style={{display:"flex",flexDirection:"column",height:"100%"}}>
  <div><button className="weather-plot-back" type="button" onClick={()=>setPlot(null)}>Back to observations</button></div>
  {plot.kind==="html"
   ? <iframe title={plot.name} src={plot.url} sandbox="allow-scripts" style={{border:0,width:"100%",flex:1,minHeight:400}}/>
   : <img src={plot.url} alt={plot.name} style={{width:"100%",objectFit:"contain",flex:1,minHeight:0}}/>}
 </div> : <Boundary><TimeSeriesPanel spatialSelection={null} theme={theme}/></Boundary>}
 </section>
 <div className="two-panel-splitter" role="separator" aria-label="Resize analysis and chat" onPointerDown={resize}/>
 <section className="chat-pane"><ChatPanel theme={theme} onToggleTheme={toggleTheme} onPlot={setPlot} onClose={()=>setSettings(true)} onSettings={()=>setSettings(x=>!x)}/></section>
 </main>{settings&&<form className="settings" onSubmit={save}><h2>Backend connection</h2><label>Backend API base URL <input value={api} onChange={e=>{setApi(e.target.value);setError("");setStatus("");}} placeholder={vpn?defaultBase:"https://api.example.org"}/></label><button type="button" onClick={testConnection} disabled={testing}>{testing?"Testing…":"Test connection"}</button><button>Save connection</button><button type="button" onClick={()=>setSettings(false)}>Close</button><span role={error?"alert":"status"}>{error||status||(vpn?"Leave blank to use the local notebook bridge on port 9000.":"Enter an approved HTTPS backend address.")}</span></form>}</>;
}
