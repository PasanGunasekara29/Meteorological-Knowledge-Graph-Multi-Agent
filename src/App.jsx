import React,{useState} from "react";
import ChatPanel from "./components/ChatPanel.jsx";
import MapPanel from "./components/MapPanel.jsx";
import TimeSeriesPanel from "./components/TimeSeriesPanel.jsx";
import ColumnResizer from "./components/ColumnResizer.jsx";
import LODView from "./components/LODView.jsx";
class Boundary extends React.Component{state={error:null};static getDerivedStateFromError(error){return {error};}render(){return this.state.error?<div className="notice">Panel unavailable: {this.state.error.message}</div>:this.props.children;}}
export default function App(){
 const [selection,setSelection]=useState(null),[mapClosed,setMapClosed]=useState(false),[graphClosed,setGraphClosed]=useState(false),[width,setWidth]=useState(28),[chatWidth,setChatWidth]=useState(29),[chatClosed,setChatClosed]=useState(false),[tab,setTab]=useState("series"),[settings,setSettings]=useState(false),[api,setApi]=useState(localStorage.getItem("meteo-api")||""),[error,setError]=useState("");
 function save(e){e.preventDefault();try{if(api.trim()){const u=new URL(api);if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash)throw Error("Use an approved HTTPS API base URL.");localStorage.setItem("meteo-api",u.href.replace(/\/$/,""));}else localStorage.removeItem("meteo-api");location.reload();}catch(e){setError(e.message);}}
 return <><main className={`bottom-layout three-column-layout ${graphClosed?"graph-collapsed":""} ${mapClosed?"map-collapsed":""} ${chatClosed?"chat-closed":""}`} style={{"--graph-column-width":width+"%","--chat-column-width":chatWidth+"%"}}>
 <section className="graph-pane" style={{width:width+"%",display:graphClosed?"none":undefined}}><Boundary><TimeSeriesPanel spatialSelection={selection}/></Boundary><button className="panel-close" onClick={()=>setGraphClosed(true)} aria-label="Close analysis">×</button></section>
 <ColumnResizer side="left" onResize={delta=>setWidth(Math.max(20,Math.min(55,width+delta/window.innerWidth*100)))} onToggleGraph={()=>setGraphClosed(x=>!x)} onToggleMap={()=>setMapClosed(x=>!x)} graphClosed={graphClosed} mapClosed={mapClosed}/>
 <section className="map-pane" style={{display:mapClosed?"none":undefined}}><Boundary><MapPanel onSpatialSelectionChange={setSelection}/></Boundary></section><div className="view-dock web-view-dock"><span>VIEWS</span><button onClick={()=>location.reload()}>Refresh</button><button onClick={()=>setGraphClosed(x=>!x)}>{graphClosed?"+":"−"}Graph</button><button onClick={()=>setMapClosed(x=>!x)}>−Map</button><button onClick={()=>setChatClosed(x=>!x)}>{chatClosed?"+":"−"}Chat</button><button onClick={()=>setSettings(x=>!x)}>Settings</button></div>
 <ColumnResizer side="right" onResize={delta=>setChatWidth(Math.max(20,Math.min(50,chatWidth-delta/window.innerWidth*100)))} onToggleMap={()=>setMapClosed(x=>!x)} mapClosed={mapClosed}/>
 <section className="chat-pane" style={{width:chatWidth+"%",display:chatClosed?"none":undefined}}><ChatPanel spatialSelection={selection} onClose={()=>setChatClosed(true)} onSettings={()=>setSettings(x=>!x)}/></section>
 {chatClosed&&<button className="restore-chat" onClick={()=>setChatClosed(false)}>+ Chat</button>}
 </main>{settings&&<form className="settings" onSubmit={save}><h2>Backend connection</h2><label>Approved HTTPS API base URL <input value={api} onChange={e=>setApi(e.target.value)} placeholder="https://api.example.org"/></label><button>Save connection</button><button type="button" onClick={()=>setSettings(false)}>Close</button><span>{error||"Research backend is not connected unless an approved API is configured."}</span></form>}</>;
}
