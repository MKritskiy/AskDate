// Offline checks for the same script loaded by the application before the Telegram SDK.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const script = ['telegram.js', 'vk.js', 'mini-app.js']
    .map(name => readFileSync(new URL('../Web/wwwroot/' + name, import.meta.url), 'utf8')).join('\n');
const host = 'https://askdate.komolov.synology.me';
const entry = 'https://t.me/AskDateAppBot?startapp';
const code = '0123456789abcdef0123456789abcdef';
const version = '#tgWebAppVersion=8.0&tgWebAppPlatform=android';
function load(search = '', hash = '', origin = host) {
    const scripts = [];
    const elements = new Map();
    function el(id) {
        if (!elements.has(id)) {
            const classes = new Set(['hidden']);
            elements.set(id, {
                classList: {
                    add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x),
                    toggle(x, on) { if (on) classes.add(x); else classes.delete(x); }
                },
                getAttribute() {}, addEventListener() {},
                removeAttribute(key) { delete this[key]; }
            });
        }
        return elements.get(id);
    }
    const env = {
        el, URL, URLSearchParams, location: { origin, search, hash }, fetch: async () => ({ ok: false }),
        document: {
            documentElement: el('root'), querySelector: () => el('viewport'),
            createElement: () => ({}), head: { appendChild: s => scripts.push(s) }
        },
        MutationObserver: class { observe() {} }
    };
    env.window = env;
    runInNewContext(script, env);
    env.MiniApp.setup();
    return { env, el, scripts, app: env.MiniApp };
}

const web = load('?telegram=1&tgWebAppStartParam=join_' + code);
assert.equal(web.app.embedded, false);
assert.equal(web.scripts.length, 0);
assert.equal(web.app.invite, '');
assert.equal(web.el('openTelegram').href, entry);
web.app.setInvite(code);
const link = new URL(web.el('shareTelegram').href).searchParams.get('url');
assert.equal(link, entry + '=join_' + code);
assert.equal(web.app.inviteFromLink(link), code);
for (const bad of [link.replace('t.me', 'example.com'), link.replace('AskDateAppBot', 'AnotherBot'),
    link + '1', entry + '=join_', entry + '=join_../', 'not a URL']) {
    assert.equal(web.app.inviteFromLink(bad), '');
}
web.app.setInvite(null);
assert.equal(web.el('shareTelegram').href, undefined);
const local = load('', '', 'https://self-hosted.example');
local.app.setInvite(code);
assert.equal(local.el('shareTelegram').href, undefined);
assert.equal(local.app.inviteFromLink(link), '');
assert.equal(local.app.url, '');

const mini = load('?telegram=1&tgWebAppStartParam=join_' + code, version);
assert.equal(mini.app.invite, code);
assert.equal(mini.el('openTelegram').href, undefined);
assert.equal(mini.scripts.length, 1);
assert.equal(new URL(mini.scripts[0].src).origin, 'https://telegram.org');
assert.equal(mini.scripts[0].referrerPolicy, 'no-referrer');
assert.equal(load('', version + '&tgWebAppStartParam=join_' + code).app.invite, code);
assert.equal(load('?tgWebAppStartParam=join_bad', version).app.invite, '');
assert.equal(load('', version + '&tgWebAppData=user%3Dadmin').app.invite, '');

// The SDK may arrive after the initial render. Back must close just the topmost layer.
const events = [];
let back;
mini.env.Telegram = { WebApp: {
    ready: () => events.push('ready'), expand: () => events.push('expand'),
    isVersionAtLeast: v => v === '6.1',
    BackButton: { onClick: fn => back = fn, show() {}, hide() {} }
} };
mini.scripts[0].onload();
mini.scripts[0].onload();
assert.deepEqual(events, ['ready', 'expand']);
mini.el('appOverlay').classList.remove('hidden');
mini.el('customDialogOverlay').classList.remove('hidden');
mini.el('customDialogCancel').click = () => events.push('cancel');
mini.env.closeAllModals = () => events.push('close');
back();
assert.equal(events.at(-1), 'cancel');
mini.el('customDialogOverlay').classList.add('hidden');
back();
assert.equal(events.at(-1), 'close');
console.log('OK    Telegram launch, origin isolation, invites, SDK loading and Back button');
