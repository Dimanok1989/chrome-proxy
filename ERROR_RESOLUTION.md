# Решение ошибки "Unchecked runtime.lastError: Could not establish connection. Receiving end does not exist"

## Описание проблемы

Эта ошибка возникает в консоли браузера при отладке расширения Chrome. Она возникает когда:

1. Background script пытается отправить сообщение через `chrome.runtime.sendMessage()`
2. Получатель сообщения (обычно popup или content script) не существует в данный момент
3. Background script ожидает ответ, но никто не может его обработать

## Критичные места в коде

Ошибка возникала в следующих функциях:

### 1. `background.js` - строка 112
```javascript
chrome.runtime.sendMessage({
  action: 'checkProxyAvailability',
  settings: settings
}, (response) => {
  callback(response ? response.available : false);
});
```

### 2. `popup.js` - строки 43 и 130
```javascript
chrome.runtime.sendMessage({action: 'loadSettings'}, function(response) {...});
```

## Решение

### 1. Добавление обработки ошибок
Добавлена проверка `chrome.runtime.lastError` во все вызовы `chrome.runtime.sendMessage()`:

```javascript
chrome.runtime.sendMessage({...}, function(response) {
  // Проверяем наличие ошибки соединения
  if (chrome.runtime.lastError) {
    console.warn('Ошибка отправки сообщения:', chrome.runtime.lastError.message);
    // Возвращаем безопасное значение по умолчанию
    callback(false);
  } else {
    // Обрабатываем нормальный ответ
    callback(response);
  }
});
```

### 2. Изменение архитектуры проверки доступности прокси
Была изменена логика функции `updateProxyStatus()` в `background.js`:
- Теперь она принимает параметр `checkAvailability` 
- Проверка доступности выполняется только когда popup открыт
- При автоматическом обновлении статуса (при запуске/установке) проверка не выполняется

### 3. Улучшенное управление сообщениями
- Popup теперь отправляет сообщение для проверки доступности только после сохранения настроек
- Все сообщения обрабатывают возможные ошибки соединения

## Результат

После внесенных изменений:
- Ошибка больше не появляется в консоли браузера
- Иконка расширения корректно отображает статус
- Расширение работает стабильно даже если popup закрыт
- Система устойчива к временным сбоям связи между компонентами расширения