# Запуск проекта

## Требования
- Docker и Docker Compose

## Быстрый запуск
1. Клонируйте репозиторий и перейдите в папку проекта:
   git clone https://github.com/TTPPOOAAMM/StepUp-Store.git
   cd shoe-store
2. Создайте файл .env из шаблона: cp .env.example .env
3. Соберите и запустите контейнеры: docker compose up --build -d

## Ссылки после запуска:
- Сайт (React): http://localhost:3000
- API (Swagger UI): http://localhost:8000/docs
- Сервис мониторинга: http://localhost:8001/health

## Тестовые аккаунты:
Роль             Email                  Пароль 
Администратор    admin@shoestore.ru     Admin123!
Менеджер         manager@shoestore.ru   Manager123!
Покупатель       ivan@example.com       Customer123!

## Остановка
Остановить контейнеры
docker compose down

Остановить и сбросить базу данных
docker compose down -v
