// Логика работы popup окна расширения

document.addEventListener('DOMContentLoaded', function() {
    // Обработчик клика вне popup для закрытия
    document.addEventListener('click', function(event) {
        const popupContainer = document.querySelector('.container');
        if (!popupContainer.contains(event.target)) {
            window.close();
        }
    });
    
    // Предотвращение закрытия при клике внутри popup
    const container = document.querySelector('.container');
    container.addEventListener('click', function(event) {
        event.stopPropagation();
    });
    
    const proxyToggle = document.getElementById('proxyToggle');
    const settingsSection = document.getElementById('settingsSection');
    const proxyHost = document.getElementById('proxyHost');
    const proxyPort = document.getElementById('proxyPort');
    const saveButton = document.getElementById('saveButton');
    const statusMessage = document.getElementById('statusMessage');

    // Загрузка сохраненных настроек при открытии popup
    loadSettings();

    // Обработчик переключения прокси
    proxyToggle.addEventListener('change', function() {
        if (this.checked) {
            settingsSection.style.display = 'block';
        } else {
            settingsSection.style.display = 'none';
            saveSettings();
        }
    });

    // Обработчик сохранения настроек
    saveButton.addEventListener('click', saveSettings);

    // Загрузка настроек из хранилища
    function loadSettings() {
        chrome.runtime.sendMessage({action: 'loadSettings'}, function(response) {
            // Проверяем наличие ошибки соединения
            if (chrome.runtime.lastError) {
                console.warn('Ошибка загрузки настроек:', chrome.runtime.lastError.message);
                statusMessage.textContent = 'Ошибка загрузки настроек';
                statusMessage.className = 'status-message disabled';
            } else if (response) {
                proxyToggle.checked = response.enabled;
                proxyHost.value = response.host || '';
                proxyPort.value = response.port || '';
                
                if (response.enabled) {
                    settingsSection.style.display = 'block';
                    statusMessage.textContent = `Прокси включен: ${response.host}:${response.port}`;
                    statusMessage.className = 'status-message enabled';
                } else {
                    settingsSection.style.display = 'none';
                    statusMessage.textContent = 'Прокси отключен';
                    statusMessage.className = 'status-message disabled';
                }
            }
        });
    }

    // Сохранение настроек в хранилище
    function saveSettings() {
        const settings = {
            enabled: proxyToggle.checked,
            host: proxyHost.value.trim(),
            port: proxyPort.value.trim()
        };
    
    
        // Валидация и сохранение настроек
        if (settings.enabled) {
            const validationResult = validateProxySettings(settings.host, settings.port);
            if (validationResult !== true) {
                statusMessage.textContent = validationResult;
                statusMessage.className = 'status-message disabled';
                return;
            }
        }
        
        saveSettingsToStorage(settings);
        
        // После сохранения обновляем статус иконки с проверкой доступности
        if (settings.enabled) {
            chrome.runtime.sendMessage({
                action: 'updateIconStatus',
                settings: settings
            }, function(response) {
                // Проверяем наличие ошибки соединения
                if (chrome.runtime.lastError) {
                    console.warn('Ошибка обновления статуса иконки:', chrome.runtime.lastError.message);
                }
            });
        }
    }

    // Функция для валидации настроек прокси
    function validateProxySettings(host, port) {
        // Проверка хоста
        if (!host || host.trim() === '') {
            return 'Укажите хост прокси-сервера';
        }
        
        // Проверка на валидный хост/IP
        const hostRegex = /^[a-zA-Z0-9.-]+$/;
        if (!hostRegex.test(host)) {
            return 'Некорректный формат хоста';
        }
        
        // Проверка порта
        if (!port || port.trim() === '') {
            return 'Укажите порт прокси-сервера';
        }
        
        const portNum = parseInt(port);
        if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
            return 'Порт должен быть числом от 1 до 65535';
        }
        
        return true;
    }
    
    // Вспомогательная функция для сохранения настроек после проверки
    function saveSettingsToStorage(settings) {
        chrome.runtime.sendMessage({
            action: 'saveSettings',
            settings: settings
        }, function(response) {
            // Проверяем наличие ошибки соединения
            if (chrome.runtime.lastError) {
                console.warn('Ошибка сохранения настроек:', chrome.runtime.lastError.message);
                alert('Ошибка сохранения настроек: ' + chrome.runtime.lastError.message);
            } else if (response && response.success) {
                if (settings.enabled) {
                    statusMessage.textContent = `Прокси включен: ${settings.host}:${settings.port}`;
                    statusMessage.className = 'status-message enabled';
                } else {
                    statusMessage.textContent = 'Прокси отключен';
                    statusMessage.className = 'status-message disabled';
                }
                
            } else {
                alert('Ошибка при сохранении настроек');
            }
        });
    }

    // Автоматическое сохранение при изменении полей ввода
    proxyHost.addEventListener('input', debounce(saveSettings, 1000));
    proxyPort.addEventListener('input', debounce(saveSettings, 1000));

    // Функция для предотвращения частых сохранений
    function debounce(func, wait) {
      let timeout;
      return function executedFunction(...args) {
        const later = () => {
          clearTimeout(timeout);
          func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
      };
    }
  
    // Обработчик сообщений от background script для проверки доступности прокси
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'checkProxyAvailability') {
        testProxyConnection(request.settings.host, request.settings.port)
          .then(isAvailable => {
            sendResponse({ available: isAvailable });
          })
          .catch(() => {
            sendResponse({ available: false });
          });
        return true; // Асинхронный ответ
      }
    });
  
    // Функция для тестирования соединения с прокси-сервером
    function testProxyConnection(host, port) {
      return new Promise((resolve) => {
        // Используем фиктивную проверку для демонстрации
        // В реальном приложении здесь можно добавить реальную логику проверки
        // Например, попытка подключения через WebSocket или использование fetch с proxy-agent
        
        // Для демо-целей используем простую симуляцию
        // В реальности лучше делать проверку через отдельный серверный эндпоинт
        
        const successChance = Math.random() > 0.3; // 70% шанс успеха для демонстрации
        
        // Имитируем задержку сети
        setTimeout(() => {
          resolve(successChance);
        }, 1000);
      });
    }
  });