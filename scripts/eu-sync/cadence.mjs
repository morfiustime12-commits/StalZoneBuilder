import {spawnSync} from 'node:child_process'
import {appendFileSync} from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'

// Five minutes is the maximum target age, not the time to wait between passes.
const period=240_000
const handoff=40_000
const maxPasses=15

// A newer run waits in the workflow concurrency group until this run exits.
export function waiting(runs,id){
	return runs.some(r=>r.run_number>id && r.head_branch==='main' &&
		['pending','queued','waiting','requested'].includes(r.status))
}
async function successor(){
	const repo=process.env.GITHUB_REPOSITORY
	try{
		const response=await fetch('https://api.github.com/repos/'+repo+'/actions/workflows/eu-prices.yml/runs?branch=main&per_page=20',{
			headers:{Authorization:'Bearer '+process.env.GH_TOKEN},
			signal:AbortSignal.timeout(8000),redirect:'error'
		})
		if(!response.ok)throw Error()
		return waiting((await response.json()).workflow_runs,Number(process.env.GITHUB_RUN_NUMBER))
	}catch{
		console.warn('::warning::Cannot read Actions queue. Continuing within the bounded refresh window.')
		return false
	}
}

function refresh(){
	// Each pass has its own EXBO token cache and lot cache.
	const {GH_TOKEN,GITHUB_OUTPUT,...env}=process.env
	const run=fileURLToPath(new URL('./run.mjs',import.meta.url))
	const result=spawnSync(process.execPath,[run],{env,stdio:'inherit',timeout:260_000})
	return result.status===0
}

export async function maintain({passes=maxPasses,now=Date.now,wait=sleep,queued=successor,run=refresh,renew}={}){
	let consecutiveFailures=0
	for(let i=0;i<passes;i++){
		const start=now()
		console.log('EU pass',i+1,'started',new Date(start).toISOString())
		if(run()){
			consecutiveFailures=0
		}else{
			consecutiveFailures++
			console.warn('::warning::EU pass incomplete')
			if(consecutiveFailures>=2)break
		}
		const next=start+period
		if(i+1===passes){
			// An earlier transient failure must not block a healthy handoff.
			if(renew&&!consecutiveFailures){
				await wait(Math.max(0,next-50000-now()))
				if(!await queued())renew()
			}
			break
		}
		await wait(Math.max(0,next-handoff-now()))
		if(await queued()){
			console.log('Handing off EU sync to the next GitHub Actions run')
			break
		}
		await wait(Math.max(0,next-now()))
	}
	return consecutiveFailures
}

if(import.meta.main){
	const mode=process.env.EU_MODE
	const passes=mode==='continue'?maxPasses:1
	const renew=['start','continue'].includes(mode)?
		()=>appendFileSync(process.env.GITHUB_OUTPUT,'renew=true\n'):undefined
	if(await maintain({passes,renew}))process.exitCode=1
}
