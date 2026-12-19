import assert from 'node:assert/strict'
import {test} from 'node:test'
import {collect} from './run.mjs'
import catalog from './catalog.json' with {type:'json'}
const ids=Object.values(catalog).flat()
const at=Date.now()
const lot={amount:1,buyoutPrice:300,endTime:new Date(at+60000).toISOString()}
test('one request per catalog item, including empty results, with quality classes',async()=>{
	const written=new Map()
	const stats=await collect(ids,async id=>({at,lots:id===ids[0]?[{...lot,additional:{qlt:1}}]:[]}),
		async rows=>rows.forEach(row=>written.set(row.id,row.prices)),Infinity)
	assert.equal(stats.saved,ids.length)
	assert.equal(written.size,ids.length)
	assert.equal(written.get(ids[0]).ART_QUALITY_UNCOMMON[0].price,300)
	assert.deepEqual(written.get(catalog.armor[0]),{base:[]})
})
test('failures preserve previous prices, quota exhaustion stops the queue',async()=>{
	const saved=[]
	const stats=await collect(ids,async id=>{
		if(id===ids[0])throw Error('limit')
		return {at,lots:[]}
	},async rows=>saved.push(...rows),Infinity)
	assert.ok(stats.missing>0)
	assert.ok(saved.length<18)
	assert.ok(!saved.some(row=>row.id===ids[0]))
})
test('one retry for transient failures, no overwrite after repeated failure',async()=>{
	const saved=[],calls=[]
	const stats=await collect(['a','b'],async id=>{
		calls.push(id)
		if(id==='b'||calls.length===1)throw Error('upstream')
		return {at,lots:[lot]}
	},async rows=>saved.push(...rows),Infinity)
	assert.deepEqual(stats,{saved:1,failed:1,missing:1,retried:2})
	assert.deepEqual(saved.map(r=>r.id),['a'])
	assert.equal(calls.length,4)
})
