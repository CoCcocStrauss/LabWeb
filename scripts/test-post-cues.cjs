const test=require('node:test'),assert=require('node:assert/strict');
const load=require('./test-support.cjs').createLoader();
const c=load('app/lib/postCues.ts'),{blockRandomize}=load('app/lib/blockRandomize.ts');
const React=require('react'),{renderToStaticMarkup:render}=require('react-dom/server');
const {CompactPostCard}=load('app/components/CompactPostCard.tsx');
test('five conditions, explicit overrides and low-load locking',()=>{
 const totals={};for(let i=0;i<10000;i++){const a=c.resolveCueParams('test_'+i,null,null);const k=a.conditionN+':'+a.cueCondition;totals[k]=(totals[k]||0)+1;}
 assert.equal(Object.keys(totals).length,5);for(const n of Object.values(totals))assert.ok(n>1700&&n<2300);
 for(const n of ['8','24'])for(const cue of c.CUE_CONDITIONS)assert.equal(c.resolveCueParams('test',n,cue).cueCondition,'none');
 assert.equal(c.resolveCueParams('test','48','social_proof').cueCondition,'social_proof');
 assert.throws(()=>c.resolveCueParams('test','48','invalid'));
 const groups=new Set(Array.from({length:100},(_,i)=>c.resolveCueParams('test_'+i,'48',null).cueCondition));assert.equal(groups.size,3);
});
test('all 3 topics: exact per-cell balance, valid integer ranges, stable serialized assignment',()=>{
 for(const topic of ['fertility','ai','autodrive'])for(const cue of c.CUE_CONDITIONS)for(let i=0;i<40;i++){
  const material=load('app/data/materials/'+topic+'.json').materials,posts=blockRandomize(material,48),postCues=c.generatePostCues(posts,cue);
  const b={experimentVersion:c.EXPERIMENT_VERSION,conditionN:48,cueCondition:cue,postOrder:posts.map(p=>p.id),postCues,readingMetrics:{experimentVersion:c.EXPERIMENT_VERSION,cueCondition:cue,postCues}};
  assert.equal(c.validCuePayload(b,posts),true);assert.deepEqual(JSON.parse(JSON.stringify(postCues)),postCues);
  const bad=structuredClone(b);bad.postCues[posts[0].id].displayedLikes=-10;assert.equal(c.validCuePayload(bad,posts),false);
 }
});
test('compact/expanded cues, original integers immutable, neutral cards unaffected',()=>{
 const p={id:'sample',content:'中性示例内容',displayName:'示例',sourceLevel:'low',postCue:{aiLabeled:true,socialProofTier:'none',displayedLikes:null,displayedShares:null}};
 const props={post:p,liked:false,shared:false,shareDisabled:false,onLike(){},onShare(){},onOpen(){}};
 for(const expanded of [false,true])assert.equal((render(React.createElement(CompactPostCard,{...props,expanded})).match(/疑似AI生成/g)||[]).length,1);
 const neutral={...p,postCue:undefined};assert.ok(!render(React.createElement(CompactPostCard,{...props,post:neutral})).includes('疑似AI生成'));
 const social={...p,socialProofEnabled:true,postCue:{aiLabeled:false,socialProofTier:'low',displayedLikes:14,displayedShares:2}};
 const html=render(React.createElement(CompactPostCard,{...props,post:social,liked:true,shared:true}));assert.ok(html.includes('> 15<')&&html.includes('> 3<'));assert.equal(social.postCue.displayedLikes,14);
 for(const [n,want] of [[0,'0'],[999,'999'],[1800,'1.8k'],[2000,'2k'],[16420,'1.6w']])assert.equal(c.formatSocialCount(n),want);
});
