// Host-specific APIs are optional. A launch parameter is never an AskDate login.
window.MiniApp = (() => {
    const query = new URLSearchParams(location.search);
    const launch = new URLSearchParams(location.hash.slice(1));
    const vkLaunch = query.get('vk') === '1' || query.has('vk_app_id') || query.has('vk_platform');
    const telegramLaunch = !vkLaunch && (launch.has('tgWebAppVersion') || !!window.TelegramWebviewProxy ||
        (query.get('telegram') === '1' && !!window.Telegram?.WebApp));
    const client = vkLaunch ? 'vk' : telegramLaunch ? 'telegram' : '';
    if (client) {
        document.documentElement.classList.add('mini-app');
        document.querySelector('meta[name=viewport]').content += ', viewport-fit=cover';
    }

    function inviteCode(value) {
        return /^join_([0-9a-f]{32})$/i.exec(value || '')?.[1]?.toLowerCase() || '';
    }

    // Only the topmost action should respond to the host's Back button.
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

    const tg = createTelegramMiniApp(query, launch, telegramLaunch, bindBackButton, inviteCode);
    const vk = createVkMiniApp(query, launch, vkLaunch, bindBackButton, inviteCode);

    function setup() {
        if (!vkLaunch) tg.setup();
        if (!telegramLaunch) return vk.setup();
    }

    function setInvite(code) {
        if (!vkLaunch) tg.setInvite(code);
        if (!telegramLaunch) vk.setInvite(code);
    }

    function inviteFromLink(text) {
        return tg.inviteFromLink(text) || vk.inviteFromLink(text);
    }

    return {
        client, embedded: !!client, setup, setInvite, inviteFromLink,
        invite: vkLaunch ? vk.invite : tg.invite, url: tg.url, open: tg.open, vk
    };
})();
