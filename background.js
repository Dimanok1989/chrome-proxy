// Фоновый скрипт для управления прокси-настройками

let currentProxyStatus = 'disabled'; // disabled, unavailable, connected

// Сохранение прокси-настроек в хранилище
function saveProxySettings(proxySettings) {
  chrome.storage.local.set({ proxySettings }, () => {
    console.log('Прокси-настройки сохранены:', proxySettings);
  });
}

// Загрузка прокси-настроек из хранилища
function loadProxySettings(callback) {
  chrome.storage.local.get(['proxySettings'], (result) => {
    const settings = result.proxySettings || {
      host: '',
      port: '',
      enabled: false
    };
    callback(settings);
  });
}

// Применение прокси-настроек
function applyProxySettings(settings) {
  if (settings.enabled && settings.host && settings.port) {
    const config = {
      mode: "fixed_servers",
      rules: {
        proxyForHttp: {
          host: settings.host,
          port: parseInt(settings.port)
        },
        proxyForHttps: {
          host: settings.host,
          port: parseInt(settings.port)
        },
        bypassList: ["localhost", "127.0.0.1"]
      }
    };

    chrome.proxy.settings.set({
      value: config,
      scope: 'regular'
    }, () => {
      console.log('Прокси-настройки применены:', config);
    });
  } else {
    // Отключение прокси
    chrome.proxy.settings.clear({}, () => {
      console.log('Прокси отключен');
    });
  }
}

// Функция для обновления иконки с индикатором статуса
function updateExtensionIcon(status) {
  currentProxyStatus = status;
  
  // Определяем пути к иконкам в зависимости от статуса (используем PNG для совместимости)
  let iconPath, icon16Path, icon128Path;
  
  switch(status) {
    case 'connected':
      iconPath = 'icons/icon48-green.png';
      icon16Path = 'icons/icon16-green.png';
      icon128Path = 'icons/icon128-green.png';
      break;
    case 'unavailable':
      iconPath = 'icons/icon48-red.png';
      icon16Path = 'icons/icon16-red.png';
      icon128Path = 'icons/icon128-red.png';
      break;
    default:
      iconPath = 'icons/icon48.png';
      icon16Path = 'icons/icon16.png';
      icon128Path = 'icons/icon128.png';
  }
  
  // Добавляем fallback на базовые иконки для безопасности
  chrome.action.setIcon({
    path: {
      "16": icon16Path,
      "48": iconPath,
      "128": icon128Path
    }
  }).catch(error => {
    console.error('Ошибка установки цветной иконки:', error);
    
    // Fallback на базовые иконки
    chrome.action.setIcon({
      path: {
        "16": 'icons/icon16.png',
        "48": 'icons/icon48.png',
        "128": 'icons/icon128.png'
      }
    }).catch(fallbackError => {
      console.error('Ошибка установки базовой иконки:', fallbackError);
    });
  });
}

// Функция для проверки доступности прокси через popup
function checkProxyAvailability(settings, callback) {
  if (!settings.enabled || !settings.host || !settings.port) {
    callback(false);
    return;
  }
  
  // Отправляем запрос в popup для проверки доступности
  // Popup сможет выполнить реальную проверку через XMLHttpRequest
  chrome.runtime.sendMessage({
    action: 'checkProxyAvailability',
    settings: settings
  }, (response) => {
    // Проверяем наличие ошибки соединения
    if (chrome.runtime.lastError) {
      console.warn('Ошибка отправки сообщения для проверки прокси:', chrome.runtime.lastError.message);
      callback(false); // Возвращаем false при ошибке соединения
    } else {
      const isAvailable = response ? response.available : false;
      console.log('Проверка доступности прокси:', isAvailable ? 'авайлабел' : 'неавайлабел');
      callback(isAvailable);
    }
  });
}

// Функция для проверки и обновления статуса
function updateProxyStatus(settings, checkAvailability = false) {
  if (!settings.enabled || !settings.host || !settings.port) {
    updateExtensionIcon('disabled');
    return;
  }
  
  if (checkAvailability) {
    // Проверяем доступность прокси только если явно запрошено (только из popup)
    checkProxyAvailability(settings, (isAvailable) => {
      if (isAvailable) {
        updateExtensionIcon('connected');
      } else {
        updateExtensionIcon('unavailable');
      }
      
      // Логируем результат для отладки
      console.log('Статус иконки обновлен:', isAvailable ? 'connected (зеленая)' : 'unavailable (красная)');
    });
  } else {
    // Без проверки доступности просто обновляем иконку как "прокси включен"
    updateExtensionIcon('connected');
    console.log('Статус иконки обновлен: connected (зеленая) - без проверки доступности');
  }
}

// Обработчик сообщений от popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'saveSettings') {
    saveProxySettings(request.settings);
    applyProxySettings(request.settings);
    updateProxyStatus(request.settings);
    sendResponse({ success: true });
  } else if (request.action === 'loadSettings') {
    loadProxySettings(sendResponse);
    return true; // Асинхронный ответ
  } else if (request.action === 'updateIconStatus') {
    updateProxyStatus(request.settings, true); // Проверяем доступность при явном запросе из popup
    sendResponse({ success: true });
  } else if (request.action === 'getCurrentStatus') {
    // Возвращаем текущий статус для синхронизации с popup
    sendResponse({ status: currentProxyStatus });
  }
  return true; // Обязательно возвращаем true для всех асинхронных обработчиков
});

// Загрузка сохраненных настроек при старте расширения
chrome.runtime.onStartup.addListener(() => {
  loadProxySettings((settings) => {
    applyProxySettings(settings);
    updateProxyStatus(settings, false); // Без проверки доступности при запуске системы
  });
});

// Применение настроек при установке расширения
chrome.runtime.onInstalled.addListener(() => {
  loadProxySettings((settings) => {
    applyProxySettings(settings);
    updateProxyStatus(settings, false); // Без проверки доступности при установке расширения
  });
});