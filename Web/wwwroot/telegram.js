// The link belongs to a specific installation. Never forward another server's invite code to this bot.
window.MiniApp = (() => {
    const bot = location.origin === 'https://askdate.komolov.synology.me' ? 'AskDateAppBot' : '';
    const query = new URLSearchParams(location.search);
    const launch = new URLSearchParams(location.hash.slice(1));
    const embedded = launch.has('tgWebAppVersion') || !!window.TelegramWebviewProxy ||
        (query.get('telegram') === '1' && !!window.Telegram?.WebApp);
    const url = bot ? 'https://t.me/' + bot + '?startapp' : '';
    let app;
    let uiReady = false;

    // Launch parameters only carry a public invitation. AskDate handles authentication and membership.
    function inviteCode(value) {
        return /^join_([0-9a-f]{32})$/i.exec(value || '')?.[1] || '';
    }

    function inviteFromLink(text) {
        try {
            const link = new URL(text);
            if (!bot || link.origin !== 'https://t.me' || link.pathname.toLowerCase() !== '/' + bot.toLowerCase()) return '';
            return inviteCode(link.searchParams.get('startapp'));
        } catch { return ''; }
    }

    function setInvite(code) {
        const button = el('shareTelegram');
        const valid = bot && inviteCode('join_' + code);
        button.classList.toggle('hidden', !valid);
        if (!valid) { button.removeAttribute('href'); return; }
        button.href = 'https://t.me/share/url?' + new URLSearchParams({ url: url + '=join_' + valid });
    }

    // Only the topmost action should respond to Telegram's Back button.
    function backAction() {
        const visible = id => !el(id).classList.contains('hidden');
        if (el('searchDialog').open) return () => siteSearch.close();
        if (visible('customDialogOverlay')) return () => el('customDialogCancel').click();
        if (visible('appOverlay')) return closeAllModals;
        if (visible('mobileMenuDropdown')) return toggleMobileMenuIfOpen;
        if (visible('dayPanel')) return closeDayPanel;
        if (visible('registerView')) return () => showView('loginView');
        if (!visible('mainView')) return null;
        if (el('groupSwitcher').getAttribute('aria-expanded') === 'true') return () => toggleGroups(false);
        if (window._activeTab !== 'calendar') return () => switchTab('calendar');
        if (currentTool !== 'view') return () => setTool('view');
        return null;
    }

    function bindBackButton(button) {
        const sync = () => backAction() ? button.show() : button.hide();
        const observer = new MutationObserver(sync);
        for (const id of ['searchDialog', 'customDialogOverlay', 'appOverlay', 'mobileMenuDropdown', 'dayPanel',
            'registerView', 'mainView', 'groupSwitcher', 'tabCalendar', 'toolView']) {
            observer.observe(el(id), { attributeFilter: ['class', 'open', 'aria-expanded', 'aria-pressed'] });
        }
        button.onClick(() => backAction()?.());
        sync();
    }

    function connect() {
        const tg = window.Telegram?.WebApp;
        if (!embedded || !uiReady || !tg || app) return;
        app = tg;
        tg.ready();
        if (!tg.isExpanded) tg.expand();
        if (tg.isVersionAtLeast('6.1')) bindBackButton(tg.BackButton);
        if (tg.isVersionAtLeast('6.9')) {
            tg.setHeaderColor('#10161f');
            tg.setBackgroundColor('#10161f');
        }
        if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor('#10161f');
        if (tg.isVersionAtLeast('8.0')) {
            tg.checkHomeScreenStatus(status => {
                if (status === 'missed' || status === 'unknown') el('addToHome').classList.remove('hidden');
            });
            tg.onEvent('homeScreenAdded', () => el('addToHome').classList.add('hidden'));
            el('addToHome').onclick = () => tg.addToHomeScreen();
        }
    }

    // A slow or blocked SDK must not prevent login or affect regular browsers.
    if (embedded) {
        document.documentElement.classList.add('mini-app');
        document.querySelector('meta[name=viewport]').content += ', viewport-fit=cover';
        if (!window.Telegram?.WebApp) {
            const script = document.createElement('script');
            script.src = 'https://telegram.org/js/telegram-web-app.js?65';
            script.referrerPolicy = 'no-referrer';
            script.onload = connect;
            document.head.appendChild(script);
        }
    }

    function setup() {
        uiReady = true;
        if (url && !embedded) {
            el('openTelegram').href = url;
            el('openTelegram').classList.remove('hidden');
            el('telegramMenu').classList.remove('hidden');
            el('telegramMenu').onclick = open;
        }
        el('shareTelegram').addEventListener('click', event => {
            if (app?.isVersionAtLeast('6.1')) {
                event.preventDefault();
                app.openTelegramLink(event.currentTarget.href);
            }
        });
        el('googleLink').addEventListener('click', event => {
            if (app?.isVersionAtLeast('6.1')) {
                event.preventDefault();
                app.openLink(event.currentTarget.href);
            }
        });
        connect();
    }

    function open() {
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
    }

    const invite = embedded ? inviteCode(query.get('tgWebAppStartParam') || launch.get('tgWebAppStartParam')) : '';
    return { embedded, url, invite, open, inviteFromLink, setInvite, setup };
})();
