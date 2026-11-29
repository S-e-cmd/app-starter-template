export function normalizeJob(input,targets){
 if(!input||typeof input!=="object"||!Object.hasOwn(targets,input.appId)||!/^[a-z0-9][a-z0-9-]{0,63}$/.test(input.appId))throw Error("unknown app");
 const t=targets[input.appId],path=input.path??"/";
 const isOrigin=x=>typeof x==="string"&&/^https:\/\/(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*(?::[0-9]{1,5})?$/.test(x);
 if(!isOrigin(t.origin)||!Array.isArray(t.paths)||typeof path!=="string"||path.length>512||!/^\/[a-zA-Z0-9/_\-.]*$/.test(path)||path.includes("//")||path.split("/").some(x=>x===".."||x==="." )||!t.paths.includes(path))throw Error("unapproved path");
 const origins=[t.origin,...(t.resourceOrigins??[])];if(!origins.every(isOrigin))throw Error("unapproved origin");
 const viewport=input.viewport??{width:1280,height:800};
 if(!Number.isInteger(viewport.width)||viewport.width<320||viewport.width>1600||!Number.isInteger(viewport.height)||viewport.height<400||viewport.height>1200)throw Error("viewport");
 const steps=input.steps??[];if(!Array.isArray(steps)||steps.length>5)throw Error("steps");
 for(const s of steps){
  if(!s||typeof s.selector!=="string"||!s.selector||s.selector.length>200)throw Error("selector");
  if(s.type==="click"){if(!(t.safeClickSelectors??[]).includes(s.selector))throw Error("click not approved")}
  else if(s.type==="expectText"){if(typeof s.text!=="string"||!s.text||s.text.length>300)throw Error("text")}
  else throw Error("step not allowed");
 }
 return {appId:input.appId,url:t.origin+path,origin:t.origin,origins,paths:t.paths,viewport,steps};
}
