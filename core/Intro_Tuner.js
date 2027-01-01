/* Intro_Tuner.js
   Temporary floating panel for tuning every value used by the intro:
   L-corner opening, camera orbit, ground wave, sky reveal, grid/world look, and
   sequence jumps. Hidden by default: press F2 to show/hide it (works with or
   without Dev Mode). Drag the header to move it.
*/

(function () {
    const CAMERA_STORAGE_KEY = 'blankCanvasIntroTunerCameraV3';
    const LEGACY_CAMERA_STORAGE_KEYS = ['blankCanvasIntroTunerCameraV2', 'blankCanvasIntroTunerCamera'];
    const OPENING_STORAGE_KEY = 'blankCanvasIntroTunerOpeningV1';

    const DEFAULT_CAMERA = Object.freeze({
        startY: 7.5,
        endY: 40.0,
        endRadius: 50.0,
        startAngle: Math.PI / 2,
        startSpinPeriod: 4.0,
        endSpinPeriod: 50.0,
        moveSpeedMultiplier: 2.1,
        panUpAngle: Math.PI / 2,
        cameraStartDelay: 0.0,
        groundStartDelay: 0.0,
        menuRevealProgress: 0.5,
        enterDuration: 1.2
    });

    const DEFAULT_OPENING = Object.freeze({
        popIn: 0.01,
        hold: 0.095,
        popOut: 0.105,
        gap: 0.05,
        popIn2: 0.5,
        open: 0.36,
        windowLag: 0.06,
        groundFade: 0.6,
        cornerSize: 10,
        exitOvershoot: 2
    });

    const DEFAULT_INTRO_ANIMATION = Object.freeze({
        duration: 7.0,
        expPower: 20.0,
        endRadius: 1500,
        waveReach: 1.0,
        plusStart: 0.004,
        plusGrow: 0.025,
        lineStart: 0.006,
        lineGrow: 0.04,
        skyStart: 0.30,
        skyEnd: 0.88,
        skyDuration: 2.5,
        skyEase: 1.6,
        skyFeather: 0.055,
        skyTileSize: 1.0,
        skyFloat: 0.35,
        skyWave: 0.25,
        transitionStart: 0.65,
        transitionEnd: 0.95
    });

    const DEFAULT_GRID = Object.freeze({
        gridTransition: 0.0,
        textureSize: 20,
        gridSpacing: 20,
        gridCrossLength: 9.2,
        gridCrossWidth: 1.2,
        gridBarWidth: 0.6,
        gridMatchedToTexture: true,
        gridFadeStart: 0.25,
        gridFadeEnd: 0.8,
        fogEnabled: true,
        fogDensity: 0.00005
    });

    const DEFAULT_CHAT_FADE = 0.62;

    // --- Field definitions -------------------------------------------------
    const OPENING_FIELDS = [
        { key: 'popIn', label: 'Pop In (s)', min: 0.01, max: 2, step: 0.005, digits: 3 },
        { key: 'hold', label: 'Hold (s)', min: 0, max: 2, step: 0.005, digits: 3 },
        { key: 'popOut', label: 'Pop Out (s)', min: 0.01, max: 2, step: 0.005, digits: 3 },
        { key: 'gap', label: 'Gap (s)', min: 0, max: 2, step: 0.005, digits: 3 },
        { key: 'popIn2', label: 'Pop In 2 (s)', min: 0.01, max: 2, step: 0.005, digits: 3 },
        { key: 'open', label: 'Window Open (s)', min: 0.05, max: 4, step: 0.005, digits: 3 },
        { key: 'windowLag', label: 'Window Lag (s)', min: 0, max: 0.5, step: 0.005, digits: 3 },
        { key: 'groundFade', label: 'Ground Fade (s)', min: 0, max: 3, step: 0.01, digits: 2 },
        { key: 'cornerSize', label: 'Corner Size (%)', min: 2, max: 30, step: 0.5, digits: 1 },
        { key: 'exitOvershoot', label: 'Exit Overshoot (×)', min: 1, max: 3, step: 0.02, digits: 2 }
    ];

    const CAMERA_FIELDS = [
        { key: 'startY', label: 'Start Height', min: 0.5, max: 30, step: 0.5, digits: 2 },
        { key: 'endY', label: 'End Height', min: 1, max: 150, step: 1, digits: 1 },
        { key: 'endRadius', label: 'End Radius', min: 0, max: 400, step: 1, digits: 1 },
        {
            key: 'startAngle', label: 'Start Angle (°)', min: 0, max: 360, step: 1, digits: 1,
            toUi: (rad) => rad * 180 / Math.PI,
            fromUi: (deg) => deg * Math.PI / 180
        },
        { key: 'startSpinPeriod', label: 'Start Spin Period (s)', min: 1, max: 300, step: 0.5, digits: 1 },
        { key: 'endSpinPeriod', label: 'End Spin Period (s)', min: 1, max: 300, step: 0.5, digits: 1 },
        { key: 'moveSpeedMultiplier', label: 'Travel Speed ×', min: 0.1, max: 6, step: 0.05, digits: 2 },
        {
            key: 'panUpAngle', label: 'Pan Up (°)', min: 0, max: 180, step: 1, digits: 1,
            toUi: (rad) => rad * 180 / Math.PI,
            fromUi: (deg) => deg * Math.PI / 180
        },
        { key: 'cameraStartDelay', label: 'Camera Hold (s)', min: 0, max: 5, step: 0.05, digits: 2 },
        { key: 'groundStartDelay', label: 'Ground Delay (s)', min: 0, max: 5, step: 0.05, digits: 2 },
        { key: 'menuRevealProgress', label: 'Menu Reveal At', min: 0, max: 1, step: 0.01, digits: 2 },
        { key: 'enterDuration', label: 'Enter Duration (s)', min: 0.1, max: 5, step: 0.05, digits: 2 }
    ];

    const GROUND_WAVE_FIELDS = [
        { key: 'duration', label: 'Base Duration (s)', min: 0.5, max: 30, step: 0.25, digits: 2 },
        { key: 'expPower', label: 'Wave Ease Power', min: 1, max: 40, step: 0.5, digits: 2 },
        { key: 'endRadius', label: 'Wave Radius', min: 50, max: 4000, step: 50, digits: 0 },
        { key: 'waveReach', label: 'Wave Reach', min: 0.05, max: 1, step: 0.01, digits: 2 },
        { key: 'plusStart', label: 'Plus Appear', min: 0, max: 0.2, step: 0.001, digits: 3 },
        { key: 'plusGrow', label: 'Plus Grow', min: 0.005, max: 0.3, step: 0.005, digits: 3 },
        { key: 'lineStart', label: 'Line Delay', min: 0, max: 0.2, step: 0.001, digits: 3 },
        { key: 'lineGrow', label: 'Line Grow', min: 0.005, max: 0.3, step: 0.005, digits: 3 },
        { key: 'transitionStart', label: '2D Fade Start', min: 0, max: 0.95, step: 0.01, digits: 2 },
        { key: 'transitionEnd', label: '2D Fade End', min: 0.05, max: 1, step: 0.01, digits: 2 }
    ];

    const SKY_FIELDS = [
        { key: 'skyStart', label: 'Sky Scan Start', min: 0, max: 0.9, step: 0.01, digits: 2 },
        { key: 'skyEnd', label: 'Sky Scan End', min: 0.05, max: 1, step: 0.01, digits: 2 },
        { key: 'skyDuration', label: 'Sky Duration ×', min: 0.25, max: 5, step: 0.05, digits: 2 },
        { key: 'skyEase', label: 'Scan Ease', min: 0.1, max: 5, step: 0.1, digits: 2 },
        { key: 'skyFeather', label: 'Scan Softness', min: 0.005, max: 0.3, step: 0.005, digits: 3 },
        { key: 'skyTileSize', label: 'Sky Square Size', min: 0.5, max: 3, step: 0.05, digits: 2 },
        { key: 'skyFloat', label: 'Square Float', min: 0, max: 1, step: 0.01, digits: 2 },
        { key: 'skyWave', label: 'Sky Row Wave', min: 0, max: 1, step: 0.05, digits: 2 }
    ];

    const GRID_FIELDS = [
        { key: 'textureSize', label: 'Grid Tile Size', min: 4, max: 100, step: 1, digits: 0 },
        { key: 'gridCrossLength', label: 'Cross Length', min: 0.5, max: 30, step: 0.1, digits: 1 },
        { key: 'gridCrossWidth', label: 'Cross Width', min: 0.1, max: 8, step: 0.1, digits: 1 },
        { key: 'gridBarWidth', label: 'Line Width', min: 0.05, max: 5, step: 0.05, digits: 2 },
        { key: 'gridTransition', label: 'Final 2D Mix', min: 0, max: 1, step: 0.01, digits: 2 },
        { key: 'gridFadeStart', label: 'Fade Start', min: 0.005, max: 0.25, step: 0.005, digits: 3 },
        { key: 'gridFadeEnd', label: 'Fade End', min: 0.02, max: 0.8, step: 0.005, digits: 3 },
        { key: 'fogDensity', label: 'Fog Density', min: 0, max: 0.02, step: 0.00005, digits: 5 }
    ];

    const CHAT_FIELDS = [
        { key: 'chatFade', label: 'End Fade Strength (0–1)', min: 0, max: 1, step: 0.01, digits: 2 }
    ];

    // --- State -------------------------------------------------------------
    let initialized = false;
    let panel, bodyElement, footerElement;
    let dragState = null;
    let statusTimer = null;
    const allRows = [];
    const rowsByKey = new Map();

    function registerRow(key, entry) {
        allRows.push(entry);
        if (!rowsByKey.has(key)) rowsByKey.set(key, []);
        rowsByKey.get(key).push(entry);
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function finiteNumber(value, fallback) {
        if (value === undefined || value === null || value === '') return fallback;
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : fallback;
    }

    function formatNumber(value, digits) {
        return Number(value).toFixed(digits);
    }

    function getOpeningConfig() {
        return window.PRE_INTRO_OPENING || window.PRE_INTRO_TIMING || null;
    }

    function getOpeningValue(field) {
        const cfg = getOpeningConfig();
        const raw = Number(cfg ? cfg[field.key] : NaN);
        return field.toUi ? field.toUi(raw) : raw;
    }

    function setOpeningValue(field, uiValue) {
        const cfg = getOpeningConfig();
        if (!cfg) return;
        const raw = field.fromUi ? field.fromUi(uiValue) : uiValue;
        cfg[field.key] = raw;
    }

    function getCameraValue(field) {
        const raw = Number(window.INTRO_CAMERA[field.key]);
        return field.toUi ? field.toUi(raw) : raw;
    }

    function setCameraValue(field, uiValue) {
        const raw = field.fromUi ? field.fromUi(uiValue) : uiValue;
        window.INTRO_CAMERA[field.key] = raw;
    }

    function getIntroValue(field) {
        const cfg = window.gameSettings.introAnimation || {};
        return Number(cfg[field.key]);
    }

    function setIntroValue(field, value) {
        if (!window.gameSettings.introAnimation) window.gameSettings.introAnimation = {};
        window.gameSettings.introAnimation[field.key] = value;
    }

    function getGridValue(field) {
        return Number(window.gameSettings[field.key]);
    }

    function setGridValue(field, value) {
        window.gameSettings[field.key] = value;
    }

    function getChatFadeValue() {
        const raw = Number(window.gameSettings.chatFade);
        return Number.isFinite(raw) ? clamp(raw, 0, 1) : DEFAULT_CHAT_FADE;
    }

    function setChatFadeValue(value) {
        window.gameSettings.chatFade = clamp(value, 0, 1);
    }

    function applyChatChange() {
        if (window.refreshChatFade) window.refreshChatFade();
        if (window.saveSettings) window.saveSettings();
    }

    // --- Live application --------------------------------------------------
    function getGridUniforms() {
        return window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
    }

    function applyCameraChange(changedKey) {
        try {
            localStorage.setItem(CAMERA_STORAGE_KEY, JSON.stringify(window.INTRO_CAMERA));
        } catch (e) { }

        // A ground lead-in can still be adjusted while it has not started yet.
        if (changedKey === 'groundStartDelay') {
            const seq = window.introSequence;
            if (seq && (seq.phase === 'intro' || seq.phase === 'menu') && !seq.groundStarted) {
                const delay = Math.max(0, finiteNumber(window.INTRO_CAMERA.groundStartDelay, 0));
                seq.groundDelay = delay;
                seq.duration = Math.max(0, seq.baseDuration || 0) + delay;
                if (seq.elapsed >= delay) {
                    seq.groundStarted = true;
                    if (window.__introState) window.__introState.active = true;
                }
            }
        }
    }

    function applyOpeningChange() {
        const cfg = getOpeningConfig();
        if (!cfg) return;
        try {
            localStorage.setItem(OPENING_STORAGE_KEY, JSON.stringify(cfg));
        } catch (e) { }
    }

    function syncSequenceDuration(totalDuration) {
        const seq = window.introSequence;
        if (!seq) return;
        if (seq.phase === 'intro' || seq.phase === 'menu') {
            seq.baseDuration = totalDuration;
            seq.duration = totalDuration + Math.max(0, Number(seq.groundDelay) || 0);
        }
    }

    function applyIntroAnimationLive(changedKey) {
        const gs = window.gameSettings;
        const a = gs.introAnimation || {};
        const u = getGridUniforms();

        const endRadius = Math.max(10, finiteNumber(a.endRadius, 1500));
        const waveReach = clamp(finiteNumber(a.waveReach, 1), 0.05, 1);
        if (u) {
            u.uIntroEndRadius.value = endRadius;
            u.uIntroPower.value = Math.max(1.01, finiteNumber(a.expPower, 20));
            u.uIntroWaveRadius.value = endRadius * waveReach;
            u.uPlusStart.value = Math.max(0, finiteNumber(a.plusStart, 0));
            u.uPlusGrow.value = Math.max(0.005, finiteNumber(a.plusGrow, 0.025));
            u.uLineStart.value = Math.max(0, finiteNumber(a.lineStart, 0));
            u.uLineGrow.value = Math.max(0.01, finiteNumber(a.lineGrow, 0.04));
        }

        const st = window.__introState;
        if (st) {
            st.baseDuration = Math.max(0.5, finiteNumber(a.duration, 5));
            st.power = Math.max(1.01, finiteNumber(a.expPower, 20));
            st.endRadius = endRadius;
            st.plusStart = Math.max(0, finiteNumber(a.plusStart, 0));
            st.plusGrow = Math.max(0.005, finiteNumber(a.plusGrow, 0.025));
            st.lineStart = Math.max(0, finiteNumber(a.lineStart, 0));
            st.lineGrow = Math.max(0.01, finiteNumber(a.lineGrow, 0.04));
            st.skyStart = clamp(finiteNumber(a.skyStart, 0.30), 0, 0.9);
            st.skyEnd = clamp(finiteNumber(a.skyEnd, 0.88), st.skyStart + 0.05, 1);
            st.skyDuration = clamp(finiteNumber(a.skyDuration, 2.5), 0.1, 5);
            st.skyEase = clamp(finiteNumber(a.skyEase, 1.6), 0.1, 5);
            st.skyFeather = clamp(finiteNumber(a.skyFeather, 0.055), 0.005, 0.3);
            st.skyFloat = clamp(finiteNumber(a.skyFloat, 0.35), 0, 1);
            st.skyWave = clamp(finiteNumber(a.skyWave, 0.25), 0, 1);
            st.transitionStart = clamp(finiteNumber(a.transitionStart, 0.65), 0, 0.95);
            st.transitionEnd = clamp(finiteNumber(a.transitionEnd, 0.95), st.transitionStart + 0.05, 1);
            st.targetTransition = typeof gs.gridTransition === 'number' ? gs.gridTransition : 0;

            const skyEndFrac = st.skyStart + (st.skyEnd - st.skyStart) * Math.max(0.1, st.skyDuration);
            st.duration = Math.max(st.baseDuration, st.baseDuration * skyEndFrac);

            if (u && (window.isIntroAnimationPlaying || st.active)) {
                u.uTransition.value = st.targetTransition;
            }

            if (changedKey === 'skyTileSize' && window.rebuildIntroSkyTiles) {
                window.rebuildIntroSkyTiles();
            } else if (window.rebuildIntroSkyWave && (changedKey === 'skyWave' || changedKey === 'skyEase')) {
                window.rebuildIntroSkyWave(st);
            }

            if (window.isIntroAnimationPlaying) syncSequenceDuration(st.duration);
        } else if (changedKey === 'skyTileSize' && window.rebuildIntroSkyTiles) {
            window.rebuildIntroSkyTiles();
        }

        if (window.saveSettings) window.saveSettings();
    }

    function applyGridChange(changedKey) {
        const gs = window.gameSettings;
        const u = getGridUniforms();

        if (changedKey === 'textureSize') {
            gs.gridSpacing = gs.textureSize;
            if (gs.gridMatchedToTexture !== false && window.getTextureMatchedGrid) {
                Object.assign(gs, window.getTextureMatchedGrid(gs.textureSize));
            }
            syncDependentRows(['gridCrossLength', 'gridCrossWidth', 'gridBarWidth', 'gridMatchedToTexture']);
            if (window.updateTextureSize) window.updateTextureSize(gs);
            else if (window.createInstancedGrid) window.createInstancedGrid(gs);
        }

        if (['gridCrossLength', 'gridCrossWidth', 'gridBarWidth'].includes(changedKey)) {
            gs.gridMatchedToTexture = false;
            syncDependentRows(['gridMatchedToTexture']);
            if (window.createInstancedGrid) window.createInstancedGrid(gs);
        }

        if (changedKey === 'gridMatchedToTexture') {
            if (gs.gridMatchedToTexture && window.getTextureMatchedGrid) {
                Object.assign(gs, window.getTextureMatchedGrid(gs.textureSize));
            }
            syncDependentRows(['gridCrossLength', 'gridCrossWidth', 'gridBarWidth', 'gridMatchedToTexture']);
            if (window.updateTextureSize) window.updateTextureSize(gs);
            else if (window.createInstancedGrid) window.createInstancedGrid(gs);
        }

        if (['gridFadeStart', 'gridFadeEnd'].includes(changedKey)) {
            if (window.updateGridFadeSettings) window.updateGridFadeSettings(gs);
        }

        if (changedKey === 'gridTransition') {
            if (u) u.uTransition.value = gs.gridTransition;
            if (window.__introState) window.__introState.targetTransition = gs.gridTransition;
        }

        if (changedKey === 'fogDensity' || changedKey === 'fogEnabled') {
            if (window.updateSceneFog) window.updateSceneFog();
        }

        if (window.saveSettings) window.saveSettings();
    }

    // --- Row construction --------------------------------------------------
    function createNumberRow(container, spec, getUiValue, setUiValue, applyChange) {
        const row = document.createElement('div');
        row.className = 'intro-tuner-row';
        row.dataset.tunerKey = spec.key;

        const label = document.createElement('label');
        label.textContent = spec.label;
        label.title = `${spec.key} (${spec.min} – ${spec.max})`;

        const range = document.createElement('input');
        range.type = 'range';
        range.min = String(spec.min);
        range.max = String(spec.max);
        range.step = String(spec.step);
        range.setAttribute('aria-label', spec.label);
        range.dataset.tunerRange = spec.key;

        const number = document.createElement('input');
        number.type = 'number';
        number.min = String(spec.min);
        number.max = String(spec.max);
        number.step = String(spec.step);
        number.setAttribute('aria-label', `${spec.label} value`);
        number.dataset.tunerNumber = spec.key;

        row.appendChild(label);
        row.appendChild(range);
        row.appendChild(number);
        container.appendChild(row);

        const entry = {
            spec,
            getUiValue,
            setUiValue,
            applyChange,
            sync: function () {
                const raw = getUiValue();
                const safe = Number.isFinite(raw) ? raw : spec.min;
                range.value = String(clamp(safe, spec.min, spec.max));
                number.value = formatNumber(clamp(safe, spec.min, spec.max), spec.digits);
            }
        };
        registerRow(spec.key, entry);

        range.addEventListener('input', function () {
            const value = clamp(parseFloat(range.value), spec.min, spec.max);
            number.value = formatNumber(value, spec.digits);
            setUiValue(value);
            applyChange(spec.key);
            updateStatusFromAction(spec.key);
        });

        number.addEventListener('input', function () {
            if (number.value === '' || number.value === '-') return;
            const parsed = parseFloat(number.value);
            if (!Number.isFinite(parsed)) return;
            const value = clamp(parsed, spec.min, spec.max);
            range.value = String(value);
            setUiValue(value);
            applyChange(spec.key);
        });

        number.addEventListener('change', function () {
            const parsed = parseFloat(number.value);
            const value = clamp(Number.isFinite(parsed) ? parsed : spec.min, spec.min, spec.max);
            number.value = formatNumber(value, spec.digits);
            range.value = String(value);
            setUiValue(value);
            applyChange(spec.key);
        });

        return entry;
    }

    function createCheckboxRow(container, options) {
        const row = document.createElement('div');
        row.className = 'intro-tuner-row intro-tuner-check-row';
        row.dataset.tunerKey = options.key;

        const label = document.createElement('label');
        label.textContent = options.label;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.dataset.tunerCheckbox = options.key;
        checkbox.setAttribute('aria-label', options.label);

        row.appendChild(label);
        row.appendChild(checkbox);
        container.appendChild(row);

        const entry = {
            checkbox,
            sync: function () {
                checkbox.checked = !!options.get();
            }
        };
        registerRow(options.key, entry);

        checkbox.addEventListener('change', function () {
            options.set(checkbox.checked);
            options.apply();
            if (window.saveSettings) window.saveSettings();
            updateStatusFromAction(options.key);
        });

        return entry;
    }

    function createSection(title, openByDefault) {
        const details = document.createElement('details');
        if (openByDefault) details.open = true;
        const summary = document.createElement('summary');
        summary.textContent = title;
        details.appendChild(summary);
        bodyElement.appendChild(details);
        return details;
    }

    // --- UI actions --------------------------------------------------------
    function setStatus(text, isError) {
        if (!footerElement) return;
        footerElement.textContent = text;
        footerElement.style.color = isError ? '#ffb3b3' : '#9fb8d6';
        if (statusTimer) clearTimeout(statusTimer);
        if (text) {
            statusTimer = setTimeout(() => {
                if (footerElement) footerElement.textContent = 'F2 toggles this panel · drag the header to move';
                statusTimer = null;
            }, 3500);
        }
    }

    let statusUpdateQueued = false;
    function updateStatusFromAction(key) {
        if (statusUpdateQueued) return;
        statusUpdateQueued = true;
        requestAnimationFrame(() => {
            statusUpdateQueued = false;
            const labels = {
                startSpinPeriod: 'Start spin period updated',
                endSpinPeriod: 'End spin period updated',
                cameraStartDelay: 'Camera hold updated',
                groundStartDelay: 'Ground delay updated (Replay applies it mid-run)',
                duration: 'Duration updated',
                skyTileSize: 'Sky square size rebuilt',
                playIntroOnLoad: 'Intro-on-load preference updated (Replay applies it)',
                skipLongIntro: 'Skip Long Intro updated (applies on next run)',
                chatFade: 'Chat end fade updated'
            };
            if (labels[key] && key) {
                setStatus(labels[key]);
            } else if (key && OPENING_FIELDS.some((field) => field.key === key)) {
                setStatus('Opening animation updated');
            }
        });
    }

    function replayIntro() {
        if (document.exitPointerLock && document.pointerLockElement) {
            try { document.exitPointerLock(); } catch (e) { }
        }
        if (window.restartIntroSequence) {
            window.restartIntroSequence();
            setStatus('Intro restarted');
        } else if (window.startIntroAnimation) {
            window.startIntroAnimation();
            setStatus('Intro animation restarted');
        }
    }

    function jumpSequenceTo(stage) {
        if (stage === 'loader') {
            if (window.restartBootSequence) {
                window.restartBootSequence({ minLoaderTime: 650 });
                setStatus('Restarting from the loader…');
            } else {
                setStatus('Loader restart unavailable', true);
            }
            return;
        }
        if (stage === 'opening') {
            if (window.jumpToPreIntroOpening && window.jumpToPreIntroOpening()) setStatus('Jumped to L-corner opening');
            else setStatus('Opening jump unavailable (finish loading / landscape)', true);
            return;
        }
        if (stage === 'intro') {
            if (window.jumpToIntroSequence && window.jumpToIntroSequence()) setStatus('Jumped to intro');
            else setStatus('Intro jump unavailable (finish loading / landscape)', true);
            return;
        }
        if (stage === 'menu') {
            if (window.jumpToMainMenu && window.jumpToMainMenu()) setStatus('Jumped to main menu');
            else setStatus('Menu jump unavailable (finish loading)', true);
        }
    }

    function skipSequencePart(part) {
        if (part === 'opening') {
            if (window.skipPreIntroOpening && window.skipPreIntroOpening()) setStatus('Opening skipped');
            else setStatus('Opening is not active', true);
            return;
        }
        if (part === 'intro') {
            if (window.skipIntroToMainMenu && window.skipIntroToMainMenu()) setStatus('Intro skipped — main menu');
            else setStatus('Skip intro unavailable (finish loading)', true);
        }
    }

    function syncDependentRows(keys) {
        for (const key of keys) {
            const entries = rowsByKey.get(key);
            if (!entries) continue;
            for (const entry of entries) {
                if (entry.sync) entry.sync();
            }
        }
    }

    function syncAllRows() {
        for (const entry of allRows) {
            if (entry.sync) entry.sync();
        }
    }

    function resetDefaults() {
        Object.assign(window.INTRO_CAMERA, DEFAULT_CAMERA);
        const openingCfg = getOpeningConfig();
        if (openingCfg) Object.assign(openingCfg, DEFAULT_OPENING);
        try {
            localStorage.removeItem(CAMERA_STORAGE_KEY);
            localStorage.removeItem(OPENING_STORAGE_KEY);
        } catch (e) { }

        window.gameSettings.introAnimation = Object.assign({}, DEFAULT_INTRO_ANIMATION);
        Object.assign(window.gameSettings, DEFAULT_GRID);
        window.gameSettings.playIntroOnLoad = true;
        window.gameSettings.skipLongIntro = false;
        window.gameSettings.chatFade = DEFAULT_CHAT_FADE;

        // Restore grid-backed objects and visuals.
        if (window.updateTextureSize) window.updateTextureSize(window.gameSettings);
        else if (window.createInstancedGrid) window.createInstancedGrid(window.gameSettings);
        if (window.updateGridFadeSettings) window.updateGridFadeSettings(window.gameSettings);
        if (window.updateSceneFog) window.updateSceneFog();
        applyIntroAnimationLive('reset');
        if (window.rebuildIntroSkyTiles) window.rebuildIntroSkyTiles();
        if (window.refreshChatFade) window.refreshChatFade();
        if (window.saveSettings) window.saveSettings();
        syncAllRows();
        setStatus('Defaults restored — press Replay to restart the intro.');
    }

    function collectValues() {
        const grid = {};
        for (const field of GRID_FIELDS) grid[field.key] = window.gameSettings[field.key];
        grid.gridMatchedToTexture = window.gameSettings.gridMatchedToTexture !== false;
        grid.fogEnabled = !!window.gameSettings.fogEnabled;
        const chatFadeStrength = getChatFadeValue();
        return {
            opening: Object.assign({}, getOpeningConfig() || {}),
            camera: Object.assign({}, window.INTRO_CAMERA),
            cameraDegrees: {
                startAngle: window.INTRO_CAMERA.startAngle * 180 / Math.PI,
                panUpAngle: window.INTRO_CAMERA.panUpAngle * 180 / Math.PI
            },
            introAnimation: Object.assign({}, window.gameSettings.introAnimation),
            playIntroOnLoad: window.gameSettings.playIntroOnLoad !== false,
            skipLongIntro: window.gameSettings.skipLongIntro === true,
            grid: grid,
            chatFade: {
                strength: Number(chatFadeStrength.toFixed(2)),
                topOpacity: Number((1 - chatFadeStrength).toFixed(3)),
                spanRows: Number(((chatFadeStrength / DEFAULT_CHAT_FADE) * 2).toFixed(3))
            }
        };
    }

    function copyValues() {
        const text = JSON.stringify(collectValues(), null, 2);
        try { console.log('[Intro Tuner]', collectValues()); } catch (e) { }
        const done = (ok) => setStatus(ok ? 'Values copied to clipboard (and logged to console).' : 'Copy failed — values logged to console.', !ok);
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => done(true)).catch(() => fallbackCopy(text, done));
        } else {
            fallbackCopy(text, done);
        }
    }

    function fallbackCopy(text, done) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            done(ok);
        } catch (e) {
            done(false);
        }
    }

    function setOpen(open) {
        if (!panel) return;
        const isOpen = !!open;
        panel.classList.toggle('is-hidden', !isOpen);
        panel.setAttribute('aria-hidden', String(!isOpen));
        if (window.setChatFadePreview) window.setChatFadePreview(isOpen);
    }

    window.setIntroTunerOpen = setOpen;
    window.toggleIntroTuner = function () {
        if (!panel) return;
        setOpen(panel.classList.contains('is-hidden'));
    };
    // Kept for compatibility with UI_System; the tuner stays available in all modes.
    window.setIntroTunerDevMode = function () { };

    // --- Browser storage for opening/camera values -------------------------
    function loadOpeningOverrides() {
        const cfg = getOpeningConfig();
        if (!cfg) return;
        try {
            const raw = localStorage.getItem(OPENING_STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return;
            for (const field of OPENING_FIELDS) {
                if (!Object.prototype.hasOwnProperty.call(parsed, field.key)) continue;
                const rawValue = Number(parsed[field.key]);
                if (!Number.isFinite(rawValue)) continue;
                const uiValue = field.toUi ? field.toUi(rawValue) : rawValue;
                const clampedUi = clamp(uiValue, field.min, field.max);
                cfg[field.key] = field.fromUi ? field.fromUi(clampedUi) : clampedUi;
            }
        } catch (e) { }
    }

    function loadCameraOverrides() {
        try {
            const raw = localStorage.getItem(CAMERA_STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return;
            for (const field of CAMERA_FIELDS) {
                if (!Object.prototype.hasOwnProperty.call(parsed, field.key)) continue;
                const rawValue = Number(parsed[field.key]);
                if (!Number.isFinite(rawValue)) continue;
                const uiValue = field.toUi ? field.toUi(rawValue) : rawValue;
                const clampedUi = clamp(uiValue, field.min, field.max);
                window.INTRO_CAMERA[field.key] = field.fromUi ? field.fromUi(clampedUi) : clampedUi;
            }
        } catch (e) { }
    }

    // --- Build panel -------------------------------------------------------
    function buildPanel() {
        panel = document.createElement('div');
        panel.id = 'intro-tuner';
        panel.setAttribute('aria-label', 'Temporary Intro Tuner');
        panel.innerHTML = `
            <div class="intro-tuner-header" id="intro-tuner-header">
                <span class="intro-tuner-title">Intro Tuner <span class="intro-tuner-badge">TEMP</span></span>
                <div class="intro-tuner-actions">
                    <button type="button" id="intro-tuner-replay" title="Restart the intro from the beginning">Replay</button>
                    <button type="button" id="intro-tuner-reset" title="Restore the default intro values">Reset</button>
                    <button type="button" id="intro-tuner-copy" title="Copy the current tuned values as JSON">Copy</button>
                    <button type="button" id="intro-tuner-close" title="Hide panel (F2)">×</button>
                </div>
            </div>
            <div class="intro-tuner-body" id="intro-tuner-body"></div>
            <div class="intro-tuner-footer" id="intro-tuner-footer">F2 toggles this panel · drag the header to move</div>
        `;
        document.body.appendChild(panel);

        bodyElement = panel.querySelector('#intro-tuner-body');
        footerElement = panel.querySelector('#intro-tuner-footer');

        // Sequence section (jump/skip controls + skip-long-intro switch)
        const sequenceSection = createSection('Sequence', true);
        const sequenceControls = document.createElement('div');
        sequenceControls.className = 'intro-tuner-sequence';
        sequenceControls.innerHTML = `
            <div class="intro-tuner-sequence-label">Jump to</div>
            <div class="intro-tuner-sequence-buttons">
                <button type="button" id="intro-tuner-jump-loader" title="Restart from the boot loader">Loader</button>
                <button type="button" id="intro-tuner-jump-opening" title="Play the L-corner opening from the start">Opening</button>
                <button type="button" id="intro-tuner-jump-intro" title="Start the existing intro animation">Intro</button>
                <button type="button" id="intro-tuner-jump-menu" title="Jump straight to the main menu">Menu</button>
            </div>
            <div class="intro-tuner-sequence-label">Skip</div>
            <div class="intro-tuner-sequence-buttons">
                <button type="button" id="intro-tuner-skip-opening" title="Finish the L-corner opening immediately">Skip Opening</button>
                <button type="button" id="intro-tuner-skip-intro" title="Skip the intro and show the main menu">Skip Intro</button>
            </div>
        `;
        sequenceSection.appendChild(sequenceControls);
        sequenceControls.querySelector('#intro-tuner-jump-loader').addEventListener('click', () => jumpSequenceTo('loader'));
        sequenceControls.querySelector('#intro-tuner-jump-opening').addEventListener('click', () => jumpSequenceTo('opening'));
        sequenceControls.querySelector('#intro-tuner-jump-intro').addEventListener('click', () => jumpSequenceTo('intro'));
        sequenceControls.querySelector('#intro-tuner-jump-menu').addEventListener('click', () => jumpSequenceTo('menu'));
        sequenceControls.querySelector('#intro-tuner-skip-opening').addEventListener('click', () => skipSequencePart('opening'));
        sequenceControls.querySelector('#intro-tuner-skip-intro').addEventListener('click', () => skipSequencePart('intro'));
        createCheckboxRow(sequenceSection, {
            key: 'skipLongIntro',
            label: 'Skip Long Intro (Window → Menu)',
            get: () => window.gameSettings.skipLongIntro === true,
            set: (checked) => {
                window.gameSettings.skipLongIntro = !!checked;
                // Skip the loader's "press any key" wait when this is switched on there.
                if (checked && window.isWaitingForStartInput && window.startFromBootWait) {
                    window.startFromBootWait();
                }
            },
            apply: () => { }
        });

        // Chat section (temporary end-fade preview while the panel is open)
        const chatSection = createSection('Chat', true);
        for (const spec of CHAT_FIELDS) {
            createNumberRow(
                chatSection,
                spec,
                () => getChatFadeValue(),
                (value) => setChatFadeValue(value),
                () => applyChatChange()
            );
        }

        // Opening animation section (L-corner preview, live while it is playing)
        const openingSection = createSection('Opening', true);
        for (const spec of OPENING_FIELDS) {
            createNumberRow(
                openingSection,
                spec,
                () => getOpeningValue(spec),
                (value) => setOpeningValue(spec, value),
                (key) => applyOpeningChange(key)
            );
        }

        // Camera section
        const cameraSection = createSection('Camera', true);
        for (const spec of CAMERA_FIELDS) {
            createNumberRow(
                cameraSection,
                spec,
                () => getCameraValue(spec),
                (value) => setCameraValue(spec, value),
                (key) => applyCameraChange(key)
            );
        }

        // Ground wave section
        const groundSection = createSection('Ground Wave', true);
        for (const spec of GROUND_WAVE_FIELDS) {
            createNumberRow(
                groundSection,
                spec,
                () => getIntroValue(spec),
                (value) => setIntroValue(spec, value),
                (key) => {
                    const a = window.gameSettings.introAnimation;
                    if (key === 'transitionStart' && a.transitionStart >= a.transitionEnd - 0.02) {
                        a.transitionEnd = Math.min(1, a.transitionStart + 0.05);
                        syncDependentRows(['transitionEnd']);
                    }
                    if (key === 'transitionEnd' && a.transitionEnd <= a.transitionStart + 0.02) {
                        a.transitionStart = Math.max(0, a.transitionEnd - 0.05);
                        syncDependentRows(['transitionStart']);
                    }
                    applyIntroAnimationLive(key);
                }
            );
        }
        createCheckboxRow(groundSection, {
            key: 'playIntroOnLoad',
            label: 'Play Intro Animation on Load',
            get: () => window.gameSettings.playIntroOnLoad !== false,
            set: (checked) => { window.gameSettings.playIntroOnLoad = !!checked; },
            apply: () => { }
        });

        // Sky section
        const skySection = createSection('Sky Reveal', false);
        for (const spec of SKY_FIELDS) {
            createNumberRow(
                skySection,
                spec,
                () => getIntroValue(spec),
                (value) => setIntroValue(spec, value),
                (key) => {
                    const a = window.gameSettings.introAnimation;
                    if (key === 'skyStart' && a.skyStart >= a.skyEnd - 0.04) {
                        a.skyEnd = Math.min(1, a.skyStart + 0.08);
                        syncDependentRows(['skyEnd']);
                    }
                    if (key === 'skyEnd' && a.skyEnd <= a.skyStart + 0.04) {
                        a.skyStart = Math.max(0, a.skyEnd - 0.08);
                        syncDependentRows(['skyStart']);
                    }
                    applyIntroAnimationLive(key);
                }
            );
        }

        // Grid / world section
        const gridSection = createSection('Grid & World', false);
        for (const spec of GRID_FIELDS) {
            createNumberRow(
                gridSection,
                spec,
                () => getGridValue(spec),
                (value) => setGridValue(spec, value),
                (key) => {
                    const gs = window.gameSettings;
                    if (key === 'gridFadeStart' && gs.gridFadeStart >= gs.gridFadeEnd - 0.01) {
                        gs.gridFadeEnd = Math.min(0.8, gs.gridFadeStart + 0.02);
                        syncDependentRows(['gridFadeEnd']);
                    }
                    if (key === 'gridFadeEnd' && gs.gridFadeEnd <= gs.gridFadeStart + 0.01) {
                        gs.gridFadeStart = Math.max(0.005, gs.gridFadeEnd - 0.02);
                        syncDependentRows(['gridFadeStart']);
                    }
                    applyGridChange(key);
                }
            );
        }
        createCheckboxRow(gridSection, {
            key: 'gridMatchedToTexture',
            label: 'Match Crosses to Tile Size',
            get: () => window.gameSettings.gridMatchedToTexture !== false,
            set: (checked) => { window.gameSettings.gridMatchedToTexture = !!checked; },
            apply: () => applyGridChange('gridMatchedToTexture')
        });
        createCheckboxRow(gridSection, {
            key: 'fogEnabled',
            label: 'Enable Fog',
            get: () => !!window.gameSettings.fogEnabled,
            set: (checked) => { window.gameSettings.fogEnabled = !!checked; },
            apply: () => applyGridChange('fogEnabled')
        });

        // Header actions
        panel.querySelector('#intro-tuner-replay').addEventListener('click', replayIntro);
        panel.querySelector('#intro-tuner-reset').addEventListener('click', resetDefaults);
        panel.querySelector('#intro-tuner-copy').addEventListener('click', copyValues);
        panel.querySelector('#intro-tuner-close').addEventListener('click', () => setOpen(false));

        // F2 toggles the panel from anywhere (works with or without Dev Mode).
        window.addEventListener('keydown', function (event) {
            if (event.code !== 'F2' && event.key !== 'F2') return;
            event.preventDefault();
            event.stopPropagation();
            if (event.repeat) return;
            const opening = panel.classList.contains('is-hidden');
            if (opening && document.pointerLockElement) {
                if (window.exitGamePointerLock) window.exitGamePointerLock();
                else if (document.exitPointerLock) {
                    try { document.exitPointerLock(); } catch (e) { }
                }
            }
            window.toggleIntroTuner();
        }, true);

        // Keep panel interactions from reaching the game/canvas underneath, but let
        // global function keys (F1 hide UI, F3 dev mode, F4 screenshot) pass through.
        for (const type of ['pointerdown', 'mousedown', 'click', 'touchstart', 'touchend', 'keydown', 'keyup', 'keypress']) {
            panel.addEventListener(type, (event) => {
                if ((type === 'keydown' || type === 'keyup' || type === 'keypress') &&
                    (event.key === 'F1' || event.key === 'F3' || event.key === 'F4')) {
                    return;
                }
                event.stopPropagation();
            }, { passive: type.startsWith('touch') });
        }

        // Dragging
        const header = panel.querySelector('#intro-tuner-header');
        header.addEventListener('pointerdown', (event) => {
            if (event.target.closest && event.target.closest('button')) return;
            event.preventDefault();
            const rect = panel.getBoundingClientRect();
            dragState = {
                pointerId: event.pointerId,
                offsetX: event.clientX - rect.left,
                offsetY: event.clientY - rect.top
            };
            panel.style.right = 'auto';
            panel.style.left = `${rect.left}px`;
            panel.style.top = `${rect.top}px`;
            try { header.setPointerCapture(event.pointerId); } catch (e) { }
        });
        header.addEventListener('pointermove', (event) => {
            if (!dragState || event.pointerId !== dragState.pointerId) return;
            const rect = panel.getBoundingClientRect();
            const maxX = Math.max(0, window.innerWidth - rect.width);
            const maxY = Math.max(0, window.innerHeight - rect.height);
            panel.style.left = `${clamp(event.clientX - dragState.offsetX, 0, maxX)}px`;
            panel.style.top = `${clamp(event.clientY - dragState.offsetY, 0, maxY)}px`;
        });
        const endDrag = (event) => {
            if (dragState && event.pointerId === dragState.pointerId) dragState = null;
        };
        header.addEventListener('pointerup', endDrag);
        header.addEventListener('pointercancel', endDrag);

        window.addEventListener('resize', () => {
            if (panel.style.left) {
                const rect = panel.getBoundingClientRect();
                panel.style.left = `${clamp(rect.left, 0, Math.max(0, window.innerWidth - rect.width))}px`;
                panel.style.top = `${clamp(rect.top, 0, Math.max(0, window.innerHeight - rect.height))}px`;
            }
        });

        setOpen(false);
    }

    window.initIntroTuner = function () {
        if (initialized) return;
        if (!window.INTRO_CAMERA || !window.gameSettings) return;
        initialized = true;

        try {
            for (const key of LEGACY_CAMERA_STORAGE_KEYS) localStorage.removeItem(key);
        } catch (e) { }
        const openingCfg = getOpeningConfig();
        if (openingCfg) {
            for (const key of Object.keys(DEFAULT_OPENING)) {
                const raw = Number(openingCfg[key]);
                if (!Number.isFinite(raw)) openingCfg[key] = DEFAULT_OPENING[key];
            }
        }
        loadOpeningOverrides();
        loadCameraOverrides();

        // Ensure defaults exist if settings came from an older save.
        if (!window.gameSettings.introAnimation) window.gameSettings.introAnimation = {};
        for (const key of Object.keys(DEFAULT_INTRO_ANIMATION)) {
            if (window.gameSettings.introAnimation[key] === undefined ||
                window.gameSettings.introAnimation[key] === null ||
                Number.isNaN(Number(window.gameSettings.introAnimation[key]))) {
                window.gameSettings.introAnimation[key] = DEFAULT_INTRO_ANIMATION[key];
            }
        }

        buildPanel();
        syncAllRows();
    };
})();
