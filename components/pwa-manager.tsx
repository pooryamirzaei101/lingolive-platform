"use client";

import {Download, RefreshCw, WifiOff, X} from "lucide-react";
import {useEffect, useState} from "react";

const INSTALLED_KEY="lingolive-pwa-installed";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{outcome:"accepted"|"dismissed";platform:string}>;
}

export function PwaManager(){
  const [installPrompt,setInstallPrompt]=useState<InstallPromptEvent|null>(null);
  const [waiting,setWaiting]=useState<ServiceWorker|null>(null);
  const [offline,setOffline]=useState(false);
  const [dismissed,setDismissed]=useState(false);
  const [appInstalled,setAppInstalled]=useState(true);

  useEffect(()=>{
    setOffline(!navigator.onLine);
    let installed=localStorage.getItem(INSTALLED_KEY)==="1"||window.matchMedia("(display-mode: standalone)").matches||Boolean((navigator as Navigator & {standalone?:boolean}).standalone);
    setAppInstalled(installed);
    const markInstalled=()=>{installed=true;localStorage.setItem(INSTALLED_KEY,"1");setAppInstalled(true);setInstallPrompt(null)};
    const online=()=>setOffline(false),offlineNow=()=>setOffline(true);
    const offerInstall=(event:Event)=>{event.preventDefault();if(installed)return;setInstallPrompt(event as InstallPromptEvent);setDismissed(false)};
    window.addEventListener("online",online);
    window.addEventListener("offline",offlineNow);
    window.addEventListener("beforeinstallprompt",offerInstall);
    window.addEventListener("appinstalled",markInstalled);
    if("serviceWorker" in navigator){
      if(process.env.NODE_ENV!=="production"){
        Promise.all([
          navigator.serviceWorker.getRegistrations().then(registrations=>Promise.all(registrations.map(registration=>registration.unregister()))),
          "caches" in window?caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("lingolive-")).map(key=>caches.delete(key)))):Promise.resolve([])
        ]).then(()=>{
          const marker="lingolive-dev-service-worker-cleaned";
          if(navigator.serviceWorker.controller&&sessionStorage.getItem(marker)!=="1"){
            sessionStorage.setItem(marker,"1");window.location.reload();
          }else sessionStorage.removeItem(marker);
        }).catch(()=>{});
        return()=>{
          window.removeEventListener("online",online);
          window.removeEventListener("offline",offlineNow);
          window.removeEventListener("beforeinstallprompt",offerInstall);
          window.removeEventListener("appinstalled",markInstalled);
        };
      }
      navigator.serviceWorker.register("/sw.js").then(registration=>{
        if(registration.waiting)setWaiting(registration.waiting);
        registration.addEventListener("updatefound",()=>{
          const worker=registration.installing;
          worker?.addEventListener("statechange",()=>{
            if(worker.state==="installed"&&navigator.serviceWorker.controller)setWaiting(worker);
          });
        });
        registration.update().catch(()=>{});
      }).catch(()=>{});
      let refreshing=false;
      const reload=()=>{if(!refreshing){refreshing=true;window.location.reload()}};
      navigator.serviceWorker.addEventListener("controllerchange",reload);
      return()=>{
        window.removeEventListener("online",online);
        window.removeEventListener("offline",offlineNow);
        window.removeEventListener("beforeinstallprompt",offerInstall);
        window.removeEventListener("appinstalled",markInstalled);
        navigator.serviceWorker.removeEventListener("controllerchange",reload);
      };
    }
    return()=>{
      window.removeEventListener("online",online);
      window.removeEventListener("offline",offlineNow);
      window.removeEventListener("beforeinstallprompt",offerInstall);
      window.removeEventListener("appinstalled",markInstalled);
    };
  },[]);

  async function install(){
    if(!installPrompt)return;
    await installPrompt.prompt();
    const choice=await installPrompt.userChoice;
    if(choice.outcome==="accepted"){
      localStorage.setItem(INSTALLED_KEY,"1");
      setAppInstalled(true);
    }
    setInstallPrompt(null);
  }

  if(offline)return <div className="pwa-status" role="status"><WifiOff size={18}/><span>You are offline. Saved app pages remain available.</span></div>;
  if(waiting)return <div className="pwa-status" role="status"><RefreshCw size={18}/><span>A new version is ready.</span><button type="button" onClick={()=>waiting.postMessage({type:"SKIP_WAITING"})}>Update</button></div>;
  if(!appInstalled&&installPrompt&&!dismissed)return <div className="pwa-install" role="status"><Download size={20}/><div><strong>Install LingoLive</strong><span>Use it like an app on this device.</span></div><button className="button primary" type="button" onClick={install}>Install</button><button className="pwa-dismiss" type="button" aria-label="Dismiss install suggestion" onClick={()=>setDismissed(true)}><X size={18}/></button></div>;
  return null;
}