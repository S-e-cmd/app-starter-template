export async function capture(browser,job){
 const start=Date.now(),errors=[],network=[],blocked=[],checks=[];
 const context=await browser.newContext({viewport:job.viewport,serviceWorkers:"block",acceptDownloads:false});
 let page,status=null,screenshot=null,text="",title="",failure=null,finalUrl=null;
 const trim=(s,n=500)=>String(s).slice(0,n);
 const safeUrl=s=>{try{const u=new URL(s);return u.origin+u.pathname}catch{return "[invalid URL]"}};
 const deadline=start+40000;
 const timeout=()=>Math.max(1,Math.min(10000,deadline-Date.now()));
 try{
  await context.route("**/*",async route=>{
   const r=route.request(),u=new URL(r.url());
   if(!job.origins.includes(u.origin)||!["GET","HEAD","OPTIONS"].includes(r.method())||(r.isNavigationRequest()&&(u.origin!==job.origin||!job.paths.includes(u.pathname)||u.search||u.hash))){
    if(blocked.length<30)blocked.push({method:r.method(),url:safeUrl(r.url())});
    return route.abort();
   }
   return route.continue();
  });
  if(typeof context.routeWebSocket!=="function")throw Error("WebSocket interception unavailable");
  await context.routeWebSocket("**/*",ws=>ws.close());
  page=await context.newPage();
  page.on("pageerror",e=>{if(errors.length<30)errors.push(trim(e.message))});
  page.on("console",m=>{if(m.type()==="error"&&errors.length<30)errors.push(trim(m.text()))});
  page.on("response",r=>{if(r.status()>=400&&network.length<30)network.push({url:safeUrl(r.url()),status:r.status()})});
  page.on("requestfailed",r=>{if(network.length<30)network.push({url:safeUrl(r.url()),error:trim(r.failure()?.errorText)})});
  const r=await page.goto(job.url,{waitUntil:"domcontentloaded",timeout:timeout()});status=r?.status()??null;
  if(status===null||status>=400)throw Error("navigation HTTP "+status);
  for(const s of job.steps){
   if(Date.now()>=deadline)throw Error("deadline");
   const loc=page.locator(s.selector).first();
   if(s.type==="click"){await loc.click({timeout:timeout()});checks.push({type:s.type,selector:s.selector,passed:true})}
   else{
    let got="",passed=false;const until=Date.now()+timeout();
    do{got=await loc.innerText({timeout:Math.max(1,until-Date.now())});passed=got.includes(s.text);if(!passed&&Date.now()<until)await new Promise(r=>setTimeout(r,150));}while(!passed&&Date.now()<until);
    checks.push({type:s.type,selector:s.selector,expected:s.text,actual:trim(got),passed});
    if(!passed)throw Error("assertion failed");
   }
  }
 }catch(e){failure=trim(e.message)}
 try{if(page){finalUrl=safeUrl(page.url());title=trim(await page.title());text=trim(await page.locator("body").innerText({timeout:1500}),12000);const img=await page.screenshot({type:"jpeg",quality:65,timeout:3000,animations:"disabled"});if(img.length>650000)throw Error("image too large");screenshot=Buffer.from(img).toString("base64");}}
 catch(e){failure=failure||trim(e.message)}
 finally{await context.close()}
 return {status:failure||!screenshot||errors.length||network.length||blocked.length?"failed":"observed",httpStatus:status,finalUrl,title,text,checks,errors,network,blocked,failure,screenshot,elapsedMs:Date.now()-start};
}
