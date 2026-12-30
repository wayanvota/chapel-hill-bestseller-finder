export const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim()
export function page(items,date,cat){
 let groups=[],g
 for(let {str,transform:t} of items){
  let x=t[4],v=str.trim()
  if(!v)continue
  if(x<86&&/^\d{1,2}$/.test(v)){g={rank:+v,parts:[]};groups.push(g)}
  else if(g&&x>=86&&x<480&&t[5]>43)g.parts.push(v)
 }
 return groups.flatMap(({rank,parts})=>{
 let s=parts.join(' ').replace(/\s+([.,)])/g,'$1').replace(/\( /g,'(').replace(/\s*-\s*/g,'-')
 let m=s.match(/^(.+?),\s*(?:by|edited by)\s+(.+?)[.,]\s*\((.+?)\)\s*(.*)$/i)
 if(!m||rank<1||rank>20)return []
 let [,title,author,pub,desc]=m
 let first=author.split(/ with | and |,| as /i)[0].replace(/\s+(Jr\.?|III|II)$/i,'').trim(),surname=first.split(/\s+/).pop()
 return [{title,author,desc,date,rank,cat,surname,first,key:norm(title)+'|'+norm(first)}]
 })
}
export const root='https://libcat.ircgov.com/polaris/search/'
export function search(q){return root+'searchresults.aspx?ctx=1.1033.0.0.1&type=Boolean&term='+encodeURIComponent(q)+'&by=KW&sort=RELEVANCE&limit=&query=&page=0'}
export const clause=b=>'(TI="'+norm(b.title).slice(0,74)+'" AND AU='+norm(b.surname).split(' ').pop()+')'
export const query=bs=>search('('+bs.map(clause).join(' OR ')+') AND TOM=bks')
export const cn=id=>search('CN='+id)
const clean=s=>norm(s).replace(/^(the|a|an) /,'')
export function records(raw,books){
 let found=new Map()
 for(let part of raw.split('content-module--search-result').slice(1)){
 if(!/alt="Book"/i.test(part)||/Description:.{0,300}(large print|ebook|audio disc)/i.test(part))continue
 const grab=re=>(part.match(re)?.[1]||'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&#39;/g,"'").trim()
 let title=grab(/nsm-e135">(.+?)<\/a>/i),author=grab(/nsm-e118">(.+?)<\/a>/i),id=grab(/title\.aspx[^"]*?cn=(\d+)"/i)
 let count=part.replace(/<[^>]*>/g,' ').match(/System Availability:\s*(\d+)\s*\(of (\d+)\)/i)
 if(!id||!count||+count[1]>+count[2]||!part.includes('bibid='+id+'&'))continue
 for(let b of books){
 let a=norm(author).split(' '),first=norm(b.first).split(' ')[0]
 if(![title,title.split(/\s+:\s+/)[0],title.split(/\s+\/\s+/)[0]].some(t=>clean(t)===clean(b.title))||!(norm(author)+' ').startsWith(norm(b.surname)+' ')||!a.some(w=>w===first||first.length===1&&w.startsWith(first)))continue
 const old=found.get(b.key)||[]
 if(!old.some(r=>r.id===id))old.push({id,n:+count[1]})
 found.set(b.key,old)
 }
 }
 return found
}
