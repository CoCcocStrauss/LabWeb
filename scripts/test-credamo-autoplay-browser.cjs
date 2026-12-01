// Real cross-origin iframe playback against local QA app/DB only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const out=path.join(require("node:os").tmpdir(),"labweb-credamo-autoplay-20261201");fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 let page;
 try{
  for(const [width,height,blocked] of [[1280,720,false],[390,844,false],[1280,720,true]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:width<500,hasTouch:width<500});
   await context.addInitScript(blocked=>{
    if(location.port!=="3210")return;
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:()=>Promise.reject(new DOMException("QA","NotAllowedError"))});
    window.__qaAutoBlocked=blocked;
    if(blocked){
     const nativePlay=HTMLMediaElement.prototype.play;
     document.addEventListener("loadedmetadata",event=>{if(window.__qaAutoBlocked&&event.target instanceof HTMLVideoElement)event.target.autoplay=false;},true);
     HTMLMediaElement.prototype.play=function(){return window.__qaAutoBlocked?Promise.reject(new DOMException("QA autoplay denied","NotAllowedError")):nativePlay.call(this);};
    }
   },blocked);
   page=await context.newPage();page.setDefaultTimeout(30000);
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.goto("http://127.0.0.1:3412/",{waitUntil:"domcontentloaded"});
   const element=page.locator(".credamo-labweb-1-frame");await element.waitFor({state:"visible"});
   const app=await(await element.elementHandle()).contentFrame();
   const uid=new URL(page.url()).searchParams.get("uid"),key="labweb:session:v6:"+uid;
   await app.getByRole("button",{name:"开始操作教程",exact:true}).waitFor();
   const frameWidth=(await element.boundingBox()).width;
   assert.ok((await app.locator(".study-shell").first().boundingBox()).width>=frameWidth-2,"embedded app does not apply a second 75% width limit");
   await app.getByRole("button",{name:"开始操作教程",exact:true}).click();
   for(let i=0;i<3;i++){
    await app.waitForFunction(()=>document.querySelector(".tutorial-demo")?.dataset.manual==="true");
    await app.getByRole("button",{name:"下一步",exact:true}).click();
   }
   await app.getByRole("button",{name:/^A\./}).click();
   const video=app.locator(".video-player-initial video");await video.waitFor();
   const read=()=>app.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   if(blocked){
    await app.getByRole("button",{name:"点击播放视频",exact:true}).waitFor();
    await page.waitForTimeout(600);
    const s=await read();assert.equal(s.video.loadErrors,0);assert.equal(s.video.initialPlayedMs,0);assert.equal(s.assignmentFallback,undefined);
    await app.evaluate(()=>window.__qaAutoBlocked=false);
    await app.getByRole("button",{name:"点击播放视频",exact:true}).click();
   }
   await app.waitForFunction(()=>{const v=document.querySelector(".video-player-initial video");return v&&!v.paused&&v.currentTime>1;});
   const playing=await video.evaluate(v=>({muted:v.muted,inline:v.playsInline,time:v.currentTime,width:v.videoWidth,height:v.videoHeight}));
   assert.equal(playing.muted,true);assert.equal(playing.inline,true);assert.equal(playing.width>playing.height,width>=500);
   assert.equal(await app.getByRole("button",{name:"下一步",exact:true}).isDisabled(),true);
   assert.equal(await page.locator(".credamo-labweb-1 button").count(),0);
   if(width<500){
    const source=await video.getAttribute("src");
    await page.setViewportSize({width:844,height:390});await page.waitForTimeout(200);
    assert.equal(await video.getAttribute("src"),source);
    assert.ok((await element.boundingBox()).width>=824);
    await page.setViewportSize({width,height});
   }
   await page.screenshot({path:path.join(out,width+(blocked?"-blocked":"-auto")+".png")});
   await app.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).video.initialPlayedMs>=15000,key,{timeout:25000});
   assert.equal(await app.getByRole("button",{name:"下一步",exact:true}).isDisabled(),false);
   assert.deepEqual(errors,[]);
   console.log("PASS iframe "+width+" "+(blocked?"blocked autoplay -> manual, no reassignment":"real muted autoplay")+": full width, no reload on resize, real 15s gate");
   await context.close();
  }
 }catch(e){if(page)await page.screenshot({path:path.join(out,"failure.png")}).catch(()=>{});throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
