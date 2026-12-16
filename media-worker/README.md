# LINI media worker

Cloudflare Worker для загрузки аватаров и фотографий в R2.

## Требования

- R2 bucket с именем `lini-media`
- Worker binding `LINI_MEDIA`, привязанный к этому bucket
- Firebase Authentication и Firestore проекта `lini-a1bcf`

## Deploy

Из этой папки выполнить `npx wrangler deploy`. В Cloudflare Worker settings проверить R2 binding:
- Variable name: `LINI_MEDIA`
- R2 bucket: `lini-media`

Worker проверяет Firebase ID token, ограничивает размер и тип файлов, а для фотографий проверяет доступ пользователя к документу чата в Firestore.

## API

- `POST /upload` — multipart form: `file`, `kind=avatar|photo`; для фото также `chatId`. Заголовок: `Authorization: Bearer <Firebase ID token>`.
- `GET /media/<key>` — тот же заголовок авторизации. Ключ аватара доступен авторизованным пользователям; фотографии доступны участникам соответствующего чата.

Допустимые форматы: JPEG, PNG, WebP, GIF. Максимум: аватар 2 МБ, фото 8 МБ.
