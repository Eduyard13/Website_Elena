# ELENIUM BEAUTY STUDIO

Официальный сайт студии красоты Елены Крупской. Домен https://elenium-beauty.ru/. Девять коммерческих страниц, четыре юридических проекта и 404 с общими компонентами и локальными ресурсами.

## Разработка

Нужен Node.js 24 LTS. Для тестов установите Chrome или задайте CHROME_PATH. Для упаковки в Linux нужны zip, unzip, diff и sha256sum.

```sh
npm ci
npm run build
npm test
npm run preview
```

Сервер по умолчанию слушает порт 3000. Другой адрес или порт можно задать переменными `HOST` и `PORT`. Для проверки проектного префикса:

```sh
BASE_PATH=/Website_Elena/ npm run build
BASE_PATH=/Website_Elena/ npm test
BASE_PATH=/Website_Elena/ npm run preview
```

Маршруты: `/`, `/uslugi/`, `/kontakty/` относительно `BASE_PATH`. Сборка очищает `dist/`. Контент и каналы записи обновляются в `src/data/`, общая разметка — в `src/components/`.

## Категории услуг

Для `/uslugi/<id>/` используется шаблон `src/pages/uslugi/category.html`. В `src/data/services.json` поле `photo` задаёт общее изображение карточки и страницы, а `examples` содержит упорядоченные ID из `src/data/portfolio.json`. Пустой массив скрывает блок работ. Числовые цены на обеих страницах и в JSON-LD берутся из `priceRub`. Для позиции без цены используется `displayPrice`. При согласованной смене тарифа обновите и контрольную строку `displayPrice`, которую сверяют тесты.

## GitHub Pages

Workflow проверяет оба префикса и прикладывает архив **elenium-preview** к каждому запуску. Для публикации после согласования и слияния в `main`:

1. В **Settings → Pages → Build and deployment → Source** выберите **GitHub Actions**.
2. В **Settings → Secrets and variables → Actions → Variables** добавьте `ENABLE_PAGES=true`.
3. В **Actions → Build and verify ELENIUM** запустите workflow для `main`. Публичный адрес появится в результате шага деплоя.

Локальный режим и Pages (SITE_MODE=preview, BASE_PATH=/Website_Elena/) используют noindex, пустой sitemap и разрешают обход. Только REG.RU получает индексируемые страницы. Публикация на REG.RU ручная.

## Кандидат для REG.RU

После npm ci запустите `npm run release`. Команда собирает корень https://elenium-beauty.ru/, запускает проверки и формирует в release/ ZIP, SHA256 и отдельный прайс Яндекс Бизнеса. В GitHub Actions это артефакт elenium-reg-ru. Загрузке подлежит только содержимое внутреннего ELENIUM_REG_RU_PRODUCTION.zip после согласования. Перед запуском пройдите [инструкцию](docs/seo/DEPLOY_REG_RU.md) и [контрольный список](docs/seo/SEO_LAUNCH_CHECKLIST.md).

Метаданные девяти страниц находятся в src/data/seo.json, 27 тарифов и шесть групп в src/data/services.json. Генератор схемы и параметров верификации находится в scripts/seo.mjs. При замене фотографии категории обновите также варианты 480 и 800 px в responsive/ и обложку share/ (1200×630). Актуальная [инструкция по Метрике и обновлению REG.RU](docs/METRIKA.md) заменяет прежние настройки аналитики.

Карта медиаматериалов находится в [docs/media-coverage.json](docs/media-coverage.json).

Адрес тестовой публикации: https://eduyard13.github.io/Website_Elena/ (после успешного выполнения `deploy-pages`). Действующий домен студии не переключается при этом деплое.

## Юридические редакции и настройки карты

Публичный текст хранится в `src/data/legal/*.md`, маршруты и версии — в `src/data/legal.json`. Для проекта оставьте `approved: false` и `effectiveDate: null`. Проекты получают noindex и исключаются из sitemap. После согласования обновите текст и версию конкретного документа, укажите фактическую дату в формате YYYY-MM-DD и установите `approved: true`. Генератор создаст PDF из той же статьи и добавит ссылку для скачивания. Для PDF и браузерных тестов нужен Chrome или переменная `CHROME_PATH` с путём к Chromium.

После сборки запустите `node scripts/consent.test.mjs` с тем же `BASE_PATH`. Тест проверяет запросы, отзыв разрешения в другой вкладке, отказ, сбои хранилища и доступность без JavaScript. Внешние запросы перехватываются до отправки. Для снимков задайте `SCREENSHOTS` вне каталога сборки. При существенном изменении целей обновите версию в `src/assets/js/cookies.js` и политику cookies.
