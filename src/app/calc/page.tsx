import { calcItems } from '@/lib/data'
import { Calculator } from './Calculator'

export const metadata = { title: 'Калькулятор сборок · STALZONE Builder' }

export default function CalcPage() {
	return (
		<div className="space-y-4">
			<h1 className="text-2xl font-bold">Калькулятор сборок</h1>
			<Calculator items={calcItems()} />
		</div>
	)
}
