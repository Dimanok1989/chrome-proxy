// Логика работы popup окна расширения

document.addEventListener('DOMContentLoaded', function() {
    document.addEventListener('click', function(event) {
        const popupContainer = document.querySelector('.container');
        if (!popupContainer.contains(event.target)) {
            window.close();
        }
    });

    const container = document.querySelector('.container');
    container.addEventListener('click', function(event) {
        event.stopPropagation();
    });

    const proxyToggle = document.getElementById('proxyToggle');
    const settingsSection = document.getElementById('settingsSection');
    const proxyHost = document.getElementById('proxyHost');
    const proxyPort = document.getElementById('proxyPort');
    const bypassRuToggle = document.getElementById('bypassRuToggle');
    const saveButton = document.getElementById('saveButton');
    const statusMessage = document.getElementById('statusMessage');

    loadSettings();

    proxyToggle.addEventListener('change', function() {
        if (this.checked) {
            settingsSection.style.display = 'block';
        } else {
            settingsSection.style.display = 'none';
        }
        saveSettings();
    });

    saveButton.addEventListener('click', saveSettings);
    bypassRuToggle.addEventListener('change', saveSettings);

    function getCurrentSettings() {
        return {
            enabled: proxyToggle.checked,
            host: proxyHost.value.trim(),
            port: proxyPort.value.trim(),
            bypassRuDomains: bypassRuToggle.checked
        };
    }

    function renderStatus(status) {
        statusMessage.textContent = getStatusMessage(status);
        statusMessage.className = getStatusClassName(status);
    }

    function loadSettings() {
        renderStatus(PROXY_STATUS.CHECKING);

        chrome.runtime.sendMessage({ action: 'loadState' }, function(response) {
            if (chrome.runtime.lastError) {
                console.warn('Ошибка загрузки настроек:', chrome.runtime.lastError.message);
                statusMessage.textContent = 'Ошибка загрузки настроек';
                statusMessage.className = 'status-message error';
                return;
            }

            if (!response?.settings) {
                return;
            }

            const settings = response.settings;
            proxyToggle.checked = settings.enabled;
            proxyHost.value = settings.host || '';
            proxyPort.value = settings.port || '';
            bypassRuToggle.checked = Boolean(settings.bypassRuDomains);
            settingsSection.style.display = settings.enabled ? 'block' : 'none';
            renderStatus(isProxyConfigured(settings) ? response.status : PROXY_STATUS.DISABLED);
        });
    }

    function saveSettings() {
        const settings = getCurrentSettings();

        if (settings.enabled) {
            const validationResult = validateProxySettings(settings.host, settings.port);
            if (validationResult !== true) {
                statusMessage.textContent = validationResult;
                statusMessage.className = 'status-message error';
                return;
            }

            renderStatus(PROXY_STATUS.CHECKING);
        } else {
            renderStatus(PROXY_STATUS.DISABLED);
        }

        saveSettingsToStorage(settings);
    }

    function saveSettingsToStorage(settings) {
        chrome.runtime.sendMessage({ action: 'saveSettings', settings }, function(response) {
            if (chrome.runtime.lastError) {
                console.warn('Ошибка сохранения настроек:', chrome.runtime.lastError.message);
                alert('Ошибка сохранения настроек: ' + chrome.runtime.lastError.message);
                return;
            }

            if (!response?.success) {
                alert('Ошибка при сохранении настроек');
                return;
            }

            renderStatus(response.status);
        });
    }

    proxyHost.addEventListener('input', debounce(saveSettings, 1000));
    proxyPort.addEventListener('input', debounce(saveSettings, 1000));

    function debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            clearTimeout(timeout);
            timeout = setTimeout(() => func(...args), wait);
        };
    }

    chrome.runtime.onMessage.addListener((request) => {
        if (request.action !== 'statusChanged') {
            return;
        }

        if (!proxyToggle.checked) {
            renderStatus(PROXY_STATUS.DISABLED);
            return;
        }

        renderStatus(request.status);
    });
});
