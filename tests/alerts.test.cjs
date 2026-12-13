const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.join(__dirname,'..','Code.gs'),'utf8');
const api = vm.createContext({});
vm.runInContext(code,api);
const fx = {USD:1,INR:85};
const filler = 'Work with a team to solve customer problems. '.repeat(5);
const desc = filler+' No prior experience required.';
const job = (title,id,remoteFeed=false)=>({
  title,remoteFeed,description:desc,location:'Bengaluru, India',source:'Sample',
  url:'https://example.org/'+id,salary:'6 LPA'
});

for (const [text,tech,expected] of [
  ['5.5 LPA',true,true],['5.49 LPA',true,false],['5.5 LPA',false,false],
  ['6 LPA',false,true],['4-8 LPA',true,false],['up to 9 LPA',true,false],
  ['USD 20/hour',true,true],['$19-30/hour',true,false],['$30/hr',false,true],
  ['$19.99/hour',false,false],['up to $40/hour',false,false],['undisclosed',true,false],
  ['INR 50,000/month',false,true],['INR 49,999/month',false,false],
  ['USD 6,000/year',true,false],['$25 an hour',false,true]
]) test('Pay rule '+text+' tech='+tech,()=>{
  assert.equal(!!api.pay_({},text,tech,true,fx,'United States'),expected);
});
test('No guessed foreign exchange or ambiguous currency',()=>{
  assert.equal(api.pay_({},'USD 99999/year',true,true,{},'India'),null);
  assert.equal(api.pay_({},'$50/hour',true,true,fx,'Worldwide'),null);
});
test('Evidence must come from the body without a conflicting requirement',()=>{
  assert.ok(api.proof_(desc));
  assert.ok(api.proof_(filler+'0-2 years of experience'));
  assert.equal(api.proof_(filler+'Entry level role'),'');
  assert.equal(api.proof_(desc+' Must have 2 years of experience'),'');
  assert.equal(api.proof_('Freshers welcome'),'');
});
test('Three categories, location priority, duplicate and expired listing suppression',()=>{
  const row=job('Software Engineer',1);
  const rows=[row,row,{...job('Data Analyst',2),location:'Mumbai, India'},
    job('Support Agent',3,true),job('Python Developer',4,true),
    {...job('Freshers welcome Developer',5),description:filler},
    {...job('Junior Developer',6),expiryDate:'2001-01-01'},job('Marketing Assistant',7)];
  const groups=api.rank_(rows,fx,{},Date.now());
  assert.deepEqual(Array.from(groups,x=>x.length),[2,1,1]);
  assert.equal(groups[0][0].loc,'Bengaluru, India');
  const seen={[groups[0][0].keys[1]]:Date.now()};
  assert.equal(api.rank_([row],fx,seen,Date.now())[0].length,0);
});
test('Category cap and safe rendering',()=>{
  const rows=Array.from({length:42},(_,i)=>job('Data Analyst '+i,i));
  const g=api.rank_(rows,fx,{},Date.now())[0];
  assert.equal(g.length,35);
  assert.ok(api.render_([{...g[0],title:'<img>'}]).includes('&lt;img&gt;'));
});
test('Manual previews never send and a successful trigger remembers delivery',()=>{
  const props={ALERT_EMAIL:'recipient@example.org'};
  const store={getProperty:k=>props[k],getProperties:()=>props,setProperty:(k,v)=>props[k]=v,
    setProperties:x=>Object.assign(props,x)};
  let sent=0;
  const ctx=vm.createContext({
    PropertiesService:{getScriptProperties:()=>store},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    MailApp:{getRemainingDailyQuota:()=>100,sendEmail(){sent++}}
  });
  vm.runInContext(code,ctx);
  ctx.collect_=()=>[job('Software Engineer',1)];
  ctx.rates_=()=>fx;
  ctx.previewAlerts();
  assert.equal(sent,0);
  ctx.checkJobs({triggerUid:'test'});
  ctx.checkJobs({triggerUid:'test'});
  assert.equal(sent,1);
});
