import {launch} from "@cloudflare/playwright";
import {capture} from "./capture.mjs";
import {normalizeJob} from "./policy.mjs";
const json=(x,status=200)=>Response.json(x,{status});
const now=()=>Math.floor(Date.now()/1000);
const db=(e,s,...a)=>e.DB.prepare(s).bind(...a);
async function signature(raw,sig,secret){
 if(!secret||!/^sha256=[0-9a-f]{64}$/.test(sig||""))return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 return crypto.subtle.verify("HMAC",key,Uint8Array.from(sig.slice(7).match(/../g),x=>parseInt(x,16)),raw);
}
async function claim(e,runner){
 const t=now(),lease=crypto.randomUUID(),day=new Date().toISOString().slice(0,10);
 if(runner==="local")await db(e,"UPDATE runner_status SET seen=? WHERE id=1",t).run();
 const filter=runner==="cloud"?"AND created<=? AND (cloud_day IS NULL OR cloud_day<>?) AND (SELECT seen FROM runner_status WHERE id=1)<?":"";
 const args=runner==="cloud"?[t-90,day,t-90]:[];
 const r=await db(e,"UPDATE jobs SET state='running',runner=?,lease=?,lease_until=?,cloud_day=CASE WHEN ?='cloud' THEN ? ELSE cloud_day END WHERE id=(SELECT id FROM jobs WHERE (state='queued' OR (state='running' AND lease_until<=?)) "+filter+" AND NOT EXISTS(SELECT 1 FROM jobs WHERE state='running' AND lease_until>?) ORDER BY created,id LIMIT 1) RETURNING id,payload,lease",runner,lease,t+180,runner,day,t,...args,t).first();
 return r?{...r,payload:JSON.parse(r.payload)}:{};
}
async function finish(e,id,lease,result){
 const value=JSON.stringify(result);if(!result||value.length>1000000)throw Error("invalid result");
 const r=await db(e,"UPDATE jobs SET state='finished',result=?,lease_until=NULL WHERE id=? AND lease=? AND state='running'",value,id,lease).run();
 if(r.meta.changes)return true;
 const old=await db(e,"SELECT state,lease FROM jobs WHERE id=?",id).first();return old?.state==="finished"&&old.lease===lease;
}
async function release(e,id,lease,local){
 const r=await db(e,"UPDATE jobs SET state='queued',lease=NULL,lease_until=NULL WHERE id=? AND lease=? AND state='running'",id,lease).run();
 if(local&&r.meta.changes)await db(e,"UPDATE runner_status SET seen=0 WHERE id=1").run();
}
async function gh(e,path,options={}){
 if(!/^[\w.-]+\/[\w.-]+$/.test(e.JOB_REPO)||!e.GITHUB_TOKEN)throw Error("repo not configured");
 const {allowMissing,...init}=options;
 const r=await fetch("https://api.github.com/repos/"+e.JOB_REPO+path,{...init,headers:{accept:"application/vnd.github+json",authorization:"Bearer "+e.GITHUB_TOKEN,"user-agent":"shared-browser-verifier","content-type":"application/json"}});
 if(r.status===404&&allowMissing)return null;
 if(!r.ok)throw Error("GitHub HTTP "+r.status);
 return r.json();
}
async function put(e,path,content){
 const old=await gh(e,"/contents/"+path,{allowMissing:true});
 await gh(e,"/contents/"+path,{method:"PUT",body:JSON.stringify({message:"Browser verification result",content,...(old?{sha:old.sha}:{})})});
}
async function publish(e){
 const row=await db(e,"SELECT id,runner,result FROM jobs WHERE state='finished' AND published=0 ORDER BY id LIMIT 1").first();if(!row)return;
 if((await gh(e,"")).private!==true)throw Error("private repo required");
 const result=JSON.parse(row.result),image=result.screenshot;delete result.screenshot;
 const prefix="results/"+row.id+"/";
 if(image)await put(e,prefix+"screen.jpg",image);
 await put(e,prefix+"report.json",Buffer.from(JSON.stringify({...result,issue:row.id,runner:row.runner,screenshotPath:image?prefix+"screen.jpg":null,completion:"observation-only"},null,2)).toString("base64"));
 await db(e,"UPDATE jobs SET published=1,result=NULL WHERE id=?",row.id).run();
}
async function cloud(e){
 if(e.CLOUD_ENABLED!=="true")return;
 const day=new Date().toISOString().slice(0,10);
 const limit=await db(e,"SELECT count FROM cloud_reservations WHERE day=?",day).first();if((limit?.count??0)>=6)return;
 const j=await claim(e,"cloud");if(!j.id)return;
 const reservation=await db(e,"INSERT INTO cloud_reservations(day,count) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET count=count+1 WHERE count<6 RETURNING count",day).first();
 if(!reservation){await release(e,j.id,j.lease,false);return}
 let browser;
 try{browser=await launch(e.BROWSER);const result=await capture(browser,j.payload);await browser.close();browser=null;await finish(e,j.id,j.lease,result)}
 catch(error){console.error("cloud",String(error.message).slice(0,300));if(browser){await browser.close().catch(()=>{});browser=null}await release(e,j.id,j.lease,false)}
 finally{if(browser)await browser.close().catch(()=>{})}
}
export default {
 async fetch(request,e){
  const path=new URL(request.url).pathname;if(request.method!=="POST")return json({error:"method"},405);
  if(Number(request.headers.get("content-length")||0)>1100000)return json({error:"size"},413);
  try{
   if(path==="/webhook"){
    const raw=await request.arrayBuffer();
    if(raw.byteLength>1000000||!await signature(raw,request.headers.get("x-hub-signature-256"),e.WEBHOOK_SECRET))return json({error:"signature"},401);
    if(request.headers.get("x-github-event")!=="issues")return json({ignored:true});
    const x=JSON.parse(new TextDecoder().decode(raw));
    if(x.action!=="opened"||!x.issue?.title?.startsWith("[verify]"))return json({ignored:true});
    if(x.repository?.private!==true||x.repository.full_name!==e.JOB_REPO||!JSON.parse(e.REQUESTERS_JSON||"[]").includes(x.sender?.login))return json({error:"not authorized"},403);
    if(!Number.isSafeInteger(x.issue.number)||x.issue.number<1)throw Error("issue number");
    const payload=normalizeJob(JSON.parse(x.issue.body),JSON.parse(e.TARGETS_JSON||"{}"));
    await db(e,"INSERT OR IGNORE INTO jobs(id,payload,created) VALUES(?,?,?)",x.issue.number,JSON.stringify(payload),now()).run();
    return json({queued:x.issue.number},202);
   }
   if(!e.AGENT_TOKEN||request.headers.get("authorization")!=="Bearer "+e.AGENT_TOKEN)return json({error:"auth"},401);
   const raw=await request.text();if(raw.length>1050000)return json({error:"size"},413);
   const x=JSON.parse(raw||"{}");
   if(path==="/agent/claim")return json(await claim(e,"local"));
   if(path==="/agent/finish")return json({ok:await finish(e,x.id,x.lease,x.result)});
   if(path==="/agent/release"){await release(e,x.id,x.lease,true);return json({ok:true})}
   return json({error:"not found"},404);
  }catch(error){console.error("broker",String(error.message).slice(0,300));return json({error:"request failed"},400)}
 },
 async scheduled(_event,e,ctx){ctx.waitUntil((async()=>{for(const task of [publish,cloud,publish])try{await task(e)}catch(error){console.error(String(error.message).slice(0,300))}})())}
};
