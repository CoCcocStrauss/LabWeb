// Layout fixtures only: browser-local test_ drafts; no API writes or real participants.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const load=require("./test-support.cjs").createLoader();
const out=path.join(require("node:os").tmpdir(),"labweb-screen-fit-20261201");fs.mkdirSync(out,{recursive:true});
const sizes=[[1280,720],[1024,600],[390,844],[375,667],[320,568],[844,390],[667,375],[568,320]]
 .filter(([w,h])=>!process.env.QA_FIT_SIZE||process.env.QA_FIT_SIZE===w+"x"+h);
function draft(topic,phase,step=0){
 const version=topic==="autodrive"?"v6":"v5",m=load(`app/protocol/${version}/lib/experimentSession.ts`),q=load(`app/protocol/${version}/data/questionnaire.ts`);
 const uid="test_screen_fit_"+topic+"_"+phase+"_"+crypto.randomUUID(),s=m.createSession({uid,conditionN:48,topic,returnUrl:null});
 const base=Date.now()-10000;
 s.phase=phase;s.pretest={stage:"pretest",startedAt:base,completedAt:null,answers:[]};
 if(phase!=="pretest"){
  s.pretest.answers=q.getQuestions(topic,"pretest").map((x,i)=>({questionId:x.id,value:3,startedAt:base+i*20,answeredAt:base+i*20+10}));
  s.pretest.completedAt=base+500;
 }
 if(phase==="posttest"){
  s.comprehension=[{value:1,correct:true,timestamp:base+510,feedbackPresentedAt:base+510,feedbackVisibleMs:3000,autoAdvancedAt:base+3510}];
  s.endData={uid,topicKey:topic,conditionN:48,startTime:base+4000,endTime:base+5000,actions:[],postOrder:[]};
  s.posttest={stage:"posttest",startedAt:base+6000,completedAt:null,answers:[]};
 }
 if(phase==="tutorial")s.rules.activeStep="step_"+(step+1);
 return {s,key:m.storageKey(uid),q:q.getQuestions(topic,phase==="posttest"?"posttest":"pretest"),version};
}
(async()=>{
 const host=require("node:http").createServer((req,res)=>{
  const src=new URL(req.url,"http://127.0.0.1").searchParams.get("app");
  if(!src?.startsWith("http://127.0.0.1:3210/?uid=test_")){res.writeHead(400);return res.end();}
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
  res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><iframe title="fit" allow="autoplay; microphone" style="position:fixed;inset:0;width:100%;height:100%;border:0" src="'+src.replaceAll('&','&amp;')+'"></iframe>');
 });
 await new Promise(resolve=>host.listen(0,"127.0.0.1",resolve));
 const hostUrl="http://127.0.0.1:"+host.address().port;
 const browser=await chromium.launch({channel:"chrome",headless:true});let page,description="";let questions=0,tutorials=0;
 try{
  for(const [width,height] of sizes){
   const context=await browser.newContext({viewport:{width,height},isMobile:width<900,hasTouch:width<900});
   async function open(topic,phase,step=0){
    const f=draft(topic,phase,step);page=await context.newPage();page.setDefaultTimeout(20000);
    await page.addInitScript(({s,key})=>{if(location.port==="3210")localStorage.setItem(key,JSON.stringify(s));},f);
    await page.route("**/api/**",route=>{throw Error("Layout fixture must not call API: "+route.request().url());});
    const appUrl="http://127.0.0.1:3210/?uid="+f.s.uid+"&topic="+topic+"&n=48&embed=credamo";
    await page.goto(hostUrl+"/?app="+encodeURIComponent(appUrl));
    const app=await(await page.locator("iframe").elementHandle()).contentFrame();
    return {app,...f};
   }
   for(const topic of (process.env.QA_FIT_PHASE==="tutorial"?[]:["fertility","ai","autodrive"]).filter(x=>!process.env.QA_FIT_TOPIC||x===process.env.QA_FIT_TOPIC)){
    for(const phase of ["pretest","posttest"]){
     const {app,q}=await open(topic,phase);const target=q.filter(x=>x.context!=="none");
     for(let i=0;i<target.length;i++){
      description=[width,height,topic,phase,target[i].id].join("-");
      await app.locator('input[name="'+target[i].id+'"]').first().waitFor();
      const metrics=await app.locator(".questionnaire-screen").evaluate(el=>{
       const body=el.querySelector(".questionnaire-body"),head=el.querySelector(".questionnaire-header"),box=body.getBoundingClientRect();
       return {body:[body.clientHeight,body.scrollHeight],head:[head.clientHeight,head.scrollHeight],labels:[...el.querySelectorAll("label")].map(x=>{const r=x.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right};}),box:box.toJSON(),height:innerHeight};
      });
      assert.ok(metrics.body[1]<=metrics.body[0]+2,description+" options scroll: "+JSON.stringify(metrics));
      assert.ok(metrics.head[1]<=metrics.head[0]+2,description+" scenario scroll: "+JSON.stringify(metrics));
      assert.ok(metrics.labels.every(r=>r.top>=metrics.box.top-1&&r.bottom<=metrics.box.bottom+1),description+" option clipped");
      const next=app.getByRole("button",{name:"下一步",exact:true});assert.equal(await next.isDisabled(),true);
      await app.getByRole("radio").last().check();assert.equal(await next.isEnabled(),true);
      assert.equal(await app.locator(".questionnaire-body").evaluate(x=>x.scrollTop),0);
      const b=await next.boundingBox();assert.ok(b.y>=0&&b.y+b.height<=height+1);
      if(i===0)await page.screenshot({path:path.join(out,description+".png")});
      questions++;
      if(i<target.length-1)await next.click();
     }
     if(phase==="pretest"){
      await app.getByRole("button",{name:"下一步",exact:true}).click();
      await app.getByText("你是否支持博物馆不允许观众拍照？",{exact:true}).waitFor();
      assert.equal(await app.getByRole("radio").count(),3);
     }
     await page.close();
    }
   }
   for(const topic of (process.env.QA_FIT_PHASE==="question"?[]:["fertility","autodrive"]).filter(x=>!process.env.QA_FIT_TOPIC||x===process.env.QA_FIT_TOPIC)){
    for(let step=0;step<3;step++){
     const {app}=await open(topic,"tutorial",step);description=[width,height,topic,"tutorial",step+1].join("-");
     await app.locator(".tutorial-demo").waitFor();await page.waitForTimeout(step<2?1300:200);
     const metrics=await app.locator(".tutorial-screen").evaluate(el=>{
      const main=el.querySelector("main"),feed=el.querySelector(".tutorial-preview-feed");
      return {main:[main.clientHeight,main.scrollHeight],feed:[feed.clientHeight,feed.scrollHeight],count:Number(el.querySelector(".tutorial-demo").dataset.cardCount)};
     });
     assert.ok(metrics.main[1]<=metrics.main[0]+2,description+" main scroll: "+JSON.stringify(metrics));
     assert.ok(metrics.feed[1]<=metrics.feed[0]+2,description+" demo scroll: "+JSON.stringify(metrics));
     assert.ok([1,2].includes(metrics.count));
     const b=await app.getByRole("button",{name:"下一步",exact:true}).boundingBox();assert.ok(b.y>=0&&b.y+b.height<=height+1);
     await page.screenshot({path:path.join(out,description+".png")});tutorials++;
     await page.close();
    }
   }
   await context.close();console.log("PASS fit "+width+"x"+height);
  }
  console.log("PASS "+questions+" attitude screens and "+tutorials+" animated tutorial screens; all choices/scenarios/demos and next buttons fit without scrolling.");
 }catch(e){if(page&&!page.isClosed()){
  await page.screenshot({path:path.join(out,"failure-"+description+".png")}).catch(()=>{});
  for(const f of page.frames())if(f.url().includes(":3210"))console.log("FIT DEBUG",await f.locator(".tutorial-demo").evaluateAll(xs=>xs.map(x=>({box:x.getBoundingClientRect().toJSON(),style:getComputedStyle(x).display,html:x.outerHTML.slice(0,200)}))).catch(()=>[]));
 }throw e;}finally{await browser.close();host.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
