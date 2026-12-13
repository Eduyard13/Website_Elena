# Структурированные данные · 13 декабря 2026

В scripts/seo.mjs один граф на документ. Абсолютный корень production — https://elenium-beauty.ru/. Объекты, повторяющиеся на разных страницах, используют одни и те же идентификаторы.

| Страница | Объекты и связи |
|---|---|
| Все 13 | #website → publisher → #salon. WebPage либо его подтип с ID URL#webpage → isPartOf, about. BeautySalon с PostalAddress, основным и дополнительными телефонами, фото и логотипом |
| Главная | mainEntity → BeautySalon, mentions → Person /#elena, биография и worksFor |
| Услуги | CollectionPage → /#catalog. OfferCatalog содержит 27 Offer, каждый связан с одной из 6 Service через itemOffered |
| Категории | mainEntity → URL#service с provider и offers. Offer с ID URL#offer-price-XX, seller, name, description, числом price, RUB, url и ссылкой на Service. BreadcrumbList URL#breadcrumbs повторяет 3 видимых пункта |
| Контакты | ContactPage → BeautySalon. Химки, Московская область, Молодёжный проезд, д. 6, RU |
| Юридические | WebPage, статус проекта, noindex. На технической 404 граф отсутствует |

На странице каталога и в соответствующей категории один тариф имеет одинаковый ID. Для price-10 сохранено условие со звёздочкой о доплате 30%. Суммы берутся только из priceRub. Для кабинета Яндекс Бизнеса формируется отдельный XML. Внешние отзывы и рейтинг не размечены. Нет Product, AggregateRating, Review, неподтверждённых sameAs, индекса, графика по дням, priceRange, GeoCoordinates и hasMap.

## Проверки

- npm test проверяет JSON, уникальность и разрешение ID, адрес, ссылки, категории, все цены в HTML, графе и экспорте.
- jsonld.js 9.0.0, toRDF с safe=true и контекстом https://schema.org/docs/jsonldcontext.jsonld, 13 успешных обработок, суммарно 1068 строк N-Quads по документам. Это проверка преобразования, не число уникальных фактов.
- Nu HTML Checker 26.12.12, режим --errors-only, 14 документов без ошибок.
- Отдельная проверка опубликованных URL ожидается в [Schema Markup Validator](https://validator.schema.org/), [проверке Яндекса](https://webmaster.yandex.ru/tools/microtest/) и [Google Rich Results Test](https://search.google.com/test/rich-results). Для каждой разновидности страницы проверить обнаруженные типы, адрес, ссылки и предложения. Сохранить результат с датой. Поддержка расширенного результата у поисковиков зависит от типа и правил показа.
