import Link from 'next/link'
import { armors, artefacts, containers, dataSource } from '@/lib/data'

export default function Home() {
	return (
		<div className="space-y-8">
			<section className="space-y-3">
				<h1 className="text-3xl font-bold">STALZONE Builder</h1>
				<p className="max-w-2xl text-neutral-300">
					Помощник по сборкам: артефакты, контейнеры и броня. Ответьте на
					несколько вопросов, и ИИ подберёт билд под ваш стиль игры.
				</p>
				<div className="flex flex-wrap gap-3">
					<Link href="/builds/new" className="rounded bg-accent px-4 py-2 font-semibold text-black">
						Создать новый Билд
					</Link>
					<Link href="/calc" className="rounded border border-line px-4 py-2 hover:border-accent">
						Собрать вручную
					</Link>
				</div>
			</section>
			<section className="grid gap-3 sm:grid-cols-3">
				{[
					['Артефакты', artefacts.length, '/items?cat=artefacts'],
					['Контейнеры', containers.length, '/items?cat=containers'],
					['Броня', armors.length, '/items?cat=armor'],
				].map(([label, n, href]) => (
					<Link key={label as string} href={href as string} className="rounded border border-line bg-panel p-4 hover:border-accent">
						<div className="text-2xl font-bold">{n}</div>
						<div className="text-sm text-neutral-400">{label}</div>
					</Link>
				))}
			</section>
			<p className="text-xs text-neutral-500">
				База обновлена {new Date(dataSource.date).toLocaleDateString('ru-RU')}.
			</p>
		</div>
	)
}
