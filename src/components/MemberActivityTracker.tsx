"use client";
import {useEffect} from "react";
import {usePathname} from "next/navigation";
export default function MemberActivityTracker(){
 const path=usePathname();
 useEffect(()=>{
  if(!["/","/cfd","/assets","/support","/auth"].includes(path))return;
  let stopped=false;
  const log=()=>{if(!stopped&&document.visibilityState==="visible")void fetch("/api/member-activity",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({page:path}),credentials:"same-origin",keepalive:true}).catch(()=>{})};
  log();const id=window.setInterval(log,5*60000);
  document.addEventListener("visibilitychange",log);
  return()=>{stopped=true;window.clearInterval(id);document.removeEventListener("visibilitychange",log)}
 },[path]);
 return null;
}
