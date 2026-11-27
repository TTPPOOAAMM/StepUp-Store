INSERT INTO roles (role_name, description) VALUES
    ('customer', 'Покупатель: каталог, корзина, заказы, отзывы'),
    ('manager',  'Менеджер: обработка заказов, возвраты, каталог, склад, акции'),
    ('admin',    'Администратор: пользователи, логи, настройки, отчеты, бэкапы');

INSERT INTO order_statuses (status_code, status_name) VALUES
    ('new',       'Новый'),
    ('confirmed', 'Подтвержден'),
    ('shipped',   'Передан в доставку'),
    ('delivered', 'Выполнен'),
    ('cancelled', 'Отменен'),
    ('returned',  'Возврат');

INSERT INTO payment_methods (name) VALUES
    ('Оплата картой онлайн'),
    ('Оплата при получении');

INSERT INTO delivery_methods (name, delivery_cost, estimated_days_min, estimated_days_max) VALUES
    ('Курьерская доставка', 450.00, 1, 2),
    ('Пункт выдачи', 0.00, 2, 4);

INSERT INTO pickup_points (code, city, address, work_hours, delivery_days_min, delivery_days_max) VALUES
    ('PVZ-04', 'Москва', 'ПВЗ №4, г. Москва, ул. Профсоюзная, д. 24 (м. Профсоюзная)', 'Ежедневно 09:00–21:00', 1, 2),
    ('PVZ-07', 'Москва', 'ПВЗ №7, г. Москва, ул. Тверская, д. 15 (м. Тверская)', 'Ежедневно 10:00–22:00', 1, 2),
    ('PVZ-11', 'Москва', 'ПВЗ №11, г. Москва, Ленинградский пр-т, д. 62 (м. Аэропорт)', 'Ежедневно 09:00–21:00', 1, 2),
    ('PVZ-12', 'Санкт-Петербург', 'ПВЗ №12, г. Санкт-Петербург, Невский пр-т, д. 88 (м. Маяковская)', 'Ежедневно 10:00–21:00', 2, 3),
    ('PVZ-18', 'Санкт-Петербург', 'ПВЗ №18, г. Санкт-Петербург, Московский пр-т, д. 137 (м. Электросила)', 'Ежедневно 09:00–21:00', 2, 3),
    ('PVZ-23', 'Казань', 'ПВЗ №23, г. Казань, ул. Баумана, д. 44', 'Пн–Сб 10:00–20:00', 3, 4),
    ('PVZ-29', 'Екатеринбург', 'ПВЗ №29, г. Екатеринбург, ул. Вайнера, д. 19', 'Ежедневно 10:00–21:00', 3, 5);

-- Тестовые пользователи:
-- admin@shoestore.ru    / Admin123!
-- manager@shoestore.ru  / Manager123!
-- ivan@example.com      / Customer123!
-- elena@example.com     / Customer123!
INSERT INTO users (
    role_id, email, password_hash, first_name, last_name, middle_name,
    phone_encrypted, default_address_encrypted
) VALUES
(
    (SELECT role_id FROM roles WHERE role_name = 'admin'),
    'admin@shoestore.ru',
    crypt('Admin123!', gen_salt('bf', 10)),
    'Алексей', 'Смирнов', 'Игоревич',
    pgp_sym_encrypt('+7 (999) 100-00-01', 'super_secret_pgcrypto_key_2026'),
    pgp_sym_encrypt('г. Москва, ул. Тверская, д. 10, оф. 5', 'super_secret_pgcrypto_key_2026')
),
(
    (SELECT role_id FROM roles WHERE role_name = 'manager'),
    'manager@shoestore.ru',
    crypt('Manager123!', gen_salt('bf', 10)),
    'Мария', 'Кузнецова', 'Сергеевна',
    pgp_sym_encrypt('+7 (999) 200-00-02', 'super_secret_pgcrypto_key_2026'),
    pgp_sym_encrypt('г. Москва, пр-т Мира, д. 42', 'super_secret_pgcrypto_key_2026')
),
(
    (SELECT role_id FROM roles WHERE role_name = 'customer'),
    'ivan@example.com',
    crypt('Customer123!', gen_salt('bf', 10)),
    'Иван', 'Петров', 'Андреевич',
    pgp_sym_encrypt('+7 (916) 555-12-34', 'super_secret_pgcrypto_key_2026'),
    pgp_sym_encrypt('г. Москва, ул. Профсоюзная, д. 25, кв. 14', 'super_secret_pgcrypto_key_2026')
),
(
    (SELECT role_id FROM roles WHERE role_name = 'customer'),
    'elena@example.com',
    crypt('Customer123!', gen_salt('bf', 10)),
    'Елена', 'Соколова', 'Дмитриевна',
    pgp_sym_encrypt('+7 (926) 777-88-99', 'super_secret_pgcrypto_key_2026'),
    pgp_sym_encrypt('г. Санкт-Петербург, Невский пр-т, д. 88, кв. 7', 'super_secret_pgcrypto_key_2026')
);

INSERT INTO categories (name, description) VALUES
    ('Кроссовки', 'Повседневные и беговые кроссовки'),
    ('Ботинки',   'Демисезонные и зимние ботинки'),
    ('Туфли',     'Классические и деловые туфли'),
    ('Лоферы',    'Повседневные кожаные и замшевые лоферы'),
    ('Сандалии',  'Летняя открытая обувь');

INSERT INTO brands (name, country) VALUES
    ('Nike',        'США'),
    ('Adidas',      'Германия'),
    ('New Balance', 'США'),
    ('Timberland',  'США'),
    ('Ecco',        'Дания');

INSERT INTO products (category_id, brand_id, name, description, base_price, gender, season, material, image_url) VALUES
(1, 1, 'Air Max Pulse', 'Легкие городские кроссовки с амортизацией Air.', 14990.00, 'unisex', 'demi', 'Текстиль / Синтетика', 'https://placehold.co/600x400/1e293b/ffffff?text=Nike+Air+Max+Pulse'),
(1, 2, 'Ultraboost Light', 'Беговые кроссовки с подошвой Boost нового поколения.', 16490.00, 'men', 'summer', 'Primeknit', 'https://placehold.co/600x400/0f172a/ffffff?text=Adidas+Ultraboost'),
(1, 3, 'New Balance 574 Classic', 'Классический силуэт из замши и сетки для ежедневной носки.', 12990.00, 'unisex', 'demi', 'Натуральная замша', 'https://placehold.co/600x400/334155/ffffff?text=NB+574+Classic'),
(2, 4, '6-Inch Premium Waterproof', 'Водонепроницаемые кожаные ботинки с утеплителем PrimaLoft.', 22900.00, 'men', 'winter', 'Натуральный нубук', 'https://placehold.co/600x400/78350f/ffffff?text=Timberland+6-Inch'),
(2, 5, 'Ecco Track 25', 'Надежные демисезонные ботинки с мембраной GORE-TEX.', 19800.00, 'men', 'demi', 'Натуральная кожа', 'https://placehold.co/600x400/451a03/ffffff?text=Ecco+Track+25'),
(3, 5, 'Ecco Sculpted LX', 'Элегантные женские туфли с анатомической колодкой.', 15500.00, 'women', 'all', 'Натуральная кожа', 'https://placehold.co/600x400/881337/ffffff?text=Ecco+Sculpted+LX'),
(4, 5, 'Ecco Modtray Penny', 'Современные кожаные лоферы на массивной подошве.', 14200.00, 'women', 'demi', 'Натуральная кожа', 'https://placehold.co/600x400/1e1b4b/ffffff?text=Ecco+Modtray'),
(5, 2, 'Adilette Comfort', 'Мягкие летние сандалии с контурной стелькой.', 4990.00, 'unisex', 'summer', 'ЭВА / Текстиль', 'https://placehold.co/600x400/064e3b/ffffff?text=Adidas+Adilette');

INSERT INTO product_variants (product_id, sku, size_eu, color, stock_quantity) VALUES
(1, 'NK-AMP-40-BLK', 40.0, 'Черный', 12),
(1, 'NK-AMP-42-BLK', 42.0, 'Черный', 8),
(1, 'NK-AMP-43-WHT', 43.0, 'Белый',  3),
(2, 'AD-UBL-41-BLU', 41.0, 'Синий',  10),
(2, 'AD-UBL-42-BLU', 42.0, 'Синий',  6),
(2, 'AD-UBL-44-BLK', 44.0, 'Черный', 2),
(3, 'NB-574-38-GRY', 38.0, 'Серый',  15),
(3, 'NB-574-41-GRY', 41.0, 'Серый',  9),
(3, 'NB-574-42-NVY', 42.0, 'Темно-синий', 4),
(4, 'TB-6IN-42-WHT', 42.0, 'Пшеничный', 7),
(4, 'TB-6IN-43-WHT', 43.0, 'Пшеничный', 5),
(5, 'EC-T25-42-BRN', 42.0, 'Коричневый', 6),
(5, 'EC-T25-43-BLK', 43.0, 'Черный', 3),
(6, 'EC-SLX-37-BLK', 37.0, 'Черный', 9),
(6, 'EC-SLX-38-BGE', 38.0, 'Бежевый', 4),
(7, 'EC-MTP-38-BLK', 38.0, 'Черный', 11),
(7, 'EC-MTP-39-BRN', 39.0, 'Коричневый', 5),
(8, 'AD-ADL-39-BLK', 39.0, 'Черный', 20),
(8, 'AD-ADL-42-BLK', 42.0, 'Черный', 14);

INSERT INTO discounts (product_id, discount_percent, start_date, end_date, created_by) VALUES
(1, 15.00, NOW() - INTERVAL '5 days', NOW() + INTERVAL '30 days', 2),
(3, 10.00, NOW() - INTERVAL '2 days', NOW() + INTERVAL '20 days', 2),
(4, 20.00, NOW() - INTERVAL '1 day',  NOW() + INTERVAL '14 days', 2);

INSERT INTO orders (
    user_id, manager_id, status_id, payment_method_id, delivery_method_id,
    delivery_address_encrypted, is_paid, total_amount, created_at
) VALUES
(3, 2, 4, 1, 1, pgp_sym_encrypt('г. Москва, ул. Профсоюзная, д. 25, кв. 14', 'super_secret_pgcrypto_key_2026'), TRUE,  13191.50, NOW() - INTERVAL '25 days'),
(4, 2, 4, 1, 2, pgp_sym_encrypt('ПВЗ №12, Санкт-Петербург, Невский пр-т, 88', 'super_secret_pgcrypto_key_2026'), TRUE,  29700.00, NOW() - INTERVAL '18 days'),
(3, 2, 4, 2, 2, pgp_sym_encrypt('ПВЗ №4, Москва, м. Профсоюзная', 'super_secret_pgcrypto_key_2026'), TRUE,  18320.00, NOW() - INTERVAL '10 days'),
(4, 2, 3, 1, 1, pgp_sym_encrypt('г. Санкт-Петербург, Невский пр-т, д. 88, кв. 7', 'super_secret_pgcrypto_key_2026'), TRUE,  16940.00, NOW() - INTERVAL '3 days'),
(3, NULL, 1, 2, 2, pgp_sym_encrypt('ПВЗ №4, Москва, м. Профсоюзная', 'super_secret_pgcrypto_key_2026'), FALSE, 19800.00, NOW() - INTERVAL '1 day');

INSERT INTO order_items (order_id, variant_id, quantity, unit_price) VALUES
(1, 2, 1, 12741.50),
(2, 14, 1, 15500.00),
(2, 16, 1, 14200.00),
(3, 10, 1, 18320.00),
(4, 4, 1, 16490.00),
(5, 12, 1, 19800.00);

INSERT INTO returns (order_item_id, processed_by, quantity, reason, refund_amount, restocked, created_at) VALUES
(3, 2, 1, 'Не подошел размер', 14200.00, TRUE, NOW() - INTERVAL '15 days');

INSERT INTO reviews (user_id, product_id, rating, comment) VALUES
(3, 1, 5, 'Очень удобные кроссовки, размер соответствует таблице.'),
(4, 6, 5, 'Мягкая кожа, комфортная колодка на весь день.'),
(3, 4, 4, 'Теплые и качественные, но немного тяжеловаты.');

INSERT INTO system_settings (setting_key, setting_value, description, updated_by) VALUES
    ('store_name', 'StepUp Shoe Store', 'Название интернет-магазина', 1),
    ('low_stock_threshold', '5', 'Порог уведомления о низком остатке на складе', 1),
    ('auto_backup_enabled', 'true', 'Включить автоматическое резервное копирование БД', 1),
    ('backup_retention_days', '30', 'Срок хранения резервных копий (дней)', 1);