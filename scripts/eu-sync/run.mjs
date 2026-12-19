import {neon} from '@neondatabase/serverless'
import {randomUUID} from 'node:crypto'
import {configured,fetchLots} from '../../src/lib/auction.ts'
import {groupLots} from '../../src/lib/euLots.ts'
import catalog from './catalog.json' with {type:'json'}

const articles=Object.values(catalog).flat()
const artifacts=new Set(catalog.artefacts)
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))

export async function collect(ids,load,save,deadline){
	const queue=ids.slice()
	const retried=new Set()
	let failed=0,saved=0,stop=false
	const entries=[]
	async function flush(){
		const chunk=entries.splice(0,32)
		if(chunk.length){
			await save(chunk)
			saved+=chunk.length
		}
	}
	async function worker(){
		while(!stop&&queue.length&&Date.now()<deadline){
			const id=queue.shift()
			try{
				const {lots,at}=await load(id)
				entries.push({id,prices:groupLots(id,artifacts.has(id),lots,at),at})
			}catch(e){
				if(e.message==='limit'||e.message==='auth'){
					stop=true
					failed++
				}else if(!retried.has(id)){
					retried.add(id)
					queue.push(id)
				}else failed++
			}
			if(entries.length>=32){
				try{await flush()}catch{stop=true;failed++}
			}
		}
	}
	await Promise.all(Array.from({length:18},worker))
	while(entries.length)await flush()
	return {saved,failed,missing:ids.length-saved,retried:retried.size}
}

export async function main(){
	if(!process.env.DATABASE_URL||!configured()||process.env.EU_SCHEDULED!=='1')throw Error('configuration')
	if(!articles.length||new Set(articles).size!==articles.length||articles.some(id=>!/^[a-z0-9]+$/.test(id)))throw Error('catalog')
	const deadline=Date.now()+255000
	const sql=neon(process.env.DATABASE_URL)
	const owner=randomUUID()
	// Share the lease with the Builder web process. Expiration also handles cancelled jobs.
	for(;;){
		const rows=await sql`insert into public.builder_eu_refresh(owner,until_at) values(${owner},now()+interval '5 minutes')
			on conflict(singleton) do update set owner=excluded.owner,until_at=excluded.until_at
			where builder_eu_refresh.until_at<=now() returning owner`
		if(rows.length)break
		if(Date.now()>deadline-210000)throw Error('busy')
		await sleep(5000)
	}
	let cooldown=0
	try{
		const current=await sql`select item_id,extract(epoch from checked_at) as ts from public.builder_eu_prices`
		const ages=new Map(current.map(row=>[row.item_id,Number(row.ts)]))
		// Oldest first to recover missed positions after a transient failure.
		const ids=[...articles].sort((a,b)=>(ages.get(a)??0)-(ages.get(b)??0))
		const result=await collect(ids,fetchLots,async entries=>{
			const written=await sql`insert into public.builder_eu_prices(item_id,prices,checked_at)
				select id,prices,to_timestamp(at/1000.0) from jsonb_to_recordset(${JSON.stringify(entries)}::jsonb) as t(id text, prices jsonb, at bigint)
				on conflict(item_id) do update set prices=excluded.prices,checked_at=excluded.checked_at
				where builder_eu_prices.checked_at<excluded.checked_at returning item_id`
			if(written.length!==entries.length)throw Error('write count mismatch')
			console.log('EU · written',written.length)
		},deadline)
		console.log('EU',result)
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
