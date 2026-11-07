# НормаСмена — самостоятельное развёртывание (Vercel + MongoDB Atlas + Clerk)

## 1. База данных
1. Создайте кластер в MongoDB Atlas, пользователя БД и разрешите доступ из сети `0.0.0.0/0` (Vercel не имеет фиксированных IP).
2. Строка подключения: `mongodb+srv://USER:PASS@cluster.xxxx.mongodb.net/?retryWrites=true&w=majority`.
3. Индексы создаются автоматически при старте backend.
4. Перенос текущих данных (источник только читается, в цели ничего не удаляется):
   ```bash
   python3 scripts/transfer_data.py --list-users            # старые ID пользователей
   python3 scripts/transfer_data.py --target-url "<ATLAS_URL>" --target-db normtime \
       --map-user user_СТАРЫЙ=user_НОВЫЙ --dry-run          # затем без --dry-run
   ```
   `--map-user` нужен, потому что в вашем Clerk у пользователей будут новые ID.

## 2. Clerk (вход по email и паролю)
1. Создайте приложение на dashboard.clerk.com, включите вход по Email + Password.
2. Для production: экземпляр Production, домен приложения, DNS-записи (CNAME), которые попросит Clerk.
3. Возьмите `pk_live_...` и `sk_live_...` (для теста подойдут `pk_test_`/`sk_test_`).

## 3. Backend (Vercel project, Root Directory = `backend`)
Vercel сам находит FastAPI-приложение `app` в `server.py`. Python 3.12 (`.python-version`).

| Переменная | Обязательна | Пример |
|---|---|---|
| `MONGO_URL` | да | `mongodb+srv://...` |
| `DB_NAME` | да | `normtime` |
| `CORS_ORIGINS` | да | `https://normtime.example.com` (через запятую, без `/` в конце) |
| `CLERK_PUBLISHABLE_KEY` | да | `pk_live_...` |
| `CLERK_SECRET_KEY` | да | `sk_live_...` |
| `CLERK_USE_PROXY` | рекомендуется | `false` (стандартная схема Clerk через CNAME) |
| `CLERK_AUTHORIZED_PARTIES` | рекомендуется | `https://normtime.example.com` |
| `CLERK_PROXY_URL` | только если `CLERK_USE_PROXY=true` | `https://api.example.com/api/__clerk` (и тот же адрес в Clerk Dashboard → Proxy) |

Проверка после деплоя: `https://<backend>/api/clerk/config` → `"enabled": true`.

## 4. Frontend (отдельный Vercel project, Root Directory = `frontend`)
- Framework Preset: Create React App; Build Command: `npm run build`; Output Directory: `build`; Install Command: `npm install` (используется `package-lock.json`).
- Переменная: `REACT_APP_API_URL=https://<backend-домен>` (без `/api`). Ключи Clerk фронтенд получает с backend (`/api/clerk/config`), отдельные Clerk-переменные во frontend не нужны.
- `frontend/vercel.json` уже есть — отдаёт `index.html` для прямых ссылок и обновления страниц (`/studies/...`).
- В backend-проекте `CORS_ORIGINS` и `CLERK_AUTHORIZED_PARTIES` = адрес frontend.
