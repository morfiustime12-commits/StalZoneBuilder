export default function NewBuild() {
	return (
		<div className="max-w-2xl space-y-4">
			<h1 className="text-2xl font-bold">Создать новый Билд</h1>
			<p className="text-neutral-300">
				Здесь будет чат с ИИ: он задаст несколько вопросов о вашем стиле игры и
				подберёт сборку из базы предметов. Этот шаг в работе.
			</p>
			<button type="button" disabled className="rounded bg-accent/40 px-4 py-2 font-semibold text-black">
				Начать (скоро)
			</button>
		</div>
	)
}
