function createVkMiniApp(query, launch, embedded, bindBackButton, inviteCode) {
    let appId = '';
    let bridge;
    let groupCode = '';
    let active = false;
    const validId = value => /^[1-9][0-9]{0,17}$/.test(value || '');
    const appUrl = () => appId ? 'https://vk.ru/app' + appId : '';
    const inviteUrl = () => groupCode && appUrl() ? appUrl() + '#join=' + groupCode : '';
    const invite = embedded ? fragmentCode(launch) : '';

    function fragmentCode(params) {
        const values = params.getAll('join');
        return values.length === 1 ? inviteCode('join_' + values[0]) : '';
    }

    // VK can reuse the same WebView for a newly opened invitation.
    function fragmentChanged(fragment) {
        if (!active || typeof fragment !== 'string') return;
        const code = fragmentCode(new URLSearchParams(fragment.replace(/^#/, '')));
        if (!code) return;
        if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
        receiveMiniInvite(code);
    }

    function inviteFromLink(text) {
        try {
            const link = new URL(text);
            if (!appId || !['https://vk.ru', 'https://vk.com', 'https://m.vk.ru', 'https://m.vk.com'].includes(link.origin)
                || link.pathname !== '/app' + appId || link.username || link.password) return '';
            return fragmentCode(new URLSearchParams(link.hash.slice(1)));
        } catch { return ''; }
    }

    function setInvite(code) {
        groupCode = inviteCode('join_' + code);
        el('shareVk').classList.toggle('hidden', !inviteUrl() || (embedded && !bridge));
    }

    async function share() {
        const link = inviteUrl();
        if (!link) return;
        if (bridge) {
            try {
                await bridge.send('VKWebAppShare', { link });
                return;
            } catch (error) {
                // A dismissed share sheet must not overwrite the user's clipboard.
                if (error?.error_data?.error_code === 4) return;
                showToast(getT('vk.shareFailed'), 'error');
                return;
            }
        }
        const ok = await copyText(link);
        showToast(getT(ok ? 'vk.copied' : 'js.clipboardError'), ok ? 'success' : 'error');
    }

    function open() {
        if (appUrl()) window.open(appUrl(), '_blank', 'noopener,noreferrer');
    }

    function configure(id) {
        if (!validId(id)) return;
        appId = String(id);
        if (!embedded) {
            el('openVk').href = appUrl();
            el('openVk').classList.remove('hidden');
            el('vkMenu').classList.remove('hidden');
            el('vkMenu').onclick = open;
        }
        setActionIcon(el('shareVk'), 'vk', embedded && bridge ? 'vk.invite' : 'vk.copy');
        el('shareVk').onclick = share;
        setInvite(groupCode);
    }

    // One history entry catches Back while a panel or dialog is open in the WebView.
    function historyButton() {
        let handleBack;
        let leaving = false;
        window.addEventListener('popstate', () => {
            if (leaving) { leaving = false; return; }
            if (location.hash) return;
            handleBack?.();
        });
        return {
            onClick(callback) { handleBack = callback; },
            show() {
                if (!history.state?.askDatePanel && !leaving)
                    history.pushState({ askDatePanel: true }, '', location.href);
            },
            hide() {
                if (history.state?.askDatePanel && !leaving) {
                    leaving = true;
                    history.back();
                }
            }
        };
    }

    function applyInsets(insets) {
        if (!insets) return;
        for (const edge of ['top', 'right', 'bottom', 'left']) {
            const px = insets[edge];
            if (Number.isFinite(px) && px >= 0 && px <= 160)
                document.documentElement.style.setProperty('--vk-' + edge, px + 'px');
        }
    }

    async function connect() {
        const api = window.vkBridge;
        if (!api || !api.isEmbedded()) return;
        api.subscribe(({ detail }) => {
            if (detail?.type === 'VKWebAppUpdateInsets' || detail?.type === 'VKWebAppUpdateConfig')
                applyInsets(detail.data?.insets);
            if (detail?.type === 'VKWebAppViewRestore' && active) SessionPanel.check();
            if (detail?.type === 'VKWebAppChangeFragment') fragmentChanged(detail.data?.location);
        });
        await api.send('VKWebAppInit');
        bridge = api;
        api.send('VKWebAppGetConfig').then(config => applyInsets(config.insets)).catch(() => {});
        if (api.isWebView()) api.send('VKWebAppSetViewSettings', {
            status_bar_style: 'light', action_bar_color: '#10161f', navigation_bar_color: '#10161f'
        }).catch(() => {});
        if (active) enableActions();
    }

    function enableActions() {
        if (!bridge) return;
        setActionIcon(el('shareVk'), 'vk', 'vk.invite');
        setInvite(groupCode);
        if (query.get('vk_is_favorite') === '1') return;
        bridge.supportsAsync('VKWebAppAddToFavorites').then(supported => {
            if (!supported) return;
            const button = el('vkFavorite');
            button.classList.remove('hidden');
            button.onclick = () => bridge.send('VKWebAppAddToFavorites')
                .then(() => button.classList.add('hidden')).catch(() => {});
        }).catch(() => {});
    }

    if (embedded) {
        document.querySelector('meta[name=referrer]').content = 'no-referrer';
        document.documentElement.classList.add('vk-app');
        const init = () => connect().catch(() => {});
        if (window.vkBridge) init();
        else {
            const script = document.createElement('script');
            script.src = '/vendor/vk-bridge-3.1.0/browser.min.js';
            script.onload = init;
            document.head.appendChild(script);
        }
    }

    function error(key) {
        const message = el('vkStatus');
        message.dataset.i18n = key;
        message.textContent = getT(key);
        el('vkRetry').classList.toggle('hidden', key !== 'vk.network');
        return null;
    }

    async function setup() {
        // A private test app must not produce inaccessible buttons on the public site.
        if (!embedded) {
            fetch('/api/User/vk/config', { cache: 'no-store' }).then(r => r.ok ? r.json() : null)
                .then(config => configure(config?.appId)).catch(() => {});
            return;
        }
        if (!validId(query.get('vk_app_id')) || !query.has('sign')) return error('vk.invalid');
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 12000);
        try {
            const response = await fetch('/api/User/vk/launch', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort.signal,
                body: JSON.stringify({ launchParams: location.search.slice(1) }), referrerPolicy: 'no-referrer'
            });
            if (response.status === 503 || response.status === 404) return error('vk.unavailable');
            if (response.status === 400 || response.status === 401) return error('vk.invalid');
            if (!response.ok) return error('vk.network');
            const result = await response.json();
            if (!/^[\w-]{43}$/.test(result.account) || result.appId !== query.get('vk_app_id'))
                return error('vk.invalid');
            active = true;
            configure(result.appId);
            enableActions();
            bindBackButton(historyButton());
            window.addEventListener('hashchange', () => fragmentChanged(location.hash));
            document.documentElement.classList.add('vk-ready');
            return result.account;
        } catch { return error('vk.network'); }
        finally { clearTimeout(timer); }
    }

    return { setup, invite, open, inviteFromLink, setInvite, inviteUrl, get url() { return appUrl(); } };
}
