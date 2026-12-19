export type Lot={itemId?:string;amount:number;buyoutPrice?:number;endTime:string;additional?:{qlt?:number;ptn?:number;upgrade_bonus?:number}}

export const maxMoney=1_000_000_000_000
export const validMoney=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=maxMoney
export const classes=['COMMON','UNCOMMON','SPECIAL','RARE','EXCLUSIVE','LEGENDARY','UNIQUE'].map(c=>'ART_QUALITY_'+c)
export type Quotes=Record<string,{price:number;until:number}[]>

export function groupLots(id:string,art:boolean,lots:Lot[],at:number){
	const groups:Quotes=art?{}:{base:[]}
	for(const lot of lots){
		if(!lot||lot.amount!==1||(lot.itemId&&lot.itemId!==id))continue
		const price=lot.buyoutPrice,until=Date.parse(lot.endTime)
		if(!validMoney(price)||!price||!(until>at))continue
		const a=lot.additional
		if(art?(a?.ptn??0)!==0:(a?.upgrade_bonus??0)!==0)continue
		const group=art?classes[a?.qlt??-1]:'base'
		if(typeof group!=='string')continue
		;(groups[group]??=[]).push({price,until})
	}
	for(const list of Object.values(groups)){
		list.sort((a,b)=>a.price-b.price)
		if(list.length>10)list.length=10
	}
	return groups
}
