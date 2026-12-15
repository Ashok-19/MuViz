/* ═══════════════════════════════════════════════
   VISUALIZER ENGINE — MuViz player orchestrator
   Modes: Cinematic (MuViz WebGL engine),
          Milkdrop (butterchurn), Spectrum (audioMotion)
   Plus playback, queue, lyrics and settings.
   ═══════════════════════════════════════════════ */

(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const TRACK = window.TRACK || {};
    const audioEl = $('audioEl');
    if (!audioEl) return;

    const el = {
        page: $('playerPage'),
        splash: $('splash'),
        splashPlay: $('splashPlay'),
        splashQueue: $('splashQueue'),
        splashHint: $('splashHint'),
        playBtn: $('playBtn'),
        seekBar: $('seekBar'),
        currentTime: $('currentTime'),
        totalTime: $('totalTime'),
        volumeSlider: $('volumeSlider'),
        muteBtn: $('muteBtn'),
        fullscreenBtn: $('fullscreenBtn'),
        hideBarBtn: $('hideBarBtn'),
        showBarBtn: $('showBarBtn'),
        prevTrackBtn: $('prevTrackBtn'),
        nextTrackBtn: $('nextTrackBtn'),
        sceneBtn: $('sceneBtn'),
        queueStatus: $('queueStatus'),
        bottomBar: $('bottomBar'),
        lyricsOverlay: $('lyricsOverlay'),
        lyricsDisplay: $('lyricsDisplay'),
        status: $('lyricsStatus'),
        lyricsBtn: $('lyricsBtn'),
        panel: $('controlPanel'),
        panelToggle: $('panelToggle'),
        panelClose: $('panelClose'),
        sceneHud: $('sceneHud'),
        muvizCanvas: $('muvizCanvas'),
        mdCanvas: $('milkdropCanvas'),
        amContainer: $('spectrumContainer'),
    };

    const SETTINGS_KEY = 'muviz-settings';
    const QUEUE_STORAGE_KEY = 'muviz-play-queue';
    const LYRICS_STATUS_STORAGE_KEY = 'muviz-lyrics-status';
    const AUTOPLAY_KEY = 'muviz-autoplay';
    const MODES = ['cinematic', 'milkdrop', 'spectrum'];

    const MILKDROP_SCRIPTS = [
        'https://cdn.jsdelivr.net/npm/butterchurn@2.6.7/lib/butterchurn.min.js',
        'https://cdn.jsdelivr.net/npm/butterchurn-presets@2.4.7/lib/butterchurnPresets.min.js',
        'https://cdn.jsdelivr.net/npm/butterchurn-presets@2.4.7/lib/butterchurnPresetsExtra.min.js',
        'https://cdn.jsdelivr.net/npm/butterchurn-presets@2.4.7/lib/butterchurnPresetsExtra2.min.js',
        'https://cdn.jsdelivr.net/npm/butterchurn-presets@2.4.7/lib/butterchurnPresetsMD1.min.js',
    ];
    const SPECTRUM_SCRIPTS = [
        'https://cdn.jsdelivr.net/npm/audiomotion-analyzer@4.5.4/dist/index.min.js',
    ];

    const DEFAULT_SETTINGS = {
        mode: 'cinematic',
        scene: null,
        palette: 'auto',
        autoCycle: true,
        cycleSeconds: 40,
        sensitivity: 1,
        bloom: 1,
        postFx: true,
        quality: 'auto',
        volume: 0.8,
        muted: false,
        lyricsOn: false,
        mdAutoCycle: true,
        mdCycleTime: 25,
        mdBlendTime: 2.7,
        mdBeatReactive: false,
        mdQualityProfile: 'high',
        mdFavoritesOnly: false,
        spectrumPreset: 0,
    };

    // ── Utilities ────────────────────────────────

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function readJSON(storage, key, fallback) {
        try {
            const raw = storage.getItem(key);
            if (!raw) return fallback;
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : fallback;
        } catch (_) {
            return fallback;
        }
    }

    function writeJSON(storage, key, value) {
        try {
            storage.setItem(key, JSON.stringify(value));
        } catch (_) {
            // Storage can be unavailable in strict privacy modes.
        }
    }

    const settings = Object.assign({}, DEFAULT_SETTINGS, readJSON(window.localStorage, SETTINGS_KEY, {}));
    let saveTimer = 0;
    function saveSettings() {
        window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => writeJSON(window.localStorage, SETTINGS_KEY, settings), 250);
    }

    const scriptCache = new Map();
    function loadScript(src) {
        if (!scriptCache.has(src)) {
            scriptCache.set(src, new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = src;
                script.async = false;
                script.onload = () => resolve();
                script.onerror = () => {
                    scriptCache.delete(src);
                    reject(new Error('Failed to load ' + src));
                };
                document.head.appendChild(script);
            }));
        }
        return scriptCache.get(src);
    }

    function loadScripts(list) {
        return Promise.all(list.map(loadScript));
    }

    function formatTime(value) {
        if (!Number.isFinite(value) || value < 0) return '0:00';
        const minutes = Math.floor(value / 60);
        const seconds = Math.floor(value % 60);
        return minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
    }

    function setIcon(button, name) {
        const use = button && button.querySelector('use');
        if (use) use.setAttribute('href', '#i-' + name);
    }

    function showStatus(message, timeout = 2600) {
        if (!el.status) return;
        el.status.textContent = message;
        el.status.classList.add('visible');
        window.clearTimeout(showStatus.timer);
        if (timeout > 0) {
            showStatus.timer = window.setTimeout(() => el.status.classList.remove('visible'), timeout);
        }
    }

    function hideStatus() {
        if (el.status) el.status.classList.remove('visible');
    }

    function setRangeFill(input) {
        if (!input) return;
        const min = parseFloat(input.min) || 0;
        const max = parseFloat(input.max) || 1;
        const value = parseFloat(input.value) || 0;
        const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
        input.style.setProperty('--fill', clamp(pct, 0, 100) + '%');
    }

    // ── Audio graph ──────────────────────────────

    const analyzer = window.AudioAnalyzer ? new window.AudioAnalyzer() : null;
    if (analyzer) analyzer.sensitivity = settings.sensitivity;

    const audio = { ctx: null, source: null, gain: null };

    function ensureAudioGraph() {
        if (audio.ctx) return audio.ctx;
        const Ctx = window.AudioContext || window.webkitAudioContext;
        audio.ctx = new Ctx();
        audio.source = audio.ctx.createMediaElementSource(audioEl);
        audio.gain = audio.ctx.createGain();
        audio.source.connect(audio.gain);
        audio.gain.connect(audio.ctx.destination);
        // Volume is applied on the gain node so the visuals keep reacting at any volume.
        audioEl.volume = 1;
        applyVolume();
        if (analyzer) analyzer.attach(audio.ctx, audio.source);
        return audio.ctx;
    }

    async function resumeAudio(timeoutMs = 0) {
        const ctx = ensureAudioGraph();
        if (ctx.state === 'running') return true;
        const resume = ctx.resume().then(() => true, () => false);
        if (!timeoutMs) return resume;
        const timeout = new Promise(resolve => window.setTimeout(() => resolve(false), timeoutMs));
        await Promise.race([resume, timeout]);
        return ctx.state === 'running';
    }

    function applyVolume() {
        const level = settings.muted ? 0 : settings.volume;
        if (audio.gain) {
            audio.gain.gain.setTargetAtTime(level, audio.ctx.currentTime, 0.015);
        } else {
            audioEl.volume = level;
        }
        if (el.volumeSlider) {
            el.volumeSlider.value = settings.muted ? 0 : settings.volume;
            setRangeFill(el.volumeSlider);
        }
        setIcon(el.muteBtn, level > 0 ? 'volume' : 'mute');
        if (el.muteBtn) el.muteBtn.title = level > 0 ? 'Mute (M)' : 'Unmute (M)';
    }

    function setVolume(value) {
        settings.volume = clamp(value, 0, 1);
        settings.muted = settings.volume === 0;
        applyVolume();
        saveSettings();
    }

    function toggleMute() {
        if (settings.muted || settings.volume === 0) {
            settings.muted = false;
            if (settings.volume === 0) settings.volume = 0.6;
        } else {
            settings.muted = true;
        }
        applyVolume();
        saveSettings();
    }

    // ── Engine state ─────────────────────────────

    const engine = {
        mode: 'cinematic',
        renderer: null,
        rendererFailed: false,
        artPalette: null,
        paletteCursor: 0,
        hudTimer: 0,

        // Milkdrop
        milkdrop: null,
        mdLoading: null,
        mdPresets: {},
        mdPresetNames: [],
        mdCatalog: [],
        mdCatalogByIndex: new Map(),
        mdVisible: [],
        mdCurrentIdx: -1,
        mdBadPresetNames: new Set(),
        mdCycleTimer: 0,
        mdAnimFrame: 0,
        mdLastFrame: 0,
        mdLastSwitchAt: 0,
        mdErrorStreak: 0,
        mdLastErrorAt: 0,
        mdContextLost: false,

        // Spectrum
        audioMotion: null,
        amLoading: null,
    };

    // ══════════════════════════════════════════════
    //  CINEMATIC MODE (MuViz WebGL engine)
    // ══════════════════════════════════════════════

    const LIB = window.MUVIZ_SCENE_LIBRARY || { scenes: [], palettes: [] };

    function hexToRgb01(hex) {
        const v = parseInt(String(hex).replace('#', ''), 16) || 0;
        return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
    }

    function setUiAccent(rgb01) {
        if (!rgb01 || !el.page) return;
        // Lift dark accents so UI text stays legible.
        const max = Math.max(rgb01[0], rgb01[1], rgb01[2], 0.001);
        const lift = max < 0.75 ? 0.75 / max : 1;
        const rgb = rgb01.map(c => Math.round(clamp(c * lift, 0, 1) * 255));
        el.page.style.setProperty('--viz-accent-rgb', rgb.join(', '));
        el.page.style.setProperty('--viz-accent', 'rgb(' + rgb.join(', ') + ')');
    }

    // Songs without cover art get a curated palette walk of their own: a
    // start palette and a stride, both hashed from the title, so a song keeps
    // its colours across re-uploads and two songs rarely walk in step.
    function trackHash() {
        let key = String(TRACK.title || '').normalize('NFKC').toLowerCase()
            .replace(/\.(mp3|m4a|wav|flac|ogg|opus|aac)$/, '')
            .replace(/[\s\p{P}\p{S}]+/gu, '');
        if (!key) key = String(TRACK.id || 0);
        let h = 2166136261;
        for (let i = 0; i < key.length; i += 1) {
            h ^= key.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function resolvePaletteColors() {
        const curated = LIB.palettes;
        if (settings.palette === 'art' && engine.artPalette) return engine.artPalette;
        if (settings.palette !== 'auto' && settings.palette !== 'art') {
            const chosen = curated.find(p => p.id === settings.palette);
            if (chosen) return chosen.colors.map(hexToRgb01);
        }
        // Auto: stay on-brand with the album art (alternating its two hue
        // roles between scenes); curated palettes only when there is no art.
        if (engine.artPalette) {
            return engine.paletteCursor % 2 === 1 && engine.artPalette.alt
                ? engine.artPalette.alt
                : engine.artPalette;
        }
        const n = curated.length;
        const h = trackHash();
        // Any odd stride is coprime with an even palette count, so the walk
        // still visits every palette before repeating.
        const stride = n % 2 === 0 ? 1 + 2 * ((h >>> 8) % (n / 2)) : 1 + ((h >>> 8) % (n - 1));
        const pick = curated[(h % n + engine.paletteCursor * stride) % n];
        return pick.colors.map(hexToRgb01);
    }

    function applyPalette(immediate = false) {
        const colors = resolvePaletteColors();
        if (engine.renderer) engine.renderer.setPalette(colors, immediate);
        setUiAccent(colors[2]);
        updatePaletteUI();
    }

    function showSceneHud(name) {
        if (!el.sceneHud) return;
        el.sceneHud.textContent = name;
        el.sceneHud.classList.add('show');
        window.clearTimeout(engine.hudTimer);
        engine.hudTimer = window.setTimeout(() => el.sceneHud.classList.remove('show'), 2400);
    }

    function handleSceneChange(index, def, userInitiated) {
        if (!userInitiated && settings.palette === 'auto') {
            engine.paletteCursor += 1;
            applyPalette(false);
        }
        updateSceneUI(index);
        if (def && engine.mode === 'cinematic') showSceneHud(def.name);
    }

    function handleFrame(features) {
        if (lyrics.active && el.lyricsOverlay) {
            el.lyricsOverlay.style.setProperty('--beat', features.beat.toFixed(3));
        }
    }

    function initRenderer() {
        if (engine.renderer || engine.rendererFailed) return engine.renderer;
        if (!analyzer || !window.MuvizRenderer || !window.MuvizRenderer.isSupported()) {
            engine.rendererFailed = true;
            return null;
        }
        const renderer = new window.MuvizRenderer(el.muvizCanvas, analyzer, {
            autoCycle: settings.autoCycle,
            cycleSeconds: settings.cycleSeconds,
            bloom: settings.bloom,
            postFx: settings.postFx,
            quality: settings.quality,
        });
        if (!renderer.ok) {
            engine.rendererFailed = true;
            return null;
        }
        renderer.isPlaying = () => !audioEl.paused && !audioEl.ended;
        let userScenePick = false;
        renderer.onSceneChange = (index, def) => handleSceneChange(index, def, userScenePick);
        renderer.onFrame = handleFrame;
        engine.renderer = renderer;
        engine.setUserScene = (index) => {
            userScenePick = true;
            renderer.setScene(index);
            userScenePick = false;
        };

        const count = renderer.sceneCount;
        const initial = Number.isInteger(settings.scene) ? clamp(settings.scene, 0, count - 1) : 0;
        userScenePick = true;
        renderer.setScene(initial, true);
        userScenePick = false;
        applyPalette(true);
        updateSceneUI(initial);
        return renderer;
    }

    function loadAlbumArt() {
        if (!TRACK.cover) return;
        const image = new Image();
        image.decoding = 'async';
        image.onload = () => {
            engine.artPalette = window.MuvizRenderer ? window.MuvizRenderer.paletteFromImage(image) : null;
            if (engine.renderer) engine.renderer.setArt(image);
            buildPaletteGrid();
            applyPalette(false);
        };
        image.src = TRACK.cover;
    }

    function selectScene(index) {
        if (!engine.renderer) return;
        settings.scene = index;
        saveSettings();
        engine.setUserScene(index);
    }

    function stepScene(direction) {
        if (!engine.renderer) return;
        const count = engine.renderer.sceneCount;
        selectScene(((engine.renderer.activeScene + direction) % count + count) % count);
    }

    function randomScene() {
        if (!engine.renderer) return;
        const count = engine.renderer.sceneCount;
        let pick = Math.floor(Math.random() * (count - 1));
        if (pick >= engine.renderer.activeScene) pick += 1;
        selectScene(pick);
    }

    function buildSceneGrid() {
        const grid = $('sceneGrid');
        if (!grid) return;
        grid.innerHTML = '';
        LIB.scenes.forEach((scene, index) => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'scene-card';
            card.dataset.scene = String(index);
            card.title = scene.name + ' (' + (index + 1) + ')';
            const glyph = document.createElement('span');
            glyph.className = 'scene-glyph';
            glyph.textContent = scene.icon;
            const label = document.createElement('span');
            label.textContent = scene.name;
            card.append(glyph, label);
            grid.appendChild(card);
        });
        grid.addEventListener('click', event => {
            const card = event.target.closest('.scene-card');
            if (card) selectScene(parseInt(card.dataset.scene, 10));
        });
    }

    function updateSceneUI(index) {
        document.querySelectorAll('.scene-card').forEach(card => {
            card.classList.toggle('active', parseInt(card.dataset.scene, 10) === index);
        });
    }

    function buildPaletteGrid() {
        const grid = $('paletteGrid');
        if (!grid) return;
        const options = [{ id: 'auto', name: 'Auto', auto: true }];
        if (engine.artPalette) {
            options.push({ id: 'art', name: 'Album art', colors: engine.artPalette });
        }
        LIB.palettes.forEach(p => options.push({ id: p.id, name: p.name, colors: p.colors.map(hexToRgb01) }));

        grid.innerHTML = '';
        options.forEach(option => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'palette-chip';
            chip.dataset.palette = option.id;
            const swatch = document.createElement('span');
            swatch.className = 'palette-swatch' + (option.auto ? ' auto' : '');
            if (!option.auto) {
                option.colors.slice(1).forEach(rgb => {
                    const s = document.createElement('span');
                    s.style.background = 'rgb(' + rgb.map(c => Math.round(c * 255)).join(',') + ')';
                    swatch.appendChild(s);
                });
            }
            const label = document.createElement('span');
            label.textContent = option.name;
            chip.append(swatch, label);
            grid.appendChild(chip);
        });
        updatePaletteUI();
    }

    function updatePaletteUI() {
        document.querySelectorAll('.palette-chip').forEach(chip => {
            chip.classList.toggle('active', chip.dataset.palette === settings.palette);
        });
    }

    // ══════════════════════════════════════════════
    //  MILKDROP MODE (butterchurn)
    // ══════════════════════════════════════════════

    function asPresetMap(rawPack) {
        if (!rawPack) return null;
        if (typeof rawPack.getPresets === 'function') return rawPack.getPresets();
        if (rawPack.default && typeof rawPack.default.getPresets === 'function') return rawPack.default.getPresets();
        return typeof rawPack === 'object' ? rawPack : null;
    }

    function mergePresetPack(target, rawPack, prefix) {
        const pack = asPresetMap(rawPack);
        if (!pack) return;
        Object.keys(pack).forEach(name => {
            const finalName = prefix ? prefix + name : name;
            if (!target[finalName]) target[finalName] = pack[name];
        });
    }

    function getMilkdropProfile() {
        return typeof window.getMilkdropQualityProfile === 'function'
            ? window.getMilkdropQualityProfile(settings.mdQualityProfile)
            : { id: 'all', label: 'All', minScore: 0 };
    }

    async function ensureMilkdrop() {
        if (engine.milkdrop) return engine.milkdrop;
        if (!audio.ctx) return null;
        if (!engine.mdLoading) {
            showStatus('Loading Milkdrop presets…', 0);
            engine.mdLoading = loadScripts(MILKDROP_SCRIPTS).then(() => {
                hideStatus();
                return initMilkdrop();
            }).catch(error => {
                engine.mdLoading = null;
                console.warn(error);
                showStatus('Could not load Milkdrop. Check your connection.');
                return null;
            });
        }
        return engine.mdLoading;
    }

    function initMilkdrop() {
        if (engine.milkdrop) return engine.milkdrop;
        const lib = window.butterchurn && (window.butterchurn.createVisualizer ? window.butterchurn : window.butterchurn.default);
        if (!lib || !audio.ctx) return null;

        const canvas = el.mdCanvas;
        sizeMilkdropCanvas();

        if (!canvas.dataset.recoveryBound) {
            canvas.dataset.recoveryBound = '1';
            canvas.addEventListener('webglcontextlost', event => {
                event.preventDefault();
                engine.mdContextLost = true;
                stopMilkdropRender();
            });
            canvas.addEventListener('webglcontextrestored', () => {
                engine.mdContextLost = false;
                engine.milkdrop = null;
                engine.mdLoading = null;
                if (engine.mode === 'milkdrop') ensureMilkdrop().then(syncVisualizerPlayback);
            });
        }

        try {
            engine.milkdrop = lib.createVisualizer(audio.ctx, canvas, {
                width: canvas.width,
                height: canvas.height,
                pixelRatio: 1,
                textureRatio: 1,
            });
            engine.milkdrop.connectAudio(audio.source);
        } catch (error) {
            console.warn('Milkdrop init failed:', error);
            engine.milkdrop = null;
            engine.milkdropFailed = true;
            if (engine.mode === 'milkdrop') setMode('spectrum', false);
            return null;
        }

        const merged = {};
        if (window.butterchurnPresets) mergePresetPack(merged, window.butterchurnPresets, '');
        if (window.butterchurnPresetsExtra) mergePresetPack(merged, window.butterchurnPresetsExtra, '[Extra] ');
        if (window.butterchurnPresetsExtra2) mergePresetPack(merged, window.butterchurnPresetsExtra2, '[Extra2] ');
        if (window.butterchurnPresetsMD1) mergePresetPack(merged, window.butterchurnPresetsMD1, '[MD1] ');

        engine.mdPresets = merged;
        engine.mdPresetNames = Object.keys(merged).sort((a, b) => a.localeCompare(b));
        engine.mdCatalog = typeof window.buildMilkdropCatalog === 'function'
            ? window.buildMilkdropCatalog(engine.mdPresetNames)
            : engine.mdPresetNames.map((name, index) => ({ name, index, score: 50, isFavorite: false }));
        engine.mdCatalogByIndex = new Map(engine.mdCatalog.map(entry => [entry.index, entry]));

        buildMilkdropPresetList();
        const first = pickWeightedPreset(true);
        if (first >= 0) loadMilkdropPreset(first, 0);
        return engine.milkdrop;
    }

    // Butterchurn draws at canvas resolution; keep it within ~2 MP (CSS
    // scales it up) so 4K / HiDPI screens don't multiply GPU memory and heat.
    function sizeMilkdropCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let w = window.innerWidth * dpr;
        let h = window.innerHeight * dpr;
        const scale = Math.min(1, Math.sqrt(2.0e6 / Math.max(1, w * h)));
        w = Math.max(2, Math.round(w * scale));
        h = Math.max(2, Math.round(h * scale));
        el.mdCanvas.width = w;
        el.mdCanvas.height = h;
    }

    function findHealthyPreset(start) {
        const n = engine.mdPresetNames.length;
        for (let i = 1; i <= n; i += 1) {
            const idx = (((start + i) % n) + n) % n;
            if (!engine.mdBadPresetNames.has(engine.mdPresetNames[idx])) return idx;
        }
        return -1;
    }

    function loadMilkdropPreset(index, blendTime) {
        if (!engine.milkdrop || !engine.mdPresetNames.length) return;
        const n = engine.mdPresetNames.length;
        let safe = ((index % n) + n) % n;
        if (engine.mdBadPresetNames.has(engine.mdPresetNames[safe])) safe = findHealthyPreset(safe);
        if (safe < 0) return;
        const name = engine.mdPresetNames[safe];
        try {
            engine.milkdrop.loadPreset(engine.mdPresets[name], blendTime);
            engine.mdCurrentIdx = safe;
            engine.mdLastSwitchAt = performance.now();
        } catch (error) {
            console.warn('Skipping unstable Milkdrop preset:', name, error);
            engine.mdBadPresetNames.add(name);
            const fallback = findHealthyPreset(safe);
            if (fallback >= 0 && fallback !== safe) loadMilkdropPreset(fallback, 0.3);
            return;
        }

        document.querySelectorAll('.md-preset-item').forEach(item => {
            item.classList.toggle('active', parseInt(item.dataset.idx, 10) === safe);
        });
        const active = document.querySelector('.md-preset-item.active');
        if (active && el.panel.classList.contains('open')) active.scrollIntoView({ block: 'nearest' });
        if (engine.mode === 'milkdrop') showSceneHud(name.replace(/^\[[^\]]+\]\s*/, ''));
    }

    function presetPool() {
        if (engine.mdVisible.length) return engine.mdVisible;
        return engine.mdPresetNames.map((_, i) => i);
    }

    function pickWeightedPreset(preferFavorites) {
        let pool = presetPool().filter(i => !engine.mdBadPresetNames.has(engine.mdPresetNames[i]) && i !== engine.mdCurrentIdx);
        if (preferFavorites) {
            const favorites = pool.filter(i => (engine.mdCatalogByIndex.get(i) || {}).isFavorite);
            if (favorites.length) pool = favorites;
        }
        if (!pool.length) return -1;
        const weighted = pool.map(index => {
            const entry = engine.mdCatalogByIndex.get(index);
            const score = entry ? entry.score : 50;
            return { index, weight: Math.max(1, Math.pow((score + 12) / 20, 1.6)) };
        });
        const total = weighted.reduce((sum, item) => sum + item.weight, 0);
        let roll = Math.random() * total;
        for (const item of weighted) {
            roll -= item.weight;
            if (roll <= 0) return item.index;
        }
        return weighted[weighted.length - 1].index;
    }

    function stepMilkdrop(direction) {
        const pool = presetPool();
        if (!pool.length) return;
        const pos = pool.indexOf(engine.mdCurrentIdx);
        const next = pos >= 0 ? (pos + direction + pool.length) % pool.length : 0;
        loadMilkdropPreset(pool[next], settings.mdBlendTime);
        resetMilkdropCycle();
    }

    function randomMilkdrop() {
        const index = pickWeightedPreset(false);
        if (index >= 0) loadMilkdropPreset(index, settings.mdBlendTime);
        resetMilkdropCycle();
    }

    function resetMilkdropCycle() {
        window.clearInterval(engine.mdCycleTimer);
        engine.mdCycleTimer = 0;
        if (settings.mdAutoCycle && !audioEl.paused && engine.mode === 'milkdrop' && engine.milkdrop) {
            engine.mdCycleTimer = window.setInterval(() => {
                const index = pickWeightedPreset(false);
                if (index >= 0) loadMilkdropPreset(index, settings.mdBlendTime);
            }, settings.mdCycleTime * 1000);
        }
    }

    function stopMilkdropRender() {
        if (engine.mdAnimFrame) cancelAnimationFrame(engine.mdAnimFrame);
        engine.mdAnimFrame = 0;
    }

    function renderMilkdrop(now) {
        engine.mdAnimFrame = 0;
        if (engine.mode !== 'milkdrop' || !engine.milkdrop || audioEl.paused || engine.mdContextLost) return;
        const dt = engine.mdLastFrame ? (now - engine.mdLastFrame) / 1000 : 0.016;
        engine.mdLastFrame = now;

        try {
            if (analyzer) {
                const f = analyzer.update(dt, true);
                handleFrame(f);
                // Only switch on strong drops, never more than every ~8s.
                if (settings.mdBeatReactive && f.isBeat && f.kick > 0.55 && now - engine.mdLastSwitchAt > 8000) {
                    const index = pickWeightedPreset(false);
                    if (index >= 0) loadMilkdropPreset(index, Math.max(0.6, settings.mdBlendTime * 0.5));
                    resetMilkdropCycle();
                }
            }
            engine.milkdrop.render();
            engine.mdErrorStreak = 0;
        } catch (error) {
            if (now - engine.mdLastErrorAt > 4000) engine.mdErrorStreak = 0;
            engine.mdLastErrorAt = now;
            engine.mdErrorStreak += 1;
            const name = engine.mdPresetNames[engine.mdCurrentIdx];
            if (name) engine.mdBadPresetNames.add(name);
            console.warn('Milkdrop render error', error);
            const fallback = findHealthyPreset(engine.mdCurrentIdx);
            if (fallback >= 0) loadMilkdropPreset(fallback, 0.3);
            if (engine.mdErrorStreak > 4) return;
        }
        engine.mdAnimFrame = requestAnimationFrame(renderMilkdrop);
    }

    function startMilkdropRender() {
        if (engine.mdAnimFrame || !engine.milkdrop || audioEl.paused) return;
        engine.mdLastFrame = 0;
        engine.mdAnimFrame = requestAnimationFrame(renderMilkdrop);
    }

    function buildMilkdropPresetList() {
        const list = $('mdPresetList');
        const stats = $('mdPresetStats');
        if (!list) return;
        const search = $('mdPresetSearch');
        const filterText = (search ? search.value : '').trim().toLowerCase();
        const profile = getMilkdropProfile();

        engine.mdVisible = [];
        const fragment = document.createDocumentFragment();
        engine.mdCatalog.forEach(entry => {
            if (entry.score < profile.minScore) return;
            if (settings.mdFavoritesOnly && !entry.isFavorite) return;
            if (filterText && !entry.name.toLowerCase().includes(filterText)) return;
            if (engine.mdBadPresetNames.has(entry.name)) return;
            engine.mdVisible.push(entry.index);

            const item = document.createElement('div');
            item.className = 'md-preset-item' + (entry.index === engine.mdCurrentIdx ? ' active' : '');
            item.dataset.idx = String(entry.index);
            item.title = entry.name;
            const name = document.createElement('span');
            name.className = 'md-preset-name';
            name.textContent = entry.name;
            const score = document.createElement('span');
            score.className = 'md-preset-score';
            score.textContent = entry.isFavorite ? '★' : String(entry.score);
            item.append(name, score);
            fragment.appendChild(item);
        });
        list.innerHTML = '';
        list.appendChild(fragment);

        if (stats) {
            stats.textContent = engine.mdCatalog.length
                ? engine.mdVisible.length + ' of ' + engine.mdCatalog.length + ' presets · ' + (profile.label || 'All')
                : 'Presets load when Milkdrop starts playing.';
        }
    }

    // ══════════════════════════════════════════════
    //  SPECTRUM MODE (audioMotion-analyzer)
    // ══════════════════════════════════════════════

    async function ensureSpectrum() {
        if (engine.audioMotion) return engine.audioMotion;
        if (!audio.ctx) return null;
        if (!engine.amLoading) {
            engine.amLoading = loadScripts(SPECTRUM_SCRIPTS).then(initSpectrum).catch(error => {
                engine.amLoading = null;
                console.warn(error);
                showStatus('Could not load the spectrum analyzer.');
                return null;
            });
        }
        return engine.amLoading;
    }

    function initSpectrum() {
        if (engine.audioMotion) return engine.audioMotion;
        if (typeof window.AudioMotionAnalyzer !== 'function' || !audio.ctx) return null;

        const am = new window.AudioMotionAnalyzer(el.amContainer, {
            source: audio.source,
            audioCtx: audio.ctx,
            connectSpeakers: false,
            start: false,
            mode: 2,
            // Must be a built-in name: custom gradients are registered below,
            // after construction.
            gradient: 'classic',
            barSpace: 0.25,
            reflexRatio: 0.3,
            reflexAlpha: 0.2,
            reflexBright: 1,
            showScaleX: false,
            showScaleY: false,
            showBgColor: true,
            bgAlpha: 1,
            overlay: false,
            showPeaks: true,
            smoothing: 0.7,
            fftSize: 8192,
            minFreq: 30,
            maxFreq: 16000,
            weightingFilter: 'D',
            linearAmplitude: true,
            linearBoost: 1.8,
            roundBars: true,
            lineWidth: 2,
            fillAlpha: 0.3,
        });

        const gradients = {
            sunset: ['#f12711', '#f5af19'],
            neon: ['#00f260', '#0575e6', '#a100ff'],
            cyberpunk: ['#ff006e', '#8338ec', '#3a86ff'],
        };
        Object.keys(gradients).forEach(name => {
            const stops = gradients[name];
            am.registerGradient(name, {
                bgColor: '#050510',
                colorStops: stops.map((color, i) => ({ color, pos: i / (stops.length - 1) })),
            });
        });
        // The cinematic palettes double as spectrum gradients (body → light
        // → highlight over their own ground colour).
        const select = $('amGradient');
        (LIB.palettes || []).forEach(palette => {
            const [ground, body, light, highlight] = palette.colors;
            am.registerGradient('pal-' + palette.id, {
                bgColor: ground,
                colorStops: [
                    { color: highlight, pos: 0 },
                    { color: light, pos: 0.35 },
                    { color: body, pos: 1 },
                ],
            });
            if (select && !select.querySelector('option[value="pal-' + palette.id + '"]')) {
                const option = document.createElement('option');
                option.value = 'pal-' + palette.id;
                option.textContent = palette.name;
                select.appendChild(option);
            }
        });
        am.gradient = 'pal-ember';
        engine.audioMotion = am;

        const presets = window.SPECTRUM_PRESETS || [];
        if (presets[settings.spectrumPreset]) applySpectrumPreset(presets[settings.spectrumPreset]);
        markSpectrumPreset(settings.spectrumPreset);
        updateSpectrumUI();
        return am;
    }

    function applySpectrumPreset(preset) {
        const am = engine.audioMotion;
        if (!am || !preset) return;
        ['mode', 'gradient', 'barSpace', 'ledBars', 'lumiBars', 'radial', 'mirror', 'reflexRatio', 'lineWidth', 'fillAlpha', 'splitLayout']
            .forEach(key => {
                if (preset[key] !== undefined) am[key] = preset[key];
            });
        updateSpectrumUI();
    }

    function markSpectrumPreset(index) {
        document.querySelectorAll('#spectrumPresetGrid .preset-card').forEach(card => {
            card.classList.toggle('active', parseInt(card.dataset.spIdx, 10) === index);
        });
    }

    function updateSpectrumUI() {
        const am = engine.audioMotion;
        if (!am) return;
        const setValue = (id, value) => { const e = $(id); if (e) e.value = value; };
        const setChecked = (id, value) => { const e = $(id); if (e) e.checked = !!value; };
        const setText = (id, value) => { const e = $(id + 'Val'); if (e) e.textContent = value; };
        setValue('amGradient', am.gradient);
        setChecked('amLedBars', am.ledBars);
        setChecked('amLumiBars', am.lumiBars);
        setChecked('amRadial', am.radial);
        setValue('amMirror', am.mirror);
        setChecked('amReflect', am.reflexRatio > 0);
        setChecked('amSplitLayout', am.splitLayout);
        setValue('amBarSpace', am.barSpace);
        setText('amBarSpace', Number(am.barSpace).toFixed(2));
        setValue('amLineWidth', am.lineWidth);
        setText('amLineWidth', am.lineWidth);
        setValue('amFillAlpha', am.fillAlpha);
        setText('amFillAlpha', am.fillAlpha);
        document.querySelectorAll('.spectrum-style-btn').forEach(btn => {
            btn.classList.toggle('active', parseInt(btn.dataset.amMode, 10) === am.mode);
        });
    }

    function setAudioMotionRunning(run) {
        const am = engine.audioMotion;
        if (!am) return;
        try {
            if (run) am.start(); else am.stop();
        } catch (error) {
            console.warn('Spectrum state change failed:', error);
        }
    }

    // ══════════════════════════════════════════════
    //  MODE SWITCHING
    // ══════════════════════════════════════════════

    // Cinematic and Milkdrop both draw with WebGL2; Spectrum only needs a 2D
    // canvas, so it is the mode that always works. Probe once and release.
    function webgl2Available() {
        if (engine.webgl2 === undefined) {
            try {
                const gl = document.createElement('canvas').getContext('webgl2');
                engine.webgl2 = !!gl;
                const lose = gl && gl.getExtension('WEBGL_lose_context');
                if (lose) lose.loseContext();
            } catch (_) {
                engine.webgl2 = false;
            }
        }
        return engine.webgl2;
    }

    function setMode(mode, persist = true) {
        const wanted = MODES.includes(mode) ? mode : 'cinematic';
        let next = wanted;
        if (next === 'cinematic' && !initRenderer()) next = 'milkdrop';
        if (next === 'milkdrop' && (!webgl2Available() || engine.milkdropFailed)) next = 'spectrum';
        if (next !== wanted) {
            showStatus(next === 'spectrum'
                ? 'WebGL2 is unavailable here, so Spectrum mode is on'
                : 'Cinematic mode could not start, so Milkdrop is on');
        }
        engine.mode = next;
        // Save only what the listener chose, never a fallback, so a better
        // GPU or browser later gets the real choice back.
        if (persist && next === wanted) {
            settings.mode = next;
            saveSettings();
        }

        el.muvizCanvas.classList.toggle('active', next === 'cinematic');
        el.mdCanvas.classList.toggle('active', next === 'milkdrop');
        el.amContainer.classList.toggle('active', next === 'spectrum');

        $('cinematicControls').hidden = next !== 'cinematic';
        $('milkdropControls').hidden = next !== 'milkdrop';
        $('spectrumControls').hidden = next !== 'spectrum';
        document.querySelectorAll('.mode-btn').forEach(btn => {
            const active = btn.dataset.mode === next;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        if (el.sceneBtn) el.sceneBtn.title = next === 'cinematic' ? 'Next visual (N)' : 'Next preset (N)';

        if (next === 'cinematic') {
            engine.renderer.start();
        } else if (engine.renderer) {
            engine.renderer.stop();
        }

        prepareModeEngine().then(syncVisualizerPlayback);
        syncVisualizerPlayback();
    }

    // Milkdrop and Spectrum need a live AudioContext, which needs a user gesture.
    async function prepareModeEngine() {
        if (!audio.ctx) return;
        if (engine.mode === 'milkdrop') await ensureMilkdrop();
        if (engine.mode === 'spectrum') await ensureSpectrum();
    }

    function syncVisualizerPlayback() {
        const playing = !audioEl.paused && !audioEl.ended;
        setAudioMotionRunning(playing && engine.mode === 'spectrum');
        if (engine.mode === 'milkdrop' && playing) {
            startMilkdropRender();
            if (!engine.mdCycleTimer) resetMilkdropCycle();
        } else {
            stopMilkdropRender();
            window.clearInterval(engine.mdCycleTimer);
            engine.mdCycleTimer = 0;
        }
    }

    function nextVisual() {
        if (engine.mode === 'cinematic') stepScene(1);
        else if (engine.mode === 'milkdrop') stepMilkdrop(1);
        else {
            const presets = window.SPECTRUM_PRESETS || [];
            if (!presets.length) return;
            settings.spectrumPreset = (settings.spectrumPreset + 1) % presets.length;
            applySpectrumPreset(presets[settings.spectrumPreset]);
            markSpectrumPreset(settings.spectrumPreset);
            showSceneHud(presets[settings.spectrumPreset].name);
            saveSettings();
        }
    }

    // ══════════════════════════════════════════════
    //  PLAYBACK
    // ══════════════════════════════════════════════

    let splashOpen = true;

    function hideSplash() {
        if (!splashOpen) return;
        splashOpen = false;
        el.splash.classList.add('hidden');
        el.page.classList.remove('splash-open');
        showControls();
    }

    async function startPlayback() {
        await resumeAudio();
        await prepareModeEngine();
        await audioEl.play();
    }

    async function togglePlayback() {
        if (audioEl.paused || audioEl.ended) {
            try {
                await startPlayback();
                hideSplash();
            } catch (error) {
                console.error('Playback failed:', error);
                const blocked = error && error.name === 'NotAllowedError';
                showStatus(blocked ? 'Click play to start audio' : 'This audio could not be played');
            }
        } else {
            audioEl.pause();
        }
    }

    function getKnownDuration() {
        const media = Number(audioEl.duration);
        if (Number.isFinite(media) && media > 0) return media;
        const meta = Number(TRACK.duration);
        return Number.isFinite(meta) && meta > 0 ? meta : 0;
    }

    let scrubbing = false;

    function syncTimeUI() {
        const duration = getKnownDuration();
        if (duration > 0) {
            el.totalTime.textContent = formatTime(duration);
            el.seekBar.max = duration;
        }
        if (!scrubbing) {
            el.currentTime.textContent = formatTime(audioEl.currentTime);
            el.seekBar.value = audioEl.currentTime || 0;
        }
        setRangeFill(el.seekBar);
    }

    function updatePlayButton() {
        const playing = !audioEl.paused && !audioEl.ended;
        setIcon(el.playBtn, playing ? 'pause' : 'play');
        el.playBtn.dataset.state = playing ? 'playing' : 'paused';
        el.playBtn.title = playing ? 'Pause (Space)' : 'Play (Space)';
        el.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        if ('mediaSession' in navigator) {
            navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
        }
    }

    function seekBy(delta) {
        const duration = getKnownDuration();
        const target = clamp((audioEl.currentTime || 0) + delta, 0, duration || Infinity);
        audioEl.currentTime = target;
        syncTimeUI();
    }

    // ══════════════════════════════════════════════
    //  QUEUE
    // ══════════════════════════════════════════════

    const queue = { tracks: [], index: -1, active: false };

    function initQueue() {
        const stored = readJSON(window.sessionStorage, QUEUE_STORAGE_KEY, {});
        const tracks = Array.isArray(stored.tracks) ? stored.tracks : [];
        const index = tracks.findIndex(track => Number(track.id) === Number(TRACK.id));
        queue.tracks = tracks;
        queue.index = index;
        queue.active = index >= 0 && tracks.length > 1;
        // Did the queue bring us here mid-session? (Read before tryAutoplay clears it.)
        try {
            queue.continuing = window.sessionStorage.getItem(AUTOPLAY_KEY) === String(TRACK.id);
        } catch (_) {
            queue.continuing = false;
        }
    }

    // In a queue, one track that fails to load (deleted file, dead link)
    // must not stall the session: say so briefly and move on, still playing.
    function skipDeadTrack() {
        const target = queue.active && queue.tracks[queue.index + 1];
        if (!target) return false;
        showStatus('This track could not be loaded, skipping to the next one', 2600);
        window.setTimeout(() => {
            try {
                if (queue.continuing || !audioEl.paused) window.sessionStorage.setItem(AUTOPLAY_KEY, String(target.id));
            } catch (_) {
                // Without storage the next track simply waits for a click.
            }
            window.location.href = '/play/' + target.id + '/';
        }, 2200);
        return true;
    }

    function updateQueueUI() {
        const label = queue.active ? (queue.index + 1) + ' of ' + queue.tracks.length : '';
        if (el.queueStatus) el.queueStatus.textContent = label;
        if (el.splashQueue) el.splashQueue.textContent = label ? 'Queue · track ' + label : '';
        const canPrev = queue.active && queue.index > 0;
        const canNext = queue.active && queue.index < queue.tracks.length - 1;
        el.prevTrackBtn.disabled = !canPrev;
        el.nextTrackBtn.disabled = !canNext;
    }

    function navigateQueue(offset) {
        if (!queue.active) return false;
        const target = queue.tracks[queue.index + offset];
        if (!target || Number(target.id) === Number(TRACK.id)) return false;
        try {
            if (!audioEl.paused || audioEl.ended) window.sessionStorage.setItem(AUTOPLAY_KEY, String(target.id));
        } catch (_) {
            // Ignore storage failures; the next track will simply wait for a click.
        }
        window.location.href = '/play/' + target.id + '/';
        return true;
    }

    // ══════════════════════════════════════════════
    //  LYRICS
    // ══════════════════════════════════════════════

    const lyrics = {
        active: false,
        loaded: false,
        loading: null,
        available: null,
        renderer: null,
        rafId: 0,
    };

    try {
        if (window.OpenKaraokeLyricsDisplay && el.lyricsDisplay) {
            lyrics.renderer = new window.OpenKaraokeLyricsDisplay(el.lyricsDisplay);
        }
    } catch (error) {
        console.warn('Lyrics renderer unavailable:', error);
    }

    function cacheLyricsAvailability(available) {
        const cache = readJSON(window.sessionStorage, LYRICS_STATUS_STORAGE_KEY, {});
        cache[String(TRACK.id)] = !!available;
        writeJSON(window.sessionStorage, LYRICS_STATUS_STORAGE_KEY, cache);
    }

    function setLyricsButton(state) {
        if (!el.lyricsBtn) return;
        const available = state === 'ready';
        el.lyricsBtn.disabled = state === 'missing';
        el.lyricsBtn.classList.toggle('active', available && lyrics.active);
        el.lyricsBtn.title = {
            loading: 'Looking for lyrics…',
            ready: lyrics.active ? 'Hide lyrics (L)' : 'Show lyrics (L)',
            missing: 'No synced lyrics found for this track',
        }[state] || 'Lyrics (L)';
    }

    function loadLyrics() {
        if (lyrics.loading) return lyrics.loading;
        if (!lyrics.renderer || !TRACK.lyricsUrl) {
            lyrics.available = false;
            setLyricsButton('missing');
            return Promise.resolve(false);
        }
        setLyricsButton('loading');
        lyrics.loading = fetch(TRACK.lyricsUrl, { headers: { Accept: 'text/plain' } })
            .then(response => (response.ok ? response.text() : ''))
            .then(text => {
                const lrc = (text || '').trim();
                if (!lrc) throw new Error('empty');
                lyrics.renderer.loadSyncedLRC(lrc);
                lyrics.loaded = true;
                lyrics.available = true;
                cacheLyricsAvailability(true);
                setLyricsButton('ready');
                if (settings.lyricsOn) setLyricsActive(true, false);
                return true;
            })
            .catch(() => {
                lyrics.available = false;
                cacheLyricsAvailability(false);
                setLyricsButton('missing');
                return false;
            });
        return lyrics.loading;
    }

    function lyricsTick() {
        if (!lyrics.active) {
            lyrics.rafId = 0;
            return;
        }
        if (lyrics.loaded) lyrics.renderer.update(audioEl.currentTime || 0);
        lyrics.rafId = requestAnimationFrame(lyricsTick);
    }

    function setLyricsActive(active, persist = true) {
        lyrics.active = !!active && lyrics.available === true;
        el.lyricsOverlay.classList.toggle('active', lyrics.active);
        setLyricsButton(lyrics.available === false ? 'missing' : (lyrics.loaded ? 'ready' : 'loading'));
        if (persist) {
            settings.lyricsOn = !!active;
            saveSettings();
        }
        if (lyrics.active && !lyrics.rafId) {
            lyrics.renderer.update(audioEl.currentTime || 0);
            lyrics.rafId = requestAnimationFrame(lyricsTick);
        }
    }

    async function toggleLyrics() {
        if (lyrics.available === false) {
            showStatus('No synced lyrics found for this track');
            return;
        }
        if (!lyrics.loaded) {
            showStatus('Loading lyrics…', 0);
            const ok = await loadLyrics();
            hideStatus();
            if (!ok) {
                showStatus('No synced lyrics found for this track');
                return;
            }
        }
        setLyricsActive(!lyrics.active);
    }

    // ══════════════════════════════════════════════
    //  CHROME (controls visibility, panel, fullscreen)
    // ══════════════════════════════════════════════

    let hideTimer = 0;
    let pointerOverChrome = false;
    let barHidden = false;

    function panelOpen() {
        return el.panel.classList.contains('open');
    }

    function showControls() {
        el.page.classList.add('controls-visible');
        window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => {
            if (!audioEl.paused && !pointerOverChrome && !panelOpen() && !splashOpen) {
                el.page.classList.remove('controls-visible');
            }
        }, 2800);
    }

    function setBarHidden(hidden) {
        barHidden = !!hidden;
        el.bottomBar.classList.toggle('hidden-bar', barHidden);
        el.showBarBtn.hidden = !barHidden;
        el.showBarBtn.classList.toggle('visible', barHidden);
    }

    function setPanelOpen(open) {
        el.panel.classList.toggle('open', open);
        el.panelToggle.classList.toggle('active', open);
        if (open) showControls();
    }

    function toggleFullscreen() {
        if (!document.fullscreenElement) {
            (el.page.requestFullscreen ? el.page.requestFullscreen() : Promise.reject()).catch(() => {});
        } else {
            document.exitFullscreen().catch(() => {});
        }
    }

    // ══════════════════════════════════════════════
    //  BINDINGS
    // ══════════════════════════════════════════════

    function bindSlider(id, format, onInput) {
        const input = $(id);
        const label = $(id + 'Val');
        if (!input) return;
        const render = () => { if (label) label.textContent = format(parseFloat(input.value)); };
        render();
        input.addEventListener('input', () => {
            render();
            onInput(parseFloat(input.value));
        });
    }

    function bindToggle(id, onChange) {
        const input = $(id);
        if (input) input.addEventListener('change', () => onChange(input.checked));
    }

    function bindSelect(id, onChange) {
        const input = $(id);
        if (input) input.addEventListener('change', () => onChange(input.value));
    }

    function applyCinematicOptions() {
        if (engine.renderer) {
            engine.renderer.setOptions({
                autoCycle: settings.autoCycle,
                cycleSeconds: settings.cycleSeconds,
                bloom: settings.bloom,
                postFx: settings.postFx,
                quality: settings.quality,
            });
        }
        if (analyzer) analyzer.sensitivity = settings.sensitivity;
        saveSettings();
    }

    function bindPanel() {
        const gpu = webgl2Available();
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.addEventListener('click', () => setMode(btn.dataset.mode));
            if (!gpu && btn.dataset.mode !== 'spectrum') {
                btn.disabled = true;
                btn.title = 'Needs WebGL2, which this browser or GPU does not provide';
            }
        });

        // Cinematic
        buildSceneGrid();
        buildPaletteGrid();
        $('paletteGrid').addEventListener('click', event => {
            const chip = event.target.closest('.palette-chip');
            if (!chip) return;
            settings.palette = chip.dataset.palette;
            saveSettings();
            applyPalette(false);
        });

        $('cxAutoCycle').checked = settings.autoCycle;
        $('cxCycle').value = settings.cycleSeconds;
        $('cxSensitivity').value = settings.sensitivity;
        $('cxBloom').value = settings.bloom;
        $('cxPostFx').checked = settings.postFx;
        $('cxQuality').value = settings.quality;

        bindToggle('cxAutoCycle', value => { settings.autoCycle = value; applyCinematicOptions(); });
        bindSlider('cxCycle', v => v + 's', value => { settings.cycleSeconds = value; applyCinematicOptions(); });
        bindSlider('cxSensitivity', v => v.toFixed(2), value => { settings.sensitivity = value; applyCinematicOptions(); });
        bindSlider('cxBloom', v => v.toFixed(2), value => { settings.bloom = value; applyCinematicOptions(); });
        bindToggle('cxPostFx', value => { settings.postFx = value; applyCinematicOptions(); });
        bindSelect('cxQuality', value => { settings.quality = value; applyCinematicOptions(); });

        // Milkdrop
        const search = $('mdPresetSearch');
        let searchTimer = 0;
        search.addEventListener('input', () => {
            window.clearTimeout(searchTimer);
            searchTimer = window.setTimeout(buildMilkdropPresetList, 120);
        });
        $('mdQualityProfile').value = settings.mdQualityProfile;
        $('mdFavoritesOnly').checked = settings.mdFavoritesOnly;
        $('mdAutoCycle').checked = settings.mdAutoCycle;
        $('mdCycleTime').value = settings.mdCycleTime;
        $('mdBlendTime').value = settings.mdBlendTime;
        $('mdBeatReactive').checked = settings.mdBeatReactive;

        bindSelect('mdQualityProfile', value => { settings.mdQualityProfile = value; saveSettings(); buildMilkdropPresetList(); });
        bindToggle('mdFavoritesOnly', value => { settings.mdFavoritesOnly = value; saveSettings(); buildMilkdropPresetList(); });
        bindToggle('mdAutoCycle', value => { settings.mdAutoCycle = value; saveSettings(); resetMilkdropCycle(); });
        bindToggle('mdBeatReactive', value => { settings.mdBeatReactive = value; saveSettings(); });
        bindSlider('mdCycleTime', v => v + 's', value => { settings.mdCycleTime = value; saveSettings(); resetMilkdropCycle(); });
        bindSlider('mdBlendTime', v => v.toFixed(1) + 's', value => { settings.mdBlendTime = value; saveSettings(); });
        $('mdPresetList').addEventListener('click', event => {
            const item = event.target.closest('.md-preset-item');
            if (!item) return;
            loadMilkdropPreset(parseInt(item.dataset.idx, 10), settings.mdBlendTime);
            resetMilkdropCycle();
        });
        buildMilkdropPresetList();

        // Spectrum
        const presetGrid = $('spectrumPresetGrid');
        (window.SPECTRUM_PRESETS || []).forEach((preset, index) => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'preset-card';
            card.dataset.spIdx = String(index);
            card.textContent = preset.name;
            presetGrid.appendChild(card);
        });
        presetGrid.addEventListener('click', event => {
            const card = event.target.closest('.preset-card');
            if (!card) return;
            settings.spectrumPreset = parseInt(card.dataset.spIdx, 10);
            saveSettings();
            markSpectrumPreset(settings.spectrumPreset);
            applySpectrumPreset(window.SPECTRUM_PRESETS[settings.spectrumPreset]);
        });
        document.querySelectorAll('.spectrum-style-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!engine.audioMotion) return;
                engine.audioMotion.mode = parseInt(btn.dataset.amMode, 10);
                updateSpectrumUI();
            });
        });
        const am = fn => value => { if (engine.audioMotion) fn(engine.audioMotion, value); };
        bindSelect('amGradient', am((a, v) => { a.gradient = v; }));
        bindToggle('amLedBars', am((a, v) => { a.ledBars = v; }));
        bindToggle('amLumiBars', am((a, v) => { a.lumiBars = v; }));
        bindToggle('amRadial', am((a, v) => { a.radial = v; }));
        bindToggle('amReflect', am((a, v) => { a.reflexRatio = v ? 0.3 : 0; }));
        bindToggle('amSplitLayout', am((a, v) => { a.splitLayout = v; }));
        bindSelect('amMirror', am((a, v) => { a.mirror = parseInt(v, 10); }));
        bindSlider('amBarSpace', v => v.toFixed(2), am((a, v) => { a.barSpace = v; }));
        bindSlider('amLineWidth', v => String(v), am((a, v) => { a.lineWidth = v; }));
        bindSlider('amFillAlpha', v => String(v), am((a, v) => { a.fillAlpha = v; }));

        el.panelToggle.addEventListener('click', () => setPanelOpen(!panelOpen()));
        el.panelClose.addEventListener('click', () => setPanelOpen(false));
    }

    function bindPlayer() {
        el.playBtn.addEventListener('click', togglePlayback);
        el.splash.addEventListener('click', togglePlayback);
        el.prevTrackBtn.addEventListener('click', () => navigateQueue(-1));
        el.nextTrackBtn.addEventListener('click', () => navigateQueue(1));
        el.sceneBtn.addEventListener('click', nextVisual);
        el.lyricsBtn.addEventListener('click', toggleLyrics);
        el.fullscreenBtn.addEventListener('click', toggleFullscreen);
        el.hideBarBtn.addEventListener('click', () => setBarHidden(true));
        el.showBarBtn.addEventListener('click', () => { setBarHidden(false); showControls(); });
        el.muteBtn.addEventListener('click', toggleMute);

        el.volumeSlider.addEventListener('input', () => setVolume(parseFloat(el.volumeSlider.value)));

        el.seekBar.addEventListener('pointerdown', () => { scrubbing = true; });
        el.seekBar.addEventListener('input', () => {
            el.currentTime.textContent = formatTime(parseFloat(el.seekBar.value));
            setRangeFill(el.seekBar);
            if (!scrubbing) audioEl.currentTime = parseFloat(el.seekBar.value);
        });
        el.seekBar.addEventListener('change', () => {
            audioEl.currentTime = parseFloat(el.seekBar.value);
            scrubbing = false;
        });
        window.addEventListener('pointerup', () => {
            if (scrubbing) {
                audioEl.currentTime = parseFloat(el.seekBar.value);
                scrubbing = false;
            }
        });

        audioEl.addEventListener('play', () => { updatePlayButton(); syncVisualizerPlayback(); showControls(); });
        audioEl.addEventListener('pause', () => { updatePlayButton(); syncVisualizerPlayback(); showControls(); });
        audioEl.addEventListener('ended', () => {
            updatePlayButton();
            syncVisualizerPlayback();
            if (!navigateQueue(1)) showControls();
        });
        ['loadedmetadata', 'durationchange', 'timeupdate', 'seeked'].forEach(name => {
            audioEl.addEventListener(name, syncTimeUI);
        });
        // A failing <source> child fires 'error' on itself, not on <audio>
        // (audio.error stays null), so listen on the last source as well.
        let loadFailed = false;
        const onLoadError = () => {
            if (loadFailed) return;
            loadFailed = true;
            if (skipDeadTrack()) return;
            showStatus('This audio source could not be loaded', 6000);
            if (el.splashHint) el.splashHint.textContent = 'Audio failed to load. Go back and try another file or link.';
        };
        audioEl.addEventListener('error', onLoadError);
        const sources = audioEl.querySelectorAll('source');
        if (sources.length) sources[sources.length - 1].addEventListener('error', onLoadError);
        // A fast 404 can fail before this script runs; its trace is a media
        // element with no usable source and nothing loaded.
        window.setTimeout(() => {
            if (audioEl.networkState === HTMLMediaElement.NETWORK_NO_SOURCE && audioEl.readyState === 0) onLoadError();
        }, 1200);

        document.addEventListener('fullscreenchange', () => {
            const fs = !!document.fullscreenElement;
            setIcon(el.fullscreenBtn, fs ? 'shrink' : 'expand');
            el.fullscreenBtn.title = fs ? 'Exit fullscreen (F)' : 'Fullscreen (F)';
        });

        el.page.addEventListener('pointermove', showControls);
        el.page.addEventListener('pointerdown', showControls);
        [el.bottomBar, el.panel].forEach(node => {
            node.addEventListener('pointerenter', () => { pointerOverChrome = true; });
            node.addEventListener('pointerleave', () => { pointerOverChrome = false; showControls(); });
        });
        // Double-click on the visuals toggles fullscreen.
        [el.muvizCanvas, el.mdCanvas, el.amContainer].forEach(node => {
            node.addEventListener('dblclick', toggleFullscreen);
        });

        window.addEventListener('resize', () => {
            if (!engine.milkdrop) return;
            sizeMilkdropCanvas();
            try {
                engine.milkdrop.setRendererSize(el.mdCanvas.width, el.mdCanvas.height);
            } catch (error) {
                console.warn('Milkdrop resize failed:', error);
            }
        });

        document.addEventListener('keydown', onKeyDown);
    }

    function onKeyDown(event) {
        const target = event.target;
        const tag = target && target.tagName;
        if (tag === 'INPUT' && target.type !== 'range' && target.type !== 'checkbox') return;
        if (tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (event.metaKey || event.ctrlKey || event.altKey) return;

        const key = event.key;
        let handled = true;
        switch (key) {
            case ' ':
            case 'k':
            case 'K':
                togglePlayback();
                break;
            case 'f':
            case 'F':
                toggleFullscreen();
                break;
            case 'h':
            case 'H':
                setBarHidden(!barHidden);
                break;
            case 'l':
            case 'L':
                toggleLyrics();
                break;
            case 'm':
            case 'M':
                toggleMute();
                break;
            case 'c':
            case 'C':
                setPanelOpen(!panelOpen());
                break;
            case 'Escape':
                if (panelOpen()) setPanelOpen(false); else handled = false;
                break;
            case 'n':
            case 'N':
                nextVisual();
                break;
            case 'p':
            case 'P':
                if (engine.mode === 'cinematic') stepScene(-1);
                else if (engine.mode === 'milkdrop') stepMilkdrop(-1);
                break;
            case 'r':
            case 'R':
                if (engine.mode === 'cinematic') randomScene();
                else if (engine.mode === 'milkdrop') randomMilkdrop();
                break;
            case 'b':
            case 'B':
                settings.mdBeatReactive = !settings.mdBeatReactive;
                $('mdBeatReactive').checked = settings.mdBeatReactive;
                saveSettings();
                showStatus('Switch on drops: ' + (settings.mdBeatReactive ? 'on' : 'off'));
                break;
            case '[':
                navigateQueue(-1);
                break;
            case ']':
                navigateQueue(1);
                break;
            case 'ArrowLeft':
                seekBy(-5);
                break;
            case 'ArrowRight':
                seekBy(5);
                break;
            case 'ArrowUp':
                setVolume(settings.volume + 0.05);
                break;
            case 'ArrowDown':
                setVolume(settings.volume - 0.05);
                break;
            default:
                if (/^[1-9]$/.test(key) && engine.mode === 'cinematic' && engine.renderer) {
                    const index = parseInt(key, 10) - 1;
                    if (index < engine.renderer.sceneCount) selectScene(index);
                    else handled = false;
                } else {
                    handled = false;
                }
        }
        if (handled) {
            event.preventDefault();
            if (target && target.blur && tag !== 'BODY') target.blur();
        }
    }

    function setupMediaSession() {
        if (!('mediaSession' in navigator)) return;
        try {
            const artwork = TRACK.cover ? [{ src: new URL(TRACK.cover, window.location.href).href, sizes: '512x512' }] : [];
            navigator.mediaSession.metadata = new window.MediaMetadata({
                title: TRACK.title || 'Untitled',
                artist: TRACK.artist || '',
                album: TRACK.album || 'MuViz',
                artwork,
            });
            const handlers = {
                play: () => { if (audioEl.paused) togglePlayback(); },
                pause: () => audioEl.pause(),
                previoustrack: () => navigateQueue(-1),
                nexttrack: () => navigateQueue(1),
                seekbackward: () => seekBy(-10),
                seekforward: () => seekBy(10),
                seekto: details => { if (Number.isFinite(details.seekTime)) audioEl.currentTime = details.seekTime; },
            };
            Object.keys(handlers).forEach(action => {
                try {
                    navigator.mediaSession.setActionHandler(action, handlers[action]);
                } catch (_) {
                    // Unsupported action in this browser.
                }
            });
        } catch (_) {
            // Media Session is a progressive enhancement.
        }
    }

    // Continue a queue without an extra click when the browser allows it.
    async function tryAutoplay() {
        let wanted = false;
        try {
            wanted = window.sessionStorage.getItem(AUTOPLAY_KEY) === String(TRACK.id);
            window.sessionStorage.removeItem(AUTOPLAY_KEY);
        } catch (_) {
            wanted = false;
        }
        if (!wanted) return;
        try {
            const running = await resumeAudio(500);
            if (!running) return;
            await prepareModeEngine();
            await audioEl.play();
            hideSplash();
        } catch (_) {
            // Autoplay blocked: the splash stays up and waits for a click.
        }
    }

    function bootstrap() {
        el.page.classList.add('splash-open');
        initQueue();
        updateQueueUI();
        bindPanel();
        bindPlayer();
        applyVolume();
        updatePlayButton();
        syncTimeUI();
        setupMediaSession();

        setMode(MODES.includes(settings.mode) ? settings.mode : 'cinematic', false);
        loadAlbumArt();

        // Lyrics resolve in the background; they never block playback.
        const cachedLyrics = readJSON(window.sessionStorage, LYRICS_STATUS_STORAGE_KEY, {})[String(TRACK.id)];
        if (cachedLyrics === false) {
            lyrics.available = false;
            setLyricsButton('missing');
        }
        loadLyrics();

        tryAutoplay();
    }

    bootstrap();

    // Handy for debugging from the devtools console.
    window.__muviz = { engine, analyzer, settings, audio };
})();
