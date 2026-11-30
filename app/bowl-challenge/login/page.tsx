"use client";
import {useEffect,useState} from "react";
import {getClientSessionToken,storeClientSession} from "@/lib/clientSession";
const players=["kameron","caleb","caden","jack","mason"];
export default function BowlLogin(){
 const [username,setUsername]=useState("kameron"),[password,setPassword]=useState("");
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{if(getClientSessionToken())window.location.replace("/bowl-challenge");},[]);
 async function signIn(event:React.FormEvent){
   event.preventDefault();setBusy(true);setMessage("");
   try{
     const res=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json","x-pickem-group":"bowl-challenge"},
       body:JSON.stringify({username,password,group:"bowl-challenge"})});
     const body=await res.json();if(!res.ok)throw Error(body.error||"Sign in failed");
     storeClientSession(body.token,body.profile);window.location.replace("/bowl-challenge");
   }catch(e){setMessage(e instanceof Error?e.message:"Sign in failed");}
   finally{setBusy(false);}
 }
 return <main className="app-shell login-screen"><section className="login-card">
  <div className="login-app-name">Bowl Challenge</div><h1>Sign in</h1>
  <p>Use your existing Just Cover account and password.</p>
  <form onSubmit={signIn}><label htmlFor="bowl-name">Name</label>
    <select id="bowl-name" className="input" value={username} onChange={e=>setUsername(e.target.value)}>
      {players.map(player=><option key={player} value={player}>{player[0].toUpperCase()+player.slice(1)}</option>)}</select>
    <label htmlFor="bowl-password">Password</label>
    <input id="bowl-password" className="input" type="password" autoComplete="current-password"
      value={password} onChange={e=>setPassword(e.target.value)} required/>
    <button type="submit" className="btn gold full" disabled={busy||password.length<6}>{busy?"Signing in…":"Sign in"}</button></form>
  {message&&<p className="login-message" role="alert">{message}</p>}</section></main>;
}
