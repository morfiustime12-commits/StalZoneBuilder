# StalZoneBuilder

An AI-powered tool to create STALZONE builds by your preferences and gamestyle.

Сайт-помощник по сборкам для STALZONE: артефакты, контейнеры, броня.

## Что уже есть

- **Каталог предметов** (`/items`): артефакты, контейнеры и броня с иконками,
  характеристиками и описаниями из игры.
- **Калькулятор сборок** (`/calc`): броня с заточкой, контейнер, артефакты с
  качеством и заточкой, итоговые характеристики.
- **Создать новый Билд** (`/builds/new`): заготовка под чат с ИИ.

## Откуда данные и формулы

- Предметы, иконки и описания: официальная база EXBO
  [stalzone-database](https://github.com/EXBO-Studio/stalzone-database)
  (Apache-2.0). Скрипт `npm run sync-data` скачивает её и пишет `data/*.json`
  и `public/icons/`. GitHub Action обновляет данные каждый понедельник.
- Формулы калькулятора: перенесены из [StalHub](https://github.com/oarer/stalhub)
  (GPL-3.0), файлы в `src/lib/game/`. Тесты в `tests/` сверяют формулу
  заточки с данными EXBO.

## Запуск

```bash
npm install
npm run dev        # http://localhost:3000
npm test
npm run sync-data  # обновить базу предметов
```

## Хостинг

`render.yaml` описывает бесплатный веб-сервис Render. В Render: New → Blueprint →
выбрать этот репозиторий.

## Лицензия

GPL-3.0, см. `LICENSE`.
