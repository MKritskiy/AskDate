// The link belongs to a specific installation. Never forward another server's invite code to this bot.
function createTelegramMiniApp(query, launch, embedded, bindBackButton, inviteCode) {
    const bot = location.origin === 'https://askdate.komolov.synology.me' ? 'AskDateAppBot' : '';
    const url = bot ? 'https://t.me/' + bot + '?startapp' : '';
    let app;
    let uiReady = false;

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
    if (embedded && !window.Telegram?.WebApp) {
        const script = document.createElement('script');
        script.src = 'https://telegram.org/js/telegram-web-app.js?65';
        script.referrerPolicy = 'no-referrer';
        script.onload = connect;
        document.head.appendChild(script);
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
}
