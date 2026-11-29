import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizeJob} from "../src/policy.mjs";
const targets={"demo":{"origin":"https://example.com","paths":["/"],"safeClickSelectors":["#tab"]}};
const cases=[[{"appId":"demo"},true],[{"appId":"demo","path":"//evil.test"},false],[{"appId":"demo","path":"/?secret=1"},false],[{"appId":"demo","steps":[{"type":"click","selector":"#delete"}]},false],[{"appId":"demo","steps":[{"type":"click","selector":"#tab"}]},true],[{"appId":"demo","steps":[{"type":"evaluate","selector":"body"}]},false],[{"appId":"unknown"},false]];
for(const [job,allowed] of cases)test(JSON.stringify(job),()=>{if(allowed)assert.doesNotThrow(()=>normalizeJob(job,targets));else assert.throws(()=>normalizeJob(job,targets));});
