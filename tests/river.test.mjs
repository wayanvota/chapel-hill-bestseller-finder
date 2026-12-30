import test from 'node:test'
import assert from 'node:assert/strict'
import {page,records,query} from '../river/core.mjs'
const item=(x,str)=>({str,transform:[0,0,0,0,x,555]})
const books=page([item(60,'1'),item(99,'EXAMPLE, by Jo Smith. (Press.) Description.'),item(495,'4')],'2026-12-27',1)
test('PDF rank and author survive unrelated columns',()=>{
 assert.equal(books[0].desc,'Description.')
 assert.equal(books[0].rank,1)
 assert.ok(decodeURIComponent(query(books)).includes('AU=smith'))
})
const record='content-module--search-result alt="Book" title.aspx?pos=1&cn=42" nsm-e135">Example : a history</a> nsm-e118">Smith, Jo</a> System Availability: 0 (of 2) bibid=42&'
test('zero copies differs from unknown or wrong format',()=>{
 const read=s=>records(s,books).get(books[0].key)
 assert.deepEqual(read(record),[{id:'42',n:0}])
 for(const s of ['','Large print','eBook'])assert.equal(read(record.replace('Book',s)),undefined)
 assert.equal(read(record.replace('Smith','Smythe')),undefined)
 assert.equal(read(record.replace('0 (of','1 (of').repeat(2)).length,1)
})
