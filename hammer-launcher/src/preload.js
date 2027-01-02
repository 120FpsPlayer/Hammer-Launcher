'use strict';

/**
 * The bridge between the interface and the launcher: window.hs.* – each call returns a Promise, and
 * errors come back as Error with a Polish message. Nothing else of Node or Electron reaches the page.
 */

const { contextBridge, ipcRenderer, webUtils } = require('electron');

async function call(channel, ...args) {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (!res?.ok) throw new Error(res?.error ?? 'Nieznany błąd');
  return res.data;
}

/**
 * The launcher's language and – for English – its dictionary, known before the page builds anything
 * ({ lang: 'pl' | 'en', dict }). Asked once, synchronously, so the first screen is already in the right language.
 */
function languageAtStart() {
  try {
    const res = ipcRenderer.sendSync('i18n:boot');
    if (res?.lang === 'en' && res.dict) return { lang: 'en', dict: res.dict };
  } catch {
    // the launcher did not answer – Polish, the language the interface is written in
  }
  return { lang: 'pl', dict: null };
}
const language = languageAtStart();

const listeners = new Map();
ipcRenderer.on('hs:event', (_e, { channel, payload }) => {
  for (const fn of listeners.get(channel) ?? []) fn(payload);
});

const api = {
  on(channel, fn) {
    if (!listeners.has(channel)) listeners.set(channel, new Set());
    listeners.get(channel).add(fn);
    return () => listeners.get(channel)?.delete(fn);
  },
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return null;
    }
  },
  // The language the page starts in; load() answers the same after the setting changed (Ustawienia → Język).
  i18n: { lang: language.lang, dict: language.dict, load: () => call('i18n:load') },
  app: { info: () => call('app:info'), openExternal: (url) => call('app:open-external', url), openFolder: (id, sub) => call('app:open-folder', id, sub), gpuSettings: () => call('app:gpu-settings') },
  window: { minimize: () => call('window:minimize'), maximize: () => call('window:maximize'), close: () => call('window:close') },
  settings: { get: () => call('settings:get'), set: (patch) => call('settings:set', patch) },
  system: { info: () => call('system:info') },
  news: { feed: () => call('news:feed'), refresh: () => call('news:refresh'), closeAlert: () => call('news:close-alert'), seen: () => call('news:seen') },
  selfUpdate: { status: () => call('selfupdate:status'), check: () => call('selfupdate:check'), download: () => call('selfupdate:download'), install: () => call('selfupdate:install'), update: () => call('selfupdate:update'), whatsNew: () => call('selfupdate:whats-new'), seen: () => call('selfupdate:seen') },
  server: { ping: (address) => call('server:ping', address) },
  // „Test internetu” – event: 'nettest:step' { step, result }
  netTest: { start: (instanceId) => call('nettest:start', instanceId) },
  accounts: { list: () => call('accounts:list'), login: () => call('accounts:login'), remove: (id) => call('accounts:remove', id), select: (id) => call('accounts:select', id) },
  versions: { minecraft: (opts) => call('versions:minecraft', opts), loaders: (loader, mc) => call('versions:loaders', loader, mc) },
  instances: {
    list: () => call('instances:list'),
    ensureDefault: () => call('instances:ensure-default'),
    create: (data) => call('instances:create', data),
    update: (id, patch) => call('instances:update', id, patch),
    remove: (id) => call('instances:remove', id),
    duplicate: (id) => call('instances:duplicate', id),
    repair: (id) => call('instances:repair', id),
    select: (id) => call('instances:select', id),
    newer: (id) => call('instances:newer', id),
    moveToNewest: (id, opts) => call('instances:move-to-newest', id, opts),
    dismissNewer: (id, version) => call('instances:dismiss-newer', id, version),
  },
  game: { launch: (id, opts) => call('game:launch', id, opts), stop: (id) => call('game:stop', id), logs: (id) => call('game:logs', id), running: () => call('game:running') },
  content: {
    list: (id, type) => call('content:list', id, type),
    identify: (id, type) => call('content:identify', id, type),
    toggle: (id, type, file, enabled) => call('content:toggle', id, type, file, enabled),
    remove: (id, type, file) => call('content:remove', id, type, file),
    install: (id, what) => call('content:install', id, what),
    import: (id, type, paths) => call('content:import', id, type, paths),
  },
  // „Skaner modów”: what is known about the jars of an instance; off / allow / replace one of them. Event: 'modscan:found' (a new jar was looked at by itself)
  modScan: Object.fromEntries(['scan', 'last', 'before', 'allow', 'off', 'replace'].map((name) => [name, (id, file) => call(`modscan:${name}`, id, file)])),
  modrinth: { search: (p) => call('modrinth:search', p), project: (id) => call('modrinth:project', id), versions: (id, f) => call('modrinth:versions', id, f), categories: () => call('modrinth:categories') },
  modpacks: { install: (what) => call('modpacks:install', what), import: () => call('modpacks:import') },
  community: { discord: () => call('community:discord'), shop: (o) => call('community:shop', o) },
  gallery: {
    list: (id) => call('gallery:list', id),
    remove: (id, file) => call('gallery:remove', id, file),
    copy: (id, file) => call('gallery:copy', id, file),
    show: (id, file) => call('gallery:show', id, file),
    shareInfo: () => call('gallery:share-info'),
    share: (id, file, opts) => call('gallery:share', id, file, opts),
    // Edytor zrzutów: the screenshot's bytes (Uint8Array) and the edited PNG saved as a new file next to it
    read: (id, file) => call('gallery:read', id, file),
    saveEdit: (id, file, bytes) => call('gallery:save-edit', id, file, bytes),
  },
  // „Klipy z gry”: [{ file, url, size, takenAt }] of Filmy → Hammer Klipy
  clips: { list: () => call('clips:list'), status: () => call('clips:status'), show: (file) => call('clips:show', file), play: (file) => call('clips:play', file), remove: (file) => call('clips:remove', file), folder: () => call('clips:folder'),
    // „Montaż” (views/clipeditor.js): a clip by pieces, the finished film by pieces, what was done to a clip, the music
    montage: { open: (file) => call('clipedit:open', file), read: (file, offset, length) => call('clipedit:read', file, offset, length), save: (file, project) => call('clipedit:save', file, project), pick: () => call('clipedit:pick'), music: (what) => call('clipedit:music', what), start: (file) => call('clipedit:start', file), write: (token, bytes) => call('clipedit:write', token, bytes), done: (token) => call('clipedit:done', token), cancel: (token) => call('clipedit:cancel', token) } },
  benchmark: { info: (id) => call('benchmark:info', id), start: (id, opts) => call('benchmark:start', id, opts), running: () => call('benchmark:running'), undoTuning: (id) => call('benchmark:undo-tuning', id) },
  power: { info: () => call('power:info') },
  play: { summary: () => call('play:summary'), dismiss: () => call('play:dismiss') },
  updates: {
    status: () => call('updates:status'),
    list: (id) => call('updates:list', id),
    check: (id) => call('updates:check', id),
    apply: (id, items) => call('updates:apply', id, items),
    undo: (id) => call('updates:undo', id),
    points: (id) => call('updates:points', id),
  },
  optimizer: { info: (id) => call('optimizer:info', id), plan: (id, o) => call('optimizer:plan', id, o), apply: (id, o) => call('optimizer:apply', id, o), boost: (id, o) => call('optimizer:boost', id, o) },
  shaders: { info: (id) => call('shaders:info', id), apply: (id, o) => call('shaders:apply', id, o), enable: (id, on) => call('shaders:enable', id, on), remove: (id) => call('shaders:remove', id) },
  servers: {
    list: (id) => call('servers:list', id),
    official: () => call('servers:official'),
    importOfficial: (id) => call('servers:importOfficial', id),
    add: (id, data) => call('servers:add', id, data),
    update: (id, index, patch, expected) => call('servers:update', id, index, patch, expected),
    remove: (id, index, expected) => call('servers:remove', id, index, expected),
    move: (id, from, to) => call('servers:move', id, from, to),
  },
  worlds: {
    list: (id) => call('worlds:list', id),
    rename: (id, folder, name) => call('worlds:rename', id, folder, name),
    remove: (id, folder) => call('worlds:remove', id, folder),
    open: (id, folder) => call('worlds:open', id, folder),
    backup: (id, folder) => call('worlds:backup', id, folder),
    backups: (id) => call('worlds:backups', id),
    restore: (id, file) => call('worlds:restore', id, file),
    removeBackup: (id, file) => call('worlds:remove-backup', id, file),
    restoreInPlace: (id, folder, file) => call('worlds:restore-in-place', id, folder, file),
  },
  official: { info: () => call('official:info'), importOptions: (id) => call('official:import-options', id) },
  bring: { list: (id) => call('bring:list', id), pick: (id) => call('bring:pick', id), worlds: (id, token) => call('bring:worlds', id, token), take: (id, token, what) => call('bring:take', id, token, what) },
  share: {
    export: (id, opts) => call('share:export', id, opts),
    save: (id, opts) => call('share:save', id, opts),
    readCode: (code) => call('share:read-code', code),
    readFile: (file) => call('share:read-file', file),
    pick: () => call('share:pick'),
    install: (token) => call('share:install', token),
  },
  invite: { pending: () => call('invite:pending'), read: (input) => call('invite:read', input), accept: (token, choice) => call('invite:accept', token, choice), link: (id, address, opts) => call('invite:link', id, address, opts), friend: (mc, opts) => call('invite:friend', mc, opts), acceptFriend: (token, choice) => call('invite:friend-accept', token, choice) },
  featured: { list: () => call('featured:list') },
  /** „Graj ze znajomymi” (e4mc): the world open to friends right now, and getting an instance ready for it. */
  lan: { current: () => call('lan:current'), status: (id) => call('lan:status', id), prepare: (id) => call('lan:prepare', id) },
  /** „Mój serwer”: a real Minecraft server on this computer (host.js) and its public address (playit.js). Events: 'host:state', 'host:log', 'host:tunnel', 'host:removed', 'host:open'. */
  host: {
    info: () => call('host:info'),
    versions: (kind) => call('host:versions', kind),
    create: (data) => call('host:create', data),
    start: (id, opts) => call('host:start', id, opts),
    stop: (id) => call('host:stop', id),
    kill: (id) => call('host:kill', id),
    restart: (id) => call('host:restart', id),
    remove: (id) => call('host:remove', id),
    command: (id, line) => call('host:command', id, line),
    log: (id) => call('host:log', id),
    people: (id) => call('host:people', id),
    person: (id, action, name) => call('host:person', id, action, name),
    settings: (id) => call('host:settings', id),
    set: (id, patch) => call('host:set', id, patch),
    /** The server's own name (hostdomain.js): { domain, max } | null – and another one typed by the player. */
    site: () => call('host:site'),
    domain: (id, name) => call('host:domain', id, name),
    rules: (id) => call('host:rules', id),
    setRule: (id, key, on) => call('host:rule', id, key, on),
    changeVersion: (id, mc) => call('host:version', id, mc),
    usage: (id) => call('host:usage', id),
    backup: (id) => call('host:backup', id),
    backups: (id) => call('host:backups', id),
    removeBackup: (id, file) => call('host:backup-remove', id, file),
    restoreBackup: (id, file) => call('host:backup-restore', id, file),
    replaceWorld: (id, data) => call('host:world', id, data),
    exportWorld: (id, instanceId) => call('host:world-export', id, instanceId),
    addons: (id) => call('host:addons', id),
    searchAddons: (id, query) => call('host:addon-search', id, query),
    installAddon: (id, what) => call('host:addon-install', id, what),
    toggleAddon: (id, file, on) => call('host:addon-toggle', id, file, on),
    removeAddon: (id, file) => call('host:addon-remove', id, file),
    updateAddons: (id) => call('host:addon-update', id),
    importAddons: (id, paths) => call('host:addon-import', id, paths),
    invite: (id) => call('host:invite', id),
    join: (id) => call('host:join', id),
    folder: (id, what) => call('host:folder', id, what),
    tunnel: (what) => call('host:tunnel', what),
  },
  clipboard: { read: () => call('clipboard:read'), write: (text) => call('clipboard:write', text) },
  cleanup: { usage: () => call('cleanup:usage'), plan: () => call('cleanup:plan'), apply: (keys) => call('cleanup:apply', keys) },
  logs: { share: (id) => call('logs:share', id) },
  bundles: { list: () => call('bundles:list'), plan: (id, bundleId) => call('bundles:plan', id, bundleId), install: (id, bundleId) => call('bundles:install', id, bundleId) },
  skins: {
    get: () => call('skins:get'),
    pick: () => call('skins:pick'),
    upload: (data) => call('skins:upload', data),
    use: (id, variant) => call('skins:use', id, variant),
    reset: () => call('skins:reset'),
    cape: (capeId) => call('skins:cape', capeId),
    forget: (id) => call('skins:forget', id),
    saveOutfit: (data) => call('skins:outfit-save', data),
    applyOutfit: (id) => call('skins:outfit-apply', id),
    removeOutfit: (id) => call('skins:outfit-remove', id),
  },
  social: {
    status: () => call('social:status'),
    friends: () => call('social:friends'),
    enableFriends: () => call('social:enable-friends'),
    invite: (name) => call('social:invite', name),
    answer: (action, mc) => call('social:answer', action, mc),
    privacy: (opts) => call('social:privacy', opts),
    rankingCompare: () => call('social:ranking-compare'),
    rankingSubmit: (id) => call('social:ranking-submit', id),
    rankingRemove: () => call('social:ranking-remove'),
    report: (input) => call('social:report', input),
    galleryMine: () => call('social:gallery-mine'),
    galleryUpload: (id, file, opts) => call('social:gallery-upload', id, file, opts),
    galleryRemove: (id) => call('social:gallery-remove', id),
    linkState: () => call('social:link-state'),
    linkStart: () => call('social:link-start'),
    unlink: () => call('social:unlink'),
    contest: () => call('social:contest'),
  },
  chat: {
    state: () => call('chat:state'),
    room: (id, before) => call('chat:room', id, before),
    send: (input) => call('chat:send', input),
    act: (action, input) => call('chat:act', action, input),
    places: () => call('chat:places'),
    setOn: (on) => call('chat:set-on', on),
    seen: (room) => call('chat:seen', room),
  },
  plus: {
    status: () => call('plus:status'),
    renew: () => call('plus:renew'),
    activate: (code) => call('plus:activate', code),
    remove: () => call('plus:remove'),
    paste: () => call('plus:paste'),
    capes: () => call('plus:capes'),
    setCape: (id) => call('plus:cape', id),
    setCapeOn: (on, lastMojang) => call('plus:cape-on', on, lastMojang),
    pickCape: () => call('plus:cape-pick'),
    removeCape: () => call('plus:cape-remove'),
    saveDesign: (code) => call('plus:cape-design', code),
    cosmetics: () => call('plus:cosmetics'),
    setCosmetic: (slot, value) => call('plus:cosmetic', slot, value),
    wearMany: (looks) => call('plus:wear-many', looks),
  },
  // „Efekty” on the Skórka page: kill and hit effects, the sword trail … – the same options as in the game's panel
  effects: { state: () => call('effects:state'), set: (id, patch) => call('effects:set', id, patch) },
  // „Mam kod” on the Skórka page: items on a code – capes from pictures, skins, cosmetics, emotes
  codes: {
    state: () => call('codes:state'),
    refresh: () => call('codes:refresh'),
    presents: () => call('codes:presents'),
    presentSeen: (id) => call('codes:present-seen', id),
    redeem: (code, opts) => call('codes:redeem', code, opts?.from === 'shop' ? { from: 'shop' } : undefined),
    wear: (id) => call('codes:wear', id),
  },
  // Sklep i młotki 🔨: the wallet, the catalogue, buying, the daily młotki of Hammer+, a pack paid in the browser
  hammers: {
    state: () => call('hammers:state'),
    refresh: (opts) => call('hammers:refresh', opts),
    buy: (key, price) => call('hammers:buy', key, price), // (price: the one the player was looking at)
    // „Prezent dla znajomego”: giftOffer(key) – the price and the friends; gift({ key, to, text, price, requestId })
    giftOffer: (key) => call('hammers:gift-offer', key),
    gift: (body) => call('hammers:gift', body),
    // „Lista życzeń”: wish(key, on) – onto the list or off it; wishesHidden(hidden) – friends do not see it; wishesOf(mc) – a friend's
    wish: (key, on) => call('hammers:wish', key, on),
    wishesHidden: (hidden) => call('hammers:wishes-hidden', hidden),
    wishesOf: (mc) => call('hammers:wishes-of', mc),
    claim: () => call('hammers:claim'),
    promo: (code, all) => call('hammers:promo', code, all === true),
    checkout: (what, code, consent) => call('hammers:checkout', what, code, consent),
    subscription: (id, action) => call('hammers:subscription', id, action),
    code: (code) => call('hammers:code', code),
    // „Wspieraj twórcę”: support(code) – prices stay, the creator gets a part; support({ stop: true }) ends it
    support: (code) => call('hammers:support', code),
  },
  // Sezon: 30 levels a month won by playing; claim({ level, path: 'free' | 'plus' }) or claim({ all: true })
  event: { state: () => call('event:state') }, // „Wydarzenia” – what goes on now; 'event:update' says when it changes
  season: { state: () => call('season:state'), refresh: () => call('season:refresh'), claim: (what) => call('season:claim', what), buyPass: (price) => call('season:pass', price) },
  // Przekuwanie: prices and what is reforged; apply('<kind>/<id>', { style: number | 'new', buy: ['color', …], set: { color, glow, specks, text … } });
  // wear('<kind>/<id>', number | 0) – which style of it is worn (0: the original);
  // share(design) → { code }, find('KU-…') → { code, design } („Kod projektu”)
  reforge: { state: () => call('reforge:state'), refresh: () => call('reforge:refresh'), worn: () => call('reforge:worn'), apply: (key, what) => call('reforge:apply', key, what), wear: (key, id) => call('reforge:wear', key, id), share: (design) => call('reforge:share', design), find: (code) => call('reforge:find', code) },
  theme: {
    background: () => call('theme:background'),
    pickBackground: () => call('theme:pick-background'),
    clearBackground: () => call('theme:clear-background'),
    menuBackground: () => call('theme:menu-background'),
    pickMenuBackground: () => call('theme:pick-menu-background'),
    clearMenuBackground: () => call('theme:clear-menu-background'),
  },
  cloud: { status: () => call('cloud:status'), push: (opts) => call('cloud:push', opts), pull: () => call('cloud:pull'), startup: () => call('cloud:startup') },
  /** Import z innych launcherów: CurseForge / Prism found by themselves, a folder picked by hand, the import itself. */
  importer: { scan: () => call('importer:scan'), pick: () => call('importer:pick'), parts: (token) => call('importer:parts', token), install: (token, opts) => call('importer:install', token, opts) },
  /** „Skrót na pulpicie” (Windows), and what waits for the window when it starts (a shortcut's game, Znajomi). */
  shortcuts: { desktop: (id) => call('shortcuts:desktop', id), pending: () => call('launch:pending') },
  /** „Szybkie ustawienia gry”: options.txt of an instance without starting the game. */
  gameOptions: { read: (id) => call('gameoptions:read', id), write: (id, input) => call('gameoptions:write', id, input) },
};

contextBridge.exposeInMainWorld('hs', api);
