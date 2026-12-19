import {spawnSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'

const period=300_000
const handoff=15_000
const maxPasses=12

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
	const {GH_TOKEN,...env}=process.env
	const run=fileURLToPath(new URL('./run.mjs',import.meta.url))
	const result=spawnSync(process.execPath,[run],{env,stdio:'inherit',timeout:280_000})
	return result.status===0
}

export async function maintain({passes=maxPasses,now=Date.now,wait=sleep,queued=successor,run=refresh}={}){
	let failed=0
	for(let i=0;i<passes;i++){
		const start=now()
		console.log('EU pass',i+1,'started',new Date(start).toISOString())
		if(!run()){
			failed++
			console.warn('::warning::EU pass incomplete')
			if(failed>=2)break
		}
		if(i+1===passes)break
		const next=start+period
		await wait(Math.max(0,next-handoff-now()))
		if(await queued()){
			console.log('Handing off EU sync to the next GitHub Actions run')
			break
		}
		await wait(Math.max(0,next-now()))
	}
	return failed
}

if(import.meta.main){
	const passes=process.env.EU_MAINTAIN==='true'?maxPasses:1
	if(await maintain({passes}))process.exitCode=1
}
