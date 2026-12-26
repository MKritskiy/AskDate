// Command labels use both translations, even when the interface is in just one language.
function searchText(value) {
    return value.toLowerCase().replaceAll('ё', 'е').trim().replace(/\s+/g, ' ');
}

function searchLayout(text) {
    const latin = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
    const russian = 'йцукенгшщзхъфывапролджэячсмитьбю';
    return [...text].map(ch => russian[latin.indexOf(ch)] || latin[russian.indexOf(ch)] || ch).join('');
}

function commandScore(command, query) {
    if (!query) return 1;
    const names = [translations.ru[command.key], translations.en[command.key]].map(searchText);
    const aliases = searchText(command.aliases);
    const text = [...names, aliases].join(' ');
    // Short aliases such as «вк» should win over an unrelated prefix such as «Включить».
    if (names.includes(query) || (query.length === 2 && aliases.split(' ').includes(query))) return 6;
    if (names.some(name => name.startsWith(query))) return 5;
    if (text.split(' ').includes(query)) return 4;
    if (names.some(name => name.includes(query))) return 3;
    if (query.split(' ').every(word => text.includes(word))) return 2;
    if (query.length >= 2 && text.includes(searchLayout(query))) return 1;
    return 0;
}

// Dates in AskDate are local calendar days. Never roll 31 February into March.
function searchDate(query) {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(query);
    const local = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/.exec(query);
    if (!iso && !local) return null;
    const day = iso ? query : [local[3] || todayStr().slice(0, 4), local[2].padStart(2, '0'), local[1].padStart(2, '0')].join('-');
    const date = new Date(day + 'T12:00:00Z');
    return day.slice(0, 4) !== '0000' && !isNaN(date) && date.toISOString().startsWith(day) ? day : null;
}

// Mark matches using text nodes. A query, snippet or group name can contain arbitrary HTML.
function searchLabel(label, query) {
    const node = document.createElement('span');
    const lower = label.toLowerCase().replaceAll('ё', 'е');
    const words = query.split(' ').filter(Boolean);
    let at = 0;
    while (at < label.length) {
        let start = label.length, size = 0;
        for (const word of words) {
            const found = lower.indexOf(word, at);
            if (found >= 0 && (found < start || (found === start && word.length > size))) {
                start = found;
                size = word.length;
            }
        }
        node.append(label.slice(at, start));
        if (!size) break;
        const mark = document.createElement('mark');
        mark.textContent = label.slice(start, start + size);
        node.append(mark);
        at = start + size;
    }
    return node;
}

function searchCalendar(tool = 'view') {
    switchTab('calendar');
    setTool(tool);
}

function searchOpenDay(date) {
    searchCalendar();
    window.appCalendar?.gotoDate(date);
    openDayPanel(date);
}

function searchCommands(query, group) {
    const actions = [];
    function add(key, icon, aliases, run, detail = '') {
        const command = { key, icon, aliases, run, detail, label: getT(key) };
        command.score = commandScore(command, query);
        if (command.score) actions.push(command);
    }

    const agentAliases = 'агент подключение подключить интеграции ключ токен мсп мср model context protocol key token connect';
    if (group) {
        const name = group.name;
        const date = searchDate(query);
        if (date) {
            actions.push({ key: 'search.date', icon: 'calendar', label: getT('search.date') + ' · ' + formatSearchDate(date),
                detail: name, score: 7, run: () => searchOpenDay(date) });
        }
        add('day.createEvent', 'calendarPlus', 'новая встреча встречу добавить запланировать event new meeting schedule',
            () => createNoteForDate(todayStr()), name);
        add('nav.upcoming', 'list', 'события предстоящие список event upcoming meetings', () => {
            el('upcomingSearch').value = '';
            switchTab('upcoming');
        }, name);
        add('agent.title', 'plug', agentAliases, openAgentModal, name);
        const service = window.MiniApp?.client === 'vk' ? 'vk вк вконтакте' : 'telegram телеграм';
        add('group.invite', 'personPlus', 'добавить участника ссылка код qr invite link ' + service, showInviteQr, name);
        add('group.settings', 'settings', 'участники группа переименовать удалить покинуть выйти отметки members leave rename remove', openGroupSettings, name);
        add('nav.calendar', 'calendar', 'расписание месяц просмотр view month', () => searchCalendar(), name);
        add('cal.today', 'calendar', 'день дата day date', () => searchOpenDay(todayStr()), name);
        add('search.tomorrow', 'calendar', '', () => searchOpenDay(addDaysIso(todayStr(), 1)), name);
        add('search.yesterday', 'calendar', '', () => searchOpenDay(addDaysIso(todayStr(), -1)), name);
        add('tool.free', 'check', 'отметить свободна доступность могу availability available', () => searchCalendar('free'), name);
        add('tool.busy', 'close', 'отметить занята недоступен не могу занятость unavailable', () => searchCalendar('busy'), name);
        add('toolbar.stats', 'chart', 'сводка участие статистика statistics summary', openStatsModal, name);
        add('toolbar.export', 'download', 'экспорт файл ical export download', exportIcal, name);
        add('calendar.google', 'google', 'гугл экспорт перенести google calendar', () => {
            el('upcomingSearch').value = '';
            switchTab('upcoming');
            showToast(getT('search.pick'));
        }, name);
    }
    add('nav.createGroup', 'plus', 'новая группа добавить new group', () => openModal('createGroupModal'));
    add('nav.joinGroup', 'link', 'вступить группа код приглашение ссылка invite link code', () => openModal('joinGroupModal'));
    add('nav.profile', 'person', 'аккаунт имя фамилия настройки почта account settings name email', openProfileModal);
    add('sessions.title', 'devices', 'сессии сессия сеансы выход устройства активные sessions devices sign out', () => openProfileModal(true));
    if (window.MiniApp?.url && !MiniApp.embedded)
        add('telegram.open', 'telegram', 'telegram телеграм тг mini app мини приложение', MiniApp.open);
    if (window.MiniApp?.vk?.url && !MiniApp.embedded)
        add('vk.open', 'vk', 'vk вк вконтакте vkontakte mini app мини приложение', MiniApp.vk.open);
    add('modal.profPassTitle', 'key', 'сменить изменить пароль безопасность change password security', async () => {
        await openProfileModal();
        if (el('profileModal').classList.contains('hidden')) return;
        el('passwordSection').open = true;
        el('profCurrentPassword').focus();
    });
    if (isAdminUser()) add('nav.admin', 'shield', 'админ права роли admin roles users', openAdminModal);
    if (!window.MiniApp?.embedded)
        add(notificationsEnabled() ? 'search.turnOff' : 'search.turnOn', 'bell', 'уведомления оповещения notifications alerts', toggleNotifications);
    add('search.language', 'language', 'язык английский русский language locale english russian', toggleLanguage);
    if (!group && query.length >= 2 && commandScore({ key: 'agent.title', aliases: agentAliases }, query)) {
        // A grant needs a group. Offer the two valid ways to get one.
        for (const [key, modal] of [['nav.createGroup', 'createGroupModal'], ['nav.joinGroup', 'joinGroupModal']]) {
            if (actions.some(item => item.key === key)) continue;
            actions.push({ key, label: getT('agent.title') + ' · ' + getT(key), icon: 'plug', detail: getT('search.noGroup'),
                score: 6, run: () => openModal(modal) });
        }
    }

    return actions.sort((a, b) => b.score - a.score);
}

function formatSearchDate(date) {
    return formatDateHuman(date.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' });
}

function searchResult(kind, hit) {
    if (kind === 'groups') {
        return { label: hit.groupName, icon: 'people', run: () => loadGroup(hit.groupId) };
    }
    const title = hit.title || getT('calendar.noTitle');
    const date = formatSearchDate(hit.date);
    const info = [hit.groupName, date, noteTime(hit) || getT('range.allDay')];
    if (kind === 'comments') info.unshift(title);
    return {
        label: hit.excerpt || title, detail: info.join(' · '),
        icon: hit.commentId ? 'comment' : 'calendar', run: () => openSearchHit(hit)
    };
}

async function openSearchHit(hit) {
    // Revalidate membership and reload even for the active group. Never fall back
    // to the first event of that day if the selected result has since disappeared.
    if (!await loadGroup(hit.groupId) || window.currentGroupId !== hit.groupId) return;
    const note = window.currentNotes.find(item => item.id === hit.noteId);
    if (!note) return showToast(getT('search.missing'), 'error');
    const date = note.date.slice(0, 10);
    searchCalendar();
    window.appCalendar?.gotoDate(date);
    if (hit.commentId) commentsCache.delete(note.id);
    const loaded = openDayPanel(date, note.id);
    el('dayEventSection').scrollIntoView({ block: 'nearest' });
    if (!hit.commentId) return;
    const ok = await loaded;
    if (window.currentGroupId !== hit.groupId || window.selectedNote?.id !== note.id || el('dayPanel').classList.contains('hidden')) return;
    if (!ok) return showToast(getT('js.networkError'), 'error');
    const target = el('commentView_' + hit.commentId);
    if (!target) return showToast(getT('search.missing'), 'error');
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
}

function setupSearch() {
    const dialog = el('searchDialog');
    const input = el('searchInput');
    const results = el('searchResults');
    const status = el('searchStatus');
    const filters = [...dialog.querySelectorAll('[data-kind]')];
    const sections = { actions: 'search.actions', groups: 'search.groups', events: 'nav.upcoming', comments: 'day.comments' };
    let kind, query, group, pages, rows, selected;
    let timer, controller, loading, failure;
    let openFirst = false;

    function adjustViewport() {
        if (!dialog.open) return;
        const height = window.visualViewport?.height || window.innerHeight;
        dialog.style.setProperty('--search-height', height + 'px');
        input.placeholder = getT(window.innerWidth < 520 ? 'search.title' : 'search.placeholder');
    }
    window.visualViewport?.addEventListener('resize', adjustViewport);
    el('searchSymbol').innerHTML = actionIcon('search');

    function cancel() {
        clearTimeout(timer);
        controller?.abort();
        controller = null;
        loading = null;
    }

    function close() {
        cancel();
        if (!dialog.open) return;
        dialog.close();
        document.body.append(el('actionHint'));
        input.value = query = status.textContent = '';
        input.removeAttribute('aria-activedescendant');
        results.replaceChildren();
        rows = [];
        pages = {};
        group = null;
    }

    function open() {
        if (dialog.open || !window.token || el('mainView').classList.contains('hidden')) return;
        if (document.querySelector('.modal:not(.hidden)') || !el('customDialogOverlay').classList.contains('hidden')) return;
        if (!el('dayPanel').classList.contains('hidden') &&
            (isEditingTitle() || isEditingComment() || editingMarkId || el('newCommentText').value.trim())) {
            return showToast(getT('search.draft'));
        }
        toggleMobileMenuIfOpen();
        group = window.currentGroup;
        dialog.append(el('actionHint'));
        dialog.showModal();
        adjustViewport();
        setKind('all');
    }

    function setKind(next) {
        kind = next;
        for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
        input.focus();
        update();
    }

    function update() {
        cancel();
        openFirst = false;
        query = searchText(input.value);
        pages = {};
        selected = -1;
        failure = null;
        if (query && kind !== 'actions') {
            loading = kind;
            timer = setTimeout(() => load(kind), 180);
        } else if (kind === 'groups') {
            const items = [...el('groupsList').querySelectorAll('[data-group-id]')]
                .map(item => ({ groupName: item.textContent, groupId: Number(item.dataset.groupId) }));
            pages.groups = { items };
        }
        results.scrollTop = 0;
        render();
    }

    async function load(section) {
        cancel();
        const signal = (controller = new AbortController()).signal;
        const offset = pages[section]?.offset || 0;
        loading = section;
        failure = null;
        render();
        const data = await apiCall('/search', 'POST', {
            query, kind: section, offset, today: todayStr(), currentGroupId: group?.id
        }, { silent: true, signal });
        if (signal.aborted || !dialog.open) return;
        loading = null;
        if (!data || !data[section === 'all' ? 'groups' : section]) failure = section;
        else {
            for (const name of ['groups', 'events', 'comments']) {
                const page = data[name];
                if (!page) continue;
                const items = pages[name]?.items || [];
                const key = item => item.commentId ?? item.noteId ?? item.groupId;
                const seen = new Set(items.map(key));
                pages[name] = { items: items.concat(page.items.filter(item => !seen.has(key(item)))),
                    offset: offset + page.items.length, hasMore: page.hasMore };
            }
        }
        render();
        if (openFirst && !failure && document.activeElement === input && !rows[0]?.key) activate(0);
        openFirst = false;
    }

    function render() {
        const fragment = document.createDocumentFragment();
        const active = !loading && rows?.[selected]?.keepOpen ? null : rows?.[selected]?.id;
        rows = [];
        let count = 0;
        function append(row, parent, id) {
            const option = document.createElement('div');
            option.id = 'searchOption' + rows.length;
            option.setAttribute('role', 'option');
            option.dataset.index = rows.length;
            option.className = 'search-option';
            option.innerHTML = actionIcon(row.icon);
            const content = document.createElement('div');
            content.append(searchLabel(row.label, query));
            if (row.detail && !(row.key && group && !query && kind === 'all')) {
                const detail = document.createElement('small');
                detail.textContent = row.detail;
                content.append(detail);
            }
            option.append(content);
            parent.append(option);
            rows.push({ ...row, option, id });
        }

        for (const [section, key] of Object.entries(sections)) {
            if (kind !== 'all' && kind !== section) continue;
            const actions = section === 'actions';
            const local = actions ? searchCommands(query, group) : [];
            const items = actions ? (kind === 'all' ? local.slice(0, 5) : local) : pages[section]?.items || [];
            if (!items.length) continue;
            const block = document.createElement('div');
            block.setAttribute('role', 'group');
            block.setAttribute('aria-label', getT(key));
            if (kind === 'all') {
                const heading = document.createElement('h3');
                heading.textContent = actions && group && !query ? getT(key) + ' · ' + group.name : getT(key);
                block.append(heading);
            }
            for (const item of items) {
                const row = actions ? item : searchResult(section, item);
                append(row, block, section + (actions ? item.key : item.commentId ?? item.noteId ?? item.groupId));
                count++;
            }
            if ((actions && query && items.length < local.length) || (pages[section]?.hasMore && failure !== section)) {
                append({ icon: 'plus', keepOpen: true, label: getT('search.more'), run: () => actions ? setKind(section) : load(section) },
                    block, 'more-' + section);
            }
            fragment.append(block);
        }

        if (failure) {
            append({ icon: 'retry', keepOpen: true, label: getT('common.retry'), detail: getT('search.error'), run: () => load(failure) },
                fragment, 'retry-' + failure);
        }
        results.replaceChildren(fragment);
        results.setAttribute('aria-busy', String(!!loading));
        const selectedBeforeRender = selected >= 0;
        const retained = rows.findIndex(row => row.id === active);
        const index = retained >= 0 ? retained : Math.min(Math.max(0, selected), rows.length - 1);
        selected = -1;
        select(index, selectedBeforeRender && retained < 0);
        const hasResults = !!rows.length;
        status.classList.toggle('search-silent', hasResults && !loading);
        status.textContent = loading ? getT('search.loading') : hasResults ? tF('search.count', { n: count })
            : getT(query ? 'search.empty' : 'search.enter');
    }

    function select(index, scroll) {
        rows[selected]?.option.setAttribute('aria-selected', 'false');
        selected = index;
        const row = rows[selected];
        if (!row) {
            input.removeAttribute('aria-activedescendant');
            return;
        }
        row.option.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', row.option.id);
        if (scroll) row.option.scrollIntoView({ block: 'nearest' });
    }

    function activate(index) {
        const row = rows[index];
        if (!row) return;
        if (row.keepOpen) {
            if (!loading) {
                selected = index;
                row.run();
            }
            return;
        }
        const sameGroup = group?.id === window.currentGroup?.id;
        close();
        if (!sameGroup && row.key) return showToast(getT('search.missing'), 'error');
        closeDayPanel();
        row.run();
    }

    el('searchBtn').addEventListener('click', open);
    el('searchClose').addEventListener('click', close);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
    });
    for (const button of filters) button.addEventListener('click', () => setKind(button.dataset.kind));
    input.addEventListener('input', event => { if (!event.isComposing) update(); });
    input.addEventListener('compositionstart', cancel);
    input.addEventListener('compositionend', update);
    results.addEventListener('mousedown', event => event.preventDefault());
    results.addEventListener('pointermove', event => {
        const item = event.target.closest('[role=option]');
        if (item && event.pointerType !== 'touch' && (event.movementX || event.movementY)) select(Number(item.dataset.index));
    });
    results.addEventListener('click', event => {
        const item = event.target.closest('[role=option]');
        if (item) activate(Number(item.dataset.index));
    });
    input.addEventListener('keydown', event => {
        if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'Enter') {
            event.preventDefault();
            if (event.repeat) return;
            if (loading && !rows.length) openFirst = true;
            else activate(selected);
        }
        if (rows.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            select((selected + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length, true);
        }
    });
    document.addEventListener('keydown', event => {
        if (!window.token || event.isComposing || event.defaultPrevented || event.altKey) return;
        const k = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === 'KeyK';
        const slash = event.key === '/' && !event.ctrlKey && !event.metaKey &&
            !event.target.matches('input,textarea,select') && !event.target.isContentEditable;
        if (!k && !slash) return;
        if (document.querySelector('.modal:not(.hidden)') || !el('customDialogOverlay').classList.contains('hidden')) return;
        event.preventDefault();
        if (!event.repeat) dialog.open ? close() : open();
    });

    return { close };
}
