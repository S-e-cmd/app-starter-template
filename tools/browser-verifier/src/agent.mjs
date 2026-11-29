import {chromium} from "playwright";
import {capture} from "./capture.mjs";
import os from "node:os";
const endpoint=process.env.VERIFIER_URL,token=process.env.AGENT_TOKEN;
if(!endpoint||!token||new URL(endpoint).protocol!=="https:")throw Error("Set HTTPS VERIFIER_URL and AGENT_TOKEN");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function call(path,body){
 const r=await fetch(new URL(path,endpoint),{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("broker HTTP "+r.status);return r.json();
}
for(;;){
 let browser,job;
 try{
  if(os.freemem()<512*1024*1024){await sleep(30000);continue}
  job=await call("/agent/claim",{});
  if(!job.id){await sleep(30000);continue}
  browser=await chromium.launch({headless:true,timeout:15000});
  const result=await capture(browser,job.payload);await browser.close();browser=null;
  for(let i=0;;i++){try{const r=await call("/agent/finish",{id:job.id,lease:job.lease,result});if(!r.ok)throw Error("lease expired");break}catch(e){if(i>=2)throw e;await sleep(2000)}}
 }catch(e){
  console.error(new Date().toISOString(),String(e.message));
  if(browser){await browser.close().catch(()=>{});browser=null}
  if(job?.id)await call("/agent/release",{id:job.id,lease:job.lease}).catch(()=>{});
  await sleep(120000);
 }finally{if(browser)await browser.close().catch(()=>{})}
}
