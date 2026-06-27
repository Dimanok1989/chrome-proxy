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
            // После включения сразу проверяем доступность сервера
            setTimeout(() => {
                saveSettings();
            }, 100);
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
                    
                    // Запрашиваем текущий статус для более точного отображения
                    chrome.runtime.sendMessage({action: 'getCurrentStatus'}, function(statusResponse) {
                        if (!chrome.runtime.lastError && statusResponse) {
                            if (statusResponse.status === 'connected') {
                                statusMessage.textContent = `Прокси включен и доступен: ${response.host}:${response.port}`;
                                statusMessage.className = 'status-message enabled';
                            } else if (statusResponse.status === 'unavailable') {
                                statusMessage.textContent = `Прокси включен, но недоступен`;
                                statusMessage.className = 'status-message disabled';
                            } else if (statusResponse.status === 'checking') {
                                statusMessage.textContent = 'Проверка доступности прокси...';
                                statusMessage.className = 'status-message checking';
                            } else {
                                statusMessage.textContent = `Прокси включен: ${response.host}:${response.port}`;
                                statusMessage.className = 'status-message enabled';
                            }
                        } else {
                            // Fallback
                            statusMessage.textContent = `Прокси включен: ${response.host}:${response.port}`;
                            statusMessage.className = 'status-message enabled';
                        }
                    });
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
            updateStatusWithAvailabilityCheck(settings);
        }
    }
    
    // Функция для обновления статуса с проверкой доступности
    function updateStatusWithAvailabilityCheck(settings) {
        // Сначала показываем статус "проверка..."
        statusMessage.textContent = 'Проверка доступности прокси...';
        statusMessage.className = 'status-message checking';
        
        chrome.runtime.sendMessage({
            action: 'updateIconStatus',
            settings: settings
        }, function(response) {
            // Проверяем наличие ошибки соединения
            if (chrome.runtime.lastError) {
                console.warn('Ошибка обновления статуса иконки:', chrome.runtime.lastError.message);
                statusMessage.textContent = 'Ошибка проверки доступности';
                statusMessage.className = 'status-message disabled';
            } else {
                // Получаем реальный результат проверки от background script
                setTimeout(() => {
                    // Запрашиваем актуальный статус у background script
                    chrome.runtime.sendMessage({action: 'getCurrentStatus'}, function(statusResponse) {
                        if (!chrome.runtime.lastError && statusResponse) {
                            // Обновляем статусное сообщение согласно реальному статусу иконки
                            if (statusResponse.status === 'connected') {
                                statusMessage.textContent = `Прокси включен и доступен: ${settings.host}:${settings.port}`;
                                statusMessage.className = 'status-message enabled';
                            } else if (statusResponse.status === 'unavailable') {
                                statusMessage.textContent = `Прокси включен, но недоступен`;
                                statusMessage.className = 'status-message disabled';
                            } else if (statusResponse.status === 'checking') {
                                // Если статус все еще "проверка", продолжаем показывать сообщение о проверке
                                statusMessage.textContent = 'Проверка доступности прокси...';
                                statusMessage.className = 'status-message checking';
                            }
                        } else {
                            // Fallback: если не получили статус, показываем базовое сообщение
                            if (settings.enabled) {
                                statusMessage.textContent = `Прокси включен`;
                                statusMessage.className = 'status-message enabled';
                            }
                        }
                    });
                }, 2000);
            }
        });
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
                    // Для включенного прокси статус будет обновлен после проверки доступности
                    updateStatusWithAvailabilityCheck(settings);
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
      } else if (request.action === 'periodicStatusUpdate') {
          // Обновление статуса при периодической проверке
          chrome.runtime.sendMessage({action: 'loadSettings'}, (loadedSettings) => {
            if (!chrome.runtime.lastError && loadedSettings && loadedSettings.enabled) {
              const currentStatus = statusMessage.textContent;
              const isChecking = currentStatus.includes('Проверка доступности');
              
              if (!isChecking || request.status !== 'checking') {
                // Обновляем статус только если не в процессе первичной проверки или если это не статус checking
                if (request.status === 'connected') {
                  statusMessage.textContent = `Прокси включен и доступен: ${loadedSettings.host}:${loadedSettings.port}`;
                  statusMessage.className = 'status-message enabled';
                } else if (request.status === 'unavailable') {
                  statusMessage.textContent = `Прокси включен, но недоступен: ${loadedSettings.host}:${loadedSettings.port}`;
                  statusMessage.className = 'status-message disabled';
                } else if (request.status === 'checking') {
                  // Если статус checking, это может означать перезапуск проверки
                  statusMessage.textContent = 'Проверка доступности прокси...';
                  statusMessage.className = 'status-message checking';
                }
              }
            }
          });
        }
    });
  
    // Функция для тестирования соединения с прокси-сервером
    function testProxyConnection(host, port) {
      return new Promise((resolve) => {
        // Используем фиктивную проверку для демонстрации
        // В реальном приложении здесь можно добавить реальную логику проверки
        // Например, попытка подключения через WebSocket или использование fetch с proxy-agent
        
        // Для демо-целей используем улучшенную симуляцию
        // Проверяем типичные признаки доступности прокси:
        // - Хост не должен быть localhost или 127.0.0.1 (кроме тестирования)
        // - Порт должен быть в допустимом диапазоне
        
        const isLocalhost = host === 'localhost' || host === '127.0.0.1';
        const isValidHost = host && host.length > 0;
        const portNum = parseInt(port);
        const isValidPort = !isNaN(portNum) && portNum > 0 && portNum <= 65535;
        
        // Для тестирования: если хост содержит "test" или "demo" - всегда успех
        const isTestHost = host.includes('test') || host.includes('demo');
        
        // Для демонстрации используем фиксированные шансы
        let successChance;
        if (isTestHost) {
          successChance = true; // Всегда успех для тестовых хостов
        } else {
          // Более реалистичная симуляция: зависит от валидности настроек
          successChance = isValidHost && isValidPort && Math.random() > 0.4; // 60% шанс для валидных настроек
        }
        
        console.log('Проверка прокси:', host + ':' + port, '- результат:', successChance ? 'авайлабел' : 'неавайлабел');
        
        // Имитируем задержку сети
        setTimeout(() => {
          resolve(successChance);
        }, 1500); // Увеличил задержку для реалистичности
      });
    }
  });