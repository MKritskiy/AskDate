// Actions share a 24px grid and a single stroke. Labels come from the same
// translation as the accessible name, including for controls rendered after login.
const actionPaths = {
    devices: 'M12 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1M6 21h6m-2-4v4M17 9h4a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM18 18h1',
    telegram: 'M21 3 2 10.5l5 2L17 7l-7.5 7 7.8 6.1c.7.5 1.3.2 1.5-.7L22 4.1c.2-1-.3-1.4-1-1.1ZM9.5 14l-.3 5.3 3.2-3',
    refresh: 'M20 5v5h-5M4 19v-5h5M5 8a8 8 0 0 1 15 2M4 14a8 8 0 0 0 15 2',
    search: 'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5',
    calendar: 'M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 2v4m10-4v4M3 9h18M8 14h2m4 0h2',
    comment: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 4v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2zM7 9h10M7 13h6',
    people: 'M3 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1M6 7a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M16 4a3.5 3.5 0 0 1 0 7m1 3a5 5 0 0 1 4 5v1',
    list: 'M8 6h13M3 6h.5M8 12h13M3 12h.5M8 18h13M3 18h.5',
    language: 'M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0M3 12h18M12 3a15 15 0 0 0 0 18 15 15 0 0 0 0-18',
    retry: 'M20 11a8 8 0 1 0-1.6 6M20 5v6h-6',
    plus: 'M12 5v14M5 12h14',
    calendarPlus: 'M14 21H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7M7 2v4m10-4v4M3 9h18m-2 6v7m-3.5-3.5h7',
    copy: 'M9 10a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2zM15 5V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h1',
    clipboard: 'M8 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 2h6a1 1 0 0 1 1 1v3H8V3a1 1 0 0 1 1-1zM8 11h8m-8 5h6',
    edit: 'M15 5l4 4M4 16 17 3a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1z',
    trash: 'M3 6h18M9 6V3h6v3m-10 0 1 14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 20l1-14m-9 4v7m4-7v7',
    erase: 'M12 20H7l-4-4a2 2 0 0 1 0-3L13 3a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L12 20Zm-5-11 8 8m-4 3h10',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
    external: 'M14 3h7v7m0-7L10 14m0-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
    send: 'M21 3 3 10l8 3 3 8zM11 13 21 3',
    settings: 'M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0m7 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
    bell: 'M18 9a6 6 0 1 0-12 0c0 5-2 6-2 8h16c0-2-2-3-2-8M10 20a2.3 2.3 0 0 0 4 0',
    previous: 'm14.5 5-7 7 7 7',
    next: 'm9.5 5 7 7-7 7',
    check: 'm5 12 4.5 4.5L19 7',
    close: 'M6 6l12 12M6 18 18 6',
    eye: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Zm7 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
    eyeOff: 'M3 3l18 18M9 5.5a11 11 0 0 1 3-.5c7 0 10 7 10 7a18 18 0 0 1-2.5 3.5M6 6.7A18 18 0 0 0 2 12s3 7 10 7c1.9 0 3.5-.5 5-1.3M10 10a3 3 0 0 0 4 4',
    leave: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m5-13 5 5-5 5m5-5H9',
    chart: 'M4 20V10m8 10V4m8 16v-7',
    link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    unlink: 'M11 6l2-2a5 5 0 0 1 7 7l-2 2M6 11l-2 2a5 5 0 0 0 7 7l2-2M3 3l18 18',
    plug: 'M6 8h12v5a6 6 0 0 1-12 0zM9 8V3m6 5V3m-3 16v3M4 8h16',
    key: 'M14 12a5.5 5.5 0 1 0-2-2L3 19v3h4v-3h3v-3zM17.5 6.5h.01',
    revoke: 'M14 12a5.5 5.5 0 1 0-2-2L3 19v3h4v-3h3v-3zM17.5 6.5h.01M16 17l5 5m0-5-5 5',
    shield: 'M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5z',
    person: 'M5 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1'
};
actionPaths.shieldPlus = actionPaths.shield + 'M9 11h6m-3-3v6';
actionPaths.shieldMinus = actionPaths.shield + 'M9 11h6';
actionPaths.personPlus = actionPaths.person + 'M16 9h6m-3-3v6';
actionPaths.personMinus = actionPaths.person + 'M16 9h6';
actionPaths.personCheck = actionPaths.person + 'M16 9l2 2 4-5';

function actionIcon(name) {
    if (name === 'vk') return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M1 6h3.8c.3 4.7 2.4 7 4.1 7.5V6h3.6v4.3c1.7-.2 3.6-2.2 4.2-4.3h3.6c-.5 2.6-2.5 4.7-4 5.6 1.5.7 4 2.5 5.1 6.4h-4c-.8-2.4-2.6-4.3-4.9-4.5V18h-.4C5.1 18 1.6 13.2 1 6Z"/>
    </svg>`;
    // The calendar page distinguishes Google from downloading an iCalendar file.
    if (name === 'google') return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#fff" d="M5 5h14v14H5z"/>
        <path fill="#4c91f8" d="M2 18V4a2 2 0 0 1 2-2h14v4H6v12z"/>
        <path fill="#2764cb" d="M18 2h2a2 2 0 0 1 2 2v2h-4z"/>
        <path fill="#ffbf29" d="M18 6h4v12h-4z"/>
        <path fill="#ef5447" d="M18 18h4l-4 4z"/>
        <path fill="#36a967" d="M2 18h16v4H4a2 2 0 0 1-2-2z"/>
        <path fill="none" stroke="#2868cd" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" d="M8.2 9.65c1-1.9 4-.85 3.25 1.1-.25.65-.95.95-1.85 1 2.85-.1 2.8 3.7.33 3.7-.85 0-1.45-.4-1.88-1.12M13.45 10l1.9-1.35v6.65"/>
    </svg>`;
    return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${actionPaths[name]}"/></svg>`;
}

function setActionIcon(node, name, key) {
    node.dataset.icon = name;
    node.dataset.ariaI18n = key;
    node.setAttribute('aria-label', getT(key));
    node.innerHTML = actionIcon(name);
}

function actionButton(name, key, handler) {
    return `<button type="button" data-icon="${name}" data-aria-i18n="${key}" aria-label="${esc(getT(key))}"
        onclick="${esc(handler)}">${actionIcon(name)}</button>`;
}

function setupActionHints() {
    document.querySelectorAll('[data-icon]').forEach(node => {
        setActionIcon(node, node.dataset.icon, node.dataset.ariaI18n);
    });

    const hint = el('actionHint');
    const control = target => target.closest?.('[data-icon], [data-hint]');
    let active = null;
    let timer;
    let held = null;
    let keyboard = false;

    function hide() {
        clearTimeout(timer);
        hint.hidden = true;
        active = null;
    }

    function show(node) {
        const label = node.getAttribute('aria-label');
        if (!label || !node.getClientRects().length || node.disabled) return;
        active = node;
        hint.textContent = label;
        hint.hidden = false;
        const rect = node.getBoundingClientRect();
        const { width, height } = hint.getBoundingClientRect();
        const center = rect.left + (rect.width - width) / 2;
        hint.style.left = Math.max(8, Math.min(center, document.documentElement.clientWidth - width - 8)) + 'px';
        // Open below export actions so the hint leaves the event toolbar in view.
        const fitsBelow = rect.bottom + height + 12 <= window.innerHeight;
        const below = rect.top < height + 12 || (node.closest('.transfer-actions') && fitsBelow);
        hint.style.top = (below ? rect.bottom + 6 : rect.top - height - 6) + 'px';
    }

    document.addEventListener('pointerover', event => {
        const node = control(event.target);
        if (!node || event.pointerType === 'touch' || node.contains(event.relatedTarget)) return;
        hide();
        timer = setTimeout(() => show(node), 220);
    });
    document.addEventListener('pointerout', event => {
        const node = control(event.target);
        if (node && event.pointerType !== 'touch' && !node.contains(event.relatedTarget)) hide();
    });
    document.addEventListener('keydown', event => {
        keyboard = event.key === 'Tab';
        hide();
    }, true);
    document.addEventListener('focusin', event => {
        const node = control(event.target);
        if (keyboard && node) show(node);
        keyboard = false;
    });
    document.addEventListener('focusout', event => {
        if (event.target === active) hide();
    });

    // A long press reveals the action without following a link or activating a button.
    document.addEventListener('pointerdown', event => {
        hide();
        keyboard = false;
        held = null;
        const node = control(event.target);
        if (node && event.pointerType === 'touch') {
            timer = setTimeout(() => {
                held = node;
                show(node);
            }, 470);
        }
    }, true);
    document.addEventListener('pointerup', () => {
        clearTimeout(timer);
        if (held) timer = setTimeout(hide, 1800);
    });
    document.addEventListener('contextmenu', event => {
        if (event.pointerType === 'touch' && control(event.target)) event.preventDefault();
    });
    document.addEventListener('click', event => {
        if (held && held === control(event.target) && event.detail) {
            event.preventDefault();
            event.stopPropagation();
            held = null;
        } else hide();
    }, true);
    document.addEventListener('pointercancel', hide);
    document.addEventListener('keyup', () => { keyboard = false; });
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('blur', hide);
}
