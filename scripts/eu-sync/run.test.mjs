import assert from 'node:assert/strict'
import {test} from 'node:test'
import {collect} from './run.mjs'
import {maintain,waiting} from './cadence.mjs'
import catalog from './catalog.json' with {type:'json'}
const ids=Object.values(catalog).flat()
const at=Date.now()
const lot={amount:1,buyoutPrice:300,endTime:new Date(at+60000).toISOString()}
test('delayed events are covered every 300s from start, then a pending run takes over',async()=>{
	let clock=0
	const starts=[]
	const failed=await maintain({
		now:()=>clock,wait:async ms=>{clock+=ms},
		run:()=>{starts.push(clock);clock+=210000;return true},
		queued:async()=>{clock+=1000;return starts.length===3}
	})
	assert.equal(failed,0)
	assert.deepEqual(starts,[0,300000,600000])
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
	assert.equal(count,13)
	assert.equal(await maintain({...options,run:()=>false}),2)
})
test('one automatic handoff after a successful window only, no duplicate if queued',async()=>{
	let renewals=0,clock=0
	const options={now:()=>clock,wait:async ms=>{clock+=ms},queued:async()=>false,
		run:()=>{clock+=200000;return true},renew:()=>renewals++}
	await maintain({...options,passes:1})
	assert.equal(clock,270000)
	assert.equal(renewals,1)
	await maintain(options)
	assert.equal(clock,270000+11*300000+270000)
	assert.equal(renewals,2)
	await maintain({...options,passes:1,queued:async()=>true})
	await maintain({...options,passes:1,run:()=>false})
	assert.equal(renewals,2)
})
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
