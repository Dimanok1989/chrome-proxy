const authToggle = document.getElementById('authToggle');
const authPanel = document.getElementById('authPanel');
const authForm = document.getElementById('authForm');
const authAccount = document.getElementById('authAccount');
const authLogin = document.getElementById('authLogin');
const authPassword = document.getElementById('authPassword');
const authAvatar = document.getElementById('authAvatar');
const authLabel = document.getElementById('authLabel');
const authName = document.getElementById('authName');
const authLogout = document.getElementById('authLogout');
const authMessage = document.getElementById('authMessage');

function showAuthPanel(show) {
    authPanel.hidden = !show;
    authToggle.setAttribute('aria-expanded', String(show));
}

function showAuthError(message = '') {
    authMessage.textContent = message;
    authMessage.hidden = !message;
    if (message) showAuthPanel(true);
}

function renderAccount({ profile, error }) {
    authForm.hidden = Boolean(profile);
    authAccount.hidden = !profile;
    authToggle.classList.toggle('signed-in', Boolean(profile));
    authToggle.setAttribute('aria-label', profile ? `Аккаунт: ${profile.name}` : 'Войти');
    authName.textContent = profile?.name || '';
    authLabel.textContent = profile
        ? profile.name.split(/\s+/).slice(0, 2).map((part) => [...part][0]).join('').toUpperCase()
        : 'Войти';
    authAvatar.hidden = true;
    if (profile?.avatar) {
        authAvatar.src = profile.avatar;
        if (authAvatar.complete && authAvatar.naturalWidth) authAvatar.hidden = false;
    } else {
        authAvatar.removeAttribute('src');
    }
    showAuthError(error);
}

authAvatar.addEventListener('load', () => { authAvatar.hidden = false; });
authAvatar.addEventListener('error', () => { authAvatar.hidden = true; });
authToggle.addEventListener('click', () => showAuthPanel(authPanel.hidden));

authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = event.submitter || authForm.querySelector('button');
    if (submit.disabled) return;
    submit.disabled = true;
    showAuthError();
    try {
        const login = authLogin.value.trim();
        if (!login) throw new Error('Укажите email или имя пользователя');
        const result = await chrome.runtime.sendMessage({
            action: 'authLogin', login, password: authPassword.value
        });
        renderAccount(result);
        if (result.profile) showAuthPanel(false);
    } catch (error) {
        showAuthError(error.message);
    } finally {
        authPassword.value = '';
        submit.disabled = false;
    }
});

authLogout.addEventListener('click', async () => {
    authLogout.disabled = true;
    try {
        renderAccount(await chrome.runtime.sendMessage({ action: 'authLogout' }));
    } catch (error) {
        showAuthError(error.message);
    } finally {
        authLogout.disabled = false;
    }
});

chrome.runtime.sendMessage({ action: 'authStatus' })
    .then(renderAccount)
    .catch((error) => showAuthError(error.message))
    .finally(() => { authToggle.disabled = false; });
