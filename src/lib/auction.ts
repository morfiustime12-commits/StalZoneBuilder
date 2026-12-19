import type { Lot } from './euLots'

const cache=new Map<string,{lots:Lot[];at:number}>()
const scheduled=process.env.EU_SCHEDULED==='1'
// Pace starts independently of the time EXBO takes to return a lot list.
export const scheduledInterval=420
const scheduledTimeout=25_000
export const scheduledConcurrency=Math.ceil(scheduledTimeout/scheduledInterval)
const interval=scheduled?scheduledInterval:1200
let next=0
let queue=Promise.resolve()
const pending=new Map<string,Promise<{lots:Lot[];at:number}>>()
type Client={id:string;secret?:string;access?:string}
function clients():Client[]{
	if(process.env.EXBO_ACCESS_TOKEN)return [{id:'access',access:process.env.EXBO_ACCESS_TOKEN}]
	return ['','_2','_3'].flatMap(suffix=>{
		const id=process.env['EXBO_CLIENT_ID'+suffix]?.trim()
		const secret=process.env['EXBO_CLIENT_SECRET'+suffix]?.trim()
		return id&&secret?[{id,secret}]:[]
	})
}
export const configured=()=>clients().length>0
const sessions=new Map<string,{token:string;expires:number}>()
const rejected=new Map<string,number>()
function throttle(response:Response){
	const reset=Number(response.headers.get('x-ratelimit-reset'))
	const left=response.headers.get('x-ratelimit-remaining')
	if(left!==null && Number(left)<10 && reset>Date.now())next=Math.max(next,reset+1000)
	if(response.status!==429)return
	const delay=Number(response.headers.get('retry-after'))
	next=Math.max(next,Date.now()+1000*Math.max(5,delay||60))
	throw Error('limit')
}
async function bearer(client:Client){
	if(client.access)return client.access
	const cached=sessions.get(client.id)
	if(cached&&cached.expires>Date.now())return cached.token
	const response=await fetch('https://exbo.net/oauth/token',{
		method:'POST',signal:AbortSignal.timeout(15000),redirect:'error',cache:'no-store',
		body:new URLSearchParams({grant_type:'client_credentials',client_id:client.id,
			client_secret:client.secret!,scope:''})
	})
	throttle(response)
	if(!response.ok)throw Error([400,401,403].includes(response.status)?'auth':'upstream')
	const data=await response.json()
	if(typeof data.access_token!=='string'||!data.access_token)throw Error('auth')
	sessions.set(client.id,{token:data.access_token,expires:Date.now()+Math.max(0,Number(data.expires_in??300)-60)*1000})
	return data.access_token as string
}

async function requestLots(id:string) {
	for(const client of clients()){
		if((rejected.get(client.id)??0)>Date.now())continue
		try{
			// Serialize starts and token renewal, not downloads.
			const slot=queue.then(async()=>{
				const wait=next-Date.now()
				if(wait>1500)throw Error('limit')
				if(wait>0)await new Promise(r=>setTimeout(r,wait))
				if(next>Date.now()+100)throw Error('limit')
				if((rejected.get(client.id)??0)>Date.now())throw Error('auth')
				const token=await bearer(client)
				next=Date.now()+interval
				return token
			})
			queue=slot.then(()=>{},()=>{})
			const auth=await slot
			const response=await fetch('https://eapi.stalzone.com/EU/auction/'+encodeURIComponent(id)+'/lots?limit=100&offset=0&sort=buyout_price&order=asc&additional=true',{
				headers:{Authorization:'Bearer '+auth},cache:'no-store',signal:AbortSignal.timeout(scheduled?scheduledTimeout:15000),redirect:'error'
			})
			throttle(response)
			if(response.status===401||response.status===403)throw Error('auth')
			if(!response.ok)throw Error('upstream')
			const {lots}=await response.json()
			if(!Array.isArray(lots))throw Error('payload')
			const data={lots:lots as Lot[],at:Date.now()}
			if(!scheduled)cache.set(id,data)
			return data
		}catch(e){
			if(!(e instanceof Error)||e.message!=='auth')throw e
			sessions.delete(client.id)
			rejected.set(client.id,Date.now()+60000)
		}
	}
	throw Error('auth')
}
export function fetchLots(id:string){
	const cached=cache.get(id)
	if(cached&&Date.now()-cached.at<300000)return Promise.resolve(cached)
	const task=pending.get(id)
	if(task)return task
	if(pending.size>=(scheduled?scheduledConcurrency:10))return Promise.reject(Error('limit'))
	const result=requestLots(id).finally(()=>pending.delete(id))
	pending.set(id,result)
	return result
}
