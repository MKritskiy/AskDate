// AskDate API smoke test — run against a local `docker compose up` stack:
//   node smoke-test.mjs
// Creates its own test accounts and groups; existing data is left untouched.
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';

const origin = process.env.ASKDATE_URL || 'http://localhost:80';
const BASE = origin + '/api';
const HUB = origin + '/hub';
let failures = 0;

function check(name, cond, extra = '') {
    if (cond) console.log(`  OK  ${name}`);
    else { failures++; console.log(`FAIL  ${name} ${extra}`); }
}

function decodeJwt(token) {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const p = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    // Normalize short/full-URI claim names
    p.role = p.role || p['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];
    p.nameid = p.nameid || p['http://schemas.microsoft.com/ws/2008/06/identity/claims/nameidentifier'];
    return p;
}

async function api(path, { method = 'GET', token, profileId, body } = {}) {
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (profileId) headers['X-Profile-Id'] = String(profileId);
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(BASE + path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: res.status, json };
}

const stamp = Date.now();
const adminEmail = `admin${stamp}@test.io`;
const userEmail = `user${stamp}@test.io`;
const password = 'Passw0rd!234';
// Far-future dates so the test never collides with marks made by hand in the UI
const D1 = '2031-03-03', D2 = '2031-03-04';

async function registerAndLogin(email) {
    let r = await api('/User/register', { method: 'POST', body: { email, password, confirmPassword: password } });
    check(`register ${email}`, r.status === 200, `status=${r.status}`);
    r = await api('/User/login', { method: 'POST', body: { email, password } });
    check(`login ${email}`, r.status === 200 && r.json?.token, `status=${r.status}`);
    return r.json; // { token, refreshToken, userId }
}

async function addProfile(token, userId, first, last) {
    const r = await api('/Profile/add', { method: 'POST', token, body: { firstName: first, lastName: last, age: 0, gender: 'X', about: '', currentAvatar: '', status: 1, userId } });
    check(`profile add ${first}`, r.status === 200, `status=${r.status}`);
    return typeof r.json === 'number' ? r.json : Number(r.json);
}

// The stateless SDK may respond with application/json or a single response in an SSE stream.
async function mcp(token, method, params = {}, originHeader) {
    const headers = {
        Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25'
    };
    if (originHeader) headers.Origin = originHeader;
    const message = { jsonrpc: '2.0', method, params };
    if (!method.startsWith('notifications/')) message.id = 1;
    const res = await fetch(origin + '/mcp', { method: 'POST', headers, body: JSON.stringify(message) });
    if (!res.ok || res.status === 202) return { status: res.status };
    const body = await res.text();
    const data = body.split(/\r?\n/).find(line => line.startsWith('data:') && line.includes('"jsonrpc"'));
    const rpc = JSON.parse(data ? data.slice(5) : body);
    if (rpc.error) throw new Error(JSON.stringify(rpc.error));
    return { status: res.status, ...rpc.result };
}

async function testAgent(groupId, owner, other) {
    const path = '/groups/' + groupId + '/agent-keys';
    const issue = () => api(path, { ...owner, method: 'POST', body: { name: 'Test agent', days: 7 } });
    const key = (await issue()).json.token;
    const info = (await api(path, owner)).json;
    check('MCP key is displayed only on issue', info.length === 1 && !info[0].token && !info[0].tokenHash);
    check('MCP key cannot authorize REST', (await api('/groups', { token: key })).status === 401);
    check('MCP grants are private', (await api(path, other)).json.length === 0);
    check('MCP rejects foreign origin', (await mcp(key, 'ping', {}, 'https://other.invalid')).status === 403);
    const init = await mcp(key, 'initialize', {
        protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'AskDate-test', version: '1' }
    });
    check('MCP initialize', init.protocolVersion === '2025-11-25' && !!init.capabilities.tools);
    check('MCP initialized', (await mcp(key, 'notifications/initialized')).status === 202);
    const list = (await mcp(key, 'tools/list')).tools;
    check('MCP exposes only personal availability', list.length === 3 && list.every(t =>
        !t.inputSchema.properties.groupId && !t.inputSchema.properties.profileId));
    const call = (name, args) => mcp(key, 'tools/call', { name, arguments: args });
    const dates = [D1, D2];
    await api('/groups/' + groupId + '/availability', { ...other, method: 'PUT', body: { dates, type: 2 } });
    await call('set_availability', { dates, type: 'free' });
    const range = { dates, type: 'busy', startTime: '08:05', endTime: '10:30' };
    const changed = await call('set_availability', range);
    check('MCP overlaps match UI normalization', JSON.parse(changed.content[0].text).marks.length === 6);
    check('MCP rejects invalid dates', (await call('set_availability', { dates: ['2031-02-29'], type: 'free' })).isError);
    check('MCP rejects incomplete times', (await call('set_availability', { ...range, endTime: null })).isError);
    await call('erase_availability', range);
    const read = await call('get_availability', { dates });
    const own = JSON.parse(read.content[0].text).marks;
    check('MCP returns just the owner marks', own.length === 4 && own.every(m => m.type === 'free'));
    const all = (await api('/groups/' + groupId + '/availability', owner)).json;
    check('Other member stays busy', all.filter(m => m.profileId === other.profileId && m.type === 2).length === 2);
    await api(path + '/' + info[0].id, { ...owner, method: 'DELETE' });
    check('MCP revocation effective immediately', (await mcp(key, 'ping')).status === 401);
    const second = (await issue()).json.token;
    const concurrentDate = ['2032-04-20'];
    const setRange = (token, type, startTime, endTime) => mcp(token, 'tools/call', {
        name: 'set_availability', arguments: { dates: concurrentDate, type, startTime, endTime }
    });
    const results = await Promise.all([
        setRange(second, 'busy', '08:00', '12:00'),
        api('/groups/' + groupId + '/availability', {
            ...owner, method: 'PUT', body: { dates: concurrentDate, type: 1, startTime: '17:00', endTime: '22:00' }
        })
    ]);
    const concurrent = await mcp(second, 'tools/call', { name: 'get_availability', arguments: { dates: concurrentDate } });
    const marks = JSON.parse(concurrent.content[0].text).marks;
    check('Concurrent MCP and browser changes survive on the same day', results.every(r => r.status === 200 && !r.isError)
        && marks.length === 2 && marks[0].type === 'busy' && marks[1].type === 'free');
    await api('/groups/' + groupId + '/participants/' + owner.profileId, { ...owner, method: 'DELETE' });
    check('MCP grant removed on leaving group', (await mcp(second, 'ping')).status === 401);
}

async function testSearch(owner, member, groupId, noteId) {
    const find = (who, query, extra = {}) => api('/search', {
        ...who, method: 'POST', body: { query, ...extra }
    });
    check('search requires a session', (await find({}, 'hello')).status === 401);
    for (const invalid of [{ query: '  ' }, { query: '\0' }, { query: 'x'.repeat(161) }, { kind: 'bad' }, { offset: -1 }]) {
        check('invalid search rejected', (await find(owner, 'test', invalid)).status === 400);
    }
    const group = await find(member, '  SMOKE   group ');
    check('search groups by name', group.json?.groups.items[0]?.groupId === groupId);
    check('no invite links in search', !JSON.stringify(group.json).includes('inviteLink'));
    const path = '/groups/' + groupId + '/notes';
    const create = async body => (await api(path, { ...owner, method: 'POST', body })).json;
    const comment = async (id, content) => (await api('/notes/' + id + '/comments', {
        ...owner, method: 'POST', body: { content }
    })).json;

    const event = await create({ date: D2 + 'T00:00:00Z', title: 'Вечерний ПОЛЁТ 100%_X', isAllDay: false });
    const text = await comment(event.id, 'x'.repeat(400) + 'два БИЛЕТА на полёт 100%_X');
    const both = (await find(member, 'полет')).json;
    check('event search preserves midnight and ids', both.events.items[0]?.noteId === event.id
        && both.events.items[0].isAllDay === false && both.events.items[0].groupId === groupId);
    check('comment search points to exact message and event', both.comments.items[0]?.noteId === event.id
        && both.comments.items[0].commentId === text.id && both.comments.items[0].excerpt.includes('полёт')
        && both.comments.items[0].excerpt.length < 210);
    check('search words match out of order', (await find(member, 'ПОЛЕТ   билета')).json.comments.items.length === 1);
    check('wildcard characters are literal', (await find(member, '%_')).json.events.items.length === 1);
    check('hidden markup is plain searchable text', (await find(member, '<script>')).json.comments.items[0]?.noteId === noteId);

    for (let i = 0; i < 7; i++) await comment(event.id, 'page-test ' + i);
    const first = (await find(member, 'page-test', { kind: 'comments' })).json;
    const last = (await find(member, 'page-test', { kind: 'comments', offset: first.comments.items.length })).json;
    check('pagination has no duplicates', first.comments.hasMore && !last.comments.hasMore && first.events === null
        && new Set([...first.comments.items, ...last.comments.items].map(c => c.commentId)).size === 7);

    const now = new Date();
    const day = n => new Date(+now + n * 86400000).toISOString().slice(0, 10);
    await create({ date: day(0) + 'T15:00:00Z', title: 'series-test', recurrenceType: 'daily', recurrenceCount: 4 });
    const series = (await find(member, 'series-test', { today: day(1) })).json.events.items;
    check('one nearby date for the whole series', series.length === 1 && series[0].date.startsWith(day(1)));
    const child = series[0];
    const message = await comment(child.noteId, 'specific-instance');
    check('comment retains occurrence identity', (await find(member, 'specific-instance')).json.comments.items[0]?.commentId === message.id);
    await api(path + '/' + child.noteId + '/title', { ...owner, method: 'PUT', body: { title: 'series-test special' } });
    check('renamed occurrence searchable separately', (await find(member, 'series-test')).json.events.items.length === 2);
}

// Optional fixture credentials belong only to the local test instance.
async function testVkLaunch() {
    const config = await api('/User/vk/config');
    check('VK public configuration contains no credentials', config.status === 200 &&
        Object.keys(config.json).every(key => key === 'appId'));
    const send = launchParams => api('/User/vk/launch', { method: 'POST', body: { launchParams } });
    const missing = await send('vk_app_id=1');
    check('missing VK signature cannot open a session', [401, 503].includes(missing.status));
    const secret = process.env.ASKDATE_TEST_VK_SECRET;
    if (!secret) return;
    const now = Math.floor(Date.now() / 1000);
    const sign = changes => {
        const fields = { vk_user_id: 712, vk_ts: now, vk_platform: 'mobile_android',
            vk_app_id: 87654321, vk_ref: 'friends, one', vk_access_token_settings: '', ...changes };
        const canonical = Object.keys(fields).sort().map(key => key + '=' + encodeURIComponent(fields[key])).join('&');
        const signature = createHmac('sha256', secret).update(canonical).digest('base64url');
        return 'vk=1&' + new URLSearchParams({ ...fields, sign: signature });
    };
    const params = sign({});
    const launch = await send(params);
    check('signed VK launch returns an isolated storage namespace, never an AskDate login',
        launch.status === 200 && /^[\w-]{43}$/.test(launch.json?.account) && launch.json.appId === '87654321' &&
        Object.keys(launch.json).length === 2);
    check('VK storage is stable per account and isolated after switching',
        launch.json?.account === (await send(sign({ vk_ts: now - 60 }))).json?.account &&
        launch.json?.account !== (await send(sign({ vk_user_id: 713 }))).json?.account);
    for (const [name, invalid] of [
        ['changed identity', params.replace('vk_user_id=712', 'vk_user_id=713')],
        ['duplicate identity', params + '&vk_user_id=712'],
        ['duplicate signature', params + '&sign=invalid'],
        ['wrong app', sign({ vk_app_id: 234 })],
        ['expired launch', sign({ vk_ts: now - 700 })],
        ['future timestamp', sign({ vk_ts: now + 180 })],
        ['no VK identity', sign({ vk_user_id: 0 })]
    ]) check('VK rejects ' + name, (await send(invalid)).status === 401);
}

async function run() {
    await testVkLaunch();
    // 1. Admin account. On a fresh database the first user is promoted automatically;
    //    on an existing one the test grants the role the same way ADMIN_EMAIL would.
    let admin = await registerAndLogin(adminEmail);
    if (admin.userId === 1) {
        check('first registered user is Administrator', decodeJwt(admin.token).role === 'Administrator', decodeJwt(admin.token).role);
    } else {
        execFileSync('docker', ['exec', process.env.ASKDATE_USERS_DB || 'askdate-users.db-1',
            'psql', '-U', 'postgres', '-d', 'UserDB', '-c',
            `UPDATE "Users" SET "Role"='Administrator' WHERE "Email"='${adminEmail}';`]);
        admin = (await api('/User/login', { method: 'POST', body: { email: adminEmail, password } })).json;
        check('promoted user is Administrator after re-login', decodeJwt(admin.token).role === 'Administrator');
    }
    const adminProfileId = await addProfile(admin.token, admin.userId, 'Ada', 'Admin');

    // 2. Refresh re-issues the token with the profileId claim (profile is created after the first login)
    let r = await api('/User/refresh', { method: 'POST', body: { refreshToken: admin.refreshToken } });
    check('refresh ok', r.status === 200 && r.json?.token, `status=${r.status}`);
    const adminToken = r.json.token;
    check('JWT contains profileId claim', String(decodeJwt(adminToken).profileId) === String(adminProfileId), JSON.stringify(decodeJwt(adminToken).profileId));

    // 3. Group with one timed note and a comment
    r = await api('/groups', { method: 'POST', token: adminToken, profileId: adminProfileId, body: { name: 'Smoke Group' } });
    check('create group', r.status === 201, `status=${r.status}`);
    const groupId = r.json.id;
    const inviteLink = r.json.inviteLink;
    check('group creation includes creator name', r.json.participants[0]?.profileName === 'Ada Admin');

    r = await api(`/groups/${groupId}`, { token: adminToken, profileId: adminProfileId });
    check('member reads group', r.status === 200);
    check('existing profile name resolved in settings', r.json.participants[0]?.profileName === 'Ada Admin');
    const lookup = '/Profile/profiles?ids=' + adminProfileId;
    check('profile directory rejects unauthenticated requests', (await api(lookup)).status === 401);
    check('personal JWT does not authorize service lookups', (await api(lookup, { token: adminToken })).status === 401);
    check('participant has unmarkedDaysFree=false', r.json?.participants?.[0]?.unmarkedDaysFree === false, JSON.stringify(r.json?.participants?.[0]));

    r = await api(`/groups/${groupId}/notes`, { method: 'POST', token: adminToken, profileId: adminProfileId, body: { date: '2031-03-03T18:00:00Z' } });
    check('create note with time', r.status === 200 && r.json?.id, `status=${r.status}`);
    const noteId = r.json.id;

    r = await api(`/groups/${groupId}/notes`, { token: adminToken, profileId: adminProfileId });
    check('notes list has 1 timed note, creator confirmed', Array.isArray(r.json) && r.json.length === 1
        && r.json[0].date.includes('T18:00') && r.json[0].confirmedProfileIds?.includes(adminProfileId));

    r = await api(`/notes/${noteId}/comments`, { method: 'POST', token: adminToken, profileId: adminProfileId, body: { content: 'hello <script>alert(1)</script>' } });
    check('member adds comment', r.status === 200 && r.json?.id, `status=${r.status}`);
    const commentId = r.json.id;
    check('comment includes author name', r.json.authorName === 'Ada Admin');

    // 4. Second user with a group of their own
    const user = await registerAndLogin(userEmail);
    const userProfileId = await addProfile(user.token, user.userId, 'Us', 'Er');
    r = await api('/User/refresh', { method: 'POST', body: { refreshToken: user.refreshToken } });
    let userToken = r.json.token;
    check('second user role = User', decodeJwt(userToken).role === 'User', decodeJwt(userToken).role);
    check('second user has profileId claim', String(decodeJwt(userToken).profileId) === String(userProfileId));

    r = await api('/groups', { method: 'POST', token: userToken, profileId: userProfileId, body: { name: 'User Own Group' } });
    const ownGroupId = r.json.id;

    // 5. A logged-in user who is not a member must not reach the group by its id
    const U = { token: userToken, profileId: userProfileId };
    r = await api(`/groups/${groupId}`, U);                                   check('non-member: read group -> 403', r.status === 403, r.status);
    r = await api(`/groups/${groupId}/notes`, U);                             check('non-member: read notes -> 403', r.status === 403, r.status);
    r = await api(`/groups/${groupId}/availability`, U);                      check('non-member: read availability -> 403', r.status === 403, r.status);
    r = await api(`/groups/${groupId}/notes`, { ...U, method: 'POST', body: { date: '2031-03-05T00:00:00Z' } });
    check('non-member: create note -> 403', r.status === 403, r.status);
    r = await api(`/groups/${ownGroupId}/notes/${noteId}/confirm`, { ...U, method: 'POST' });
    check('non-member: confirm foreign note via own group route -> 403', r.status === 403, r.status);
    r = await api(`/groups/${ownGroupId}/notes/${noteId}/title`, { ...U, method: 'PUT', body: { title: 'hacked' } });
    check('non-member: retitle foreign note via own group route -> 403', r.status === 403, r.status);
    r = await api(`/notes/${noteId}/comments`, U);                            check('non-member: read comments -> 403', r.status === 403, r.status);
    r = await api(`/notes/${noteId}/comments`, { ...U, method: 'POST', body: { content: 'spam' } });
    check('non-member: add comment -> 403', r.status === 403, r.status);
    r = await api(`/groups/${groupId}/participants`, { ...U, method: 'POST' });
    check('join without invite link -> 403', r.status === 403, r.status);
    r = await api(`/groups/${groupId}/participants`, { ...U, method: 'POST', body: { inviteLink: 'not-the-link' } });
    check('join with wrong invite link -> 403', r.status === 403, r.status);
    r = await api(`/groups/invite/${inviteLink}`, U);
    check('group can be looked up by invite link', r.status === 200 && r.json?.id === groupId, r.status);

    // 6. Join with the link
    r = await api(`/groups/${groupId}/participants`, { ...U, method: 'POST', body: { inviteLink } });
    check('join with invite link', r.status === 200, r.status);
    r = await api(`/groups/${groupId}`, U);
    check('new member reads group', r.status === 200 && r.json.participants?.length === 2, r.status);
    check('member sees correct display names by profile id', r.json.participants.some(p =>
        p.profileId === adminProfileId && p.profileName === 'Ada Admin') && r.json.participants.some(p =>
        p.profileId === userProfileId && p.profileName === 'Us Er'));
    const visibleNote = (await api('/groups/' + groupId + '/notes', U)).json.find(n => n.id === noteId);
    check('meeting creator and confirmed member have names', visibleNote.creatorName === 'Ada Admin'
        && visibleNote.confirmedProfileNames[visibleNote.confirmedProfileIds.indexOf(adminProfileId)] === 'Ada Admin');
    const thread = (await api('/notes/' + noteId + '/comments', U)).json;
    check('member sees original comment author', thread.find(c => c.id === commentId)?.authorName === 'Ada Admin');
    r = await api(`/groups/${groupId}/participants`, { ...U, method: 'POST', body: { inviteLink } });
    check('joining twice is a no-op', r.status === 200 && (await api(`/groups/${groupId}`, U)).json.participants.length === 2, r.status);

    // 7. Typed availability marks: whole days and time intervals
    const A = `/groups/${groupId}/availability`;
    const ADM = { token: adminToken, profileId: adminProfileId };
    const put = (auth, body) => api(A, { ...auth, method: 'PUT', body });
    const mine = async () => (await api(A, U)).json.filter(mark => mark.profileId === userProfileId);
    const shape = list => list.map(m => `${m.date.slice(5)} t${m.type} ${m.startTime || 'day'}-${m.endTime || ''}`).sort().join(' | ');

    r = await put(U, { dates: [D1, D2], type: 2 });
    check('set 2 whole days busy', r.status === 200 && r.json.length === 2 && r.json.every(m => m.type === 2 && m.startTime === null && m.endTime === null), JSON.stringify(r.json));

    r = await put(U, { dates: [D2], type: 1 });
    check('a whole-day mark replaces the other type on that day', r.status === 200 && r.json.length === 1 && r.json[0].date === D2 && r.json[0].type === 1, JSON.stringify(r.json));

    // the server cuts the other type around a new interval
    r = await put(U, { dates: [D2], type: 2, startTime: '10:00', endTime: '12:00' });
    check('busy interval cuts a free day', shape(r.json) === '03-04 t1 00:00-10:00 | 03-04 t1 12:00-24:00 | 03-04 t2 10:00-12:00', shape(r.json));

    // neighbours of the same type merge
    r = await put(U, { dates: [D2], type: 2, startTime: '11:30', endTime: '13:30' });
    check('overlapping busy intervals merge', shape(r.json) === '03-04 t1 00:00-10:00 | 03-04 t1 13:30-24:00 | 03-04 t2 10:00-13:30', shape(r.json));

    // 23:59 means "until the end of the day"
    r = await put(U, { dates: [D2], type: 2, startTime: '22:00', endTime: '23:59' });
    check('23:59 is midnight', shape(r.json) === '03-04 t1 00:00-10:00 | 03-04 t1 13:30-22:00 | 03-04 t2 10:00-13:30 | 03-04 t2 22:00-24:00', shape(r.json));
    const lateId = r.json.find(m => m.type === 2 && m.startTime === '22:00').id;
    const busyId = r.json.find(m => m.type === 2 && m.startTime === '10:00').id;

    // editing = removing the old mark and adding the new one in a single request
    r = await put(U, { dates: [D2], type: 2, startTime: '09:00', endTime: '11:00', replaceIds: [busyId] });
    // the hole left by the old mark is not free: free time is only what a mark says
    check('replaceIds moves a mark', shape(r.json) === '03-04 t1 00:00-09:00 | 03-04 t1 13:30-22:00 | 03-04 t2 09:00-11:00 | 03-04 t2 22:00-24:00', shape(r.json));

    // painting an existing interval again changes nothing, and an untouched mark keeps its id
    r = await put(U, { dates: [D2], type: 2, startTime: '22:00', endTime: '23:30' });
    check('re-adding an existing interval is a no-op that keeps ids', r.json.filter(m => m.type === 2).length === 2 && r.json.find(m => m.startTime === '22:00').id === lateId, shape(r.json));

    // a start without an end means until the end of the day (D1 is busy all day at this point)
    r = await put(U, { dates: [D1], type: 1, startTime: '18:00' });
    check('start without end runs until midnight', r.status === 200 && shape(r.json) === '03-03 t1 18:00-24:00 | 03-03 t2 00:00-18:00', shape(r.json));

    // a whole-day mark collapses the intervals of that day
    r = await put(U, { dates: [D2], type: 1 });
    check('whole-day mark collapses the intervals', r.json.length === 1 && r.json[0].type === 1 && r.json[0].startTime === null, JSON.stringify(r.json));

    // removing one mark leaves the others of that day untouched; the answer still lists them
    r = await put(U, { dates: [D2], type: 2, startTime: '09:00', endTime: '10:00' });
    const cutId = r.json.find(m => m.type === 2).id;
    r = await api(A, { ...U, method: 'DELETE', body: { ids: [cutId] } });
    check('remove by id keeps the other marks of that day', r.status === 200 && shape(r.json) === '03-04 t1 00:00-09:00 | 03-04 t1 10:00-24:00', shape(r.json));

    // other members' marks are visible, and cannot be removed with my requests
    r = await put(ADM, { dates: [D1], type: 2, startTime: '19:00', endTime: '20:00' });
    const adminMarkId = r.json[0].id;
    r = await api(A, U);
    check('members see each other\'s marks', r.status === 200 && r.json.some(m => m.profileId === adminProfileId && m.date === D1 && m.startTime === '19:00'), JSON.stringify(r.json));
    r = await api(A, { ...U, method: 'DELETE', body: { ids: [adminMarkId] } });
    check('cannot remove another member\'s mark', r.status === 200 && r.json.length === 0 && (await api(A, U)).json.some(m => m.id === adminMarkId) && (await mine()).length === 4, JSON.stringify(r.json));

    r = await api(A, { ...U, method: 'DELETE', body: { dates: [D1] } });
    check('remove by dates clears only my marks of that day', r.status === 200 && !r.json.some(m => m.date === D1) && (await api(A, U)).json.some(m => m.id === adminMarkId), JSON.stringify(r.json));

    r = await api(`${A}/all`, { ...U, method: 'DELETE' });
    r = await api(A, U);
    check('remove all clears only own marks', r.status === 200 && r.json.length === 1 && r.json[0].profileId === adminProfileId, JSON.stringify(r.json));

    // 7b. Erasing: the brush dragged over marks already there wipes its area, its own type only
    await put(U, { dates: [D1], type: 2 });
    await put(U, { dates: [D1], type: 1, startTime: '18:00', endTime: '23:59' });
    r = await put(U, { dates: [D1], type: 2, startTime: '09:00', endTime: '12:00', erase: true });
    check('erase cuts an interval out of a mark', shape(r.json) === '03-03 t1 18:00-24:00 | 03-03 t2 00:00-09:00 | 03-03 t2 12:00-18:00', shape(r.json));
    r = await put(U, { dates: [D1], type: 1, erase: true });
    check('erase touches its own type only', r.status === 200 && shape(r.json) === '03-03 t2 00:00-09:00 | 03-03 t2 12:00-18:00', shape(r.json));
    r = await put(U, { dates: [D1], type: 1, startTime: '10:00', endTime: '12:00', erase: true });
    check('erase that meets nothing leaves the day as it is', r.status === 200 && shape(r.json) === '03-03 t2 00:00-09:00 | 03-03 t2 12:00-18:00', shape(r.json));

    await put(U, { dates: [D1, D2], type: 2 });
    r = await put(U, { dates: [D1, D2], type: 2, erase: true });
    check('erase clears whole days', r.status === 200 && r.json.length === 0 && (await mine()).length === 0, JSON.stringify(r.json));

    await put(U, { dates: [D1], type: 2, startTime: '09:00', endTime: '12:00' });
    r = await put(U, { dates: [D1], type: 1, startTime: '12:00', endTime: '15:00' });
    const freeId = r.json.find(m => m.type === 1).id;
    r = await put(U, { dates: [D1], type: 2, startTime: '10:00', endTime: '11:00', erase: true });
    check('erase splits a mark in two; the other type keeps its id',
        shape(r.json) === '03-03 t1 12:00-15:00 | 03-03 t2 09:00-10:00 | 03-03 t2 11:00-12:00' && r.json.find(m => m.type === 1).id === freeId, shape(r.json));

    await put(U, { dates: [D1], type: 2, startTime: '09:00' });
    r = await put(U, { dates: [D1], type: 2, startTime: '18:00', erase: true });
    check('erase without an end runs until midnight', shape(r.json) === '03-03 t2 09:00-18:00', shape(r.json));
    r = await put(U, { dates: [D1], type: 2, startTime: '09:00', endTime: '10:00', erase: true, replaceIds: [1] });
    check('erase with replaceIds -> 400', r.status === 400, r.status);
    r = await put(U, { dates: [D1], type: 2, startTime: '12:00', endTime: '10:00', erase: true });
    check('erase with end before start -> 400', r.status === 400, r.status);
    r = await put(U, { dates: [], type: 2, erase: true });
    check('erase with empty dates -> 400', r.status === 400, r.status);
    await api(`${A}/all`, { ...U, method: 'DELETE' });

    // validation
    r = await put(U, { dates: [D1], type: 1, startTime: '9:00', endTime: '10:00' });
    check('time not in HH:mm -> 400', r.status === 400, r.status);
    r = await put(U, { dates: [D1], type: 1, startTime: '12:00', endTime: '10:00' });
    check('end before start -> 400', r.status === 400, r.status);
    r = await put(U, { dates: [D1], type: 1, startTime: '12:00', endTime: '12:00' });
    check('end equals start -> 400', r.status === 400, r.status);
    r = await put(U, { dates: [D1], type: 1, endTime: '12:00' });
    check('end without start -> 400', r.status === 400, r.status);
    r = await put(U, { dates: [D1], type: 1, startTime: '25:00', endTime: '26:00' });
    check('hour out of range -> 400', r.status === 400, r.status);
    r = await put(U, { dates: ['03-03-2031'], type: 1 });
    check('invalid date -> 400', r.status === 400, r.status);
    r = await put(U, { dates: [D1], type: 7 });
    check('invalid type -> 400', r.status === 400, r.status);
    r = await put(U, { dates: [], type: 1 });
    check('empty dates -> 400', r.status === 400, r.status);
    r = await put(U, { dates: Array.from({ length: 400 }, (_, i) => D1), type: 1 });
    check('too many dates -> 400', r.status === 400, r.status);
    r = await api(A, { ...U, method: 'DELETE', body: {} });
    check('remove without ids or dates -> 400', r.status === 400, r.status);

    await api(`${A}/all`, { ...ADM, method: 'DELETE' });   // leave the test group clean

    // 8. "Unmarked days are free" preference
    r = await api(`/groups/${groupId}/availability-default`, { ...U, method: 'PUT', body: { unmarkedDaysFree: true } });
    r = await api(`/groups/${groupId}`, U);
    check('unmarkedDaysFree=true persisted', r.json.participants.find(p => p.profileId === userProfileId)?.unmarkedDaysFree === true);
    r = await api(`/groups/${groupId}/availability-default`, { ...U, method: 'PUT', body: { unmarkedDaysFree: false } });
    r = await api(`/groups/${groupId}`, U);
    check('unmarkedDaysFree=false persisted', r.json.participants.find(p => p.profileId === userProfileId)?.unmarkedDaysFree === false);
    r = await api(`/groups/${groupId}/availability-mode`, { ...U, method: 'PUT', body: { availabilityMode: 1 } });
    check('legacy availability-mode endpoint is gone', r.status === 404, r.status);

    // 9. Expected refusals come back as typed ProblemDetails, not 500
    r = await api(`/groups/${groupId}/notes/${noteId}`, { ...U, method: 'DELETE' });
    check('non-creator deletes note -> 403 with detail', r.status === 403 && typeof r.json?.detail === 'string', `${r.status} ${JSON.stringify(r.json)}`);
    r = await api(`/groups/${groupId}`, { ...U, method: 'DELETE' });
    check('non-creator deletes group -> 403', r.status === 403, r.status);
    r = await api(`/groups/999999`, U);
    check('unknown group is not distinguishable from forbidden (403)', r.status === 403, r.status);
    r = await api(`/groups/${groupId}/notes/999999/confirm`, { ...U, method: 'POST' });
    check('unknown note -> 404', r.status === 404, r.status);

    // 10. Member actions on notes
    r = await api(`/groups/${groupId}/notes/${noteId}/confirm`, { ...U, method: 'POST' });
    check('member confirms note', r.status === 200, r.status);
    r = await api(`/groups/${groupId}/notes/${noteId}/confirm`, { ...U, method: 'DELETE' });
    check('member unconfirms note', r.status === 204 || r.status === 200, r.status);

    // 10a. Leaving the group
    r = await api(`/groups/${groupId}/participants/${adminProfileId}`, { token: adminToken, profileId: adminProfileId, method: 'DELETE' });
    check('creator cannot leave own group -> 403', r.status === 403, r.status);
    r = await api(`/groups/${groupId}/notes/${noteId}/confirm`, { ...U, method: 'POST' });
    check('member can still act after refused leave', r.status === 200, r.status);

    // 11. Account security
    r = await api(`/User/update?userId=${admin.userId}`, { method: 'PUT', token: userToken, body: { password: 'Hacked!123' } });
    check('own-password update forbidden for others', r.status === 403, r.status);
    r = await api('/User/all', { token: userToken });
    check('/User/all forbidden for non-admin', r.status === 403, r.status);
    r = await api('/User/all', { token: adminToken });
    check('/User/all for admin', r.status === 200 && Array.isArray(r.json) && r.json.length >= 2, r.status);

    r = await api(`/User/${admin.userId + 100000}/reset-password`, { method: 'PUT', token: adminToken, body: {} });
    check('reset-password unknown user -> 400', r.status === 400, r.status);
    r = await api(`/User/${user.userId}/reset-password`, { method: 'PUT', token: adminToken, body: {} });
    check('reset-password generates password', r.status === 200 && typeof r.json?.password === 'string' && r.json.password.length >= 8, JSON.stringify(r.json));
    check('admin reset blocks previous access to the calendar', (await api('/groups', U)).status === 401);
    r = await api('/User/login', { method: 'POST', body: { email: userEmail, password: r.json.password } });
    check('login with generated password', r.status === 200 && r.json?.token, r.status);
    U.token = userToken = r.json.token;
    r = await api(`/User/${user.userId}/role`, { method: 'PUT', token: adminToken, body: { role: 'Administrator' } });
    check('promote user to admin', r.status === 200, r.status);
    r = await api(`/User/${user.userId}/role`, { method: 'PUT', token: adminToken, body: { role: 'User' } });
    check('demote user back', r.status === 200, r.status);
    r = await api(`/User/${admin.userId}/role`, { method: 'PUT', token: adminToken, body: { role: 'User' } });
    check('cannot change own role', r.status === 400, r.status);
    r = await api('/User/me', { token: adminToken });
    check('/User/me returns email and role', r.status === 200 && r.json?.email === adminEmail && r.json?.role === 'Administrator', JSON.stringify(r.json));

    const signup = { firstName: 'Alex', email: 'atomic' + stamp + '@test.io', password, confirmPassword: password };
    const legacyLogin = 'legacy-' + stamp;
    check('unknown legacy username gets the standard 401 response', (await api('/User/login', {
        method: 'POST', body: { email: legacyLogin, password }
    })).status === 401);
    check('registration still rejects usernames without an email address', (await api('/User/register', {
        method: 'POST', body: { ...signup, email: legacyLogin }
    })).status === 400);
    const session = (await api('/User/register', { method: 'POST', body: signup })).json;
    check('registration creates a usable profile and session', !!decodeJwt(session.token).profileId);
    check('case-insensitive duplicate rejected', (await api('/User/register', {
        method: 'POST', body: { ...signup, email: signup.email.toUpperCase() }
    })).status === 400);
    check('admin cannot delete self', (await api('/User/delete/' + admin.userId, { ...ADM, method: 'DELETE' })).status === 403);
    const current = { token: session.token };
    const sessions = '/User/sessions';
    const login = async () => (await api('/User/login', { method: 'POST', body: { email: signup.email, password } })).json;
    const refresh = refreshToken => api('/User/refresh', { method: 'POST', body: { refreshToken } });
    const other = await login();
    const third = await login();
    const list = (await api(sessions, current)).json;
    check('device list requires authentication', (await api(sessions)).status === 401);
    check('separate login per device, current session first', list.length === 3 && list[0].current &&
        list.filter(s => s.current).length === 1 && list.every(s => !s.endedAt));
    check('session metadata never returns credentials', !/token|hash|password|salt/i.test(JSON.stringify(list)));
    const otherId = decodeJwt(other.token).session_id;
    const revoke = (who, target) => api(sessions + '/' + target, { ...who, method: 'DELETE' });
    check('cannot end current session with remote logout', (await revoke(current, list[0].id)).status === 400);
    check('cannot end another account session, even as admin', (await revoke(ADM, otherId)).status === 404);
    const results = await Promise.all([refresh(other.refreshToken), refresh(other.refreshToken)]);
    const rotated = results.find(reply => reply.status === 200)?.json;
    check('single-use refresh keeps the same device', rotated && decodeJwt(rotated.token).session_id === otherId &&
        results.some(reply => reply.status === 401));
    check('revoke one other session', (await revoke(current, otherId)).status === 204);
    check('ended session cannot read profile or calendar', (await api('/User/me', rotated)).status === 401 &&
        (await api('/groups', rotated)).status === 401);
    check('ended session cannot refresh', (await refresh(rotated.refreshToken)).status === 401);
    check('another session is unaffected', (await api('/groups', third)).status === 200);
    check('end all others keeps current session', (await revoke(current, 'others')).status === 204 &&
        (await api('/User/me', third)).status === 401 && (await api('/User/me', current)).status === 200);
    const history = (await api(sessions, current)).json;
    check('remote logout retained in history', history.filter(s => s.endedAt && s.endReason === 'revoked').length === 2);
    const idle = await login();
    const idleBody = { refreshToken: idle.refreshToken };
    check('sign out after access expiry only ends the matching refresh session',
        (await api('/User/logout', { method: 'POST', body: idleBody })).status === 204 &&
        (await refresh(idle.refreshToken)).status === 401 && (await api('/User/me', current)).status === 200);
    check('local sign out is recorded in history', (await api(sessions, current)).json.some(s =>
        s.id === decodeJwt(idle.token).session_id && s.endedAt && s.endReason === 'logout'));
    const rolePath = '/User/' + session.userId + '/role';
    await api(rolePath, { ...ADM, method: 'PUT', body: { role: 'Administrator' } });
    check('granted role immediately visible', (await api('/User/me', current)).json.role === 'Administrator');
    await api(rolePath, { ...ADM, method: 'PUT', body: { role: 'User' } });
    check('demotion effective without re-login', (await api('/User/all', current)).status === 403);
    const update = currentPassword => api('/User/update?userId=' + session.userId, {
        ...current, method: 'PUT', body: { currentPassword, password: password + '2' }
    });
    check('current password is checked', (await update('incorrect')).status === 403);
    check('password updated with current password', (await update(password)).status === 200);
    check('password change revokes access and refresh', (await api('/groups', current)).status === 401 &&
        (await refresh(session.refreshToken)).status === 401);
    const fresh = (await api('/User/login', { method: 'POST', body: { email: signup.email, password: password + '2' } })).json;
    const body = { refreshToken: fresh.refreshToken };
    await api('/User/logout', { token: fresh.token, method: 'POST', body });
    check('sign out invalidates refresh', (await api('/User/refresh', { method: 'POST', body })).status === 401);
    check('sign out invalidates access', (await api('/User/me', fresh)).status === 401);

    const eventsPath = '/groups/' + groupId + '/notes';
    for (const isAllDay of [true, false]) {
        const response = await api(eventsPath, { ...ADM, method: 'POST', body: { date: D2 + 'T00:00:00Z', isAllDay } });
        check('explicit midnight vs all-day (' + isAllDay + ')', response.json.isAllDay === isAllDay);
    }
    const notes = (await api(eventsPath, U)).json;
    check('upcoming list includes actual comment counts', notes.find(note => note.id === noteId).commentCount === 1);
    await testSearch(ADM, U, groupId, noteId);
    await testAgent(groupId, U, ADM);
    for (const query of ['полет', 'Smoke Group', 'specific-instance']) {
        const denied = await api('/search', { ...U, method: 'POST', profileId: adminProfileId, body: { query, currentGroupId: groupId } });
        check('leaving group removes search access to ' + query, denied.status === 200 &&
            Object.values(denied.json).every(page => page.items.length === 0 && !page.hasMore));
    }

    // 12. Realtime hub is authenticated
    const negot = await fetch(`${HUB}/negotiate?negotiateVersion=1&access_token=${encodeURIComponent(userToken)}`, { method: 'POST' });
    check('SignalR negotiate authorized', negot.status === 200, negot.status);
    const noAuth = await fetch(`${HUB}/negotiate?negotiateVersion=1`, { method: 'POST' });
    check('SignalR negotiate unauthorized without token', noAuth.status === 401, noAuth.status);

    // 13. Cleanup
    r = await api(`/notes/${noteId}/comments/${commentId}`, { method: 'DELETE', token: adminToken, profileId: adminProfileId });
    check('delete comment', r.status === 204 || r.status === 200, r.status);

    console.log(failures === 0 ? '\nALL PASSED' : `\n${failures} FAILURES`);
    process.exit(failures === 0 ? 0 : 1);
}

run().catch(e => { console.error('CRASH:', e); process.exit(1); });
