# Установка и настройка прокси-сервера на Ubuntu

Данная инструкция поможет вам установить и настроить прокси-сервер на Ubuntu для тестирования расширения.

## Вариант 1: Использование Squid Proxy Server (рекомендуется)

### Установка Squid

```bash
# Обновление системы и установка Squid
sudo apt update
sudo apt install squid
```

### Базовая настройка Squid

1. Резервное копирование оригинального конфигурационного файла:
```bash
sudo cp /etc/squid/squid.conf /etc/squid/squid.conf.backup
```

2. Редактирование конфигурации:
```bash
sudo nano /etc/squid/squid.conf
```

3. Базовая конфигурация:
```ini
# Базовые настройки
http_port 3128
visible_hostname ubuntu-proxy

# Разрешить доступ с локального хоста
acl localhost src 127.0.0.1/32
http_access allow localhost

# Разрешить доступ из локальной сети (настройте под вашу сеть)
acl localnet src 192.168.0.0/16
http_access allow localnet

# Другие настройки безопасности
http_access deny all
```

4. Запуск и включение Squid:
```bash
sudo systemctl start squid
sudo systemctl enable squid
sudo systemctl status squid
```

### Проверка работы прокси

```bash
# Проверка статуса службы
sudo systemctl status squid

# Проверка открытого порта
sudo netstat -tlnp | grep 3128

# Тестирование через curl
curl --proxy http://localhost:3128 http://example.com
```

## Вариант 2: Использование TinyProxy (альтернативный вариант)

### Установка TinyProxy

```bash
sudo apt update
sudo apt install tinyproxy
```

### Настройка TinyProxy

1. Редактирование конфигурации:
```bash
sudo nano /etc/tinyproxy/tinyproxy.conf
```

2. Основные настройки:
```ini
Port 8888
Allow 127.0.0.1
Allow 192.168.0.0/16
```

3. Запуск сервиса:
```bash
sudo systemctl start tinyproxy
sudo systemctl enable tinyproxy
```

## Вариант 3: Использование готового публичного прокси

Если у вас нет доступа к серверу Ubuntu, можно использовать публичные прокси:

### Примеры публичных прокси серверов

```
Хост: proxy.example.com
Порт: 8080

Или для тестирования локально:
Хост: localhost
Порт: 3128 (Squid) или 8888 (TinyProxy)
```

## Настройка браузера для работы с локальным прокси

### Ручная настройка в Chrome

1. Откройте настройки Chrome
2. Перейдите в "Настройки" → "Дополнительные" → "Система"
3. Нажмите "Настройки прокси-сервера"
4. В Windows откроются системные настройки сети

### Использование нашего расширения (проще)

Просто установите наше расширение и укажите:
- Хост: `localhost` или IP-адрес вашего сервера
- Порт: `3128` для Squid или `8888` для TinyProxy

## Тестирование расширения

После установки прокси-сервера:

1. Убедитесь, что прокси-сервер запущен и работает
2. Установите расширение в браузер
3. В настройках расширения укажите адрес и порт прокси
4. Включите прокси и проверьте работу через любой сайт

## Устранение неполадок

### Прокси недоступен
```bash
# Проверка статуса службы
sudo systemctl status squid

# Проверка портов
sudo netstat -tlnp

# Проверка логов
sudo tail -f /var/log/squid/access.log
```

### Ошибки подключения
- Убедитесь, что файервол разрешает соединения на порт прокси
- Проверьте настройки доступа в конфигурационном файле
- Убедитесь, что IP-адрес клиента разрешен в конфигурации

### Безопасность
- Никогда не оставляйте прокси открытым для внешних подключений без аутентификации
- Используйте сложные пароли для аутентификации
- Регулярно обновляйте ПО прокси-сервера

## Дополнительные возможности

### Аутентификация в Squid
Если нужна аутентификация, можно настроить:

```bash
# Установка утилиты для создания паролей
sudo apt install apache2-utils

# Создание файла паролей
sudo touch /etc/squid/passwd
sudo chown proxy:proxy /etc/squid/passwd

# Добавление пользователя
sudo htpasswd /etc/squid/passwd username

# Настройка аутентификации в squid.conf
auth_param basic program /usr/lib/squid/basic_ncsa_auth /etc/squid/passwd
auth_param basic realm proxy
acl authenticated proxy_auth REQUIRED
http_access allow authenticated
```

Эта инструкция поможет вам быстро настроить прокси-сервер на Ubuntu для тестирования расширения.