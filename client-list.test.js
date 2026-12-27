import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// Extract the pure selector from the single-file browser bundle, without mounting React or touching the DOM.
const source = readFileSync(new URL('./client.js',import.meta.url),'utf8')
const instrumented = source.replace("    return { inject: ['slots', 'locale'], apply(ctx)","    return { requestList, inject: ['slots', 'locale'], apply(ctx)")
let requestList
runInNewContext(instrumented,{window:{__ModuleLoader__:{load:({factory}) => { ({requestList} = factory(() => ({}))) }}}})

test('first 20 rows, next 20 and clamped last page; active requests ignore the historical time filter', () => {
  const now = 1_900_000_000_000
  const requests = {active:[{id:'old-active',startedAt:now - 3600000}], recent:Array.from({length:42},(_,i) => ({id:`r-${i}`,endedAt:now - i*30000}))}
  const first = requestList(requests,now,30,true,0)
  assert.equal(first.pages,3); assert.equal(first.pageRows.length,20); assert.equal(first.pageRows[0].id,'r-0')
  const second = requestList(requests,now,30,true,1)
  assert.equal(second.pageRows.length,20); assert.equal(second.pageRows[0].id,'r-20')
  const last = requestList(requests,now,30,true,99)
  assert.equal(last.currentPage,2); assert.equal(last.pageRows.length,2); assert.equal(last.pageRows[0].id,'r-40')
  const narrow = requestList(requests,now,1,true,2)
  assert.equal(narrow.pages,1); assert.equal(narrow.currentPage,0); assert.equal(narrow.pageRows.length,3)
  assert.equal(requestList(requests,now,1,false,0).pageRows[0].id,'old-active')
})
