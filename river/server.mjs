import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {page,norm,query,records,root} from './core.mjs'

const assets=new Map(['index.html','finder.mjs','core.mjs'].map(name=>[name,readFileSync(new URL(name,import.meta.url))]))
const weeks=new Map(), matches=new Map(), known=new Map(), pending=new Map()
const digest=s=>createHash('sha256').update(s).digest('hex').slice(0,24)
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let active=0,nextStart=0
async function limit(key,fn){
 if(pending.has(key))return pending.get(key)
 if(active>=6)throw Error('busy')
 active++
 const wait=Math.max(0,nextStart-Date.now())
 nextStart=Date.now()+wait+300
 const p=delay(wait).then(fn).finally(()=>{pending.delete(key);active--})
 pending.set(key,p)
 return p
}
function remember(b){
 const id=digest(b.key)
 known.set(id,{title:b.title,first:b.first,surname:b.surname,key:b.key})
 return {...b,id}
}
async function load(date){
 if(weeks.has(date))return weeks.get(date)
 return limit(date,async()=>{
  const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs')
  const response=await fetch('https://www.hawes.com/'+date.slice(0,4)+'/'+date+'.pdf',{signal:AbortSignal.timeout(18000)})
  if(!response.ok)throw Error(String(response.status))
  const bytes=new Uint8Array(await response.arrayBuffer())
  if(bytes.length>2500000)throw Error('oversize')
  const doc=await pdf.getDocument({data:bytes,isEvalSupported:false,disableFontFace:true}).promise
  try{
   const pair=[]
   for(let i=0;i<2;i++){
    const items=(await(await doc.getPage(i+1)).getTextContent()).items.filter(s=>s.str)
    const heading=norm(items.slice(0,24).map(x=>x.str).join(' '))
    const expected=norm(new Date(date+'T12:00Z').toLocaleDateString('en-US',{dateStyle:'long',timeZone:'UTC'}))
    if(!heading.includes(expected)||!heading.replaceAll(' ','').includes(i?'nonfiction':'fiction'))throw Error('heading')
    pair.push(page(items,date,i).map(remember))
   }
   if(pair.every(a=>a.length===15&&a.every((b,i)=>b.rank===i+1)))weeks.set(date,pair)
   return pair
  }finally{await doc.destroy()}
 })
}
export async function catalog(batch){
 // Each batch has a fresh anonymous Polaris cookie jar. Never forward visitor cookies.
 const cookies=new Map(),signal=AbortSignal.timeout(24000)
 async function read(url){
  for(let hop=0;hop<6;hop++){
   if(new URL(url).origin!==new URL(root).origin)throw Error('unexpected redirect')
   const headers={cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')}
   const res=await fetch(url,{redirect:'manual',headers,signal})
   for(let line of res.headers.getSetCookie()){
    const [k,...v]=line.split(';')[0].split('=')
    cookies.set(k,v.join('='))
   }
   if(res.status>=300&&res.status<400&&res.headers.has('location')){
    url=new URL(res.headers.get('location'),url).href
    await res.body?.cancel()
    continue
   }
   if(!res.ok)throw Error(String(res.status))
   return res.text()
  }
  throw Error('redirects')
 }
 await read(query(batch))
 const raw=await read(root+'components/ajaxResults.aspx?page=1&hpp=50')
 if(!/content-module--search-result|no titles found/i.test(raw))throw Error('catalog')
 return records(raw,batch)
}
async function available(ids){
 const now=Date.now()
 const missing=ids.filter(id=>!(matches.get(id)?.until>now))
 if(missing.length)await limit('lookup'+missing.join(),async()=>{
  const result=await catalog(missing.map(id=>known.get(id)))
  for(let id of missing)matches.set(id,{until:Date.now()+90000,items:result.get(known.get(id).key)||[]})
 })
 return ids.map(id=>matches.get(id).items)
}
export async function river(req,res){
 const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
 try{
 const url=new URL(req.url,'https://wayan.com')
 if(req.method!=='GET')return send(405,{})
 if(url.pathname==='/indian-river'){res.writeHead(302,{Location:'/indian-river/'});res.end();return}
 const route=url.pathname.slice('/indian-river/'.length)||'index.html'
 if(assets.has(route)){
  res.writeHead(200,{'Content-Type':route.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'",'Cache-Control':'no-cache'})
  res.end(assets.get(route));return
 }
 const date=url.searchParams.get('date'), ids=url.searchParams.getAll('id')
 if(route==='week'&&/^20\d\d-\d\d-\d\d$/.test(date)&&date>='2015-01-01'&&new Date(date)<=new Date()&&new Date(date).getUTCDay()===0&&new Date(date).toISOString().startsWith(date))
  return send(200,await load(date))
 if(route==='copies'&&ids.length>0&&ids.length<=6&&ids.every(id=>known.has(id)))return send(200,await available(ids))
 return send(400,{error:'Unknown date or book. Refresh the search.'})
 }catch(e){send(e.message==='busy'||e.message==='429'?429:e.message==='404'?404:502,{error:'Source unavailable'})}
}
