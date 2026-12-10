const PROXY_STATUS = {
  DISABLED: 'disabled',
  CHECKING: 'checking',
  UNAVAILABLE: 'unavailable',
  CONNECTED: 'connected'
};

const CHECK_URL = 'https://www.gstatic.com/generate_204';
const CHECK_TIMEOUT_MS = 5000;
const PERIODIC_CHECK_INTERVAL_MS = 10000;

const ICONS = Object.fromEntries(Object.values(PROXY_STATUS).map((status) => [
  status,
  Object.fromEntries([16, 32, 48, 128].map((size) => [
    size, `src/icons/${status}-${size}.png`
  ]))
]));

const DEFAULT_SETTINGS = {
  host: '',
  port: '',
  enabled: false,
  bypassRuDomains: false
};

const BASE_BYPASS_LIST = ['localhost', '127.0.0.1'];
const RU_BYPASS_PATTERNS = ['*.ru'];

function buildBypassList(settings) {
  const bypassList = [...BASE_BYPASS_LIST];

  if (settings?.bypassRuDomains) {
    bypassList.push(...RU_BYPASS_PATTERNS);
  }

  return bypassList;
}

function validateProxySettings(host, port) {
  if (typeof host !== 'string' || !host.trim()) {
    return 'Укажите хост прокси-сервера';
  }

  const hostRegex = /^[a-zA-Z0-9.-]+$/;
  if (!hostRegex.test(host)) {
    return 'Некорректный формат хоста';
  }

  if (port == null || !String(port).trim()) {
    return 'Укажите порт прокси-сервера';
  }

  const portNum = Number(port);
  if (!/^\d+$/.test(String(port)) || portNum < 1 || portNum > 65535) {
    return 'Порт должен быть числом от 1 до 65535';
  }

  return true;
}

function getStatusMessage(status) {
  switch (status) {
    case PROXY_STATUS.CONNECTED:
      return 'Прокси включен и доступен';
    case PROXY_STATUS.UNAVAILABLE:
      return 'Прокси включен, но недоступен';
    case PROXY_STATUS.CHECKING:
      return 'Проверка доступности прокси...';
    case PROXY_STATUS.DISABLED:
    default:
      return 'Прокси отключен';
  }
}

function getStatusClassName(status) {
  switch (status) {
    case PROXY_STATUS.CONNECTED:
      return 'status-message enabled';
    case PROXY_STATUS.CHECKING:
      return 'status-message checking';
    case PROXY_STATUS.UNAVAILABLE:
      return 'status-message unavailable';
    case PROXY_STATUS.DISABLED:
    default:
      return 'status-message disabled';
  }
}

function isProxyConfigured(settings) {
  return settings?.enabled === true && validateProxySettings(settings.host, settings.port) === true;
}

function normalizeSettings(settings) {
  return {
    ...DEFAULT_SETTINGS,
    host: typeof settings?.host === 'string' ? settings.host.trim() : '',
    port: ['string', 'number'].includes(typeof settings?.port) ? String(settings.port).trim() : '',
    enabled: settings?.enabled === true,
    bypassRuDomains: settings?.bypassRuDomains === true
  };
}

async function testProxyAvailability() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);

  try {
    const response = await fetch(CHECK_URL, {
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal
    });
    return response.status === 204;
  } catch (error) {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}
