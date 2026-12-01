// Local mock host only. Real LabWeb + local QA database; this is NOT Credamo integration proof.
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), {randomUUID} = require("node:crypto");
const root = path.resolve(__dirname,"..");
const load = require("./test-support.cjs").createLoader();
const {assignExperiment} = load("app/protocol/v6/lib/assignment.ts");
function videoUid() {
  for (let i=0;i<1000;i++) {
    const uid="test_credamo_labweb20261130_"+randomUUID().replaceAll("-","");
    const a=assignExperiment(uid,true);
    if(a.topic==="autodrive"&&a.conditionN===48)return uid;
  }
  throw Error("Unable to prepare QA UID");
}
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,"http://127.0.0.1:3412");
  if(url.pathname!=="/"){res.writeHead(404);return res.end();}
  const provided=url.searchParams.get("uid");
  const uid=/^test_credamo_labweb20261130_[a-f0-9]{32}$/.test(provided||"")?provided:videoUid();
  const html=fs.readFileSync(path.join(root,"integration/credamo/question.html"),"utf8");
  const js=fs.readFileSync(path.join(root,"integration/credamo/question.js"),"utf8").replace('origin: "https://myexperiment.cn"','origin: "http://127.0.0.1:3210"');
  const bootstrap=`
    const uid=${JSON.stringify(uid)};
    const key='labweb:mock-credamo:'+uid;
    const values=JSON.parse(sessionStorage.getItem(key)||'{}');
    if(!values.lab_uid)values.lab_uid=uid;
    history.replaceState(null,'','/?uid='+encodeURIComponent(uid));
    window.Credamo={
      getVar(name){return values[name];},
      setFixedVar(name,value){values[name]=value;sessionStorage.setItem(key,JSON.stringify(values));},
      hideNextBtn(){document.getElementById('credamo-submit-btn').hidden=true;},
      showNextBtn(){document.getElementById('credamo-submit-btn').hidden=false;}
    };
  `;
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});
  res.end('<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>本机 Credamo 嵌入模拟</title><body style="font-family:system-ui;margin:16px;background:#f6f6f6"><section style="max-width:760px;margin:60px auto;padding:24px;background:white"><h1>本机嵌入测试</h1><p>这里只模拟 Credamo 的变量与下一页按钮，测试数据仅写本机数据库。</p>'+html+'<button id="credamo-submit-btn" hidden type="button" onclick="this.textContent=\'已进入模拟下一页\'" style="padding:12px 24px;margin-top:16px">下一页</button></section><script>'+bootstrap+'\n'+js+'</script></body></html>');
});
server.listen(3412,"127.0.0.1",()=>console.log("Local mock Credamo host: http://127.0.0.1:3412 (requires QA app :3210 and QA DB :3211)"));
