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

    let revision = 0;
    let pendingSave = false;
    let saveTimer;
    const controls = [proxyToggle, proxyHost, proxyPort, bypassRuToggle, saveButton];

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

    function renderSettings(settings) {
        proxyToggle.checked = settings.enabled;
        proxyHost.value = settings.host;
        proxyPort.value = settings.port;
        bypassRuToggle.checked = settings.bypassRuDomains;
        settingsSection.style.display = settings.enabled ? 'block' : 'none';
    }

    function renderError(message) {
        statusMessage.textContent = message;
        statusMessage.className = 'status-message error';
    }

    function loadSettings() {
        controls.forEach((control) => { control.disabled = true; });
        renderStatus(PROXY_STATUS.CHECKING);

        chrome.runtime.sendMessage({ action: 'loadState' }, function(response) {
            const error = chrome.runtime.lastError;
            controls.forEach((control) => { control.disabled = false; });
            if (response?.settings) {
                renderSettings(response.settings);
            }
            if (error || !response?.success) {
                renderError(error?.message || response?.error || 'Ошибка загрузки настроек');
                return;
            }
            renderStatus(response.status);
        });
    }

    function saveSettings() {
        clearTimeout(saveTimer);
        const requestRevision = ++revision;
        pendingSave = false;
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

        pendingSave = true;
        chrome.runtime.sendMessage({ action: 'saveSettings', settings }, function(response) {
            const error = chrome.runtime.lastError;
            if (requestRevision !== revision) {
                return;
            }
            pendingSave = false;
            if (error || !response?.success) {
                if (response?.settings) {
                    renderSettings(response.settings);
                }
                renderError(error?.message || response?.error || 'Ошибка сохранения настроек');
                return;
            }
            renderStatus(response.status);
        });
    }

    function scheduleSave() {
        revision++;
        pendingSave = false;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveSettings, 1000);
    }

    proxyHost.addEventListener('input', scheduleSave);
    proxyPort.addEventListener('input', scheduleSave);

    chrome.runtime.onMessage.addListener((request) => {
        if (request.action !== 'statusChanged' || pendingSave || controls[0].disabled) {
            return;
        }

        const draft = getCurrentSettings();
        if (Object.entries(draft).every(([key, value]) => request.settings?.[key] === value)) {
            renderStatus(request.status);
        }
    });
});
