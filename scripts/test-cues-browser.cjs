// Browser-local fixtures only; no API writes. Run qa:app first.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const load=require('./test-support.cjs').createLoader();
const {blindFixture}=require('./test-blinded-support.cjs');
function ready(topic,n,cue){
 const v=topic==='autodrive'?'v6':'v5',m=load(`app/protocol/${v}/lib/experimentSession.ts`),q=load(`app/protocol/${v}/data/questionnaire.ts`);
 const s=m.createSession({uid:'test_cue_browser_'+crypto.randomUUID(),conditionN:n,topic,returnUrl:null,cueCondition:cue});
 const f=blindFixture('ai',8),t=Date.now()-60000;
 s.phase='ready';s.rules=f.rules;s.microphonePermission=f.microphonePermission;s.comprehension=f.comprehension;
 s.pretest={stage:'pretest',startedAt:t,completedAt:t+1000,answers:q.getQuestions(topic,'pretest').map((x,i)=>({questionId:x.id,value:2,startedAt:t+i*100,answeredAt:t+i*100+50}))};
 if(v==='v6')s.video={...load('app/protocol/v6/lib/video.ts').newVideo(),enteredAt:t-20000,videoLoaded:true,playedMs:15500,initialPlayedMs:15500,durationMs:28875,qualifiedAt:t-1000,surfaces:{initial:15500,pretest:0,reading:0}};
 return {s,key:m.storageKey(s.uid)};
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  for(const topic of ['fertility','ai','autodrive'])for(const [n,cue] of [[8,'none'],[24,'none'],[48,'none'],[48,'ai_label'],[48,'social_proof']]){
   const {s,key}=ready(topic,n,cue),ctx=await browser.newContext({viewport:topic==='ai'?{width:390,height:844}:{width:1280,height:720}}),page=await ctx.newPage();
   await page.addInitScript(({key,s})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(s));},{key,s});
   await page.route('**/api/**',()=>{throw new Error('fixture must not write API');});
   await page.goto(`http://127.0.0.1:3210/?uid=${s.uid}&topic=${topic}&n=${n}&cue=${cue}`);
   await page.getByRole('button',{name:'开始实验',exact:true}).click();
   const cards=page.locator('main.reading-feed .feed-card');await cards.nth(n-1).waitFor();
   assert.equal(await page.locator('.feed-ai-cue').count(),cue==='ai_label'?24:0);
   const saved=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=saved.postCues;
   if(cue==='social_proof'){
    const id=Object.keys(before).find(id=>before[id].socialProofTier==='low'),card=page.locator(`[data-post-id="${id}"]`),p=before[id];
    const like=card.getByRole('button',{name:'点赞',exact:true});await like.click();assert.equal(await card.getByRole('button',{name:'已赞',exact:true}).innerText(),'已赞 '+String(p.displayedLikes+1));
    await card.getByRole('button',{name:'已赞',exact:true}).click();assert.equal(await like.innerText(),'点赞 '+String(p.displayedLikes));
    await card.getByRole('button',{name:'转发',exact:true}).click();await page.getByRole('button',{name:'确认',exact:true}).click();assert.equal(await card.getByRole('button',{name:'已转发',exact:true}).innerText(),'已转发 '+String(p.displayedShares+1));
   }
   const id=cue==='ai_label'?Object.keys(before).find(id=>before[id].aiLabeled):saved.reading.posts[0].id;
   const card=page.locator(`[data-post-id="${id}"]`);await card.locator('.feed-content-button').click();await card.getByRole('button',{name:'收起',exact:true}).waitFor();
   if(cue==='ai_label')assert.equal(await card.locator('.feed-ai-cue').count(),1);
   await card.getByRole('button',{name:'收起',exact:true}).click();await page.reload();await cards.nth(n-1).waitFor();
   assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).postCues,key),before);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   console.log('PASS cues '+topic+' '+n+' '+cue);await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
