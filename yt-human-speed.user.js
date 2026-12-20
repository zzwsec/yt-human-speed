// ==UserScript==
// @name         网速转换
// @namespace    https://github.com/zzwsec/yt-human-speed
// @version      1.0.0
// @description  在 YouTube 播放器上显示连接速度（KB/s、MB/s 或 GB/s），在详细统计信息里保留原值并显示地区。可选中文标题和流量换算。
// @author       zzwsec
// @match        *://www.youtube.com/*
// @match        *://www.youtube-nocookie.com/embed/*
// @exclude      *://www.youtube.com/live_chat*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=youtube.com
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        unsafeWindow
// @run-at       document-start
// @license      MIT
// @homepageURL  https://github.com/zzwsec/yt-human-speed
// @supportURL   https://github.com/zzwsec/yt-human-speed/issues
// @downloadURL  https://raw.githubusercontent.com/zzwsec/yt-human-speed/main/yt-human-speed.user.js
// @updateURL    https://raw.githubusercontent.com/zzwsec/yt-human-speed/main/yt-human-speed.user.js
// ==/UserScript==

(function () {
    'use strict';

    // 设置键沿用旧版名称，更新脚本后保留用户的选择。
    const STORAGE_PREFIX = 'yths_cfg_';
    const DEFAULT_CONFIG = {
        localizePanelLabels: false,
        convertNetworkActivity: false,
        hideMysteryText: false,
        hudEnabled: true,
        hudPosition: 'top-right'
    };

    function getConfig(key) {
        try {
            if (typeof GM_getValue === 'function') {
                return GM_getValue(STORAGE_PREFIX + key, DEFAULT_CONFIG[key]);
            }
            const raw = localStorage.getItem(STORAGE_PREFIX + key);
            return raw !== null ? JSON.parse(raw) : DEFAULT_CONFIG[key];
        } catch (_) {
            return DEFAULT_CONFIG[key];
        }
    }

    function setConfig(key, value) {
        try {
            if (typeof GM_setValue === 'function') {
                GM_setValue(STORAGE_PREFIX + key, value);
            } else {
                localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
            }
        } catch (_) {
            // 忽略隐私模式下的存储异常
        }
    }

    const state = Object.fromEntries(Object.keys(DEFAULT_CONFIG).map((key) => [key, getConfig(key)]));

    function getPageWindow() {
        return typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window;
    }

    const SPEED_UNITS = { bps: 0.001, kbps: 1, mbps: 1000, gbps: 1000000 };
    const SIZE_UNITS = { b: 1 / 1024, kb: 1, mb: 1024, gb: 1024 ** 2 };

    // 只接受完整数值，避免把负号或错误提示丢掉。
    function parseQuantity(input, units, defaultUnit) {
        if (typeof input !== 'string') return null;
        const match = input.trim().match(/^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([a-z]+)?$/i);
        if (!match) return null;
        const unit = match[2]?.toLowerCase() || defaultUnit;
        if (!Object.hasOwn(units, unit)) return null;
        const value = Number(match[1].replace(/,/g, '')) * units[unit];
        return Number.isFinite(value) ? value : null;
    }

    function parseBandwidthKbps(input) {
        if (typeof input === 'number') return Number.isFinite(input) && input >= 0 ? input : null;
        return parseQuantity(input, SPEED_UNITS, 'kbps');
    }

    function formatMegabytes(kb) {
        const mb = (kb / 1024).toFixed(2);
        return Number(mb) < 1024 ? `${mb} MB` : `${(kb / 1024 ** 2).toFixed(2)} GB`;
    }

    // YouTube 面板里的 8192 Kbps 对应 1 MB/s。
    function formatHumanSpeed(kbps) {
        if (kbps === null) return null;
        const kb = kbps / 8;
        if (kb === 0) return '0 KB/s';
        if (Math.round(kb) < 1024) {
            return `${kb < 100 ? kb.toFixed(1) : Math.round(kb)} KB/s`;
        }
        return `${formatMegabytes(kb)}/s`;
    }

    function getSpeedLevelColor(kbps) {
        const mbPerSec = kbps / 8 / 1024;
        if (mbPerSec >= 3) return '#4caf50';
        if (mbPerSec >= 0.8) return '#42a5f5';
        return '#ffb74d';
    }

    // 沿用面板时间里的 GMT 偏移量，保留半小时和 45 分钟的时区。
    function formatHumanDate(rawText) {
        const text = rawText.trim().replace(/\s*\([^)]*\)$/, '');
        const timestamp = Date.parse(text);
        if (Number.isNaN(timestamp)) return null;

        const gmt = text.match(/GMT([+-])(\d{2}):?(\d{2})/i);
        const offset = gmt
            ? (gmt[1] === '-' ? -1 : 1) * (Number(gmt[2]) * 60 + Number(gmt[3]))
            : -new Date(timestamp).getTimezoneOffset();
        const hours = Math.floor(Math.abs(offset) / 60);
        const mins = Math.abs(offset) % 60;
        const zone = `UTC${offset < 0 ? '-' : '+'}${hours}` + (mins ? ':' + String(mins).padStart(2, '0') : '');
        const local = new Date(timestamp + offset * 60000).toISOString().slice(0, 19).replace('T', ' ');
        return `${local} (${zone})`;
    }

    const STYLE_ID = 'yt-human-speed-styles';

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const root = document.head || document.documentElement;
        if (!root) return;

        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            .html5-video-info-panel [data-yths-orig-label] {
                white-space: nowrap;
            }
            .html5-video-info-panel .yths-row-hidden {
                display: none !important;
            }
            .yths-panel-tag {
                margin-left: 6px;
                color: #42a5f5;
                font-weight: 700;
                font-variant-numeric: tabular-nums;
                white-space: nowrap;
            }
            .yths-region-val {
                font-weight: 700;
                letter-spacing: 0.3px;
            }
            .yths-region-val.yths-region-cn {
                color: #ff5252;
            }
            .yths-hud-badge {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                font-family: Roboto, Arial, sans-serif;
                font-weight: 600;
                font-variant-numeric: tabular-nums;
                color: #f1f1f1;
                white-space: nowrap;
                user-select: none;
                box-sizing: border-box;
                transition: opacity 0.25s ease;
            }
            .yths-hud-badge.yths-pos-overlay {
                position: absolute;
                top: 14px;
                right: 14px;
                z-index: 65;
                padding: 3px 10px;
                font-size: 12px;
                line-height: 18px;
                background: rgba(15, 15, 15, 0.78);
                border: 1px solid rgba(255, 255, 255, 0.14);
                border-radius: 999px;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
                pointer-events: none;
                opacity: 0.92;
            }
            .html5-video-player.ytp-autohide .yths-hud-badge.yths-pos-overlay {
                opacity: 0.55;
            }
            /* 控制栏里的角标在全屏时仍然可用。 */
            .html5-video-player.ytp-fullscreen .yths-hud-badge.yths-pos-overlay,
            ytd-watch-flexy[fullscreen] .yths-hud-badge.yths-pos-overlay,
            :fullscreen .yths-hud-badge.yths-pos-overlay {
                display: none !important;
            }
            /* 避开 Shorts 右上角的按钮。 */
            #shorts-player .yths-hud-badge.yths-pos-overlay {
                top: 16px;
                left: 16px;
                right: auto;
            }
            .yths-hud-badge.yths-pos-controlbar {
                position: relative;
                height: 100%;
                padding: 0 8px;
                font-size: 12px;
                vertical-align: top;
                cursor: default;
                opacity: 0.95;
            }
            .yths-hud-dot {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background-color: #42a5f5;
                flex-shrink: 0;
            }
        `;
        root.appendChild(style);
    }

    const PANEL_LABEL_ZH_MAP = {
        'Video ID / sCPN': '视频 ID / sCPN',
        'Viewport / Frames': '视口 / 帧数',
        'Current / Optimal Res': '当前 / 最佳分辨率',
        'Volume / Normalized': '音量 / 响度均衡',
        'Codecs': '编码格式',
        'Shader Info': '着色器信息',
        'Playback Categories': '播放类别',
        'Format Debug Info': '格式调试信息',
        'Player Release': '播放器版本',
        'Color': '色彩空间',
        'Protected': '受保护内容',
        'DRM': 'DRM 保护',
        'Connection Speed': '连接速度',
        'Network Activity': '网络活动',
        'Buffer Health': '缓冲时长',
        'Live Latency': '直播延迟',
        'Live Mode': '直播模式',
        'Mystery Text': '诊断参数',
        'Date': '当前时间',
        'Dropped Frames': '丢帧统计',
        'Spherical': '全景投影',
        'Audio / Video': '音频 / 视频'
    };

    // 只在面板显示时读取和更新这些节点。
    let panel = null;
    let metrics = null;
    const originalDates = new WeakMap();
    const originalTitles = new WeakMap();

    // 保留 YouTube 持有的文本节点，数值没变时不触碰 DOM。
    function setText(el, text) {
        if (el.textContent === text) return;
        if (el.childNodes.length === 1 && el.firstChild.nodeType === Node.TEXT_NODE) {
            el.firstChild.data = text;
        } else {
            el.textContent = text;
        }
    }

    function collectLabels() {
        const labels = new Map();
        for (const label of panel.querySelectorAll('div:first-child')) {
            if (label.childElementCount || !label.nextElementSibling) continue;
            const name = label.dataset.ythsOrigLabel || label.textContent.trim();
            if (!Object.hasOwn(PANEL_LABEL_ZH_MAP, name)) continue;
            labels.set(name, label);

            if (state.localizePanelLabels) {
                if (!label.dataset.ythsOrigLabel) {
                    originalTitles.set(label, label.getAttribute('title'));
                    label.dataset.ythsOrigLabel = name;
                    label.title = name;
                }
                setText(label, PANEL_LABEL_ZH_MAP[name]);
            } else if (label.dataset.ythsOrigLabel) {
                setText(label, name);
                const title = originalTitles.get(label);
                if (title == null) label.removeAttribute('title');
                else label.title = title;
                delete label.dataset.ythsOrigLabel;
                originalTitles.delete(label);
            }
        }
        return labels;
    }

    function metricValue(label, unit) {
        const cell = label?.nextElementSibling;
        if (!cell || !cell.childElementCount) return cell || null;
        // 速度和流量的数字前面还有图表，跳过图表和我们自己加的换算结果。
        const values = [...cell.querySelectorAll('span:not(.yths-panel-tag)')].filter(el => !el.childElementCount);
        return values.find(el => unit.test(el.textContent)) || values.at(-1) || null;
    }

    function renderValue(source, tag, text) {
        if (!source || !text) {
            tag.remove();
            return;
        }
        setText(tag, '(' + text + ')');
        if (source.nextElementSibling !== tag) source.after(tag);
    }

    function metricTag(className) {
        const existing = panel.querySelector('.' + className);
        if (existing) return existing;
        const tag = document.createElement('span');
        tag.className = 'yths-panel-tag ' + className;
        return tag;
    }

    function renderSpeed() {
        metrics.kbps = parseBandwidthKbps(metrics.speed?.textContent);
        renderValue(metrics.speed, metrics.speedTag, formatHumanSpeed(metrics.kbps));
    }

    function renderActivity() {
        const kb = parseQuantity(metrics.activity?.textContent, SIZE_UNITS);
        // 流量很小时只保留原来的 KB，避免在旁边显示 0.00 MB。
        const text = kb === null ? null : formatMegabytes(kb);
        renderValue(metrics.activity, metrics.activityTag, text === '0.00 MB' ? null : text);
    }

    function renderDate(date) {
        if (!date) return;
        const text = date.textContent;
        const saved = originalDates.get(date);
        if (!state.localizePanelLabels) {
            if (saved && saved.formatted === text) setText(date, saved.raw);
            originalDates.delete(date);
        } else if (text !== saved?.formatted) {
            const formatted = formatHumanDate(text);
            if (!formatted) return;
            originalDates.set(date, { raw: text, formatted });
            setText(date, formatted);
        }
    }

    function updateContinuation(row) {
        const text = row.firstElementChild.nextElementSibling.textContent;
        row.classList.toggle('yths-row-hidden', /^\s*(pl_i|vir|or_p|orfb|pbs):/.test(text));
    }

    function updateDiagnostics(label) {
        panel.querySelectorAll('.yths-row-hidden').forEach(row => row.classList.remove('yths-row-hidden'));
        if (!state.hideMysteryText || !label) return;

        let row = label.parentElement;
        row.classList.add('yths-row-hidden');
        // 只处理紧挨着 Mystery Text 的计时参数，保留其他没有标题的行。
        while ((row = row.nextElementSibling)) {
            const first = row.firstElementChild;
            if (!first || first.tagName !== 'DIV' || first.textContent.trim() || !first.nextElementSibling) break;
            // 有些视频在面板打开几秒后才填入这一行。
            metrics.diagnosticRows.push(row);
            updateContinuation(row);
        }
    }

    function hasRowChange(record) {
        if (record.type !== 'childList') return false;
        for (const nodes of [record.addedNodes, record.removedNodes]) {
            for (const node of nodes) {
                if (node.nodeType === Node.ELEMENT_NODE && !node.classList.contains('yths-panel-tag')) return true;
            }
        }
        return false;
    }

    const valuesObserver = new MutationObserver(records => {
        if (!metrics) return;
        // 换视频时 YouTube 可能替换整行。平时只更新发生变化的数字。
        if (records.some(hasRowChange)) {
            syncPanel();
            return;
        }
        for (const { target } of records) {
            const el = target.nodeType === Node.TEXT_NODE ? target.parentElement : target;
            if (!el) continue;
            if (el === metrics.speed) {
                renderSpeed();
                updateHud();
            } else if (el === metrics.activity && state.convertNetworkActivity) {
                renderActivity();
            } else if (el === metrics.date && state.localizePanelLabels) {
                renderDate(el);
            } else {
                for (const row of metrics.diagnosticRows) {
                    if (row.contains(el)) updateContinuation(row);
                }
            }
        }
    });

    function syncPanel() {
        valuesObserver.disconnect();
        const opening = !metrics?.region || !panel?.contains(metrics.region);
        metrics = null;
        if (isPanelVisible()) {
            const labels = collectLabels();
            metrics = {
                speed: metricValue(labels.get('Connection Speed'), /bps\b/i),
                speedTag: metricTag('yths-speed-tag'),
                activity: state.convertNetworkActivity ? metricValue(labels.get('Network Activity'), /\b[GMK]?B\b/i) : null,
                activityTag: metricTag('yths-activity-tag'),
                date: metricValue(labels.get('Date'), /GMT/),
                diagnosticRows: [],
                kbps: null
            };
            updateDiagnostics(labels.get('Mystery Text'));
            renderSpeed();
            renderActivity();
            renderDate(metrics.date);
            const anchor = labels.get('Date') || labels.get('Mystery Text') || labels.get('Connection Speed');
            if (anchor) ensureRegionRow(anchor, opening);
            // 只订阅需要换算的文字。面板其余部分只检查整行的增删。
            valuesObserver.observe(panel, { childList: true, subtree: !anchor });
            if (anchor) valuesObserver.observe(anchor.parentElement.parentElement, { childList: true });
            const rows = [
                labels.get('Connection Speed')?.parentElement,
                state.convertNetworkActivity && labels.get('Network Activity')?.parentElement,
                state.localizePanelLabels && labels.get('Date')?.parentElement,
                ...metrics.diagnosticRows
            ];
            for (const row of rows) {
                if (row) valuesObserver.observe(row, { childList: true, characterData: true, subtree: true });
            }
        }
        syncHudScheduler();
    }

    // 地区来自 YouTube 的响应或页面设置，无法据此断定 IP 的物理位置。
    const REGION_CACHE_TTL_MS = 30000;
    let regionCode = null;
    let regionExpires = 0;
    let regionRequest = null;
    let regionNames;

    function readYtcfgRegion() {
        const pageWin = getPageWindow();
        try {
            const cfg = pageWin.ytcfg;
            const gl = cfg?.get?.('INNERTUBE_CONTEXT_GL') || cfg?.get?.('GL') || cfg?.data_?.INNERTUBE_CONTEXT?.client?.gl;
            if (typeof gl === 'string' && /^[A-Z]{2}$/i.test(gl.trim())) {
                return gl.trim().toUpperCase();
            }
        } catch (_) {
            // 忽略跨域读取异常
        }

        const topbarCode = document.getElementById('country-code');
        const text = topbarCode ? topbarCode.textContent.trim().toUpperCase() : '';
        return /^[A-Z]{2}$/.test(text) ? text : null;
    }

    /**
     * 从 YouTube /sw.js_data 响应嵌套数组中递归提取两字母国家/地区代码
     */
    function extractRegionFromSwData(node, depth) {
        const d = depth || 0;
        if (!Array.isArray(node) || d > 8) return null;

        if (
            node.length >= 6 &&
            typeof node[0] === 'string' &&
            /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(node[0]) &&
            typeof node[1] === 'string' &&
            /^[A-Z]{2}$/.test(node[1])
        ) {
            const hasSecondCode = typeof node[2] === 'string' && /^[A-Z]{2}$/.test(node[2]);
            const hasClientSig = node.some(
                (item) => typeof item === 'string' && (item.startsWith('Mozilla/') || /^2\.\d{8}/.test(item))
            );
            if (hasSecondCode || hasClientSig) {
                const primary = node[1];
                const effective = hasSecondCode ? node[2] : null;
                if (primary === 'CN' || effective === 'CN') return 'CN';
                return effective || primary;
            }
        }

        for (const item of node) {
            const found = extractRegionFromSwData(item, d + 1);
            if (found) return found;
        }
        return null;
    }

    function renderRegion() {
        const value = metrics?.region;
        if (!value) return;
        const code = regionCode || readYtcfgRegion();
        const fallback = code && !regionCode ? '（页面）' : '';
        const isCN = code === 'CN';
        const text = code ? code + (isCN ? ' ⚠️' : '') + fallback : (regionRequest ? '…' : '—');
        setText(value, text);
        value.classList.toggle('yths-region-cn', isCN);

        let name = '';
        if (code && typeof Intl.DisplayNames === 'function') {
            regionNames ??= new Intl.DisplayNames(['zh-CN'], { type: 'region' });
            name = regionNames.of(code);
        }
        const source = regionCode ? 'YouTube 返回的地区' : 'YouTube 页面地区';
        value.title = code ? [source, name].filter(Boolean).join(' · ') : '暂时无法读取地区';
    }

    async function requestRegion() {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 5000);
        try {
            const response = await fetch('/sw.js_data', {
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
                cache: 'no-store',
                mode: 'same-origin',
                signal: controller.signal
            });
            if (!response.ok) return null;
            const raw = await response.text();
            const data = JSON.parse(raw.replace(/^\)\]\}'\s*/, ''));
            return extractRegionFromSwData(data, 0);
        } catch {
            return null;
        } finally {
            clearTimeout(timeout);
        }
    }

    function ensureRegionRow(anchor, opening) {
        const row = anchor.parentElement;
        let region = panel.querySelector('.yths-region-row');
        if (!region) {
            region = document.createElement('div');
            region.className = 'yths-region-row';
            const label = document.createElement('div');
            label.className = anchor.className;
            const value = document.createElement('span');
            value.className = 'yths-region-val';
            region.append(label, value);
        }
        if (row.nextElementSibling !== region) row.after(region);
        setText(region.firstElementChild, state.localizePanelLabels ? '地区' : 'Region');
        metrics.region = region.lastElementChild;

        // 请求失败也等 30 秒，避免网络异常时每次打开面板、修改设置都重试。
        if (opening && Date.now() >= regionExpires && !regionRequest) {
            regionCode = null;
            regionRequest = requestRegion().then(code => {
                regionCode = code;
                regionExpires = Date.now() + REGION_CACHE_TTL_MS;
                regionRequest = null;
                renderRegion();
            });
        }
        renderRegion();
    }

    // 统计面板收起时才需要向播放器查询网速。
    function readLivePlayerKbps() {
        let api = player;
        try {
            api = player.wrappedJSObject || player;
            if (typeof api.getStatsForNerds !== 'function' && player.id) {
                const pagePlayer = getPageWindow().document.getElementById(player.id);
                // 过渡期间可能出现同名播放器，避免读到上一个视频的速度。
                if (pagePlayer?.isSameNode(player)) api = pagePlayer;
            }
            const stats = api.getStatsForNerds?.();
            const kbps = parseBandwidthKbps(stats?.bandwidth_kbps) ?? parseBandwidthKbps(stats?.connection_speed);
            if (kbps !== null) return kbps;
        } catch {
            // 不同播放器版本提供的接口不同。
        }
        try {
            const bwe = api.getVideoStats?.()?.bwe;
            const bps = typeof bwe === 'number' ? bwe : Number(bwe);
            if (bwe != null && String(bwe).trim() && Number.isFinite(bps) && bps >= 0) return bps / 1000;
        } catch {
            // 两个接口都不可用时，仍可在详细统计信息里显示换算结果。
        }
        return null;
    }

    let hudTimer = null;
    let badge = null;
    let lastSpeed = null;
    let hudTarget = null;

    function removeHud() {
        badge?.remove();
        badge = null;
        lastSpeed = null;
    }

    function updateHud() {
        if (!hudTarget || document.hidden) return;
        if (!player.isConnected || !hudTarget.isConnected) {
            refreshPlayer();
            return;
        }
        const kbps = metrics?.speed ? metrics.kbps : readLivePlayerKbps();
        if (kbps === null) {
            removeHud();
            return;
        }
        if (!badge) {
            badge = document.createElement('div');
            badge.className = 'yths-hud-badge';
            const dot = document.createElement('span');
            dot.className = 'yths-hud-dot';
            const text = document.createElement('span');
            text.className = 'yths-hud-text';
            badge.append(dot, text);
        }
        if (badge.parentElement !== hudTarget) {
            const overlay = hudTarget === player;
            badge.classList.toggle('yths-pos-overlay', overlay);
            badge.classList.toggle('yths-pos-controlbar', !overlay);
            if (overlay) player.append(badge);
            else hudTarget.prepend(badge);
        }
        if (lastSpeed === kbps) return;
        lastSpeed = kbps;
        setText(badge.lastElementChild, formatHumanSpeed(kbps));
        badge.firstElementChild.style.backgroundColor = getSpeedLevelColor(kbps);
        badge.title = `${Math.round(kbps)} Kbps (≈ ${(kbps / 1000).toFixed(1)} Mbps)`;
    }

    // 控制栏有时晚于视频加载。找到它以后只监听播放器的自动隐藏状态。
    const controlsObserver = new MutationObserver(records => {
        if (records[0].type === 'childList') {
            if (player.querySelector('.ytp-right-controls')) syncHudScheduler();
            return;
        }
        const visible = !player.classList.contains('ytp-autohide');
        if (visible !== Boolean(hudTarget)) syncHudScheduler();
    });

    function syncHudScheduler() {
        controlsObserver.disconnect();
        clearInterval(hudTimer);
        hudTimer = null;
        hudTarget = null;
        if (!state.hudEnabled || !playerVisible || document.hidden) {
            removeHud();
            return;
        }

        const controls = state.hudPosition === 'control-bar' && player.querySelector('.ytp-right-controls');
        if (controls) {
            controlsObserver.observe(player, { attributes: true, attributeFilter: ['class'] });
            if (player.classList.contains('ytp-autohide')) {
                removeHud();
                return;
            }
        } else if (state.hudPosition === 'control-bar') {
            controlsObserver.observe(player, { childList: true, subtree: true });
        }
        // 退出全屏的事件触发时，YouTube 可能还没移除 ytp-fullscreen 类。
        if (!controls && document.fullscreenElement) {
            removeHud();
            return;
        }

        hudTarget = controls || player;
        updateHud();
        // 面板打开时直接用它的读数。暂停播放时保留最后一次读数。
        const video = player.querySelector('video');
        if (!metrics?.speed && !video?.paused && !video?.ended) {
            hudTimer = window.setInterval(updateHud, 1000);
        }
    }

    // 脚本管理器菜单
    const menu = [
        ['hudEnabled', '网速角标'],
        ['hudPosition', '角标位置'],
        ['convertNetworkActivity', '网络活动换算'],
        ['localizePanelLabels', '中文标题和日期'],
        ['hideMysteryText', '显示诊断参数']
    ];
    const menuIds = [];

    function rebuildMenu() {
        if (typeof GM_registerMenuCommand !== 'function') return;
        const canRefresh = typeof GM_unregisterMenuCommand === 'function';
        if (canRefresh) {
            for (const id of menuIds) GM_unregisterMenuCommand(id);
            menuIds.length = 0;
        }

        for (const [key, name] of menu) {
            const isPosition = key === 'hudPosition';
            const enabled = key === 'hideMysteryText' ? !state[key] : state[key];
            const position = state.hudPosition === 'control-bar' ? '底部控制栏' : '右上角';
            const status = isPosition ? position : (enabled ? '开' : '关');
            const title = canRefresh ? `${name}（${status}）` : '切换' + name;
            const id = GM_registerMenuCommand(title, () => {
                state[key] = isPosition
                    ? (state[key] === 'top-right' ? 'control-bar' : 'top-right')
                    : !state[key];
                setConfig(key, state[key]);
                if (key === 'hudEnabled' || isPosition) syncHudScheduler();
                else if (metrics) syncPanel();
                if (canRefresh) rebuildMenu();
            });
            menuIds.push(id);
        }
    }

    // 每个标签页只跟踪当前播放器。评论区、聊天室等区域的 DOM 更新无需处理。
    let player = null;
    let playerVisible = false;

    const panelObserver = new MutationObserver(() => {
        // 拖动面板也会改变 style，只在显示状态变化时重新读取面板。
        if (isPanelVisible() !== Boolean(metrics)) syncPanel();
    });

    function isPanelVisible() {
        return Boolean(panel && playerVisible && !document.hidden && panel.getClientRects().length &&
            getComputedStyle(panel).visibility === 'visible');
    }

    function bindPanel() {
        panelObserver.disconnect();
        panel = playerVisible ? player.querySelector('.html5-video-info-panel') : null;
        if (panel) {
            panelObserver.observe(panel, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
        }
        syncPanel();
    }

    const playerObserver = new MutationObserver(records => {
        // YouTube 将统计面板直接插在播放器下，关闭时通常只改成 display:none。
        if (panel && !player.contains(panel)) {
            bindPanel();
            return;
        }
        for (const record of records) {
            for (const node of record.addedNodes) {
                if (node.classList?.contains('html5-video-info-panel')) {
                    bindPanel();
                    return;
                }
            }
        }
    });

    const viewport = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (entry.target !== player) continue;
            if (!player.isConnected) {
                refreshPlayer();
                return;
            }
            const visible = entry.isIntersecting && entry.intersectionRatio > 0;
            if (playerVisible === visible) continue;
            playerVisible = visible;
            playerObserver.disconnect();
            if (visible) {
                injectStyles();
                playerObserver.observe(player, { childList: true });
            }
            bindPanel();
            // 有时旧播放器在导航结束后才隐藏，滚动出屏幕则无需重新查找。
            if (!visible && !entry.boundingClientRect.width) refreshPlayer();
        }
    }, { threshold: [0, 0.001] });

    function findPlayer() {
        const shorts = location.pathname.startsWith('/shorts/') && document.getElementById('shorts-player');
        const preferred = shorts || document.getElementById('movie_player');
        if (preferred?.offsetWidth && preferred.offsetHeight) return preferred;

        // 切换视频时，旧播放器可能还在页面里，但已不占用屏幕空间。
        const candidates = document.querySelectorAll('.html5-video-player:not(#inline-preview-player)');
        for (const el of candidates) {
            if (el.offsetWidth && el.offsetHeight) return el;
        }
        // 播放器在首次布局前可能没有尺寸，交给可见性监听继续跟踪。
        return preferred || candidates[0] || null;
    }

    function refreshPlayer() {
        const next = document.hidden ? null : findPlayer();
        if (player === next) {
            if (playerVisible) bindPanel();
            return;
        }

        viewport.disconnect();
        playerObserver.disconnect();
        player = next;
        playerVisible = false;
        bindPanel();
        if (player) viewport.observe(player);
    }

    function onMediaChange(event) {
        if (document.hidden || event.target.tagName !== 'VIDEO') return;
        const owner = event.target.closest('.html5-video-player');
        if (!owner || owner.id === 'inline-preview-player') return;
        if (owner !== player) refreshPlayer();
        else syncHudScheduler();
    }

    function init() {
        rebuildMenu();
        refreshPlayer();
        window.addEventListener('yt-navigate-finish', refreshPlayer);
        window.addEventListener('yt-player-updated', refreshPlayer);
        document.addEventListener('visibilitychange', refreshPlayer);
        document.addEventListener('fullscreenchange', syncHudScheduler);
        // 播放器有时会在导航结束后才创建，或在切换 Shorts 时被替换。
        for (const event of ['loadedmetadata', 'play', 'pause', 'ended']) {
            document.addEventListener(event, onMediaChange, true);
        }
        document.addEventListener('contextmenu', event => {
            if (!player?.contains(event.target) && event.target.closest?.('.html5-video-player')) refreshPlayer();
        }, true);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
