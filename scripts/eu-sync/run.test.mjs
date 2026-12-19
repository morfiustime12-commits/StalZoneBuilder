import assert from 'node:assert/strict'
import {test} from 'node:test'
import {collect} from './run.mjs'
import {maintain,waiting} from './cadence.mjs'
import catalog from './catalog.json' with {type:'json'}
const ids=Object.values(catalog).flat()
const at=Date.now()
const lot={amount:1,buyoutPrice:300,endTime:new Date(at+60000).toISOString()}
test('retry the oldest failed ID before the rest of the catalog',async()=>{
	const order=[]
	const stats=await collect(['a','b','c'],async id=>{
		order.push(id)
		if(order.length===1)throw Error('upstream')
		return {at,lots:[]}
	},async()=>{},Infinity,{spacing:0,concurrency:1})
	assert.deepEqual(order,['a','a','b','c'])
	assert.equal(stats.saved,3)
})
test('a slow request cannot keep completed quotes out of Neon',async()=>{
	const saved=[]
	let release
	const blocked=new Promise(resolve=>{release=resolve})
	const stats=await collect(['fast','slow'],async id=>{
		if(id==='slow')await blocked
		return {at,lots:[]}
	},async rows=>{
		saved.push(rows.map(r=>r.id))
		release()
	},Infinity,{spacing:0,flushMs:10})
	assert.equal(stats.saved,2)
	assert.deepEqual(saved,[['fast'],['slow']])
})
test('a failed Neon batch cannot be counted as a complete refresh',async()=>{
	const stats=await collect(['a','b'],async()=>({at,lots:[]}),async()=>{throw Error('database')},Infinity,{spacing:0,writeRetryMs:0})
	assert.equal(stats.saved,0)
	assert.equal(stats.missing,2)
})
test('a transient write failure retries the same observation, not the auction request',async()=>{
	let fetched=0
	const attempts=[]
	const stats=await collect(['a'],async()=>{fetched++;return {at,lots:[]}},async rows=>{
		attempts.push(rows[0].at)
		if(attempts.length===1)throw Error('network')
	},Infinity,{spacing:0,writeRetryMs:0})
	assert.equal(fetched,1)
	assert.deepEqual(attempts,[at,at])
	assert.equal(stats.saved,1)
})
test('a recovered pass resets the error streak and allows handoff',async()=>{
	const passes=[false,true,false,true]
	let renewals=0
	const result=await maintain({passes:4,now:()=>0,wait:async()=>{},queued:async()=>false,
		run:()=>passes.shift(),renew:()=>renewals++})
	assert.equal(result,0)
	assert.equal(renewals,1)
	assert.equal(passes.length,0)
})
test('delayed events are covered every 240s from start, then a pending run takes over',async()=>{
	let clock=0
	const starts=[]
	const failed=await maintain({
		now:()=>clock,wait:async ms=>{clock+=ms},
		run:()=>{starts.push(clock);clock+=210000;return true},
		queued:async()=>{clock+=1000;return starts.length===3}
	})
	assert.equal(failed,0)
	assert.deepEqual(starts,[0,240000,480000])
	assert.ok(waiting([{head_branch:'main',run_number:12,status:'pending'}],11))
	assert.ok(!waiting([{head_branch:'main',run_number:10,status:'pending'},
		{head_branch:'main',run_number:12,status:'completed'}],11))
})
test('bounded coverage, one-shot checks and persistent errors',async()=>{
	let count=0
	const options={now:()=>0,wait:async()=>{},queued:async()=>false,run:()=>{count++;return true}}
	await maintain({...options,passes:1})
	assert.equal(count,1)
	await maintain(options)
	assert.equal(count,16)
	assert.equal(await maintain({...options,run:()=>false}),2)
})
test('one automatic handoff after a successful window only, no duplicate if queued',async()=>{
	let renewals=0,clock=0
	const options={now:()=>clock,wait:async ms=>{clock+=ms},queued:async()=>false,
		run:()=>{clock+=180000;return true},renew:()=>renewals++}
	await maintain({...options,passes:1})
	assert.equal(clock,190000)
	assert.equal(renewals,1)
	await maintain(options)
	assert.equal(clock,190000+14*240000+190000)
	assert.equal(renewals,2)
	await maintain({...options,passes:1,queued:async()=>true})
	await maintain({...options,passes:1,run:()=>false})
	assert.equal(renewals,2)
})
test('one request per catalog item, including empty results, with quality classes',async()=>{
	const written=new Map()
	const stats=await collect(ids,async id=>({at,lots:id===ids[0]?[{...lot,additional:{qlt:1}}]:[]}),
		async rows=>rows.forEach(row=>written.set(row.id,row.prices)),Infinity,{spacing:0})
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
	},async rows=>saved.push(...rows),Infinity,{spacing:0,concurrency:1})
	assert.ok(stats.missing>0)
	assert.equal(saved.length,0)
	assert.ok(!saved.some(row=>row.id===ids[0]))
})
test('two bounded retries for transient failures, no overwrite after repeated failure',async()=>{
	const saved=[],calls=[]
	const stats=await collect(['a','b'],async id=>{
		calls.push(id)
		if(id==='b'||calls.length===1)throw Error('upstream')
		return {at,lots:[lot]}
	},async rows=>saved.push(...rows),Infinity,{spacing:0})
	assert.deepEqual(stats,{saved:1,failed:1,missing:1,retried:2})
	assert.deepEqual(saved.map(r=>r.id),['a'])
	assert.equal(calls.length,5)
})
