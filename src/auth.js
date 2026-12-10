const API_ORIGIN = 'https://api.kolgaev.ru';
const AUTH_SESSION = 'accountSession';
let authQueue = Promise.resolve();

async function authRequest(path, { method = 'GET', token, body } = {}) {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';

    let response;
    try {
        response = await fetch(`${API_ORIGIN}/v1${path}`, {
            method,
            headers,
            body: body && JSON.stringify(body),
            credentials: 'omit',
            redirect: 'error',
            cache: 'no-store',
            signal: AbortSignal.timeout(12000)
        });
    } catch {
        throw new Error('Не удалось связаться с API');
    }
    if (!response.ok) {
        const messages = {
            401: token ? 'Сессия истекла. Войдите снова.' : 'Неверный логин или пароль',
            422: 'Проверьте логин и пароль'
        };
        const error = new Error(messages[response.status] || `Ошибка API (${response.status})`);
        error.status = response.status;
        throw error;
    }
    if (method === 'DELETE') return;
    return response.json().catch(() => {
        throw new Error('API вернул некорректный ответ');
    });
}

function accountProfile(user) {
    if (!user || typeof user !== 'object' || Array.isArray(user)) {
        throw new Error('API вернул некорректный профиль');
    }
    const name = [user.name, user.login, user.email].find(
        (value) => typeof value === 'string' && value.trim()
    )?.trim() || 'Аккаунт';
    const avatar = [user.avatar_url, user.avatar].find(
        (value) => typeof value === 'string' && value.trim()
    );
    try {
        const url = new URL(avatar || '', API_ORIGIN);
        if (avatar && url.protocol === 'https:' && !url.username && !url.password) {
            return { name, avatar: url.href };
        }
    } catch {
        // The popup displays initials when the profile has no usable image.
    }
    return { name };
}

async function handleAuth(request) {
    const { [AUTH_SESSION]: session } = await chrome.storage.session.get(AUTH_SESSION);
    if (request.action === 'authLogin') {
        if (session) return { profile: session.profile };
        const { token, user } = await authRequest('/auth/login', {
            method: 'POST',
            body: { login: request.login, password: request.password }
        }) || {};
        if (typeof token !== 'string' || !token.trim()) {
            throw new Error('API не вернул токен входа');
        }
        const profile = accountProfile(user);
        await chrome.storage.session.set({ [AUTH_SESSION]: { token, profile } });
        return { profile };
    }

    if (!session) return {};

    try {
        if (request.action === 'authLogout') {
            await authRequest('/auth/logout', { method: 'DELETE', token: session.token });
            await chrome.storage.session.remove(AUTH_SESSION);
            return {};
        }
        const user = await authRequest('/user', { token: session.token });
        const profile = accountProfile(user);
        await chrome.storage.session.set({ [AUTH_SESSION]: { ...session, profile } });
        return { profile };
    } catch (error) {
        if (error.status === 401) {
            await chrome.storage.session.remove(AUTH_SESSION);
            return { error: request.action === 'authStatus' ? error.message : undefined };
        }
        return { profile: session.profile, error: error.message };
    }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    const actions = ['authStatus', 'authLogin', 'authLogout'];
    if (sender.url !== chrome.runtime.getURL('src/popup.html') || !actions.includes(request?.action)) {
        return false;
    }
    const operation = authQueue.then(() => handleAuth(request));
    authQueue = operation.catch(() => {});
    operation.then(sendResponse, (error) => sendResponse({ error: error.message }));
    return true;
});
