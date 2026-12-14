import type { Metadata } from 'next'
import Link from 'next/link'
import './globals.css'

export const metadata: Metadata = {
	title: 'STALZONE Builder',
	description: 'Помощник по сборкам снаряжения для STALZONE',
}

const nav = [
	{ href: '/builds/new', label: 'Создать новый Билд' },
	{ href: '/calc', label: 'Калькулятор' },
	{ href: '/items', label: 'Предметы' },
]

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="ru">
			<body className="min-h-screen">
				<header className="border-b border-line bg-panel">
					<div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-4 py-3">
						<Link href="/" className="font-bold tracking-wide text-accent">
							STALZONE Builder
						</Link>
						<nav className="flex flex-wrap gap-4 text-sm">
							{nav.map((n) => (
								<Link key={n.href} href={n.href} className="hover:text-accent">
									{n.label}
								</Link>
							))}
						</nav>
					</div>
				</header>
				<main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
				<footer className="mx-auto max-w-6xl px-4 py-6 text-xs text-neutral-500">
					Данные предметов: официальная база EXBO (Apache-2.0). Формулы
					калькулятора перенесены из StalHub (GPL-3.0). Исходный код сайта под
					GPL-3.0.
				</footer>
			</body>
		</html>
	)
}
