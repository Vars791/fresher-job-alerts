// Google Apps Script V8. Configure ALERT_EMAIL under Project Settings.
const SETTINGS = {
  technicalINR: 550000, otherINR: 600000, hourlyUSD: 20,
  preferredUSD: 30, maxPerEmail: 35, days: 30,
  skills: ['Python','Java','SQL','React','Next.js','FastAPI','Flask','Node.js',
    'REST API','HTML','CSS','pandas','NumPy','scikit-learn','TensorFlow',
    'OpenAI','Salesforce','Agentforce','machine learning','full stack','GitHub']
};
const GROUPS = ['India | Core tech','Worldwide | Remote tech','Worldwide | Remote non-technical'];
const DAY = 86400000;

function recipient_() {
  const email = PropertiesService.getScriptProperties().getProperty('ALERT_EMAIL');
  if (!email || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email))
    throw Error('Set ALERT_EMAIL to one recipient in Script Properties.');
  return email;
}

function startAlerts() {
  recipient_();
  stopAlerts();
  ScriptApp.newTrigger('checkJobs').timeBased().everyMinutes(15).create();
}

function stopAlerts() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'checkJobs')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function previewAlerts() {
  checkJobs();
}

// Manual runs never send mail. Only the installed time trigger supplies triggerUid.
function checkJobs(event) {
  const scheduled = Boolean(event && event.triggerUid);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const store = PropertiesService.getScriptProperties();
    const now = Date.now();
    const history = store.getProperties();
    const seen = {};
    for (let i=0; i<32; i++) Object.assign(seen, JSON.parse(history['batch'+i] || '{}'));
    const remoteDue = now - Number(history.lastRemote || 0) >= 6*3600000;
    if (remoteDue) store.setProperty('lastRemote', String(now));
    const jobs = collect_(remoteDue);
    const groups = rank_(jobs, rates_(), seen, now);
    console.log('Scanned ' + jobs.length + ' records');
    groups.forEach((rows,i) => {
      const subject = GROUPS[i] + ' · ' + rows.length + ' zero-experience matches';
      console.log(subject);
      if (!scheduled || !rows.length) return;
      if (MailApp.getRemainingDailyQuota() < 1) throw Error('Daily mail quota reached');
      MailApp.sendEmail({
        to: recipient_(), subject, name:'Fresher Job Alerts',
        body: rows.map(r => r.title+' '+r.url).join('\n'), htmlBody: render_(rows)
      });
      // Record only successful submissions, independently for each category.
      for (const row of rows) for (const key of row.keys) seen[key] = now;
      const keys = Object.entries(seen).filter(pair => pair[1]>now-60*DAY)
        .sort((a,b) => b[1]-a[1]).slice(0,4000);
      const changes = {};
      for (let n=0; n<32; n++) {
        changes['batch'+n] = JSON.stringify(Object.fromEntries(keys.slice(n*125,n*125+125)));
      }
      store.setProperties(changes);
    });
  } finally {
    lock.releaseLock();
  }
}

function keyFor_(s) {
  let a=2166136261, b=5381;
  for (let i=0; i<s.length; i++) {
    a=Math.imul(a^s.charCodeAt(i),16777619);
    b=Math.imul(b,33)^s.charCodeAt(i);
  }
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}

function clean_(s) {
  return String(s || '').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
    .replace(/<[^>]*>/g,' ').replace(/&amp;/gi,'&').replace(/&nbsp;/gi,' ')
    .replace(/&#821[12];|[–—]/g,'-').replace(/\s+/g,' ').trim();
}

function escape_(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function proof_(description) {
  if (description.length < 180) return '';
  const evidence = /\b(?:no (?:prior |previous |professional |relevant |work |industry |paid |job |working |hands-on |related ){0,4}experience (?:is |will be )?(?:required|needed|necessary|mandatory|essential)|experience (?:is )?not (?:required|needed|necessary|mandatory)|(?:zero|0)\+?\s*(?:(?:-|to)\s*\d+\s*)?(?:years?|yrs?|months?)\s*(?:of )?(?:work |professional |relevant |industry |related ){0,3}experience|(?:experience|exp)\s*(?:required|needed|level)?\s*[:=-]?\s*0\+?\s*(?:(?:-|to)\s*\d+\s*)?(?:years?|yrs?|months?)|freshers? (?:are |can |may |also |are also )?(?:welcome|eligible|apply|accepted|encouraged|invited|only)|(?:open to|experience\s*[:=-]|hiring only)\s*freshers?)\b/ig;
  const hit = description.match(evidence);
  if (!hit) return '';
  const rest = description.replace(evidence,' ');
  if (/\b(?:no freshers|freshers (?:are )?(?:not|ineligible)|not (?:open |suitable )?for freshers|experienced (?:candidates )?only|applications (?:are )?closed|position (?:has been |is )?filled|no longer accepting)\b/i.test(rest)) return '';
  if (/\b(?:[1-9]\d*(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|a)\+?\s*(?:(?:-|to)\s*\d+\+?\s*)?[- ]?\s*(?:years?|yrs?|months?)\b.{0,50}(?:experience|working|of relevant|of work|of hands.on|development)|\b(?:experience|minimum|at least)\s*(?:required|needed|minimum|of)?\s*[:=-]?\s*[1-9]\d*\+?\s*(?:years?|yrs?|months?)|\b[1-9]\d*\+?\s*(?:years?|yrs?)\s+(?:in|of|with|as|required)\b|(?:prior|previous|relevant|professional|work|industry) experience (?:is )?(?:required|mandatory|essential)|(?:requires?|must have) (?:prior |previous |work )*experience\b/i.test(rest)) return '';
  return hit[0];
}

function rates_() {
  const cache = CacheService.getScriptCache();
  const old = cache.get('rates');
  if (old) return JSON.parse(old);
  try {
    const data = JSON.parse(UrlFetchApp.fetch('https://open.er-api.com/v6/latest/USD').getContentText());
    if (data.result==='success' && data.rates.INR>0 && Math.abs(Date.now()-1000*data.time_last_update_unix)<3*DAY) {
      cache.put('rates', JSON.stringify(data.rates), 21600);
      return data.rates;
    }
  } catch (e) { console.log('Exchange rates unavailable'); }
  return {USD:1};
}

function pay_(job, text, tech, remote, fx, loc) {
  const salary = job.salaryRange || {};
  const minimum = Number(job.salaryMin || job.minSalary || salary.min);
  const currency = String(job.salaryCurrency || job.currency || salary.currency || '').toUpperCase();
  const period = job.salaryPeriod || salary.interval;
  const offers = [];
  if (minimum>0 && currency && period) offers.push([minimum,currency,period]);
  const source = clean_(job.salary)+' '+text;
  const patterns = [
    /\b(\d+(?:\.\d+)?)\s*(?:(?:-|to)\s*(?:₹|INR)?\s*(\d+(?:\.\d+)?)\s*)?(?:LPA|lakhs? per annum|lakhs? a year)\b/ig,
    /(US\$|USD|INR|₹|EUR|€|GBP|£|CAD|AUD|\$)\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(?:(?:-|to)\s*(?:US\$|USD|INR|₹|EUR|€|GBP|£|CAD|AUD|\$)?\s*([\d,]+(?:\.\d+)?)\s*)?(?:per\s*|an?\s+|\/\s*|\s*)(hourly|hour|hr|h|annum|annual(?:ly)?|yearly|year|yr|monthly|month|mo)\b/ig
  ];
  for (const [i,pattern] of patterns.entries()) {
    for (const m of source.matchAll(pattern)) {
      const prefix = source.slice(Math.max(0,m.index-45),m.index);
      if (/(?:up to|upto|at most|maximum|max\.?|estimated|potential|bonus|commission|incentive|stipend|OTE|less than|below|to|[-+])\s*[:=]?\s*(?:₹|INR)?\s*$/i.test(prefix)) return null;
      const low = Number(m[i+1].replace(/,/g,''));
      if (m[i+2] && Number(m[i+2].replace(/,/g,''))<low) return null;
      offers.push(i ? [low,m[1].toUpperCase(),m[4]] : [low*100000,'INR','annual']);
    }
  }
  let result = null;
  for (let [amount,cur,unit] of offers) {
    if (cur==='$') cur = currency || (/\b(United States|USA|US)\b/i.test(loc)?'USD':'');
    cur = ({'₹':'INR','US$':'USD','£':'GBP','€':'EUR'})[cur] || cur;
    if (!cur || !(amount>0)) return null;
    const usd = cur==='USD' ? amount : amount/fx[cur];
    const hourly = /^(hourly|hour|per-hour|hr|h|per_hour)$/i.test(unit);
    const factor = /^(annual|annually|annum|yearly|year|yr|per-year|per_year)$/i.test(unit)?1:
      /^(monthly|month|mo|per-month|per_month)$/i.test(unit)?12:0;
    const annual = (cur==='INR'?amount:usd*fx.INR)*factor;
    if (hourly ? !remote || !(usd>=SETTINGS.hourlyUSD) :
      !(annual >= (tech?SETTINGS.technicalINR:SETTINGS.otherINR))) return null;
    const offer = {rate: hourly?usd:0, pay:cur+' '+amount+' / '+unit+' minimum'};
    if (!result || (hourly && (!result.rate || usd<result.rate))) result=offer;
  }
  return result;
}

function rank_(jobs, fx, seen, now) {
  const groups = GROUPS.map(() => []);
  const local = new Set();
  const timestamp = x => typeof x==='number' ? x*(x<1e11?1000:1) : Date.parse(x);
  const india = /\b(india|hyderabad|bangalore|bengaluru|mumbai|pune|chennai|delhi|noida|gurgaon|gurugram|kolkata|ahmedabad|kochi|jaipur|coimbatore|indore|secunderabad|chandigarh|mysuru|nagpur|bhubaneswar|visakhapatnam|kerala|telangana|karnataka|maharashtra|tamil nadu|uttar pradesh|gujarat)\b/i;
  for (const j of jobs) {
    const title = clean_(j.jobTitle || j.title || j.text);
    const company = clean_(j.company_name || j.companyName || j.source);
    const url = j.absolute_url || j.hostedUrl || j.url || j.applicationLink;
    if (!title || !/^https:\/\/[a-z0-9.-]+(?:[/?#][^\s"<>]*)?$/i.test(url||'')) continue;
    const posted = timestamp(j.first_published || j.publication_date || j.createdAt || j.pubDate || j.updated_at);
    if (posted<now-SETTINGS.days*DAY || timestamp(j.expiryDate)<now) continue;
    const loc = clean_(j.locationRestrictions?.join(', ') || j.location?.name || j.categories?.location ||
      j.candidate_required_location || j.jobGeo || j.location || 'Check location');
    const hybrid = j.workplaceType==='hybrid' || /\bhybrid\b/i.test(title+' '+loc);
    const remote = !hybrid && (j.remoteFeed || j.workplaceType==='remote' ||
      /\b(remote|work from home|wfh)\b/i.test(title+' '+loc));
    if (/\b(senior|sr|mid[- ]level|intermediate|lead|principal|staff|director|head|vp|architect|manager|expert|ii|iii|iv)\b/i.test(title+' '+(j.jobLevel||''))) continue;
    const tech = !/sales engineer|mechanical|electrical|civil engineer|industrial engineer|recruit|talent acquisition|non[- ]technical|data entry/i.test(title) &&
      /machine learning|full[ -]?stack|frontend|backend|web design|computer science|systems analyst|engineer|developer|software|programmer|data |cloud|cyber|salesforce|technical|\b(sde|qa|it|sql|bi|devops|tester|ai|ml|analytics|security analyst)\b/i.test(title);
    const category = remote ? (tech?1:2) : (tech && india.test(loc)?0:-1);
    if (category<0) continue;
    const text = clean_(j.jobDescription || j.description || j.content);
    const proof = proof_(text);
    if (!proof) continue;
    const offer = pay_(j,text,tech,remote,fx,loc);
    if (!offer) continue;
    const keys = [url.split('#')[0].replace(/[?&]utm_.*/,''),[company,title,loc].join('|').toLowerCase()].map(keyFor_);
    if (keys.some(k=>local.has(k) || seen[k]>now-60*DAY)) continue;
    keys.forEach(k=>local.add(k));
    const city = /\b(bangalore|bengaluru|hyderabad|secunderabad)\b/i.test(loc)?2:/\bmumbai\b/i.test(loc)?1:0;
    const priority = /amazon|ibm|google|jp\.? morgan|jpmorgan|pwc|kpmg|deloitte|ernst & young|\bey\b/i.test(company);
    const skills = SETTINGS.skills.filter(skill => (' '+title+' '+text+' ').toLowerCase()
      .replace(/[^a-z0-9]+/g,' ').includes(' '+skill.toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ')).slice(0,6);
    const score = (remote ? (offer.rate>=SETTINGS.preferredUSD?2:offer.rate?1:0) : city)*10000 +
      (priority?500:0) + (remote && /worldwide|anywhere|india/i.test(loc)?400:0) + skills.length*3;
    groups[category].push({title,company,url,loc,proof,keys,skills,score,posted,source:j.source,...offer});
  }
  return groups.map(rows=>rows.sort((a,b)=>b.score-a.score || b.rate-a.rate ||
    (b.posted||0)-(a.posted||0)).slice(0,SETTINGS.maxPerEmail));
}

function render_(rows) {
  return rows.map(row=>'<p><a href="'+escape_(row.url)+'">'+escape_(row.title)+'</a><br>'+
    [row.company,row.loc,row.pay,'Experience evidence — '+row.proof,row.skills.join(', '),row.source]
      .filter(Boolean).map(escape_).join('<br>')+'</p>').join('') +
    '<p>Verify eligibility, work authorization and pay on the employer site.</p>'+
    '<a href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a> · '+
    '<a href="https://himalayas.app/">Himalayas</a> · <a href="https://jobicy.com/">Jobicy</a> · '+
    '<a href="https://remotive.com/">Remotive</a>';
}

function sources_(remoteDue) {
  const feeds = [];
  function add(kind, name, url, options={}) { feeds.push({kind,name,url,options}); }
  const boards = 'point72 superapp skillzinc commerceiq techgrovebybanyansoftware ethoslife zetaglobal stripe cloudflare rubrik rzr razorpaysoftwareprivatelimited skildai-careers';
  for (const id of boards.split(' ')) add('gh','Greenhouse / '+id,'https://boards-api.greenhouse.io/v1/boards/'+id+'/jobs?content=true');
  for (const id of ['modeln','keyloop','endpointclinical','brillio-2'])
    add('lever','Lever / '+id,'https://api.lever.co/v0/postings/'+id+'?mode=json');
  const him = 'https://himalayas.app/jobs/api/search?seniority=Entry-level&sort=recent';
  add('remote','Himalayas',him+'&country=IN');
  for (let i=1;i<=7;i++) add('remote','Himalayas',him+'&page='+i);
  add('remote','Jobicy','https://jobicy.com/api/jobs?count=100&geo=india');
  add('remote','Jobicy','https://jobicy.com/api/jobs?count=100');
  if (remoteDue) add('remote','Remotive','https://remotive.com/api/remote-jobs');
  for (const q of ['graduate','software development engineer I','data analyst','intern'])
    add('amazon','Amazon','https://www.amazon.jobs/en/search.json?loc_query=India&normalized_country_code%5B%5D=IND&result_limit=100&offset=0&sort=recent&base_query='+encodeURIComponent(q));
  for (const city of ['Bengaluru','Hyderabad','Mumbai','Bangalore']) {
    add('html','EY','https://careers.ey.com/ey/search/?q=Analyst&locationsearch='+city);
    add('html','Deloitte','https://southasiacareers.deloitte.com/search/?q=Analyst&locationsearch='+city);
  }
  add('html','Google','https://www.google.com/about/careers/applications/jobs/results/?location=India&target_level=EARLY');
  for (const [name,host,site,id] of [
    ['J.P. Morgan','jpmc.fa.oraclecloud.com','CX_1001','300000000289360'],
    ['KPMG','ejgk.fa.em2.oraclecloud.com','CX_3','300000000296042']
  ]) {
    for (const offset of [0,50]) add('oracle',name,'https://'+host+
      '/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber='+
      site+',locationId='+id+',limit=50,offset='+offset+',sortBy=POSTING_DATES_DESC',{site});
  }
  for (const searchText of ['India Associate','India Intern']) {
    add('wd','PwC','https://pwc.wd3.myworkdayjobs.com/wday/cxs/pwc/Global_Experienced_Careers/jobs',
      {method:'post',contentType:'application/json',payload:JSON.stringify({appliedFacets:{},limit:20,offset:0,searchText})});
  }
  return feeds;
}

// Detail URLs are built from fixed employer domains. Never fetch an arbitrary application link.
function parse_(s,t) {
  const root = s.url.split('/').slice(0,3).join('/');
  const job = (title,location,url,detail) => ({title,location,url,detail,companyName:s.name});
  if (s.kind==='html') {
    const rows=[];
    if (s.name==='Google') {
      for (const part of t.split(/<h3 class="QJPWVe">/).slice(1)) {
        const path=part.match(/href="(jobs\/results\/[\w-]+)/);
        if (!path) continue;
        const text=clean_(part.slice(0,path.index));
        if (!/\bEarly\b/.test(text) || !text.includes('India')) continue;
        const cities=[...new Set(text.match(/Bengaluru|Bangalore|Hyderabad|Mumbai|Gurugram|Pune|Chennai|Delhi|Noida/ig)||[])];
        const url=root+'/about/careers/applications/'+path[1];
        rows.push(job(clean_(part.split('</h3>')[0]),cities.concat('India').join(', '),url,url));
      }
    } else {
      for (const row of t.match(/<tr[^>]*class="data-row[^>]*>[\s\S]*?<\/tr>/ig)||[]) {
        const m=row.match(/<a[^>]*href="(\/(?:ey\/)?job\/[^"?]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!m) continue;
        const loc=row.match(/class="jobLocation"[^>]*>([^<]+)/i)?.[1]||m[1].split('/job/')[1].split('-')[0];
        const url=root+m[1].replace(/&amp;/g,'&');
        rows.push(job(clean_(m[2]),clean_(loc)+', India',url,url));
      }
    }
    return rows;
  }
  const data=JSON.parse(t);
  if (s.kind==='oracle') return data.items[0].requisitionList.filter(j=>j.PrimaryLocationCountry==='IN').map(j=>({
    ...job(j.Title,j.PrimaryLocation+', India',root+'/hcmUI/CandidateExperience/en/sites/'+s.options.site+'/job/'+j.Id,
      root+'/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?onlyData=true&finder=ById;Id='+encodeURIComponent(j.Id)),
    pubDate:j.PostedDate,expiryDate:j.PostingEndDate
  }));
  if (s.kind==='wd') return data.jobPostings.filter(j=>j.externalPath?.startsWith('/job/')).map(j=>
    job(j.title.replace(/_/g,' '),j.locationsText,root+'/en-US/Global_Experienced_Careers'+j.externalPath,
      root+'/wday/cxs/pwc/Global_Experienced_Careers'+j.externalPath));
  if (s.kind==='amazon') return data.jobs.filter(j=>j.description && (j.country_code==='IN'||/^IN,/.test(j.location))).map(j=>({
    ...job(j.title,j.city+', India',root+j.job_path),pubDate:j.posted_date,
    description:[j.basic_qualifications,j.description,j.preferred_qualifications].join(' ')
  }));
  if (s.kind==='lever') return data.map(j=>({...j,description:[j.descriptionPlain,
    ...(j.lists||[]).map(x=>x.content),j.additionalPlain].join(' ')}));
  return data.jobs.map(j=>({...j,remoteFeed:s.kind==='remote'}));
}

function detail_(j,t) {
  if (j.kind==='wd') return JSON.parse(t).jobPostingInfo?.jobDescription;
  if (j.kind==='oracle') {
    const data=JSON.parse(t).items[0];
    if (!data || String(data.Id)!==j.url.split('/').pop()) return '';
    return [data.ExternalDescriptionStr,data.ExternalQualificationsStr,data.ExternalResponsibilitiesStr].join(' ');
  }
  for (const m of t.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/ig)) {
    try {
      const obj=JSON.parse(m[1]);
      const entry=[].concat(obj['@graph']||obj).find(y=>y['@type']==='JobPosting');
      if (entry) return [entry.description,entry.qualifications,entry.experienceRequirements?.description].join(' ');
    } catch (e) { continue; }
  }
  return t.match(/<span[^>]*itemprop="description"[^>]*>([\s\S]*?)<\/span>\s*<\/div>/i)?.[1] || '';
}

function fetchBatch_(requests) {
  try { return UrlFetchApp.fetchAll(requests); }
  catch (e) {
    return requests.map(({url,...options})=>{
      try { return UrlFetchApp.fetch(url,options); }
      catch (err) { return null; }
    });
  }
}

function collect_(remoteDue) {
  const sources=sources_(remoteDue), jobs=[], pending=new Map();
  const cache=CacheService.getScriptCache();
  for (let i=0; i<sources.length; i+=5) {
    const batch=sources.slice(i,i+5);
    const responses=fetchBatch_(batch.map(s=>({url:s.url,muteHttpExceptions:true,
      ...(s.kind==='wd'?s.options:{})})));
    responses.forEach((r,n)=>{
      const s=batch[n];
      try {
        if (!r || r.getResponseCode()!==200) throw Error('Unavailable');
        for (const row of parse_(s,r.getContentText())) {
          const j={...row,source:s.name,kind:s.kind};
          if (['html','wd','oracle'].includes(s.kind)) {
            if (j.detail && !/\b(senior|lead|manager|director|principal|staff|sr)\b/i.test(j.title))
              pending.set(j.detail,j);
          } else jobs.push(j);
        }
      } catch (e) { console.log('Skipped source '+s.name); }
    });
  }
  const tasks=[...pending.values()].map(j=>({...j,cacheKey:'jd'+keyFor_(j.detail)}));
  const saved=tasks.length?cache.getAll(tasks.map(j=>j.cacheKey)):{};
  const queue=[];
  for (const j of tasks) {
    if (saved[j.cacheKey]) jobs.push({...j,description:saved[j.cacheKey]});
    else queue.push(j);
  }
  // Rotate detail requests to limit runtime and daily fetch usage.
  const start=Math.floor(Date.now()/900000)*24%Math.max(1,queue.length);
  const selected=queue.slice(start).concat(queue.slice(0,start)).slice(0,24);
  for (let i=0; i<selected.length; i+=8) {
    const batch=selected.slice(i,i+8);
    fetchBatch_(batch.map(j=>({url:j.detail,muteHttpExceptions:true,followRedirects:false}))).forEach((r,n)=>{
      const j=batch[n];
      try {
        if (!r || r.getResponseCode()!==200) return;
        const description=detail_(j,r.getContentText());
        if (!description || description.length<180) return;
        jobs.push({...j,description});
        if (description.length<22000) cache.put(j.cacheKey,description,10800);
      } catch (e) { console.log('Skipped detail for '+j.source); }
    });
  }
  return jobs;
}
