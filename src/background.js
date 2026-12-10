importScripts(chrome.runtime.getURL('src/shared.js'));
importScripts(chrome.runtime.getURL('src/auth.js'));

const CHECK_ALARM = 'proxy-health';
let settings = { ...DEFAULT_SETTINGS };
let status = PROXY_STATUS.DISABLED;
let initialized = false;
let queue = Promise.resolve();

// Proxy settings, storage and probe results must be processed in order.
function enqueue(operation) {
  const result = queue.then(operation);
  queue = result.catch((error) => console.error('Ошибка управления прокси:', error));
  return result;
}

function chromeCall(api, method, ...args) {
  return new Promise((resolve, reject) => {
    api[method](...args, (result) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
      } else {
        resolve(result);
      }
    });
  });
}

function readEffectiveProxy() {
  return chromeCall(chrome.proxy.settings, 'get', { incognito: false });
}

function matchesProxy(effective, expected) {
  const rules = effective.value?.rules;
  return effective.levelOfControl === 'controlled_by_this_extension'
    && effective.value?.mode === 'fixed_servers'
    && [rules?.proxyForHttp, rules?.proxyForHttps].every((server) =>
      server?.host?.toLowerCase() === expected.host.toLowerCase()
      && server.port === Number(expected.port)
      && (server.scheme ?? 'http') === 'http')
    && [...(rules?.bypassList ?? [])].sort().join(',') === buildBypassList(expected).sort().join(',');
}

async function applyProxySettings(nextSettings) {
  if (!isProxyConfigured(nextSettings)) {
    await chromeCall(chrome.proxy.settings, 'clear', { scope: 'regular' });
    if ((await readEffectiveProxy()).levelOfControl === 'controlled_by_this_extension') {
      throw new Error('Chrome не отключил прокси расширения');
    }
    return;
  }

  const effective = await readEffectiveProxy();
  if (matchesProxy(effective, nextSettings)) {
    return;
  }

  if (!['controllable_by_this_extension', 'controlled_by_this_extension'].includes(effective.levelOfControl)) {
    throw new Error('Настройки прокси контролируются политикой Chrome или другим расширением');
  }

  const server = { host: nextSettings.host, port: Number(nextSettings.port) };
  await chromeCall(chrome.proxy.settings, 'set', {
    scope: 'regular',
    value: {
      mode: 'fixed_servers',
      rules: {
        proxyForHttp: server,
        proxyForHttps: server,
        bypassList: buildBypassList(nextSettings)
      }
    }
  });

  if (!matchesProxy(await readEffectiveProxy(), nextSettings)) {
    throw new Error('Chrome не применил выбранные настройки прокси');
  }
}

async function publishStatus(nextStatus) {
  status = nextStatus;
  chromeCall(chrome.runtime, 'sendMessage', { action: 'statusChanged', status, settings }).catch(() => {});
  // Chromium loads icon paths relative to this service worker.
  const path = Object.fromEntries(Object.entries(ICONS[status]).map(([size, icon]) => [
    size, chrome.runtime.getURL(icon)
  ]));
  const presentation = await Promise.allSettled([
    chromeCall(chrome.action, 'setIcon', { path }),
    chromeCall(chrome.action, 'setTitle', { title: getStatusMessage(status) })
  ]);
  for (const result of presentation) {
    if (result.status === 'rejected') {
      console.warn('Ошибка обновления значка:', result.reason);
    }
  }
}

async function syncAlarm() {
  if (!settings.enabled) {
    await chromeCall(chrome.alarms, 'clear', CHECK_ALARM);
  } else if (!(await chromeCall(chrome.alarms, 'get', CHECK_ALARM))) {
    await chrome.alarms.create(CHECK_ALARM, { periodInMinutes: 1 });
  }
}

async function refreshStatus(showChecking = false) {
  if (!settings.enabled) {
    await publishStatus(PROXY_STATUS.DISABLED);
    return;
  }

  let available = false;
  try {
    await applyProxySettings(settings);
    if (showChecking) {
      await publishStatus(PROXY_STATUS.CHECKING);
    }
    available = isProxyConfigured(settings)
      && await testProxyAvailability()
      && matchesProxy(await readEffectiveProxy(), settings);
  } catch (error) {
    console.warn('Прокси недоступен:', error);
  }
  await publishStatus(available ? PROXY_STATUS.CONNECTED : PROXY_STATUS.UNAVAILABLE);
}

async function initialize() {
  if (initialized) {
    return;
  }

  const stored = await chromeCall(chrome.storage.local, 'get', 'proxySettings');
  settings = normalizeSettings(stored.proxySettings);
  await syncAlarm();
  if (!settings.enabled) {
    await applyProxySettings(settings);
  }
  await refreshStatus(true);
  initialized = true;
}

async function saveSettings(requestedSettings) {
  await initialize();
  const nextSettings = normalizeSettings(requestedSettings);
  if (nextSettings.enabled && !isProxyConfigured(nextSettings)) {
    throw new Error(validateProxySettings(nextSettings.host, nextSettings.port));
  }

  await publishStatus(PROXY_STATUS.CHECKING);
  try {
    await applyProxySettings(nextSettings);
    await chromeCall(chrome.storage.local, 'set', { proxySettings: nextSettings });
  } catch (error) {
    try {
      await applyProxySettings(settings);
    } catch (rollbackError) {
      console.error('Ошибка восстановления настроек прокси:', rollbackError);
    }
    await refreshStatus();
    throw error;
  }

  settings = nextSettings;
  await syncAlarm().catch((error) => console.warn('Ошибка планирования проверки прокси:', error));
  await refreshStatus();
  return { success: true, settings, status };
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request?.action !== 'loadState' && request?.action !== 'saveSettings') {
    return false;
  }
  enqueue(async () => {
    if (request.action === 'saveSettings') {
      return saveSettings(request.settings);
    }
    const alreadyInitialized = initialized;
    await initialize();
    if (alreadyInitialized) {
      await refreshStatus(true);
    }
    return { success: true, settings, status };
  }).then(sendResponse, (error) => {
    sendResponse({ success: false, error: error.message, settings, status });
  });
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CHECK_ALARM) {
    enqueue(async () => {
      if (initialized) {
        await refreshStatus();
      } else {
        await initialize();
      }
    }).catch(() => {});
  }
});

function restore() {
  enqueue(initialize).catch(() => {});
}

chrome.runtime.onStartup.addListener(restore);
chrome.runtime.onInstalled.addListener(restore);
