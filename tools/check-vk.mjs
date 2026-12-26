// Offline bridge and navigation tests. Server signature checks are in smoke-test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL('../Web/wwwroot/' + file, import.meta.url), 'utf8');
const scripts = ['telegram.js', 'vk.js', 'mini-app.js'].map(read).join('\n');
const code = '1234567890abcdef1234567890abcdef';
const appId = '87654321';
const account = 'x'.repeat(43);
const entry = 'https://vk.ru/app' + appId;
const signed = '?vk=1&vk_app_id=' + appId + '&vk_platform=mobile_android&sign=test';

async function boot(search = signed, hash = '#join=' + code, status = 200, publicId = appId) {
    const nodes = new Map(), scriptsLoaded = [], calls = [], listeners = {}, insets = {};
    let notify, copied;
    function el(id) {
        if (!nodes.has(id)) {
            const classes = new Set(['hidden']);
            nodes.set(id, {
                dataset: {}, addEventListener() {}, getAttribute() {}, removeAttribute() {},
                style: { setProperty: (k, v) => insets[k] = v },
                classList: {
                    contains: x => classes.has(x), add: x => classes.add(x), remove: x => classes.delete(x),
                    toggle(x, on) { if (on) classes.add(x); else classes.delete(x); }
                }
            });
        }
        return nodes.get(id);
    }
    const env = {
        URL, URLSearchParams, el, setTimeout, clearTimeout, AbortController,
        location: { origin: 'https://askdate.example', search, hash },
        history: { state: null, replaceState() {} },
        document: {
            documentElement: el('html'), querySelector: el, createElement: () => ({}),
            head: { appendChild: s => scriptsLoaded.push(s) }
        },
        MutationObserver: class { observe() {} },
        addEventListener: (type, f) => listeners[type] = f,
        receiveMiniInvite: value => calls.push(['invite', value]),
        copyText: async value => copied = value,
        getT: k => k, setActionIcon() {}, showToast() {},
        fetch: async (url, opts) => {
            calls.push([url, opts]);
            return { status, ok: status === 200, json: async () => ({ appId: publicId, account }) };
        }
    };
    env.window = env;
    runInNewContext(scripts, env);
    if (scriptsLoaded.length) {
        assert.equal(scriptsLoaded.length, 1);
        assert.match(scriptsLoaded[0].src, /^\/vendor\/vk-bridge-/);
        env.vkBridge = {
            isEmbedded: () => true, isWebView: () => true, supportsAsync: async () => true,
            subscribe: f => notify = f,
            send: async (name, data) => { calls.push([name, data]); return {}; }
        };
        scriptsLoaded[0].onload();
    }
    const scope = await env.MiniApp.setup();
    await new Promise(resolve => setImmediate(resolve));
    return { env, scope, calls, scriptsLoaded, notify, insets, app: env.MiniApp, el, copied: () => copied };
}

const web = await boot('', '');
assert.equal(web.app.embedded, false);
assert.equal(web.scriptsLoaded.length, 0);
assert.equal(web.el('openVk').href, entry);
web.app.setInvite(code);
await web.el('shareVk').onclick();
assert.equal(web.copied(), entry + '#join=' + code);
const hidden = await boot('', '', 200, null);
assert.equal(hidden.el('openVk').href, undefined);
assert.equal(hidden.app.inviteFromLink(web.copied()), '');

const vk = await boot();
assert.equal(vk.scope, account);
assert.equal(vk.app.client, 'vk');
assert.equal(vk.app.invite, code);
assert.equal(vk.el('openVk').href, undefined);
assert.equal(vk.el('openTelegram').href, undefined);
assert.equal(vk.calls.filter(([method]) => method === 'VKWebAppInit').length, 1);
const request = vk.calls.find(([method]) => method === '/api/User/vk/launch')[1];
assert.equal(request.method, 'POST');
assert.deepEqual(JSON.parse(request.body), { launchParams: signed.slice(1) });
vk.notify({ detail: { type: 'VKWebAppUpdateInsets', data: { insets: { top: 27, bottom: -7 } } } });
assert.equal(vk.insets['--vk-top'], '27px');
assert.equal(vk.insets['--vk-bottom'], undefined);
vk.app.setInvite(code);
await vk.el('shareVk').onclick();
assert.equal(vk.calls.find(([name]) => name === 'VKWebAppShare')[1].link, web.copied());
vk.notify({ detail: { type: 'VKWebAppChangeFragment', data: { location: 'join=' + code } } });
assert.deepEqual(vk.calls.at(-1), ['invite', code]);
assert.equal(vk.app.inviteFromLink(web.copied().replace('vk.ru', 'vk.com')), code);
for (const invalid of ['https://vk.ru.evil.example/app' + appId + '#join=' + code,
    web.copied().replace(appId, '99'), web.copied() + '&join=' + code, web.copied() + 'a']) {
    assert.equal(vk.app.inviteFromLink(invalid), '');
}
assert.equal((await boot('?vk=1')).scope, null);
for (const [status, key] of [[401, 'vk.invalid'], [503, 'vk.unavailable'], [500, 'vk.network']]) {
    const fail = await boot(signed, '', status);
    assert.equal(fail.scope, null);
    assert.equal(fail.el('vkStatus').textContent, key);
    assert.equal(fail.el('html').classList.contains('vk-ready'), false);
}
console.log('OK    VK launch, privacy, host isolation, deep links, native share, insets and unavailable server');
