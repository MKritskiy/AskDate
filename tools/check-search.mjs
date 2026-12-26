// Command discovery and navigation use the same helpers as the browser.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const script = name => readFileSync(new URL('../Web/wwwroot/' + name, import.meta.url), 'utf8');
const env = {
    localStorage: { getItem: () => null }, document: { addEventListener() {} },
    addEventListener() {}, currentUserRole: 'User'
};
env.window = env;
const search = runInNewContext([
    script('app.js'), script('search.js'),
    '({ searchText, searchCommands, searchDate, searchResult, setLanguage: lang => currentLang = lang })'
].join('\n'), env);

const group = { id: 8, name: 'Friends' };
const commands = (q, g = group) => search.searchCommands(search.searchText(q), g);
for (const q of ['mcp', 'MCP', 'Агенты', '  АГЕНТ   MCP ', 'connect mcp', 'ьсз']) {
    assert.equal(commands(q)[0].key, 'agent.title', q);
}
assert.equal(commands('создать встречу')[0].key, 'day.createEvent');
assert.equal(commands('пароль')[0].key, 'modal.profPassTitle');
assert.equal(commands('сессии', null)[0].key, 'sessions.title');
assert.equal(commands('устройства')[0].key, 'sessions.title');
env.MiniApp = { url: 'https://t.me/AskDateAppBot?startapp', embedded: false, open() {} };
assert.ok(!commands('вк').some(c => c.key === 'vk.open'));
env.MiniApp.vk = { url: 'https://vk.ru/app123456', open() {} };
for (const q of ['vk', 'вк', 'ВКонтакте', 'vkontakte']) {
    assert.equal(commands(q)[0].key, 'vk.open');
}
for (const q of ['telegram', 'телеграм', 'mini app']) {
    assert.ok(commands(q).some(c => c.key === 'telegram.open'));
    assert.equal(commands(q, null)[0].key, 'telegram.open');
}
env.MiniApp.embedded = true;
assert.ok(!commands('vk').some(c => c.key === 'vk.open'));
assert.ok(!commands('telegram').some(c => c.key === 'telegram.open'));
assert.equal(commands('telegram')[0].key, 'group.invite');
assert.equal(commands('admin').length, 0);
env.currentUserRole = 'Administrator';
assert.equal(commands('админ')[0].key, 'nav.admin');
assert.equal(commands('mcp', null).length, 2);
assert.ok(commands('mcp', null).every(c => ['nav.createGroup', 'nav.joinGroup'].includes(c.key)));
assert.equal(commands('завтра')[0].key, 'search.tomorrow');
assert.equal(commands('29.02.2028')[0].key, 'search.date');
assert.equal(search.searchDate('1.2.2027'), '2027-02-01');
assert.equal(search.searchDate('2027-11-30'), '2027-11-30');
for (const invalid of ['2027-11-31', '29.02.2027', '00.00', '31.04', '1 января']) {
    assert.equal(search.searchDate(invalid), null);
}
assert.equal(search.searchText('   ПОЛЁТ  100%_\t'), 'полет 100%_');
const event = { groupName: 'Friends', title: 'Board games', date: '2027-05-01T00:00:00Z', isAllDay: false };
assert.match(search.searchResult('events', event).detail, /00:00/);
const comment = search.searchResult('comments', { ...event, isAllDay: true, commentId: 7, excerpt: '<text>' });
assert.equal(comment.label, '<text>');
assert.match(comment.detail, /Board games.*Friends.*весь день/);
search.setLanguage('en');
assert.equal(commands('sessions')[0].key, 'sessions.title');
assert.equal(commands('агент')[0].label, 'MCP agents');
assert.equal(commands('календарь')[0].key, 'nav.calendar');
console.log('OK    Search commands, roles, languages, dates, event and comment context');
