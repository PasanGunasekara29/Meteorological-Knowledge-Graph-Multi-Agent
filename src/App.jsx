import React,{useState} from "react";
import ChatPanel from "./components/ChatPanel.jsx";
import TimeSeriesPanel from "./components/TimeSeriesPanel.jsx";
class Boundary extends React.Component{state={error:null};static getDerivedStateFromError(error){return {error};}render(){return this.state.error?<div className="notice">Panel unavailable: {this.state.error.message}</div>:this.props.children;}}
export default function App(){
 const [width,setWidth]=useState(57),[settings,setSettings]=useState(false),[api,setApi]=useState(localStorage.getItem("meteo-api")||""),[error,setError]=useState("");
 function resize(e){const start=e.clientX,initial=width;e.currentTarget.setPointerCapture(e.pointerId);const el=e.currentTarget;el.onpointermove=event=>setWidth(Math.max(30,Math.min(75,initial+(event.clientX-start)/window.innerWidth*100)));el.onpointerup=el.onpointercancel=()=>{el.onpointermove=null;};}
 function save(e){e.preventDefault();try{if(api.trim()){const u=new URL(api);if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash)throw Error("Use an approved HTTPS API base URL.");localStorage.setItem("meteo-api",u.href.replace(/\/$/,""));}else localStorage.removeItem("meteo-api");location.reload();}catch(e){setError(e.message);}}
 return <><main className="two-panel-workspace" style={{"--graph-column-width":width+"%"}}>
 <section className="graph-pane"><Boundary><TimeSeriesPanel spatialSelection={null}/></Boundary></section>
 <div className="two-panel-splitter" role="separator" aria-label="Resize analysis and chat" onPointerDown={resize}/>
 <section className="chat-pane"><ChatPanel onClose={()=>setSettings(true)} onSettings={()=>setSettings(x=>!x)}/></section>
 </main>{settings&&<form className="settings" onSubmit={save}><h2>Backend connection</h2><label>Approved HTTPS API base URL <input value={api} onChange={e=>setApi(e.target.value)} placeholder="https://api.example.org"/></label><button>Save connection</button><button type="button" onClick={()=>setSettings(false)}>Close</button><span>{error||"Research backend is not connected unless an approved API is configured."}</span></form>}</>;
}
