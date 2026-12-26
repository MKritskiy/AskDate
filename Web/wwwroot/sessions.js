const SessionPanel = (() => {
    let generation = 0;
    let busy = false;
    const visible = () => el('sessionsSection').open && !el('profileModal').classList.contains('hidden');

    function reset() {
        generation++;
        busy = false;
        el('sessionsSection').open = false;
        el('sessionHistory').open = false;
        el('sessionHistory').classList.add('hidden');
        el('sessionEndOthers').classList.add('hidden');
        el('activeSessions').replaceChildren();
        el('inactiveSessions').replaceChildren();
        el('sessionStatus').textContent = '';
        el('sessionRefresh').disabled = false;
    }

    function timestamp(value) {
        return new Date(value).toLocaleString(dateLocale(), {
            day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });
    }

    const reasons = {
        password: 'sessions.password', logout: 'sessions.logout',
        revoked: 'sessions.revoked', expired: 'sessions.expired'
    };

    function row(session) {
        const item = document.createElement('li');
        const title = session.device || getT('sessions.unknown');
        const activity = session.endedAt
            ? getT(reasons[session.endReason] || 'sessions.logout') + ' · ' + timestamp(session.endedAt)
            : tF('sessions.seen', { time: timestamp(session.lastSeenAt) });
        const started = tF('sessions.started', { time: timestamp(session.startedAt) });
        item.innerHTML = `<div><strong>${esc(title)}</strong>
            <span>${esc(started)}</span><span>${esc(activity)}</span></div>`;
        if (session.current) {
            const badge = document.createElement('span');
            badge.className = 'role-badge';
            badge.textContent = getT('sessions.current');
            item.append(badge);
        } else if (!session.endedAt) {
            const button = document.createElement('button');
            button.type = 'button';
            setActionIcon(button, 'leave', 'sessions.end');
            button.setAttribute('aria-label', getT('sessions.end') + ' · ' + title);
            button.onclick = () => end(session);
            item.append(button);
        }
        return item;
    }

    async function load() {
        if (!visible() || busy || !window.token) return;
        const id = ++generation;
        el('sessionRefresh').disabled = true;
        const list = await usersApi('/User/sessions', 'GET', null, { silent: true });
        if (id !== generation) return;
        el('sessionRefresh').disabled = false;
        if (!visible()) return;
        const valid = Array.isArray(list);
        el('sessionStatus').textContent = valid ? '' : getT('sessions.failed');
        const active = valid ? list.filter(s => !s.endedAt) : [];
        const past = valid ? list.filter(s => s.endedAt) : [];
        el('activeSessions').replaceChildren(...active.map(row));
        el('inactiveSessions').replaceChildren(...past.map(row));
        el('sessionEndOthers').classList.toggle('hidden', !active.some(s => !s.current));
        el('sessionHistory').classList.toggle('hidden', !past.length);
    }

    async function end(session) {
        const question = session ? tF('sessions.confirm', {
            device: session.device || getT('sessions.unknown'), time: timestamp(session.startedAt)
        }) : getT('sessions.confirmOthers');
        const id = generation;
        if (busy) return;
        busy = true;
        const confirmed = await appConfirm(question);
        if (id !== generation) return;
        if (!confirmed || !visible()) { busy = false; return; }
        const result = await usersApi('/User/sessions/' + (session?.id || 'others'), 'DELETE', null, { silent: true });
        if (id !== generation) return;
        busy = false;
        if (result) notify();
        const message = session ? 'sessions.done' : 'sessions.othersDone';
        showToast(getT(result ? message : 'sessions.failed'), result ? 'success' : 'error');
        await load();
    }

    function notify() {
        window._hubConn?.invoke('SessionsChanged').catch(() => {});
    }

    async function check() {
        if (!window.token || !window.profileId) return;
        const me = await usersApi('/User/me', 'GET', null, { silent: true });
        if (!me || !window.token) return;
        window.currentUserRole = me.role;
        updateAdminVisibility();
        if (!isAdminUser() && !el('adminModal').classList.contains('hidden')) closeAllModals();
        if (visible()) await load();
    }

    function setup() {
        el('sessionsSection').addEventListener('toggle', async () => {
            if (!visible()) return;
            await load();
            if (visible()) el('sessionsSection').scrollIntoView({ block: 'start' });
        });
        el('sessionRefresh').onclick = load;
        el('sessionEndOthers').onclick = () => end(null);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
        // Cover embedded browsers without SignalR and notifications missed while offline.
        setInterval(() => {
            if (!document.hidden && window.token && navigator.onLine) check();
        }, 60000);
    }

    return { setup, reset, check, notify };
})();
