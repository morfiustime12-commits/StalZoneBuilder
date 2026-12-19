import {neon} from '@neondatabase/serverless'
import {randomUUID} from 'node:crypto'
import {configured,fetchLots,scheduledInterval,scheduledConcurrency} from '../../src/lib/auction.ts'
import {groupLots} from '../../src/lib/euLots.ts'
import catalog from './catalog.json' with {type:'json'}

const articles=Object.values(catalog).flat()
const artifacts=new Set(catalog.artefacts)
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))

// Dispatch at the EXBO rate, leaving unsent IDs in this queue so a retry
// can use the next free slot. Keep persistence independent of slow downloads.
export async function collect(ids,load,save,deadline,{
	spacing=scheduledInterval,concurrency=scheduledConcurrency,flushMs=3000,writeRetryMs=600,diagnostics
}={}){
	const queue=ids.slice()
	const retries=new Map()
	const active=new Set()
	let failed=0,saved=0,stop=false
	let entries=[],timer,writes=Promise.resolve()
	function flush(){
		clearTimeout(timer)
		if(!entries.length)return
		const batch=entries
		entries=[]
		writes=writes.then(async()=>{
			try{
				await save(batch)
				saved+=batch.length
			}catch{
				if(diagnostics)diagnostics.writeRetries++
				await sleep(writeRetryMs)
				try{
					await save(batch)
					saved+=batch.length
				}catch{
					failed+=batch.length
					stop=true
				}
			}
		})
	}
	async function fetchOne(id){
		const sent=Date.now()
		try{
			const {lots,at}=await load(id)
			entries.push({id,prices:groupLots(id,artifacts.has(id),lots,at),at})
			if(entries.length===1)timer=setTimeout(flush,flushMs)
			if(entries.length>=8)flush()
		}catch(e){
			if(diagnostics){
				if(e.name==='TimeoutError')diagnostics.timeouts++
				else if(e.message==='limit')diagnostics.limits++
				else if(e.message==='auth')diagnostics.authErrors++
				else diagnostics.otherErrors++
			}
			const n=retries.get(id)??0
			if(e.message==='limit'||e.message==='auth'){
				stop=true
				failed++
			}else if(n<2){
				retries.set(id,n+1)
				queue.unshift(id)
			}else failed++
		}finally{
			if(diagnostics)diagnostics.maxFetchMs=Math.max(diagnostics.maxFetchMs,Date.now()-sent)
		}
	}
	while(!stop&&Date.now()<deadline&&(queue.length||active.size)){
		if(!queue.length||active.size>=concurrency){
			await Promise.race(active)
			continue
		}
		const task=fetchOne(queue.shift()).finally(()=>active.delete(task))
		active.add(task)
		if(spacing)await sleep(spacing)
	}
	await Promise.all(active)
	flush()
	await writes
	return {saved,failed,missing:ids.length-saved,retried:retries.size}
}

export async function main(){
	if(!process.env.DATABASE_URL||!configured()||process.env.EU_SCHEDULED!=='1')throw Error('configuration')
	if(!articles.length||new Set(articles).size!==articles.length||articles.some(id=>!/^[a-z0-9]+$/.test(id)))throw Error('catalog')
	const started=Date.now()
	const deadline=started+230000
	const sql=neon(process.env.DATABASE_URL)
	const owner=randomUUID()
	// Share the lease with the Builder web process. Expiration also handles cancelled jobs.
	for(;;){
		const rows=await sql`insert into public.builder_eu_refresh(owner,until_at) values(${owner},now()+interval '5 minutes')
			on conflict(singleton) do update set owner=excluded.owner,until_at=excluded.until_at
			where builder_eu_refresh.until_at<=now() returning owner`
		if(rows.length)break
		if(Date.now()>deadline-200000)throw Error('busy')
		await sleep(5000)
	}
	let cooldown=0
	try{
		const current=await sql`select item_id,extract(epoch from checked_at)*1000 as ts from public.builder_eu_prices`
		const ages=new Map(current.map(row=>[row.item_id,Number(row.ts)]))
		// Oldest first to recover missed positions after a transient failure.
		const ids=[...articles].sort((a,b)=>(ages.get(a)??0)-(ages.get(b)??0))
		let maxGap=0,maxAge=0,maxWriteDelay=0,late=0
		const diagnostics={timeouts:0,limits:0,authErrors:0,otherErrors:0,writeRetries:0,maxFetchMs:0}
		const result=await collect(ids,fetchLots,async entries=>{
			const written=await sql`insert into public.builder_eu_prices(item_id,prices,checked_at)
				select id,prices,to_timestamp(at/1000.0) from jsonb_to_recordset(${JSON.stringify(entries)}::jsonb) as t(id text, prices jsonb, at bigint)
				on conflict(item_id) do update set prices=excluded.prices,checked_at=excluded.checked_at
				where builder_eu_prices.checked_at<excluded.checked_at returning item_id`
			if(written.length!==entries.length){
				// A lost acknowledgement or a newer manual check can make the
				// guarded upsert skip a row. Verify it without rewriting its time.
				const expected=entries.map(({id,at})=>({id,at}))
				const [verified]=await sql`select count(*)::int as n
					from jsonb_to_recordset(${JSON.stringify(expected)}::jsonb) as t(id text, at bigint)
					join public.builder_eu_prices p on p.item_id=t.id and p.checked_at>=to_timestamp(t.at/1000.0)`
				if(verified.n!==entries.length)throw Error('write count mismatch')
			}
			const now=Date.now()
			for(const {id,at} of entries){
				maxWriteDelay=Math.max(maxWriteDelay,now-at)
				const previous=ages.get(id)
				if(!previous)continue
				maxGap=Math.max(maxGap,at-previous)
				maxAge=Math.max(maxAge,now-previous)
				if(now-previous>300000)late++
			}
		},deadline,{diagnostics})
		console.log('EU',result)
		console.log('EU requests',JSON.stringify(diagnostics))
		console.log('EU freshness (ms)',JSON.stringify({elapsed:Date.now()-started,maxGap,maxAge,maxWriteDelay,late}))
		if(late)console.warn('::warning::EU items older than 5 minutes before write: '+late)
		if(result.missing){
			cooldown=30
			throw Error('incomplete')
		}
	}finally{
		await sql`update public.builder_eu_refresh set until_at=now()+(${cooldown} * interval '1 second') where owner=${owner}`
	}
}
if(import.meta.main)main().catch(e=>{
	const known=['configuration','catalog','busy','incomplete']
	console.error('EU sync failed',known.includes(e.message)?e.message:'database or network error')
	process.exitCode=1
})
