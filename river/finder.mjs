import {norm,search,query} from './core.mjs'
const $=id=>document.getElementById(id), year=new Date().getFullYear(),labels=['Hardcover Fiction','Hardcover Nonfiction'],archive=d=>'https://www.hawes.com/'+d.slice(0,4)+'/'+d+'.pdf'
const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
for(let k of ['start','end'])for(let y=year;y>=2015;y--){$(k).add(new Option(y,y))}
for(let [k,v] of Object.entries(read('prefs')||{}))if(['start','end','list','period','topic','sort'].includes(k))$(k).value=v
const old=read('prefs')
if(old?.rolling){$('end').value=year;$('start').value=year-old.span}
function dates(){
 let out=[],d=new Date(),min=+$('start').value,max=+$('end').value
 if(min>max)return []
 if(+$('period').value) min=Math.max(2015,max-1)
 for(let day=new Date(Date.UTC(max,11,31));day.getUTCFullYear()>=min;day.setUTCDate(day.getUTCDate()-1)){
 if(day<=d&&day.getUTCDay()===0)out.push(day.toISOString().slice(0,10))
 }
 return out.slice(0,+$('period').value||out.length)
}
let ac,books=[],log=[],checks=0,done=0,partial=0,missed=[],busy=false
async function api(path){
 const r=await fetch(path,{cache:'no-store',signal:AbortSignal.any([ac.signal,AbortSignal.timeout(65000)])})
 if(!r.ok)throw Error(String(r.status))
 return r.json()
}
function week(date){return api('week?date='+date)}
function el(tag,text,parent){let e=document.createElement(tag);e.textContent=text;parent.append(e);return e}
function link(p,t,url){let a=el('a',t,p);a.href=url;a.target='_blank';a.rel='noopener';return a}
function synopsis(parent,b){
 const text=b.desc?.trim()
 const line=el('p',text||'',parent)
 line.className='synopsis'
 if(!text)link(line,'Look up the book description ↗','https://books.google.com/books?q='+encodeURIComponent(b.title+' '+b.author))
}
function describe(b){$('title').textContent=b.title;$('author').textContent=b.author;$('description').textContent=b.desc||'See the source list for more details.';$('source').href=archive(b.date);$('info').showModal()}
function render(){
 let view=books.filter(b=>norm(b.title+' '+b.author+' '+b.desc).includes(norm($('q').value))&&new RegExp($('topic').value,'i').test(b.title+' '+b.desc))
 view.sort((a,b)=>[a.rank-b.rank,b.n-a.n,a.title.localeCompare(b.title),b.date.localeCompare(a.date)][$('sort').selectedIndex]||b.date.localeCompare(a.date))
 let ok=view.filter(b=>b.n>0),zero=view.filter(b=>b.n===0).length
 $('stats').textContent=ok.length+' available titles · '+ok.reduce((s,b)=>s+b.n,0)+' copies'
 $('other').textContent=zero+' with no available copies · '+(view.length-ok.length-zero)+' unverified'
 $('rows').replaceChildren();$('missing').replaceChildren()
 for(let b of view){
 if(!b.n){let p=el('div',b.n===0?'No available copies · ':'Unverified · ',$('missing'));link(p,b.title+' / '+b.author,query([b]));synopsis(p,b);continue}
 let tr=el('tr','',$('rows')),td=el('td','',tr),a=el('button',b.title,td);a.className='book';a.onclick=()=>describe(b);el('small',b.author,td);synopsis(td,b)
 el('td',labels[b.cat],tr);td=el('td','#'+b.rank,tr);link(td,' '+b.date,archive(b.date));el('td',b.n+' in stock',tr)
 td=el('td','',tr);link(td,'Find shelf ↗',search(b.editions.filter(e=>e.n).map(e=>'CN='+e.id).join(' OR ')))
 }
 $('summary').textContent=done+' weeks read · '+books.length+' distinct titles · '+checks+' matched to print records'
 $('error').textContent=[partial?partial+' incomplete weeks included.':'',missed.length?'Missing weeks ('+missed.length+') '+missed.join(', '):'',...log].join(' ')
}
async function run(){
 if(busy)return
 let ds=dates(),cat=+$('list').value
 if(!ds.length){$('status').textContent='Choose a start year no later than the end year.';return}
 busy=true;ac=new AbortController();books=[];checks=done=partial=0;missed=[];log=[]
 let prefs={};for(let k of ['start','end','list','period','topic','sort'])prefs[k]=$(k).value
 prefs.rolling=+prefs.end===year;prefs.span=prefs.end-prefs.start;save('prefs',prefs)
 for(let e of $('controls').elements)e.disabled=e.id!=='stop'
 const progress=$('progress'),status=$('status'),seen=new Map()
 progress.hidden=false;progress.max=ds.length;progress.value=0;render()
 try{
 for(let [i,d] of ds.entries()){
 ac.signal.throwIfAborted();status.textContent='Reading '+d+' · week '+(i+1)+' of '+ds.length
 try{
 let pair=await week(d),lists=cat===2?pair:[pair[cat]]
 if(!lists.flat().length)throw Error()
 done++;if(lists.some(a=>a.length!==15))partial++
 for(const b of lists.flat()){
  const old=seen.get(b.key)
  const best=!old||b.rank<old.rank?b:old
  if(!best.desc?.trim())best.desc=old?.desc?.trim()||b.desc||''
  seen.set(b.key,best)
 }
 }catch(e){ac.signal.throwIfAborted();missed.push(d);if(['403','429'].includes(e.message)){log.push('Archive requests paused. Try again later.');break}}
 progress.value=i+1
 if(i%5===0||i===ds.length-1){books=[...seen.values()];render()}
 }
 books=[...seen.values()];progress.max=Math.max(books.length,1);progress.value=0
 let failures=0
 for(let i=0;i<books.length;i+=6){
 ac.signal.throwIfAborted()
 let batch=books.slice(i,i+6)
 status.textContent='Checking Indian River · '+(i+1)+'–'+(i+batch.length)+' of '+books.length+' titles'
 try{
 const results=await api('copies?'+batch.map(b=>'id='+b.id).join('&'))
 for(let [index,b] of batch.entries()){if(!results[index].length)continue;b.editions=results[index];b.n=b.editions.reduce((s,r)=>s+r.n,0);checks++}
 failures=0
 }catch(e){ac.signal.throwIfAborted();if(!log.includes("Some catalog checks failed."))log.push("Some catalog checks failed.");if(++failures>=3||['429','403'].includes(e.message)){log.push('Catalog checks paused. Retry later.');break}}
 progress.value=i+batch.length;render()
 }
 status.textContent=(done===0?'No lists loaded':checks===0?'No print copies verified':log.length||missed.length||partial?'Partial results':'Search finished')+' · '+new Date().toLocaleString()+' · '+ds.at(-1)+' to '+ds[0]
 }catch(e){status.textContent=ac.signal.aborted?'Stopped · results are incomplete':'Search interrupted. Try again.'}
 finally{busy=false;progress.hidden=true;for(let e of $('controls').elements)e.disabled=e.id==='stop';render()}
}
$('controls').onsubmit=e=>{e.preventDefault();run()};$('stop').onclick=()=>ac.abort()
for(let id of ['q','topic','sort'])$(id).oninput=()=>{render();if(id!=='q')save('prefs',{...read('prefs'),[id]:$(id).value})}
for(let id of ['start','end'])$(id).onchange=()=>{$('period').value='0'}
$('print').onclick=()=>window.print()
run()
