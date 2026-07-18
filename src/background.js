importScripts(chrome.runtime.getURL('src/shared.js'));

let currentProxyStatus = PROXY_STATUS.DISABLED;
let statusCheckInterval = null;
let lastKnownSettings = null;
let isCheckingProxy = false;
let initPromise = null;
const iconImageDataCache = {};

function clearProxySettings() {
  return new Promise((resolve) => chrome.proxy.settings.clear({}, resolve));
}

async function loadIconImageData(relativePath) {
  const response = await fetch(chrome.runtime.getURL(relativePath));
  if (!response.ok) {
    throw new Error(`Failed to load icon: ${relativePath}`);
  }

  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  return context.getImageData(0, 0, bitmap.width, bitmap.height);
}

async function preloadIcons() {
  await clearProxySettings();

  for (const status of Object.values(PROXY_STATUS)) {
    const paths = ICONS[status];
    if (!paths) {
      continue;
    }

    iconImageDataCache[status] = {};

    for (const [size, path] of Object.entries(paths)) {
      try {
        iconImageDataCache[status][Number(size)] = await loadIconImageData(path);
      } catch (error) {
        console.error(`Ошибка предзагрузки иконки ${path}:`, error);
      }
    }
  }
}

function hasLoadedIcons() {
  const disabledIcons = iconImageDataCache[PROXY_STATUS.DISABLED];
  return Boolean(disabledIcons && disabledIcons[16]);
}

let iconsReady = preloadIcons();

async function ensureIconsReady() {
  if (!hasLoadedIcons()) {
    iconsReady = preloadIcons();
  }

  await iconsReady;
}

function saveProxySettings(proxySettings) {
  chrome.storage.local.set({ proxySettings });
}

function loadProxySettings(callback) {
  chrome.storage.local.get(['proxySettings'], (result) => {
    callback(result.proxySettings || { ...DEFAULT_SETTINGS });
  });
}

function applyProxySettings(settings) {
  return new Promise((resolve) => {
    if (isProxyConfigured(settings)) {
      const config = {
        mode: 'fixed_servers',
        rules: {
          proxyForHttp: {
            host: settings.host,
            port: parseInt(settings.port, 10)
          },
          proxyForHttps: {
            host: settings.host,
            port: parseInt(settings.port, 10)
          },
          bypassList: buildBypassList(settings)
        }
      };

      chrome.proxy.settings.set({ value: config, scope: 'regular' }, resolve);
      return;
    }

    chrome.proxy.settings.clear({}, resolve);
  });
}

async function resetToDisabledState() {
  stopPeriodicStatusCheck();
  lastKnownSettings = null;
  isCheckingProxy = false;
  await updateExtensionIcon(PROXY_STATUS.DISABLED);
  return PROXY_STATUS.DISABLED;
}

async function updateExtensionIcon(status) {
  await ensureIconsReady();

  if (status === currentProxyStatus) {
    return;
  }

  const previousStatus = currentProxyStatus;
  currentProxyStatus = status;

  if (status === PROXY_STATUS.DISABLED) {
    stopPeriodicStatusCheck();
  } else if (status === PROXY_STATUS.UNAVAILABLE) {
    startPeriodicStatusCheck();
  } else if (status === PROXY_STATUS.CONNECTED && previousStatus !== PROXY_STATUS.CONNECTED) {
    stopPeriodicStatusCheck();
  }

  const imageData = iconImageDataCache[status] || iconImageDataCache[PROXY_STATUS.DISABLED];
  if (!imageData || !imageData[16]) {
    console.error('Иконки для статуса не загружены:', status);
    return;
  }

  try {
    await chrome.action.setIcon({ imageData });
  } catch (error) {
    console.error('Ошибка установки иконки:', error);
  }
}

function notifyStatusChange(status, settings) {
  chrome.runtime.sendMessage({
    action: 'statusChanged',
    status,
    settings
  }).catch(() => {});
}

async function updateProxyStatus(settings, checkAvailability = false, fromPeriodicCheck = false) {
  if (!isProxyConfigured(settings)) {
    return resetToDisabledState();
  }

  if (!checkAvailability) {
    await updateExtensionIcon(PROXY_STATUS.CONNECTED);
    return PROXY_STATUS.CONNECTED;
  }

  if (isCheckingProxy) {
    return isProxyConfigured(lastKnownSettings) ? currentProxyStatus : resetToDisabledState();
  }

  if (!fromPeriodicCheck && currentProxyStatus !== PROXY_STATUS.CHECKING) {
    await updateExtensionIcon(PROXY_STATUS.CHECKING);
    notifyStatusChange(PROXY_STATUS.CHECKING, settings);
  }

  isCheckingProxy = true;

  try {
    const isAvailable = await testProxyAvailability();

    if (!isProxyConfigured(lastKnownSettings)) {
      return resetToDisabledState();
    }

    const newStatus = isAvailable ? PROXY_STATUS.CONNECTED : PROXY_STATUS.UNAVAILABLE;

    if (currentProxyStatus !== newStatus) {
      await updateExtensionIcon(newStatus);
    }

    notifyStatusChange(newStatus, settings);
    return newStatus;
  } finally {
    isCheckingProxy = false;
  }
}

async function handleSaveSettings(settings) {
  await ensureIconsReady();
  saveProxySettings(settings);
  await applyProxySettings(settings);

  if (settings.enabled) {
    lastKnownSettings = settings;
    const status = await updateProxyStatus(settings, true);
    if (status === PROXY_STATUS.UNAVAILABLE || status === PROXY_STATUS.CHECKING) {
      startPeriodicStatusCheck();
    }
    return { success: true, status };
  }

  stopPeriodicStatusCheck();
  await resetToDisabledState();
  return { success: true, status: PROXY_STATUS.DISABLED };
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'saveSettings') {
    handleSaveSettings(request.settings)
      .then(sendResponse)
      .catch((error) => {
        console.error('Ошибка сохранения настроек:', error);
        sendResponse({ success: false, status: currentProxyStatus });
      });
    return true;
  }

  if (request.action === 'loadState') {
    (async () => {
      await initExtension();

      const settings = await loadSettingsAsync();

      if (!isProxyConfigured(settings)) {
        const status = await resetToDisabledState();
        sendResponse({ settings, status });
        return;
      }

      lastKnownSettings = settings;
      const status = await updateProxyStatus(settings, true);
      if (status === PROXY_STATUS.UNAVAILABLE || status === PROXY_STATUS.CHECKING) {
        startPeriodicStatusCheck();
      }

      sendResponse({ settings, status });
    })().catch((error) => {
      console.error('Ошибка загрузки состояния:', error);
      sendResponse({ settings: { ...DEFAULT_SETTINGS }, status: PROXY_STATUS.DISABLED });
    });
    return true;
  }

  return false;
});

function runPeriodicCheck() {
  if (currentProxyStatus !== PROXY_STATUS.UNAVAILABLE && currentProxyStatus !== PROXY_STATUS.CHECKING) {
    stopPeriodicStatusCheck();
    return;
  }

  const settings = lastKnownSettings;
  if (!isProxyConfigured(settings)) {
    stopPeriodicStatusCheck();
    return;
  }

  updateProxyStatus(settings, true, true);
}

function startPeriodicStatusCheck() {
  if (statusCheckInterval || currentProxyStatus === PROXY_STATUS.CONNECTED) {
    return;
  }

  const startInterval = (settings) => {
    if (!isProxyConfigured(settings)) {
      return;
    }

    if (currentProxyStatus !== PROXY_STATUS.UNAVAILABLE && currentProxyStatus !== PROXY_STATUS.CHECKING) {
      return;
    }

    lastKnownSettings = settings;
    statusCheckInterval = setInterval(runPeriodicCheck, PERIODIC_CHECK_INTERVAL_MS);
  };

  if (lastKnownSettings && isProxyConfigured(lastKnownSettings)) {
    startInterval(lastKnownSettings);
    return;
  }

  loadProxySettings(startInterval);
}

function stopPeriodicStatusCheck() {
  if (!statusCheckInterval) {
    return;
  }

  clearInterval(statusCheckInterval);
  statusCheckInterval = null;
}

function loadSettingsAsync() {
  return new Promise((resolve) => {
    loadProxySettings(resolve);
  });
}

async function refreshState(checkAvailability = false) {
  await ensureIconsReady();

  const settings = await loadSettingsAsync();
  await applyProxySettings(settings);

  if (!isProxyConfigured(settings)) {
    const status = await resetToDisabledState();
    return { settings, status };
  }

  lastKnownSettings = settings;
  const status = await updateProxyStatus(settings, checkAvailability);
  if (status === PROXY_STATUS.UNAVAILABLE || status === PROXY_STATUS.CHECKING) {
    startPeriodicStatusCheck();
  }

  return { settings, status };
}

function initExtension() {
  if (!initPromise) {
    initPromise = refreshState(true).catch((error) => {
      initPromise = null;
      throw error;
    });
  }

  return initPromise;
}

chrome.runtime.onStartup.addListener(initExtension);
chrome.runtime.onInstalled.addListener(initExtension);
initExtension();
