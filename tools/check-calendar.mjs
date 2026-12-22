// Run the same browser scripts without starting the UI or contacting Google.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const script = name => readFileSync(new URL('../Web/wwwroot/' + name, import.meta.url), 'utf8');
const env = {
    localStorage: { getItem: () => null },
    document: { addEventListener() {} },
    location: { origin: 'https://askdate.example' },
    addEventListener() {},
    TextEncoder, URLSearchParams
};
env.window = env;
const calendar = runInNewContext([script('calendar-export.js'), script('app.js'), 'CalendarExport'].join('\n'), env);

const note = {
    id: 8, groupId: 55, title: 'Встреча, А; Б\\В\n' + 'Текст '.repeat(30),
    date: '2031-12-31T23:30:00Z', isAllDay: false, confirmedProfileNames: ['Alice', 'Bob']
};
const timed = calendar.event(note, 60);
assert.equal(timed.google.start.dateTime, '2031-12-31T23:30:00');
assert.equal(timed.google.end.dateTime, '2032-01-01T00:30:00');
assert.match(timed.google.id, /^[0-9a-v]{5,1024}$/);
assert.equal(timed.google.start.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone);
const url = new URL(timed.link);
assert.equal(url.hostname, 'calendar.google.com');
assert.equal(url.searchParams.get('dates'), '20311231T233000/20320101T003000');
assert.equal(url.searchParams.get('text'), note.title);
assert.equal(url.searchParams.get('ctz'), timed.zone);

const midnight = { ...note, date: '2032-02-29T00:00:00Z' };
const day = { ...midnight, isAllDay: true };
assert.equal(calendar.event(midnight, 45).end, '2032-02-29T00:45:00');
assert.equal(calendar.event(day, 45).google.end.date, '2032-03-01');
assert.equal(calendar.event({ ...midnight, isAllDay: null }, 60).start, '2032-02-29');
const ics = calendar.ical([note, day], 60);
assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
assert.ok(ics.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
assert.ok(ics.includes('DTEND:20320101T003000\r\n'));
assert.ok(ics.includes('DTSTART;VALUE=DATE:20320229\r\nDTEND;VALUE=DATE:20320301\r\n'));
assert.ok(ics.replaceAll('\r\n ', '').includes('SUMMARY:Встреча\\, А\\; Б\\\\В\\n' + 'Текст '.repeat(30)));
assert.ok(!ics.includes('Alice'));
assert.ok(calendar.ical([note], 60, true).includes('DESCRIPTION:Alice\\, Bob'));

const instance = { ...note, id: -10, parentNoteId: 2 };
const saved = { ...instance, id: 22 };
assert.equal(calendar.event(instance, 60).google.id, calendar.event(saved, 30).google.id);
assert.notEqual(calendar.event(instance, 60).google.id, calendar.event({ ...saved, date: day.date }, 60).google.id);
const uid = event => calendar.ical([event], 60).match(/UID:.+/)[0];
assert.equal(uid(instance), uid(saved));
console.log('OK    Calendar links, Google events, iCal, midnight, all-day dates and recurring instances');
