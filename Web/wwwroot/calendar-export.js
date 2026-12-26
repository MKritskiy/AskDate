// AskDate dates contain wall-clock values, even when the API serializes them with a Z.
// Keep them floating for iCal. Google receives the browser's IANA zone for timed events.
const CalendarExport = (() => {
    const compact = value => value.replace(/[-:]/g, '');
    const escapeText = value => value.replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');

    function event(note, duration) {
        const date = note.date.slice(0, 10);
        const time = noteTime(note);
        const start = time ? date + 'T' + time + ':00' : date;
        const end = time
            ? new Date(Date.parse(start + 'Z') + duration * 60000).toISOString().slice(0, 19)
            : addDaysIso(date, 1);
        const zone = time ? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
        const title = note.title || getT('calendar.noTitle');
        // A virtual instance keeps its identity after materialization. A repeated click is idempotent.
        const id = ['askdate', hashStr(location.origin), note.groupId, note.parentNoteId || note.id, compact(date)].join('g');
        const dates = compact(start) + '/' + compact(end);
        const query = new URLSearchParams({ action: 'TEMPLATE', text: title, dates });
        if (zone) query.set('ctz', zone);
        const point = value => time ? { dateTime: value, timeZone: zone } : { date: value };
        return {
            title, start, end, zone, time,
            link: 'https://calendar.google.com/calendar/render?' + query,
            google: { id, summary: title, start: point(start), end: point(end) }
        };
    }

    // RFC 5545 limits content lines to 75 octets, including continuation whitespace.
    function fold(line) {
        const encoder = new TextEncoder();
        let size = 0;
        let result = '';
        for (const char of line) {
            const bytes = encoder.encode(char).length;
            if (size + bytes > 75) {
                result += '\r\n ';
                size = 1;
            }
            result += char;
            size += bytes;
        }
        return result;
    }

    function ical(notes, duration, includeNames = false) {
        const stamp = compact(new Date().toISOString().slice(0, 19)) + 'Z';
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AskDate//Calendar//EN', 'CALSCALE:GREGORIAN'];
        for (const note of notes) {
            const { title, start, end, time } = event(note, duration);
            const suffix = time ? ':' : ';VALUE=DATE:';
            lines.push('BEGIN:VEVENT', 'UID:askdate-' + (note.parentNoteId || note.id) + '-' + start.slice(0, 10) + '@askdate',
                'DTSTAMP:' + stamp, 'DTSTART' + suffix + compact(start), 'DTEND' + suffix + compact(end),
                'SUMMARY:' + escapeText(title));
            if (includeNames && note.confirmedProfileNames?.length) {
                lines.push('DESCRIPTION:' + escapeText(note.confirmedProfileNames.join(', ')));
            }
            lines.push('END:VEVENT');
        }
        return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
    }

    function download(notes, name, duration, includeNames = false) {
        const blob = new Blob([ical(notes, duration, includeNames)], { type: 'text/calendar;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'askdate-' + name.slice(0, 60).replace(/[^\p{L}\d\- ]+/gu, '_') + '.ics';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    return { event, ical, download };
})();

let googleClientId = '';
let googleSession = null;
let calendarGeneration = 0;

async function loadCalendarConfig() {
    try {
        const response = await fetch('/api/calendar/config');
        if (!response.ok) return;
        googleClientId = (await response.json()).googleClientId;
        if (window.selectedNote && !el('dayPanel').classList.contains('hidden')) prepareGoogle();
    } catch { /* The template link and iCal work without OAuth. */ }
}

function refreshTransfer() {
    const note = window.selectedNote;
    if (!note) return;
    const event = CalendarExport.event(note, Number(el('eventDuration').value));
    el('durationRow').classList.toggle('hidden', !event.time);
    el('googleLink').href = event.link;
    prepareGoogle();
    const info = [formatDateHuman(event.start.slice(0, 10))];
    if (event.time) {
        const nextDay = event.start.slice(0, 10) !== event.end.slice(0, 10);
        const separator = nextDay ? ' – ' + formatDateHuman(event.end.slice(0, 10)) + ' ' : '–';
        info.push(event.time + separator + event.end.slice(11, 16), event.zone);
    } else info.push(getT('range.allDay'));
    if (note.parentNoteId || (note.recurrenceType && note.recurrenceType !== 'none')) info.push(getT('calendar.single'));
    el('transferInfo').textContent = info.join(' · ');
}

function setupCalendarTransfer() {
    el('eventDuration').addEventListener('change', () => {
        el('transferStatus').textContent = '';
        refreshTransfer();
    });
}

function prepareGoogle() {
    if (MiniApp.embedded) return; // Use the external calendar link in a Telegram WebView.
    if (!googleClientId || document.getElementById('googleIdentity')) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.id = 'googleIdentity';
    script.async = true;
    script.onload = () => {
        if (!window.google?.accounts?.oauth2) return;
        el('googleAdd').classList.remove('hidden');
        setActionIcon(el('googleLink'), 'external', 'calendar.google');
    };
    script.onerror = () => script.remove();
    document.head.appendChild(script);
}

function hasCalendarSession() {
    return !!googleSession && googleSession.until > Date.now();
}

function clearCalendarSession() {
    calendarGeneration++;
    googleSession = null;
}

function disconnectCalendar() {
    const token = googleSession?.token;
    clearCalendarSession();
    el('disconnectCalendar').classList.add('hidden');
    if (token) window.google.accounts.oauth2.revoke(token, () => {});
    showToast(getT('calendar.disconnected'), 'success');
}

function requestCalendarToken(generation) {
    if (hasCalendarSession()) return Promise.resolve(googleSession.token);
    return new Promise((resolve, reject) => {
        const client = window.google.accounts.oauth2.initTokenClient({
            client_id: googleClientId,
            scope: 'https://www.googleapis.com/auth/calendar.events.owned',
            include_granted_scopes: false,
            callback: response => {
                if (generation !== calendarGeneration || response.error || !response.access_token) return reject();
                googleSession = { token: response.access_token, until: Date.now() + (response.expires_in - 60) * 1000 };
                resolve(googleSession.token);
            },
            error_callback: () => reject()
        });
        client.requestAccessToken();
    });
}

async function addToGoogle() {
    const button = el('googleAdd');
    const note = window.selectedNote;
    if (!note || button.disabled) return;
    const generation = calendarGeneration;
    const { google } = CalendarExport.event(note, Number(el('eventDuration').value));
    button.disabled = true;
    el('eventDuration').disabled = true;
    el('transferStatus').textContent = '';
    let status = 'calendar.failed';
    try {
        const token = await requestCalendarToken(generation);
        if (generation !== calendarGeneration || note.id !== window.selectedNote?.id
            || el('dayPanel').classList.contains('hidden')) return;
        const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: JSON.stringify(google)
        });
        if (response.status === 401) googleSession = null;
        if (response.ok) status = 'calendar.success';
        if (response.status === 409) status = 'calendar.exists';
    } catch { /* Keep the fallback link and download available. */ }
    finally {
        button.disabled = false;
        el('eventDuration').disabled = false;
    }
    if (generation === calendarGeneration && note.id === window.selectedNote?.id) {
        el('transferStatus').textContent = getT(status);
    }
}
