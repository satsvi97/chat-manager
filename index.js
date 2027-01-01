/**
 * Chat Manager 0.1.0 — выезжающая панель чатов для SillyTavern.
 *
 * - Панель открывается при наведении на левый край экрана и закрепляется кнопкой-булавкой.
 * - Два вида: «Папки» (ручные папки + папки, привязанные к персонажам) и «Персонажи» (авто-группировка).
 * - Папка, привязанная к персонажу, сама собирает все его чаты: новый чат попадает в неё автоматически.
 * - Данные хранятся в extension_settings.chat_manager; физически файлы чатов не перемещаются.
 */
import { getContext } from '../../../st-context.js';
import { openGroupById } from '../../../group-chats.js';
import { extension_settings } from '../../../extensions.js';
import { doNewChat } from '../../../../script.js';

const MODULE = 'chat_manager';
const ROOT_ID = 'cm-root';

const ICON = {
    pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    folderPlus: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/><path d="M12 10v6"/><path d="M9 13h6"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    dots: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    star: '<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.5 1.3 6.5L12 17.2 6.1 20.4l1.3-6.5L2.5 9.4l6.6-.8z"/>',
    open: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    pinOn: '<path fill="currentColor" fill-opacity="0.32" d="M12 17v5"/><path fill="currentColor" fill-opacity="0.32" d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
};

let openTimer = null;
let closeTimer = null;
let popEl = null;
let popAnchor = null;

const state = {
    settings: null,
    chats: [],
    loadedOnce: false,
    loading: false,
    fetching: null,
    error: null,
    search: '',
    searchOpen: false,
    open: false,
    dirty: true,
    lastFetch: 0,
    refreshTimer: null,
    refreshFlashTimer: null,
    activeKey: null,
    draggingKey: null,
};

let root = null;
let drawer = null;
let listEl = null;
let searchInput = null;
let searchCountEl = null;

/* ------------------------------------------------------------------ */
/* Утилиты                                                             */
/* ------------------------------------------------------------------ */

function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function icon(name) {
    return `<svg class="cm-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ''}</svg>`;
}

function reducedMotion() {
    try { return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/** Морфинг текста: старый слой уходит в blur/вверх, новый приходит снизу. Без reduced-motion — мгновенно. */
function morphText(el, next) {
    if (!el) return;
    next = String(next ?? '');
    if (el._cmText === next) return;
    const prev = el._cmText ?? '';
    el._cmText = next;
    const token = (el._cmToken = (el._cmToken || 0) + 1);
    if (reducedMotion() || !prev || !next) {
        el.textContent = next;
        return;
    }
    const wrap = document.createElement('span');
    wrap.className = 'cm-morph';
    const oldSpan = document.createElement('span');
    oldSpan.className = 'cm-morph-old';
    oldSpan.setAttribute('aria-hidden', 'true');
    oldSpan.textContent = prev;
    const newSpan = document.createElement('span');
    newSpan.className = 'cm-morph-new';
    newSpan.textContent = next;
    wrap.append(oldSpan, newSpan);
    el.replaceChildren(wrap);
    setTimeout(() => {
        if (el._cmToken === token) el.textContent = next;
    }, 240);
}

function stripExt(name) {
    return String(name ?? '').replace(/\.jsonl$/i, '');
}

function chatKey(chat) {
    return chat.group
        ? `g:${chat.group}:${stripExt(chat.file_name)}`
        : `c:${chat.avatar}:${stripExt(chat.file_name)}`;
}

function timeOf(chat) {
    if (typeof chat._time === 'number') return chat._time;
    if (typeof chat.last_mes === 'number') return chat.last_mes;
    const t = Date.parse(chat.last_mes);
    return Number.isFinite(t) ? t : 0;
}

function formatTime(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    if (sameDay) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'вчера';
    if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function previewText(chat) {
    if (!chat) return '';
    const raw = String(chat.mes ?? '');
    const cleaned = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned || chat.is_empty || /^\[The chat is empty\]$/i.test(cleaned)) return 'пустой чат';
    return cleaned.replace(/^\.{3}\s*/, '');
}

function toast(message, type = 'info') {
    try {
        const t = window.toastr;
        if (t && typeof t[type] === 'function') {
            t[type](message, 'Chat Manager');
            return;
        }
    } catch { /* noop */ }
    console.log(`[chat-manager] ${type}: ${message}`);
}

/* ------------------------------------------------------------------ */
/* Настройки                                                           */
/* ------------------------------------------------------------------ */

const FOLDER_COLORS = [
    { value: '#ff8fb3', name: 'Роза' },
    { value: '#ffd98a', name: 'Золото' },
    { value: '#8ee8c2', name: 'Мята' },
    { value: '#8fc7ff', name: 'Небо' },
    { value: '#ffab85', name: 'Персик' },
    { value: '#c9a7ff', name: 'Сирень' },
    { value: '#72d8d2', name: 'Бирюза' },
    { value: '#ff7f7f', name: 'Коралл' },
];

function normalizeColor(value) {
    if (typeof value !== 'string') return null;
    const v = value.trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(v) ? v : null;
}

function folderColor(folder) {
    return normalizeColor(folder?.color);
}

function folderStyleAttr(folder) {
    const color = folderColor(folder);
    return color ? ` style="--cm-folder-color:${color}"` : '';
}

function defaultSettings() {
    return {
        pinned: false,
        view: 'folders',
        folders: [],
        assignments: {},
        favourites: {},
        collapsedFolders: {},
        collapsedCharacters: {},
    };
}

function loadSettings() {
    const ctx = getContext();
    const stored = extension_settings?.[MODULE];
    const s = { ...defaultSettings(), ...(stored && typeof stored === 'object' ? stored : {}) };
    if (!Array.isArray(s.folders)) s.folders = [];
    s.folders = s.folders
        .filter(f => f && f.id && f.name)
        .map(f => ({ id: String(f.id), name: String(f.name), character: f.character ? String(f.character) : null, color: normalizeColor(f.color) }));
    const asObject = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    s.assignments = asObject(s.assignments);
    s.favourites = asObject(s.favourites);
    s.collapsedFolders = asObject(s.collapsedFolders);
    s.collapsedCharacters = asObject(s.collapsedCharacters);
    if (s.view !== 'characters') s.view = 'folders';
    s.pinned = !!s.pinned;
    state.settings = s;
    extension_settings[MODULE] = s;
}

function saveSettings() {
    const ctx = getContext();
    extension_settings[MODULE] = state.settings;
    try { ctx.saveSettingsDebounced?.(); } catch (e) { console.warn('[chat-manager] save settings failed', e); }
}

/* ------------------------------------------------------------------ */
/* Модель: чаты, владельцы, папки                                      */
/* ------------------------------------------------------------------ */

function getActiveKey() {
    const ctx = getContext();
    try {
        const chatId = typeof ctx.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx.chatId;
        if (!chatId) return null;
        if (ctx.groupId) return `g:${ctx.groupId}:${stripExt(chatId)}`;
        const ch = ctx.characters?.[ctx.characterId];
        if (ch?.avatar) return `c:${ch.avatar}:${stripExt(chatId)}`;
    } catch { /* noop */ }
    return null;
}

function ownerForAvatar(avatar) {
    const ctx = getContext();
    const c = (ctx.characters || []).find(x => x.avatar === avatar);
    return c ? { name: c.name || avatar, avatarUrl: ctx.getThumbnailUrl('avatar', c.avatar), isGroup: false } : { name: avatar || 'Персонаж', avatarUrl: '', isGroup: false };
}

function chatOwnerInfo(chat) {
    const ctx = getContext();
    if (chat.group) {
        const g = (ctx.groups || []).find(x => x.id === chat.group);
        const url = g?.avatar_url && (g.avatar_url.startsWith('data:') || g.avatar_url.startsWith('user') || g.avatar_url.startsWith('/user')) ? g.avatar_url : '';
        return { name: g?.name || 'Группа', avatarUrl: url, isGroup: true };
    }
    const c = (ctx.characters || []).find(x => x.avatar === chat.avatar);
    return {
        name: c?.name || stripExt(chat.avatar) || 'Персонаж',
        avatarUrl: c?.avatar ? ctx.getThumbnailUrl('avatar', c.avatar) : '',
        isGroup: false,
    };
}

function ownerKeyOf(chat) {
    return chat.group ? `g:${chat.group}` : `c:${chat.avatar}`;
}

function boundFolderForAvatar(avatar) {
    if (!avatar) return null;
    return state.settings.folders.find(f => f.character === avatar) || null;
}

function folderById(id) {
    return state.settings.folders.find(f => f.id === id) || null;
}

/** Итоговая папка чата: явное назначение важнее привязки персонажа. */
function folderIdForChat(chat) {
    const s = state.settings;
    const assigned = s.assignments[chatKey(chat)];
    if (assigned && s.folders.some(f => f.id === assigned)) return assigned;
    if (!chat.group && chat.avatar) {
        const bf = boundFolderForAvatar(chat.avatar);
        if (bf) return bf.id;
    }
    return null;
}

function findChat(key) {
    return state.chats.find(c => chatKey(c) === key) || null;
}

function migrateChatKey(oldKey, newKey) {
    if (!oldKey || !newKey || oldKey === newKey) return;
    const s = state.settings;
    if (s.assignments[oldKey]) {
        s.assignments[newKey] = s.assignments[oldKey];
        delete s.assignments[oldKey];
    }
    if (s.favourites[oldKey]) {
        s.favourites[newKey] = true;
        delete s.favourites[oldKey];
    }
    if (state.activeKey === oldKey) state.activeKey = newKey;
    saveSettings();
}

/* ------------------------------------------------------------------ */
/* Загрузка чатов                                                      */
/* ------------------------------------------------------------------ */

function setRefreshState(kind) {
    const btn = root?.querySelector('.cm-refresh');
    if (!btn) return;
    if (kind === 'busy') {
        clearTimeout(state.refreshFlashTimer);
        state.refreshFlashTimer = null;
    }
    btn.classList.toggle('is-busy', kind === 'busy');
    btn.classList.toggle('is-done', kind === 'done');
    btn.classList.toggle('is-error', kind === 'error');
    btn.setAttribute('aria-busy', kind === 'busy' ? 'true' : 'false');
}

function flashRefresh(kind) {
    setRefreshState(kind);
    clearTimeout(state.refreshFlashTimer);
    state.refreshFlashTimer = setTimeout(() => setRefreshState('idle'), kind === 'error' ? 1100 : 850);
}

async function fetchChats() {
    if (state.fetching) {
        state.dirty = true;
        return state.fetching;
    }
    const ctx = getContext();
    state.loading = true;
    setRefreshState('busy');
    if (!state.loadedOnce) renderList();
    state.fetching = (async () => {
        let ok = false;
        try {
            const res = await fetch('/api/chats/recent', {
                method: 'POST',
                headers: ctx.getRequestHeaders(),
                body: JSON.stringify({ max: 3000, pinned: [] }),
                cache: 'no-cache',
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (!Array.isArray(data)) throw new Error('Unexpected response');
            state.chats = data
                .filter(c => c && c.file_name)
                .map(c => ({ ...c, _time: timeOf({ last_mes: c.last_mes }) }));
            state.loadedOnce = true;
            state.error = null;
            state.lastFetch = Date.now();
            state.dirty = false;
            state.activeKey = getActiveKey();
            ok = true;
        } catch (e) {
            console.warn('[chat-manager] failed to load chats', e);
            state.error = 'Не удалось загрузить список чатов';
        } finally {
            state.loading = false;
            state.fetching = null;
            renderList();
            flashRefresh(ok ? 'done' : 'error');
        }
    })();
    return state.fetching;
}

function refreshIfStale(force = false) {
    if (state.fetching) {
        if (force) state.dirty = true;
        return;
    }
    if (force || state.dirty || !state.loadedOnce || Date.now() - state.lastFetch > 5000) {
        fetchChats();
    } else {
        renderList();
    }
}

function scheduleRefresh(ms = 400) {
    clearTimeout(state.refreshTimer);
    state.refreshTimer = setTimeout(() => {
        if (state.settings?.pinned || state.open) fetchChats();
    }, ms);
}

/* ------------------------------------------------------------------ */
/* UI: разметка                                                        */
/* ------------------------------------------------------------------ */

function buildUi() {
    root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML = `
        <div class="cm-zone" aria-hidden="true"></div>
        <div class="cm-scrim"></div>
        <aside class="cm-drawer" aria-label="Менеджер чатов">
            <header class="cm-head">
                <span class="cm-brand"><span class="cm-brand-star">✦</span> Чаты</span>
                <div class="cm-head-actions">
                    <button type="button" class="cm-iconbtn cm-ico-stack cm-search-btn" data-action="search-toggle" title="Поиск" aria-label="Поиск" aria-expanded="false">
                        <span class="cm-ico-layer cm-ico-a">${icon('search')}</span>
                        <span class="cm-ico-layer cm-ico-b">${icon('x')}</span>
                    </button>
                    <button type="button" class="cm-iconbtn cm-refresh" data-action="refresh" title="Обновить список" aria-label="Обновить список" aria-busy="false">
                        <span class="cm-refresh-ring">${icon('refresh')}</span>
                        <span class="cm-refresh-check">${icon('check')}</span>
                    </button>
                    <button type="button" class="cm-iconbtn cm-ico-stack cm-pin-btn" data-action="pin" title="Закрепить панель" aria-label="Закрепить панель" aria-pressed="false">
                        <span class="cm-ico-layer cm-ico-a">${icon('pin')}</span>
                        <span class="cm-ico-layer cm-ico-b">${icon('pinOn')}</span>
                    </button>
                    <button type="button" class="cm-iconbtn" data-action="close" title="Скрыть" aria-label="Скрыть">${icon('x')}</button>
                </div>
            </header>
            <div class="cm-toolbar">
                <button type="button" class="cm-new" data-action="new-chat">${icon('plus')}<span>Новый чат</span></button>
                <button type="button" class="cm-iconbtn cm-add-folder" data-action="new-folder" title="Новая папка" aria-label="Новая папка">${icon('folderPlus')}</button>
            </div>
            <div class="cm-search" role="search">
                ${icon('search')}
                <input type="search" class="cm-search-input" placeholder="Поиск по чатам…" autocomplete="off" spellcheck="false" aria-label="Поиск по чатам" tabindex="-1">
                <span class="cm-search-count" aria-live="polite"></span>
            </div>
            <div class="cm-tabs" role="tablist">
                <button type="button" class="cm-tab" data-action="view" data-view="folders" role="tab">Папки</button>
                <button type="button" class="cm-tab" data-action="view" data-view="characters" role="tab">Персонажи</button>
            </div>
            <div class="cm-list" role="list"></div>
        </aside>
        <button type="button" class="cm-mobiletab" data-action="mobile-open" aria-label="Открыть чаты">${icon('folder')}<span>Чаты</span></button>
    `;
    document.body.appendChild(root);
    drawer = root.querySelector('.cm-drawer');
    listEl = root.querySelector('.cm-list');
    searchInput = root.querySelector('.cm-search-input');
    searchCountEl = root.querySelector('.cm-search-count');
}

function applyChrome() {
    if (!root) return;
    const s = state.settings;
    const pinned = !!s.pinned;
    root.classList.toggle('cm-pinned', pinned);
    root.classList.toggle('cm-open', pinned || state.open);
    const pinBtn = root.querySelector('[data-action="pin"]');
    if (pinBtn) {
        pinBtn.classList.toggle('is-active', pinned);
        pinBtn.title = pinned ? 'Открепить панель' : 'Закрепить панель';
        pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    }
    const closeBtn = root.querySelector('[data-action="close"]');
    if (closeBtn) closeBtn.title = pinned ? 'Открепить и скрыть' : 'Скрыть';
    const searchBtn = root.querySelector('[data-action="search-toggle"]');
    if (searchBtn) {
        searchBtn.setAttribute('aria-expanded', state.searchOpen ? 'true' : 'false');
        searchBtn.title = state.searchOpen ? 'Закрыть поиск' : 'Поиск';
    }
    if (searchInput) searchInput.tabIndex = state.searchOpen ? 0 : -1;
    root.classList.toggle('cm-search-open', !!state.searchOpen);
    root.querySelectorAll('.cm-tab').forEach(b => {
        const on = b.dataset.view === s.view;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
}

/* ------------------------------------------------------------------ */
/* UI: рендер списка                                                   */
/* ------------------------------------------------------------------ */

function avatarHtml(info, opts = {}) {
    const initial = esc((info?.name || '?').trim().charAt(0).toUpperCase() || '?');
    const cls = `cm-avatar-wrap${opts.cover ? ' cm-avatar-cover' : ''}`;
    if (info?.avatarUrl) {
        return `<span class="${cls}"><img class="cm-avatar" src="${esc(info.avatarUrl)}" alt="" loading="lazy"><span class="cm-avatar-fallback" style="display:none">${initial}</span></span>`;
    }
    return `<span class="${cls}"><span class="cm-avatar-fallback">${initial}</span></span>`;
}

function chatMatches(chat, q, owner) {
    if (!q) return true;
    const hay = [stripExt(chat.file_name), owner?.name || '', chat.mes || ''].join(' ').toLowerCase();
    return q.split(/\s+/).filter(Boolean).every(part => hay.includes(part));
}

function sortByRecent(a, b) {
    return timeOf(b) - timeOf(a);
}

function renderChatRow(chat, info, opts = {}) {
    const key = chatKey(chat);
    const title = stripExt(chat.file_name);
    const active = state.activeKey && state.activeKey === key;
    const fav = !!state.settings.favourites[key];
    const folderId = folderIdForChat(chat);
    const folder = folderId ? folderById(folderId) : null;
    const preview = previewText(chat);
    const time = formatTime(timeOf(chat));
    const chips = [];
    if (opts.showOwner && info?.name) chips.push(`<span class="cm-chat-owner">${esc(info.name)}</span>`);
    if (opts.showFolder && folder) chips.push(`<span class="cm-chip cm-chip-folder" title="Папка"${folderStyleAttr(folder)}>${esc(folder.name)}</span>`);
    return `<div class="cm-chat${active ? ' is-active' : ''}" role="listitem" tabindex="0" draggable="true" data-action="open-chat" data-key="${esc(key)}" title="${esc(title)}">
        ${avatarHtml(info, { cover: true })}
        <div class="cm-chat-main">
            <div class="cm-chat-top">
                <span class="cm-chat-title">${fav ? '<span class="cm-fav-star" title="Закреплён">★</span>' : ''}${esc(title)}</span>
                <span class="cm-chat-time">${esc(time)}</span>
            </div>
            <div class="cm-chat-sub">
                ${chips.join('')}
                <span class="cm-chat-preview">${esc(preview)}</span>
            </div>
        </div>
        <button type="button" class="cm-iconbtn cm-more" data-action="chat-menu" data-key="${esc(key)}" title="Действия с чатом" aria-label="Действия с чатом">${icon('dots')}</button>
    </div>`;
}

function renderFoldersView() {
    const s = state.settings;
    const q = state.search.trim().toLowerCase();
    const owners = new Map();
    for (const chat of state.chats) owners.set(chatKey(chat), chatOwnerInfo(chat));

    const visible = state.chats.filter(c => chatMatches(c, q, owners.get(chatKey(c))));
    let html = '';

    const favs = visible.filter(c => s.favourites[chatKey(c)]).sort(sortByRecent);
    if (favs.length) {
        html += `<section class="cm-section cm-fav-section">
            <div class="cm-sechead"><span class="cm-fav-mark">${icon('star')}</span><span class="cm-sechead-name">Закреплённые</span><span class="cm-count">${favs.length}</span></div>
            <div class="cm-rows">${favs.map(c => renderChatRow(c, owners.get(chatKey(c)), { showOwner: true })).join('')}</div>
        </section>`;
    }

    for (const folder of s.folders) {
        const chats = visible.filter(c => folderIdForChat(c) === folder.id).sort(sortByRecent);
        if (q && !chats.length) continue;
        const collapsed = !!s.collapsedFolders[folder.id] && !q;
        const bound = folder.character ? ownerForAvatar(folder.character) : null;
        const headTitle = bound ? `Привязана к персонажу: ${bound.name}` : folder.name;
        html += `<section class="cm-folder${collapsed ? ' is-collapsed' : ''}${folderColor(folder) ? ' has-color' : ''}" data-drop="${esc(folder.id)}"${folderStyleAttr(folder)}>
            <div class="cm-folder-head" data-action="toggle-folder" data-folder-id="${esc(folder.id)}" title="${esc(headTitle)}">
                <span class="cm-chev">${icon('chevron')}</span>
                <span class="cm-folder-ico">${bound ? avatarHtml(bound) : icon('folder')}</span>
                <span class="cm-folder-name">${esc(folder.name)}</span>
                ${bound ? `<span class="cm-link" title="Привязана к персонажу">${icon('link')}</span>` : ''}
                <span class="cm-count">${chats.length}</span>
                <button type="button" class="cm-iconbtn cm-folder-edit" data-action="edit-folder" data-folder-id="${esc(folder.id)}" title="Изменить папку" aria-label="Изменить папку">${icon('pencil')}</button>
            </div>
            ${collapsed ? '' : `<div class="cm-rows">${chats.length ? chats.map(c => renderChatRow(c, owners.get(chatKey(c)), { showOwner: true })).join('') : '<div class="cm-folder-empty">Пусто — перетащи чат сюда</div>'}</div>`}
        </section>`;
    }

    const unfiled = visible.filter(c => !folderIdForChat(c)).sort(sortByRecent);
    if (unfiled.length) {
        html += `<section class="cm-section cm-unfiled" data-drop="">
            <div class="cm-sechead"><span class="cm-sechead-ico">${icon('inbox')}</span><span class="cm-sechead-name">Без папки</span><span class="cm-count">${unfiled.length}</span></div>
            <div class="cm-rows">${unfiled.map(c => renderChatRow(c, owners.get(chatKey(c)), { showOwner: true })).join('')}</div>
        </section>`;
    }

    if (q && !html) return '<div class="cm-empty">Ничего не нашлось</div>';
    if (!html && !s.folders.length) {
        return '<div class="cm-empty">Чатов пока нет.<br>Начни новый — он появится здесь,<br>а папки можно создать кнопкой сверху.</div>';
    }
    return html;
}

function renderCharactersView() {
    const q = state.search.trim().toLowerCase();
    const groups = new Map();
    for (const chat of state.chats) {
        const info = chatOwnerInfo(chat);
        if (!chatMatches(chat, q, info)) continue;
        const id = ownerKeyOf(chat);
        if (!groups.has(id)) groups.set(id, { id, info, chats: [] });
        groups.get(id).chats.push(chat);
    }
    const list = [...groups.values()].map(g => ({ ...g, chats: g.chats.sort(sortByRecent) }));
    list.sort((a, b) => timeOf(b.chats[0]) - timeOf(a.chats[0]));
    if (!list.length) return q ? '<div class="cm-empty">Ничего не нашлось</div>' : '<div class="cm-empty">Чатов пока нет</div>';

    let html = '';
    for (const g of list) {
        const collapsed = !!state.settings.collapsedCharacters[g.id] && !q;
        html += `<section class="cm-owner${collapsed ? ' is-collapsed' : ''}" data-owner="${esc(g.id)}">
            <div class="cm-owner-head" data-action="toggle-owner" data-owner="${esc(g.id)}">
                <span class="cm-chev">${icon('chevron')}</span>
                ${avatarHtml(g.info)}
                <span class="cm-owner-name">${esc(g.info.name)}</span>
                <span class="cm-count">${g.chats.length}</span>
            </div>
            ${collapsed ? '' : `<div class="cm-rows">${g.chats.map(c => renderChatRow(c, g.info, { showOwner: false, showFolder: true })).join('')}</div>`}
        </section>`;
    }
    return html;
}

function updateSearchCount() {
    if (!searchCountEl) return;
    const q = state.search.trim().toLowerCase();
    if (!q) {
        morphText(searchCountEl, '');
        return;
    }
    let n = 0;
    for (const chat of state.chats) {
        const info = chatOwnerInfo(chat);
        if (chatMatches(chat, q, info)) n += 1;
    }
    morphText(searchCountEl, String(n));
}

function renderList() {
    if (!listEl || !state.settings) return;
    if (!state.loadedOnce && (state.loading || !state.error)) {
        listEl.innerHTML = '<div class="cm-empty">Загружаю чаты…</div>';
        updateSearchCount();
        return;
    }
    if (state.error && !state.chats.length) {
        listEl.innerHTML = `<div class="cm-empty">${esc(state.error)}<br><button type="button" class="cm-linkbtn" data-action="refresh">Повторить</button></div>`;
        updateSearchCount();
        return;
    }
    if (state.loadedOnce && !state.chats.length) {
        listEl.innerHTML = '<div class="cm-empty">Чатов пока нет.<br>Начни новый — он появится здесь.</div>';
        updateSearchCount();
        return;
    }
    const view = state.settings.view === 'characters' ? 'characters' : 'folders';
    listEl.innerHTML = view === 'characters' ? renderCharactersView() : renderFoldersView();
    updateSearchCount();
}

/* ------------------------------------------------------------------ */
/* Панель: открытие / закрытие / закрепление                           */
/* ------------------------------------------------------------------ */

function setSearchOpen(open, opts = {}) {
    if (!root) return;
    state.searchOpen = !!open;
    root.classList.toggle('cm-search-open', state.searchOpen);
    const btn = root.querySelector('[data-action="search-toggle"]');
    if (btn) {
        btn.setAttribute('aria-expanded', state.searchOpen ? 'true' : 'false');
        btn.title = state.searchOpen ? 'Закрыть поиск' : 'Поиск';
    }
    if (searchInput) searchInput.tabIndex = state.searchOpen ? 0 : -1;
    if (state.searchOpen) {
        if (opts.focus !== false) setTimeout(() => { try { searchInput?.focus(); searchInput?.select(); } catch { /* noop */ } }, 90);
    } else {
        try { searchInput?.blur(); } catch { /* noop */ }
    }
    if (!state.searchOpen && opts.clear !== false && state.search) {
        state.search = '';
        if (searchInput) searchInput.value = '';
        renderList();
    }
}

function clearHoverTimers() {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    openTimer = null;
    closeTimer = null;
}

function scheduleOpen() {
    if (!state.settings || state.settings.pinned || state.open) return;
    clearTimeout(closeTimer);
    clearTimeout(openTimer);
    openTimer = setTimeout(openPanel, 140);
}

function scheduleClose() {
    if (!state.settings || state.settings.pinned) return;
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
        if (!state.open || state.settings.pinned) return;
        if (popEl || state.draggingKey) return;
        if (root?.querySelector('dialog[open]')) return;
        closePanel();
    }, 320);
}

function openPanel() {
    if (!root || !state.settings || state.settings.pinned) return;
    clearHoverTimers();
    state.open = true;
    applyChrome();
    state.activeKey = getActiveKey();
    renderList();
    refreshIfStale();
}

function closePanel() {
    if (!root) return;
    if (state.settings?.pinned) return;
    closePop();
    if (state.searchOpen) setSearchOpen(false);
    state.open = false;
    applyChrome();
}

function togglePin() {
    const s = state.settings;
    s.pinned = !s.pinned;
    if (s.pinned) {
        state.open = true;
        refreshIfStale();
    }
    saveSettings();
    applyChrome();
    renderList();
}

function closeOrUnpin() {
    if (state.settings.pinned) {
        state.settings.pinned = false;
        state.open = false;
        if (state.searchOpen) setSearchOpen(false);
        saveSettings();
        applyChrome();
        return;
    }
    closePanel();
}

/* ------------------------------------------------------------------ */
/* Действия с папками                                                  */
/* ------------------------------------------------------------------ */

function createFolder(name, character, color = null) {
    const s = state.settings;
    const id = `f_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    if (character) {
        for (const f of s.folders) if (f.character === character) f.character = null;
    }
    const folder = { id, name, character: character || null, color: normalizeColor(color) };
    s.folders.push(folder);
    saveSettings();
    return folder;
}

function assignChatToFolder(chat, folderId) {
    const s = state.settings;
    const key = chatKey(chat);
    const bound = !chat.group && chat.avatar ? boundFolderForAvatar(chat.avatar) : null;
    if (!folderId || folderId === bound?.id) {
        if (!s.assignments[key]) return;
        delete s.assignments[key];
    } else {
        if (!folderById(folderId)) return;
        if (s.assignments[key] === folderId) return;
        s.assignments[key] = folderId;
    }
    saveSettings();
    renderList();
}

async function handleFolderDialog(folder = null) {
    const res = await askFolderDialog(folder);
    if (!res) return;
    const s = state.settings;
    if (res.action === 'delete' && folder) {
        const ok = await askConfirmDialog({
            title: 'Удалить папку?',
            text: `Папка «${folder.name}» будет удалена. Чаты останутся — они просто выйдут из папки.`,
            okLabel: 'Удалить',
            danger: true,
        });
        if (!ok) return;
        s.folders = s.folders.filter(f => f.id !== folder.id);
        for (const [key, value] of Object.entries(s.assignments)) {
            if (value === folder.id) delete s.assignments[key];
        }
        delete s.collapsedFolders[folder.id];
        saveSettings();
        renderList();
        return;
    }
    if (res.action !== 'save') return;
    if (folder) {
        folder.name = res.name;
        folder.character = res.character;
        folder.color = normalizeColor(res.color);
        if (res.character) {
            for (const f of s.folders) {
                if (f.id !== folder.id && f.character === res.character) f.character = null;
            }
        }
        saveSettings();
        renderList();
    } else {
        createFolder(res.name, res.character, res.color);
        renderList();
    }
}

async function handleMove(chat) {
    const res = await askMoveDialog(chat);
    if (!res) return;
    if (res.pick === '__new__') {
        const fr = await askFolderDialog(null);
        if (fr?.action !== 'save') return;
        const folder = createFolder(fr.name, fr.character, fr.color);
        assignChatToFolder(chat, folder.id);
        renderList();
        return;
    }
    assignChatToFolder(chat, res.pick || null);
}

function toggleFavourite(chat) {
    const s = state.settings;
    const key = chatKey(chat);
    if (s.favourites[key]) delete s.favourites[key];
    else s.favourites[key] = true;
    saveSettings();
    renderList();
}

/* ------------------------------------------------------------------ */
/* Действия с чатами                                                   */
/* ------------------------------------------------------------------ */

async function openChat(chat) {
    const ctx = getContext();
    try {
        if (chat.group) {
            const g = (ctx.groups || []).find(x => x.id === chat.group);
            if (!g) throw new Error('Group not found');
            await openGroupById(chat.group);
            const current = stripExt(typeof ctx.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx.chatId);
            if (current !== stripExt(chat.file_name)) {
                await ctx.openGroupChat(chat.group, stripExt(chat.file_name));
            }
        } else {
            const idx = (ctx.characters || []).findIndex(c => c.avatar === chat.avatar);
            if (idx === -1) throw new Error('Character not found');
            await ctx.selectCharacterById(idx);
            const current = stripExt(typeof ctx.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx.chatId);
            if (current !== stripExt(chat.file_name)) {
                await ctx.openCharacterChat(stripExt(chat.file_name));
            }
        }
        state.activeKey = chatKey(chat);
        renderList();
        if (!state.settings.pinned) closePanel();
        state.dirty = true;
        scheduleRefresh(500);
    } catch (e) {
        console.error('[chat-manager] open chat failed', e);
        toast('Не удалось открыть чат — подробности в консоли', 'error');
    }
}

async function handleNewChat() {
    const ctx = getContext();
    const hasTarget = !!ctx.groupId || (ctx.characterId !== undefined && ctx.characterId !== null);
    if (!hasTarget) {
        toast('Сначала открой персонажа или группу — тогда создадим новый чат', 'info');
        return;
    }
    try {
        await doNewChat();
        state.activeKey = getActiveKey();
        state.dirty = true;
        renderList();
        scheduleRefresh(400);
        if (!state.settings.pinned) setTimeout(closePanel, 220);
    } catch (e) {
        console.error('[chat-manager] new chat failed', e);
        toast('Не удалось создать чат — подробности в консоли', 'error');
    }
}

async function handleRename(chat) {
    const ctx = getContext();
    const currentTitle = stripExt(chat.file_name);
    const newTitle = await askTextDialog({
        title: 'Переименовать чат',
        label: 'Название',
        value: currentTitle,
        okLabel: 'Сохранить',
    });
    if (newTitle === null) return;
    if (newTitle === currentTitle) return;
    const oldKey = chatKey(chat);
    const isCurrent = oldKey === state.activeKey;
    try {
        let finalTitle = null;
        if (isCurrent && typeof ctx.renameChat === 'function') {
            await ctx.renameChat(currentTitle, newTitle);
            finalTitle = newTitle;
        } else {
            const res = await fetch('/api/chats/rename', {
                method: 'POST',
                headers: ctx.getRequestHeaders(),
                body: JSON.stringify({
                    is_group: !!chat.group,
                    avatar_url: chat.avatar,
                    original_file: chat.file_name,
                    renamed_file: `${newTitle}.jsonl`,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.error) throw new Error('Rename failed');
            finalTitle = data.sanitizedFileName || newTitle;
        }
        if (finalTitle) {
            const newKey = chat.group
                ? `g:${chat.group}:${stripExt(finalTitle)}`
                : `c:${chat.avatar}:${stripExt(finalTitle)}`;
            migrateChatKey(oldKey, newKey);
        }
        state.dirty = true;
        await fetchChats();
        // После переименования текущего чата ST мог изменить имя файла — находим его и переносим привязки.
        if (isCurrent) {
            const fresh = state.chats.find(c => ownerKeyOf(c) === ownerKeyOf(chat) && stripExt(c.file_name).toLowerCase() === newTitle.toLowerCase());
            if (fresh) {
                const actualKey = chatKey(fresh);
                migrateChatKey(`c:${chat.avatar}:${stripExt(newTitle)}`, actualKey);
                migrateChatKey(oldKey, actualKey);
            }
        }
    } catch (e) {
        console.error('[chat-manager] rename failed', e);
        toast('Не удалось переименовать чат', 'error');
    }
}

/* ------------------------------------------------------------------ */
/* Всплывающее меню чата                                               */
/* ------------------------------------------------------------------ */

function closePop() {
    if (popEl) {
        popEl.remove();
        popEl = null;
        popAnchor = null;
    }
}

function openChatMenu(anchor, chat) {
    if (popEl && popAnchor === anchor) {
        closePop();
        return;
    }
    closePop();
    const fav = !!state.settings.favourites[chatKey(chat)];
    popEl = document.createElement('div');
    popEl.className = 'cm-pop';
    popEl.setAttribute('role', 'menu');
    popEl.innerHTML = `
        <button type="button" class="cm-pop-item" data-pop="open" style="--cm-i:0">${icon('open')}Открыть</button>
        <button type="button" class="cm-pop-item" data-pop="move" style="--cm-i:1">${icon('folder')}Переместить в папку…</button>
        <button type="button" class="cm-pop-item" data-pop="fav" style="--cm-i:2">${icon('star')}${fav ? 'Убрать из закреплённых' : 'Закрепить чат'}</button>
        <button type="button" class="cm-pop-item" data-pop="rename" style="--cm-i:3">${icon('pencil')}Переименовать…</button>
    `;
    root.appendChild(popEl);
    popAnchor = anchor;
    const rect = anchor.getBoundingClientRect();
    const pw = popEl.offsetWidth || 208;
    const ph = popEl.offsetHeight || 150;
    let left = Math.min(rect.right - pw + 8, window.innerWidth - pw - 8);
    left = Math.max(8, left);
    let top = rect.bottom + 6;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, rect.top - ph - 6);
    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.top = `${Math.round(top)}px`;
    const originX = Math.abs((left + pw) - rect.right) < Math.abs(left - rect.left) ? 'right' : 'left';
    const originY = top >= rect.bottom ? 'top' : 'bottom';
    popEl.style.transformOrigin = `${originX} ${originY}`;
    popEl.addEventListener('click', async e => {
        const btn = e.target.closest('[data-pop]');
        if (!btn) return;
        const action = btn.dataset.pop;
        closePop();
        if (action === 'open') openChat(chat);
        else if (action === 'move') handleMove(chat);
        else if (action === 'fav') toggleFavourite(chat);
        else if (action === 'rename') handleRename(chat);
    });
}

/* ------------------------------------------------------------------ */
/* Диалоги (<dialog>)                                                  */
/* ------------------------------------------------------------------ */

function openModal(html, bind) {
    return new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.className = 'cm-dialog';
        dialog.innerHTML = `<div class="cm-dialog-card">${html}</div>`;
        root.appendChild(dialog);
        let settled = false;
        const finish = value => {
            if (settled) return;
            settled = true;
            try { dialog.close(); } catch { /* noop */ }
            dialog.remove();
            resolve(value);
        };
        dialog.addEventListener('cancel', e => {
            e.preventDefault();
            finish(null);
        });
        dialog.addEventListener('click', e => {
            if (e.target === dialog) finish(null);
        });
        bind?.(dialog, finish);
        try {
            dialog.showModal();
        } catch {
            dialog.setAttribute('open', '');
        }
        const first = dialog.querySelector('input, select, button');
        if (first) setTimeout(() => first.focus(), 30);
    });
}

function askTextDialog({ title, label, value = '', placeholder = '', okLabel = 'Сохранить' }) {
    const html = `
        <form class="cm-form" method="dialog">
            <h3 class="cm-dialog-title">${esc(title)}</h3>
            <label class="cm-field"><span>${esc(label)}</span>
                <input class="cm-input" name="text" type="text" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" maxlength="120">
            </label>
            <div class="cm-dialog-actions">
                <button type="button" class="cm-btn" data-role="cancel">Отмена</button>
                <button type="submit" class="cm-btn cm-btn-primary">${esc(okLabel)}</button>
            </div>
        </form>`;
    return openModal(html, (dialog, finish) => {
        const form = dialog.querySelector('form');
        const input = dialog.querySelector('[name="text"]');
        input.addEventListener('input', () => input.classList.remove('is-invalid'));
        form.addEventListener('submit', e => {
            e.preventDefault();
            const v = input.value.trim();
            if (!v) {
                input.classList.add('is-invalid');
                input.focus();
                return;
            }
            finish(v);
        });
        dialog.querySelector('[data-role="cancel"]').addEventListener('click', () => finish(null));
        setTimeout(() => { input.focus(); input.select(); }, 40);
    });
}

function askFolderDialog(folder = null) {
    const ctx = getContext();
    const chars = (ctx.characters || []).filter(c => c && c.avatar);
    const options = chars.map(c => `<option value="${esc(c.avatar)}"${folder?.character === c.avatar ? ' selected' : ''}>${esc(c.name || c.avatar)}</option>`).join('');
    const currentColor = folderColor(folder);
    const presetValues = new Set(FOLDER_COLORS.map(c => c.value));
    const swatches = FOLDER_COLORS.map(c =>
        `<button type="button" class="cm-swatch${currentColor === c.value ? ' is-selected' : ''}" data-color="${c.value}" style="--sw:${c.value}" title="${esc(c.name)}" aria-label="${esc(c.name)}" aria-pressed="${currentColor === c.value ? 'true' : 'false'}"></button>`
    ).join('');
    const isCustom = !!currentColor && !presetValues.has(currentColor);
    const html = `
        <form class="cm-form" method="dialog">
            <h3 class="cm-dialog-title">${folder ? 'Изменить папку' : 'Новая папка'}</h3>
            <label class="cm-field"><span>Название</span>
                <input class="cm-input" name="name" type="text" value="${esc(folder?.name || '')}" placeholder="Например, «Иллион»" autocomplete="off" maxlength="60">
            </label>
            <label class="cm-field"><span>Привязать к персонажу</span>
                <select class="cm-input cm-select" name="character">
                    <option value="">— не привязана —</option>
                    ${options}
                </select>
            </label>
            <div class="cm-field"><span>Цвет папки</span>
                <div class="cm-swatches" role="group" aria-label="Цвет папки">
                    <button type="button" class="cm-swatch cm-swatch-auto${currentColor ? '' : ' is-selected'}" data-color="" title="Цвет по умолчанию" aria-label="Цвет по умолчанию" aria-pressed="${currentColor ? 'false' : 'true'}"></button>
                    ${swatches}
                    <label class="cm-swatch cm-swatch-custom${isCustom ? ' is-selected' : ''}" title="Свой цвет" aria-label="Свой цвет">
                        <input type="color" class="cm-color-input" name="color" value="${currentColor || '#b3a6ff'}" tabindex="-1">
                    </label>
                </div>
            </div>
            <p class="cm-hint">Привязанная папка сама собирает все чаты персонажа: новый чат попадёт в неё автоматически. У одного персонажа может быть только одна папка.</p>
            <div class="cm-dialog-actions">
                ${folder ? '<button type="button" class="cm-btn cm-btn-danger" data-role="delete">Удалить</button><span class="cm-spacer"></span>' : ''}
                <button type="button" class="cm-btn" data-role="cancel">Отмена</button>
                <button type="submit" class="cm-btn cm-btn-primary">${folder ? 'Сохранить' : 'Создать'}</button>
            </div>
        </form>`;
    return openModal(html, (dialog, finish) => {
        const form = dialog.querySelector('form');
        const nameInput = dialog.querySelector('[name="name"]');
        const charSelect = dialog.querySelector('[name="character"]');
        const colorInput = dialog.querySelector('.cm-color-input');
        const customWrap = dialog.querySelector('.cm-swatch-custom');
        const swatchBtns = [...dialog.querySelectorAll('.cm-swatch[data-color]')];
        let chosenColor = currentColor;
        const selectColor = (color, syncInput = true) => {
            chosenColor = normalizeColor(color);
            for (const b of swatchBtns) {
                const on = (b.dataset.color || '') === (chosenColor || '');
                b.classList.toggle('is-selected', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            }
            customWrap.classList.toggle('is-selected', !!chosenColor && !presetValues.has(chosenColor));
            if (syncInput) colorInput.value = chosenColor || '#b3a6ff';
        };
        for (const b of swatchBtns) {
            b.addEventListener('click', () => selectColor(b.dataset.color || ''));
        }
        colorInput.addEventListener('input', () => selectColor(colorInput.value, false));
        charSelect.addEventListener('change', () => {
            if (folder || nameInput.value.trim()) return;
            const c = (getContext().characters || []).find(x => x.avatar === charSelect.value);
            if (c?.name) nameInput.value = c.name;
        });
        form.addEventListener('submit', e => {
            e.preventDefault();
            const name = nameInput.value.trim();
            if (!name) {
                nameInput.classList.add('is-invalid');
                nameInput.focus();
                return;
            }
            finish({ action: 'save', id: folder?.id || null, name, character: charSelect.value || null, color: chosenColor });
        });
        dialog.querySelector('[data-role="cancel"]').addEventListener('click', () => finish(null));
        dialog.querySelector('[data-role="delete"]')?.addEventListener('click', () => finish({ action: 'delete', id: folder.id }));
        setTimeout(() => { nameInput.focus(); nameInput.select(); }, 40);
    });
}

function askMoveDialog(chat) {
    const s = state.settings;
    const key = chatKey(chat);
    const bound = !chat.group && chat.avatar ? boundFolderForAvatar(chat.avatar) : null;
    const currentId = folderIdForChat(chat);
    let pickIndex = 0;
    const folderButtons = s.folders.map(f => {
        const isBound = bound && f.id === bound.id;
        const current = currentId === f.id;
        const color = folderColor(f);
        const style = `--cm-i:${pickIndex++}${color ? `;--cm-folder-color:${color}` : ''}`;
        return `<button type="button" class="cm-pick${current ? ' is-current' : ''}" data-pick="${esc(f.id)}" style="${style}">
            <span class="cm-pick-ico">${icon(isBound ? 'link' : 'folder')}</span>
            <span class="cm-pick-name">${esc(f.name)}</span>
            ${isBound ? '<span class="cm-pick-note">персонаж</span>' : ''}
            <span class="cm-pick-check">${current ? '✓' : ''}</span>
        </button>`;
    }).join('');
    const unfiledBtn = bound ? '' : `<button type="button" class="cm-pick${!currentId ? ' is-current' : ''}" data-pick="" style="--cm-i:${pickIndex++}">
        <span class="cm-pick-ico">${icon('inbox')}</span><span class="cm-pick-name">Без папки</span>
        <span class="cm-pick-check">${!currentId ? '✓' : ''}</span>
    </button>`;
    const html = `
        <div class="cm-form">
            <h3 class="cm-dialog-title">Переместить чат</h3>
            <div class="cm-pick-title">${esc(stripExt(chat.file_name))}</div>
            <div class="cm-pick-list">
                ${folderButtons}
                ${unfiledBtn}
                <button type="button" class="cm-pick cm-pick-new" data-pick="__new__" style="--cm-i:${pickIndex++}"><span class="cm-pick-ico">${icon('plus')}</span><span class="cm-pick-name">Новая папка…</span></button>
            </div>
            ${bound ? `<p class="cm-hint">${icon('link')} Чат принадлежит персонажу «${esc(ownerForAvatar(bound.character).name)}» — его папка выбирается автоматически.</p>` : ''}
            <div class="cm-dialog-actions"><button type="button" class="cm-btn" data-role="cancel">Закрыть</button></div>
        </div>`;
    return openModal(html, (dialog, finish) => {
        dialog.addEventListener('click', e => {
            const btn = e.target.closest('[data-pick]');
            if (btn) finish({ pick: btn.dataset.pick });
        });
        dialog.querySelector('[data-role="cancel"]').addEventListener('click', () => finish(null));
    });
}

function askConfirmDialog({ title, text, okLabel = 'ОК', danger = false }) {
    const html = `
        <div class="cm-form">
            <h3 class="cm-dialog-title">${esc(title)}</h3>
            <p class="cm-hint">${esc(text)}</p>
            <div class="cm-dialog-actions">
                <button type="button" class="cm-btn" data-role="cancel">Отмена</button>
                <button type="button" class="cm-btn ${danger ? 'cm-btn-danger' : 'cm-btn-primary'}" data-role="ok">${esc(okLabel)}</button>
            </div>
        </div>`;
    return openModal(html, (dialog, finish) => {
        dialog.querySelector('[data-role="cancel"]').addEventListener('click', () => finish(false));
        dialog.querySelector('[data-role="ok"]').addEventListener('click', () => finish(true));
    });
}

/* ------------------------------------------------------------------ */
/* События интерфейса                                                  */
/* ------------------------------------------------------------------ */

async function onRootClick(e) {
    const el = e.target.closest('[data-action]');
    if (!el || !root.contains(el)) return;
    const action = el.dataset.action;
    switch (action) {
        case 'pin':
            togglePin();
            break;
        case 'close':
            closeOrUnpin();
            break;
        case 'mobile-open':
            openPanel();
            break;
        case 'search-toggle':
            setSearchOpen(!state.searchOpen);
            break;
        case 'new-chat':
            await handleNewChat();
            break;
        case 'new-folder':
            await handleFolderDialog(null);
            break;
        case 'refresh':
            await fetchChats();
            break;
        case 'view':
            state.settings.view = el.dataset.view === 'characters' ? 'characters' : 'folders';
            saveSettings();
            applyChrome();
            renderList();
            break;
        case 'toggle-folder': {
            const id = el.dataset.folderId;
            if (!id) break;
            const s = state.settings;
            if (s.collapsedFolders[id]) delete s.collapsedFolders[id];
            else s.collapsedFolders[id] = true;
            saveSettings();
            renderList();
            break;
        }
        case 'edit-folder': {
            const folder = folderById(el.dataset.folderId);
            if (folder) await handleFolderDialog(folder);
            break;
        }
        case 'toggle-owner': {
            const id = el.dataset.owner;
            if (!id) break;
            const s = state.settings;
            if (s.collapsedCharacters[id]) delete s.collapsedCharacters[id];
            else s.collapsedCharacters[id] = true;
            saveSettings();
            renderList();
            break;
        }
        case 'chat-menu': {
            e.stopPropagation();
            const chat = findChat(el.dataset.key);
            if (chat) openChatMenu(el, chat);
            break;
        }
        case 'open-chat': {
            const chat = findChat(el.dataset.key);
            if (chat) await openChat(chat);
            break;
        }
        default:
            break;
    }
}

function onListKeydown(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest?.('.cm-chat');
    if (!row || e.target !== row) return;
    e.preventDefault();
    const chat = findChat(row.dataset.key);
    if (chat) openChat(chat);
}

function onDocPointerDown(e) {
    const t = e.target;
    if (popEl && !popEl.contains(t) && !t.closest?.('[data-action="chat-menu"]')) closePop();
    if (!state.open || state.settings.pinned || !root) return;
    if (root.querySelector('dialog[open]')) return;
    if (drawer.contains(t)) return;
    if (popEl && popEl.contains(t)) return;
    if (t.closest?.('[data-action="chat-menu"]')) return;
    if (t.closest?.('.cm-mobiletab')) return;
    closePanel();
}

function onDragStart(e) {
    const row = e.target.closest?.('.cm-chat');
    if (!row || !row.dataset.key) return;
    state.draggingKey = row.dataset.key;
    try {
        e.dataTransfer.setData('text/plain', row.dataset.key);
        e.dataTransfer.effectAllowed = 'move';
    } catch { /* noop */ }
    row.classList.add('is-dragging');
    closePop();
}

function onDragEnd() {
    state.draggingKey = null;
    drawer?.querySelectorAll('.is-dragging,.cm-drop').forEach(n => n.classList.remove('is-dragging', 'cm-drop'));
}

function dropTargetOf(e) {
    const t = e.target.closest?.('[data-drop]');
    return t && drawer.contains(t) ? t : null;
}

function onDragOver(e) {
    if (!state.draggingKey) return;
    const t = dropTargetOf(e);
    if (!t) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch { /* noop */ }
    drawer.querySelectorAll('.cm-drop').forEach(n => { if (n !== t) n.classList.remove('cm-drop'); });
    t.classList.add('cm-drop');
}

function onDragLeave(e) {
    if (!state.draggingKey) return;
    const t = e.target.closest?.('[data-drop]');
    if (t && !t.contains(e.relatedTarget)) t.classList.remove('cm-drop');
}

function onDrop(e) {
    const t = dropTargetOf(e);
    if (!t || !state.draggingKey) return;
    e.preventDefault();
    const key = state.draggingKey;
    state.draggingKey = null;
    drawer.querySelectorAll('.cm-drop,.is-dragging').forEach(n => n.classList.remove('cm-drop', 'is-dragging'));
    const chat = findChat(key);
    if (!chat) return;
    assignChatToFolder(chat, t.dataset.drop || null);
}

function bindUi() {
    // Полоса у левого края, с которой начинается выезд панели. Документ слушает
    // pointermove, чтобы широкая зона не перехватывала клики по элементам ST.
    const EDGE = 44;
    const edgeHit = e => e.clientX >= 0 && e.clientX <= EDGE &&
        e.clientY >= 0 && e.clientY <= (window.innerHeight || document.documentElement.clientHeight);
    document.addEventListener('pointermove', e => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        const near = edgeHit(e);
        if (root) root.classList.toggle('cm-edge-near', near);
        if (!state.settings || state.settings.pinned || state.open) return;
        if (near) {
            if (!openTimer) scheduleOpen();
        } else if (openTimer) {
            clearTimeout(openTimer);
            openTimer = null;
        }
    });
    document.addEventListener('pointerleave', () => {
        if (root) root.classList.remove('cm-edge-near');
        if (openTimer && !state.open) {
            clearTimeout(openTimer);
            openTimer = null;
        }
    });
    drawer.addEventListener('mouseenter', () => {
        clearTimeout(openTimer);
        clearTimeout(closeTimer);
        openTimer = null;
    });
    drawer.addEventListener('mouseleave', scheduleClose);
    root.querySelector('.cm-scrim').addEventListener('click', closePanel);
    root.addEventListener('click', e => { onRootClick(e); });
    searchInput.addEventListener('input', () => {
        state.search = searchInput.value;
        renderList();
    });
    listEl.addEventListener('keydown', onListKeydown);
    listEl.addEventListener('error', e => {
        const img = e.target;
        if (img instanceof HTMLImageElement && img.classList.contains('cm-avatar')) {
            img.style.display = 'none';
            const fb = img.nextElementSibling;
            if (fb && fb.classList.contains('cm-avatar-fallback')) fb.style.display = 'inline-flex';
        }
    }, true);
    drawer.addEventListener('dragstart', onDragStart);
    drawer.addEventListener('dragend', onDragEnd);
    drawer.addEventListener('dragover', onDragOver);
    drawer.addEventListener('dragleave', onDragLeave);
    drawer.addEventListener('drop', onDrop);
    document.addEventListener('pointerdown', onDocPointerDown, true);
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (popEl) {
            closePop();
            return;
        }
        if (state.searchOpen) {
            setSearchOpen(false);
            return;
        }
        if (state.open && !state.settings.pinned && !root.querySelector('dialog[open]')) closePanel();
    });
}

/* ------------------------------------------------------------------ */
/* События SillyTavern                                                 */
/* ------------------------------------------------------------------ */

function registerEvents() {
    const ctx = getContext();
    const es = ctx.eventSource;
    const et = ctx.event_types || {};
    if (!es) return;
    const on = (name, fn) => {
        const ev = et[name];
        if (ev) es.on(ev, fn);
    };
    const markDirty = (ms) => {
        state.dirty = true;
        scheduleRefresh(ms);
    };
    on('CHAT_CHANGED', () => {
        state.activeKey = getActiveKey();
        state.dirty = true;
        renderList();
        scheduleRefresh(700);
    });
    on('CHAT_LOADED', () => {
        state.activeKey = getActiveKey();
        renderList();
    });
    on('CHAT_CREATED', () => markDirty(350));
    on('CHAT_DELETED', () => markDirty(350));
    on('CHAT_RENAMED', () => markDirty(350));
    on('GROUP_CHAT_CREATED', () => markDirty(350));
    on('GROUP_CHAT_DELETED', () => markDirty(350));
    const onMessage = () => markDirty(1500);
    on('MESSAGE_RECEIVED', onMessage);
    on('MESSAGE_SENT', onMessage);
    on('MESSAGE_EDITED', onMessage);
    on('MESSAGE_DELETED', onMessage);
    on('MESSAGE_SWIPED', onMessage);
}

/* ------------------------------------------------------------------ */
/* Инициализация                                                       */
/* ------------------------------------------------------------------ */

async function init() {
    if (document.getElementById(ROOT_ID)) return;
    loadSettings();
    buildUi();
    bindUi();
    registerEvents();
    applyChrome();
    state.activeKey = getActiveKey();
    renderList();
    if (state.settings.pinned) {
        setTimeout(() => refreshIfStale(true), 500);
    }
    console.log('[chat-manager] ready');
}

jQuery(async () => {
    try {
        await init();
    } catch (e) {
        console.error('[chat-manager] init failed', e);
    }
});
