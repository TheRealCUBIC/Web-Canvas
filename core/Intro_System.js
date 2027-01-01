/* Intro_System.js
   Responsibilities: Intro camera animation, menu reveal timing, camera hand-over to the
   player, and pausing/resuming the intro sequence. Visual sky/ground intro timing stays in
   Visual_Engine.js, UI overlay markup/animation lives in index.html, UI_System.js and CSS.
*/

(function () {
    // Camera intro: starts directly above the origin looking straight down, then spirals
    // outward around the vertical beam at (0, 0) while panning up 90 degrees to level.
    // Spin begins at startSpinPeriod and eases to endSpinPeriod over the outward travel.
    // Kept mutable so the temporary Intro Tuner can adjust it live.
    const INTRO_CAMERA = {
        startY: 7.5,                 // Starting height above the ground
        endY: 40.0,                  // Final height
        endRadius: 50.0,             // Final distance from the middle
        startAngle: Math.PI / 2,     // Matches the top-down initial orientation at radius 0
        startSpinPeriod: 4.0,        // Seconds per clockwise revolution at the start
        endSpinPeriod: 50.0,         // Seconds per clockwise revolution at the end
        moveSpeedMultiplier: 2.1,    // Outward travel + pan up relative to intro animation duration
        panUpAngle: Math.PI / 2,     // Pans up 90 degrees from straight down (-90) to level (0)
        cameraStartDelay: 0.0,       // Optional hold on the top-down start pose before moving
        groundStartDelay: 0.0,       // Ground/sky reveal starts immediately by default
        menuRevealProgress: 0.5,     // Logo/buttons appear halfway through the intro
        enterDuration: 1.2           // Quick orbit -> player camera handover
    };
    window.INTRO_CAMERA = INTRO_CAMERA;

    const sequence = {
        phase: 'idle', // idle | intro | menu | entering | paused | done
        elapsed: 0,
        duration: 0,
        baseDuration: 0,
        groundDelay: 0,
        groundStarted: true,
        menuShown: false,
        enter: null
    };
    window.introSequence = sequence;
    window.isIntroSequenceActive = false;
    window.isPlayerControlEnabled = false;

    // Pre-intro opening: black screen -> 4 L corners form a plus -> hold -> vanish ->
    // gap -> reappear -> corners travel to the screen corners, opening a white window.
    // Normal mode then fades the ground in and only starts the intro once the fade has
    // finished; skip mode keeps the title camera spinning behind it at menu speed.
    // Kept mutable so the Intro Tuner can adjust the opening live.
    const PRE_INTRO_OPENING_DEFAULTS = Object.freeze({
        popIn: 0.01,
        hold: 0.095,
        popOut: 0.105,
        gap: 0.05,
        popIn2: 0.5,
        open: 0.36,
        // The curtain hole trails the moving brackets briefly so they are visibly
        // separated from the window edge instead of moving as one connected piece.
        windowLag: 0.06,
        // Time for the white overlay to fade away and reveal the blank ground.
        groundFade: 0.6,
        // Geometry tuning: corner box size as % of the short edge, and how far the
        // brackets travel past the bar thickness when exiting the screen.
        cornerSize: 10,
        exitOvershoot: 2
    });
    const PRE_INTRO_OPENING = Object.assign({}, PRE_INTRO_OPENING_DEFAULTS);
    window.PRE_INTRO_OPENING = PRE_INTRO_OPENING;
    // Backwards-compatible alias for the phase timings (also used by tuning tools).
    window.PRE_INTRO_TIMING = PRE_INTRO_OPENING;

    function getPreIntroOpeningValue(key, min) {
        const raw = Number(PRE_INTRO_OPENING[key]);
        const fallback = Number(PRE_INTRO_OPENING_DEFAULTS[key]);
        const value = Number.isFinite(raw) ? raw : fallback;
        return Math.max(Number.isFinite(min) ? min : 0, value);
    }

    const preIntro = {
        phase: 'idle', // idle | pop1 | hold1 | out1 | gap | pop2 | open | groundFade | done
        elapsed: 0,
        active: false,
        completed: false,
        forceIntro: false,
        revealScene: false,
        orbitElapsed: 0
    };
    window.preIntroSequence = preIntro;

    let preIntroElements = null;
    function getPreIntroElements() {
        if (preIntroElements) return preIntroElements;
        const root = document.getElementById('pre-intro');
        if (!root) return null;
        preIntroElements = {
            root: root,
            curtains: {
                top: root.querySelector('[data-curtain="top"]'),
                bottom: root.querySelector('[data-curtain="bottom"]'),
                left: root.querySelector('[data-curtain="left"]'),
                right: root.querySelector('[data-curtain="right"]')
            },
            corners: {
                tl: root.querySelector('[data-corner="tl"]'),
                tr: root.querySelector('[data-corner="tr"]'),
                bl: root.querySelector('[data-corner="bl"]'),
                br: root.querySelector('[data-corner="br"]')
            }
        };
        return preIntroElements;
    }

    function clamp01(v) {
        return Math.max(0, Math.min(1, v));
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function smoothstep01(t) {
        const x = clamp01(t);
        return x * x * (3 - 2 * x);
    }

    function easeInOutCubic(t) {
        const x = clamp01(t);
        return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    }

    function setBodyIntroMode(active) {
        if (document.body) document.body.classList.toggle('intro-active', !!active);
    }

    // Title/main-menu phases hide the dev HUD; the in-game pause menu does not.
    function setBodyTitleMenuMode(active) {
        if (document.body) document.body.classList.toggle('title-menu-active', !!active);
    }

    function resetPlayerAndCameraForIntro() {
        if (window.camera) {
            window.camera.position.set(0, INTRO_CAMERA.startY, 0);
            window.camera.rotation.order = 'YXZ';
            window.camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
        }
        window.cameraYaw = 0;
        window.cameraPitch = 0;
        window.currentBaseCameraHeight = 5.0;
        if (window.player) {
            if (window.player.velocity) window.player.velocity.set(0, 0, 0);
            window.player.onGround = true;
        }
        if (window.keysPressed) window.keysPressed = {};
        if (window.isSprintingToggled) window.isSprintingToggled = false;
        if (window.isCrouchingToggled) window.isCrouchingToggled = false;
        if (window.isFlying) window.isFlying = false;
        if (window.isNoClipActive) window.isNoClipActive = false;
    }

    // --- Visual backdrops used while the pre-intro curtain is closed/open ---------

    function getBaseIntroDuration() {
        const cfg = window.gameSettings && window.gameSettings.introAnimation;
        const raw = cfg ? Number(cfg.duration) : 5;
        return Math.max(1, isFinite(raw) ? raw : 5);
    }

    function resetGroundIntroUniforms() {
        const u = window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
        if (!u) return;
        if (u.uIntroT) u.uIntroT.value = 0;
        if (u.uIntroEndRadius) u.uIntroEndRadius.value = 0;
        if (u.uIntro2DMix) u.uIntro2DMix.value = 0;
        if (u.uTransition) {
            const gt = window.gameSettings ? Number(window.gameSettings.gridTransition) : 0;
            u.uTransition.value = isFinite(gt) ? gt : 0;
        }
    }

    // Put the ground into the same blank (no grid yet) state as the first frame of
    // the intro animation, so fading the white opening away reveals just the ground.
    function setPreIntroBlankGroundUniforms() {
        const u = window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
        if (!u) return;
        const cfg = (window.gameSettings && window.gameSettings.introAnimation) || {};
        const num = (value, fallback) => {
            const parsed = Number(value);
            return Number.isFinite(parsed) ? parsed : fallback;
        };
        const endRadius = Math.max(10, num(cfg.endRadius, 1500));
        const waveReach = Math.max(0.05, Math.min(1, num(cfg.waveReach, 1)));
        const gt = window.gameSettings ? Number(window.gameSettings.gridTransition) : 0;
        if (u.uTransition) u.uTransition.value = Number.isFinite(gt) ? gt : 0;
        if (u.uIntroT) u.uIntroT.value = 0;
        if (u.uIntroEndRadius) u.uIntroEndRadius.value = endRadius;
        if (u.uIntroPower) u.uIntroPower.value = Math.max(1.01, num(cfg.expPower, 20));
        if (u.uIntroWaveRadius) u.uIntroWaveRadius.value = endRadius * waveReach;
        if (u.uPlusStart) u.uPlusStart.value = Math.max(0, num(cfg.plusStart, 0.004));
        if (u.uPlusGrow) u.uPlusGrow.value = Math.max(0.005, num(cfg.plusGrow, 0.025));
        if (u.uLineStart) u.uLineStart.value = Math.max(0, num(cfg.lineStart, 0.006));
        if (u.uLineGrow) u.uLineGrow.value = Math.max(0.01, num(cfg.lineGrow, 0.04));
        if (u.uIntro2DMix) u.uIntro2DMix.value = 0;
    }

    // Blank top-down ground shown after the white opening fades and before the intro.
    function preparePreIntroBlankVisualBackdrop() {
        if (window.__introState) {
            window.__introState.active = false;
            window.__introState.elapsed = 0;
        }
        window.isIntroAnimationPlaying = false;
        window.__preIntroBlankGround = true;
        setPreIntroBlankGroundUniforms();
        if (window.scene && window.scene.background && window.scene.background.isColor) {
            window.scene.background.setHex(0xffffff);
        }
        if (window.setSkyBackgroundMode) window.setSkyBackgroundMode('off');
    }

    // Full sky/title backdrop shown behind the opening when the long intro is skipped.
    function prepareTitleMenuVisualBackdrop() {
        if (window.__introState) window.__introState.active = false;
        window.isIntroAnimationPlaying = false;
        window.__preIntroBlankGround = false;
        resetGroundIntroUniforms();
        if (window.setSkyBackgroundMode) window.setSkyBackgroundMode('full');
    }

    function isSkipLongIntroEnabled() {
        return !!(window.gameSettings && window.gameSettings.skipLongIntro === true);
    }

    function prepareSceneBehindPreIntro() {
        const skipLongIntro = !preIntro.forceIntro && isSkipLongIntroEnabled();
        preIntro.revealScene = skipLongIntro;
        if (skipLongIntro) {
            // Shortened flow: show the final sky/title scene behind the opening with
            // the camera already at its title-orbit pose, spinning at the normal
            // main-menu speed (the end of the intro orbit).
            const duration = getBaseIntroDuration();
            sequence.baseDuration = duration;
            sequence.duration = duration;
            sequence.groundDelay = 0;
            sequence.groundStarted = true;
            preIntro.orbitElapsed = duration;
            prepareTitleMenuVisualBackdrop();
            applyOrbitPose(preIntro.orbitElapsed);
        } else {
            sequence.baseDuration = 0;
            sequence.duration = 0;
            sequence.groundDelay = 0;
            sequence.groundStarted = true;
            preIntro.orbitElapsed = 0;
            preparePreIntroBlankVisualBackdrop();
            applyOrbitPose(0);
        }
    }

    // --- Pre-intro opening animation ---------------------------------------------

    function getPreIntroCornerBoxes(progress, W, H, S) {
        const cx = W / 2;
        const cy = H / 2;
        const p = clamp01(progress);
        // In the plus the four corner squares overlap slightly so their inner bars
        // sit exactly on the centre lines (single-thickness plus, no double bars).
        const h = S * 0.1; // half the sprite's 20%-wide bar
        const bar = S * 0.2;
        const starts = {
            tl: { left: cx - S + h, top: cy - S + h },
            tr: { left: cx - h, top: cy - S + h },
            bl: { left: cx - S + h, top: cy - h },
            br: { left: cx - h, top: cy - h }
        };
        // Each bracket keeps its orientation and travels along the diagonal from its
        // outer vertex straight through the screen corner that matches its shape,
        // ending just past the corner so the full bracket is off-screen exactly when
        // the window is fully open. All four use the same linear progress, so they
        // stay point-symmetric and perfectly in sync.
        const dx = cx - h;
        const dy = cy - h;
        const overshoot = getPreIntroOpeningValue('exitOvershoot', 1);
        const out = (bar * overshoot) / Math.min(dx, dy);
        const ex = dx * out;
        const ey = dy * out;
        const ends = {
            // tl(┘) → bottom-right, tr(└) → bottom-left, bl(┐) → top-right, br(┌) → top-left
            tl: { left: W + ex - S, top: H + ey - S },
            tr: { left: -ex, top: H + ey - S },
            bl: { left: W + ex - S, top: -ey },
            br: { left: -ex, top: -ey }
        };
        const boxes = {};
        for (const key of ['tl', 'tr', 'bl', 'br']) {
            boxes[key] = {
                left: lerp(starts[key].left, ends[key].left, p),
                top: lerp(starts[key].top, ends[key].top, p)
            };
        }
        return boxes;
    }

    function setPreIntroRect(el, x, y, w, h) {
        if (!el) return;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.style.width = `${Math.max(0, w)}px`;
        el.style.height = `${Math.max(0, h)}px`;
    }

    function renderPreIntroFrame() {
        const els = getPreIntroElements();
        if (!els) return;
        const W = Math.max(1, window.innerWidth || 1);
        const H = Math.max(1, window.innerHeight || 1);
        // Matches the visualiser proportions (default ≈ 10% of the short edge).
        const cornerSizePct = getPreIntroOpeningValue('cornerSize', 1);
        const S = Math.max(44, Math.min(240, Math.min(W, H) * (cornerSizePct / 100)));
        const phase = preIntro.phase;
        let scale = 0;
        let opacity = 0;
        let moveProgress = 0;
        let windowProgress = 0;
        let rootOpacity = 1;

        if (phase === 'pop1' || phase === 'pop2' || phase === 'hold1') {
            // Instant appearance/hold: no fade or scale animation.
            scale = 1;
            opacity = 1;
        } else if (phase === 'out1' || phase === 'gap') {
            // Instant disappearance, then the gap.
            scale = 0;
            opacity = 0;
        } else if (phase === 'open') {
            const duration = Math.max(0.001, getPreIntroOpeningValue('open', 0.001));
            const t = clamp01(preIntro.elapsed / duration);
            moveProgress = t;
            // The window edge lags the brackets slightly, then catches up before
            // the opening ends so both finish together and the corners fully exit.
            const lag = Math.min(getPreIntroOpeningValue('windowLag', 0), duration * 0.4);
            windowProgress = clamp01((preIntro.elapsed - lag) / Math.max(0.001, duration - lag));
            scale = 1;
            opacity = 1;
        } else if (phase === 'groundFade') {
            // Window is fully open: fade the white overlay away to reveal the ground.
            const duration = Math.max(0.001, getPreIntroOpeningValue('groundFade', 0));
            const t = clamp01(preIntro.elapsed / duration);
            moveProgress = 1;
            windowProgress = 1;
            scale = 0;
            opacity = 0;
            rootOpacity = 1 - smoothstep01(t);
        }
        if (els.root) els.root.style.opacity = String(rootOpacity);

        const boxes = getPreIntroCornerBoxes(moveProgress, W, H, S);
        for (const key of ['tl', 'tr', 'bl', 'br']) {
            const el = els.corners[key];
            if (!el) continue;
            const box = boxes[key];
            el.style.width = `${S}px`;
            el.style.height = `${S}px`;
            el.style.left = `${box.left}px`;
            el.style.top = `${box.top}px`;
            el.style.transform = `scale(${scale})`;
            el.style.opacity = String(opacity);
        }

        // The hole follows the inner edges of the bracket bars at the slightly
        // delayed window progress, so the brackets lead and the curtains trail.
        const windowBoxes = windowProgress === moveProgress
            ? boxes
            : getPreIntroCornerBoxes(windowProgress, W, H, S);
        const bar = S * 0.2;
        const holeLeft = Math.max(0, Math.min(W, windowBoxes.br.left + bar));
        const holeRight = Math.max(0, Math.min(W, windowBoxes.bl.left + S - bar));
        const holeTop = Math.max(0, Math.min(H, windowBoxes.br.top + bar));
        const holeBottom = Math.max(0, Math.min(H, windowBoxes.tl.top + S - bar));
        const holeW = Math.max(0, holeRight - holeLeft);
        const holeH = Math.max(0, holeBottom - holeTop);

        setPreIntroRect(els.curtains.top, 0, 0, W, holeTop);
        setPreIntroRect(els.curtains.bottom, 0, holeBottom, W, H - holeBottom);
        setPreIntroRect(els.curtains.left, 0, holeTop, holeLeft, holeH);
        setPreIntroRect(els.curtains.right, holeRight, holeTop, W - holeRight, holeH);
    }

    function hidePreIntroOverlay() {
        const els = getPreIntroElements();
        if (!els) return;
        els.root.classList.remove('is-active');
        els.root.setAttribute('aria-hidden', 'true');
        els.root.style.opacity = '';
    }

    function cancelPreIntroOverlay() {
        preIntro.active = false;
        preIntro.completed = true;
        preIntro.elapsed = 0;
        preIntro.forceIntro = false;
        if (preIntro.phase !== 'idle') preIntro.phase = 'done';
        hidePreIntroOverlay();
    }

    function startPreIntroSequence(options) {
        options = options || {};
        preIntro.forceIntro = !!options.forceIntro;
        if (window.clearBootWaitForStart) window.clearBootWaitForStart();

        // Reset any current intro/menu/entering state before the opening starts.
        sequence.phase = 'idle';
        sequence.elapsed = 0;
        sequence.duration = 0;
        sequence.baseDuration = 0;
        sequence.groundDelay = 0;
        sequence.groundStarted = true;
        sequence.menuShown = false;
        sequence.enter = null;
        window.isIntroSequenceActive = false;
        setPlayerControlEnabled(false);
        setBodyIntroMode(true);
        setBodyTitleMenuMode(true);
        if (window.setIntroMenuMode) window.setIntroMenuMode(false);
        if (window.hideIntroMenu) window.hideIntroMenu();
        if (window.updateMobileControlsVisibility) window.updateMobileControlsVisibility();
        if (window.exitGamePointerLock) window.exitGamePointerLock();
        resetPlayerAndCameraForIntro();
        prepareSceneBehindPreIntro();

        preIntro.phase = 'pop1';
        preIntro.elapsed = 0;
        preIntro.active = true;
        preIntro.completed = false;

        const els = getPreIntroElements();
        if (els) {
            els.root.classList.toggle('pre-intro-reveal-scene', preIntro.revealScene);
            els.root.classList.add('is-active');
            els.root.setAttribute('aria-hidden', 'false');
        }
        renderPreIntroFrame();
        if (window.hideBootLoader) window.hideBootLoader();
        if (window.updateCursorVisibility) window.updateCursorVisibility();
    }

    window.startPreIntroSequence = function (options) {
        if (!window.isLandscape) return false;
        startPreIntroSequence(options);
        return true;
    };

    window.jumpToPreIntroOpening = function () {
        if (!window.isGameBooted) return false;
        if (!window.isLandscape) return false;
        startPreIntroSequence();
        return true;
    };

    function continueAfterPreIntro(forceIntro) {
        if (!window.isLandscape) return;
        const skipLongIntro = !forceIntro &&
            !!(window.gameSettings && window.gameSettings.skipLongIntro === true);
        if (skipLongIntro) {
            enterTitleMenuDirectly();
        } else if (sequence.phase === 'idle') {
            beginSequence();
        }
    }

    function finishPreIntroOpening() {
        const revealScene = preIntro.revealScene;
        const orbitElapsed = preIntro.orbitElapsed;
        preIntro.active = false;
        preIntro.phase = 'done';
        preIntro.completed = true;
        preIntro.elapsed = 0;
        preIntro.forceIntro = false;
        hidePreIntroOverlay();
        if (revealScene) {
            // Hand the already-spinning title camera over to the menu at the same
            // orbit time so there is no snap or speed change.
            enterTitleMenuDirectly(orbitElapsed);
        } else {
            window.__preIntroBlankGround = false;
            if (sequence.phase === 'idle') {
                // Normal mode / skipped opening: the intro starts only now that the
                // opening and ground fade are complete and the overlay is gone.
                beginSequence();
            }
        }
    }

    window.skipPreIntroOpening = function () {
        if (!preIntro.active) return false;
        finishPreIntroOpening();
        return true;
    };

    function updatePreIntroSequence(deltaTime) {
        if (!preIntro.active) return;
        const dt = Math.max(0, deltaTime || 0);
        preIntro.elapsed += dt;
        if (preIntro.revealScene) {
            // Keep the title camera orbiting at its normal main-menu speed for the
            // whole opening instead of replaying the fast intro orbit.
            preIntro.orbitElapsed += dt;
            applyOrbitPose(preIntro.orbitElapsed);
        }
        let guard = 0;
        while (preIntro.active && guard++ < 8) {
            const phase = preIntro.phase;
            let duration = 0;
            if (phase === 'pop1') duration = getPreIntroOpeningValue('popIn', 0);
            else if (phase === 'hold1') duration = getPreIntroOpeningValue('hold', 0);
            else if (phase === 'out1') duration = getPreIntroOpeningValue('popOut', 0);
            else if (phase === 'gap') duration = getPreIntroOpeningValue('gap', 0);
            else if (phase === 'pop2') duration = getPreIntroOpeningValue('popIn2', 0);
            else if (phase === 'open') duration = getPreIntroOpeningValue('open', 0.001);
            else if (phase === 'groundFade') duration = getPreIntroOpeningValue('groundFade', 0);
            else return;

            if (preIntro.elapsed < duration) break;
            preIntro.elapsed -= duration;
            if (phase === 'pop1') preIntro.phase = 'hold1';
            else if (phase === 'hold1') preIntro.phase = 'out1';
            else if (phase === 'out1') preIntro.phase = 'gap';
            else if (phase === 'gap') preIntro.phase = 'pop2';
            else if (phase === 'pop2') {
                preIntro.phase = 'open';
            } else if (phase === 'open') {
                if (preIntro.revealScene) {
                    finishPreIntroOpening();
                    return;
                }
                preIntro.phase = 'groundFade';
            } else if (phase === 'groundFade') {
                finishPreIntroOpening();
                return;
            }
        }
        if (!preIntro.active) return;
        renderPreIntroFrame();
    }
    window.updatePreIntroSequence = updatePreIntroSequence;

    // Jump straight to the title/main menu (full sky, title orbit pose, menu visible).
    // Optional orbitElapsed preserves the pre-intro title orbit angle during handoff.
    function enterTitleMenuDirectly(orbitElapsed) {
        if (window.clearBootWaitForStart) window.clearBootWaitForStart();
        if (window.hideBootLoader) window.hideBootLoader();
        if (window.exitGamePointerLock) window.exitGamePointerLock();
        const duration = getBaseIntroDuration();
        const parsedOrbit = Number(orbitElapsed);
        const elapsed = Number.isFinite(parsedOrbit) && parsedOrbit >= duration
            ? parsedOrbit
            : duration;
        resetPlayerAndCameraForIntro();
        setPlayerControlEnabled(false);
        setBodyIntroMode(true);
        setBodyTitleMenuMode(true);
        if (window.setIntroMenuMode) window.setIntroMenuMode(false);
        sequence.phase = 'menu';
        sequence.baseDuration = duration;
        sequence.groundDelay = 0;
        sequence.groundStarted = true;
        sequence.duration = duration;
        sequence.elapsed = elapsed;
        sequence.menuShown = true;
        sequence.enter = null;
        window.isIntroSequenceActive = true;
        applyOrbitPose(elapsed);
        prepareTitleMenuVisualBackdrop();
        if (window.showIntroMenu) window.showIntroMenu();
        if (window.updateMobileControlsVisibility) window.updateMobileControlsVisibility();
        if (window.updateCursorVisibility) window.updateCursorVisibility();
    }

    function startExistingIntroNow() {
        if (!window.isLandscape) return false;
        if (window.clearBootWaitForStart) window.clearBootWaitForStart();
        if (window.hideBootLoader) window.hideBootLoader();
        cancelPreIntroOverlay();
        sequence.phase = 'idle';
        sequence.elapsed = 0;
        sequence.menuShown = false;
        sequence.enter = null;
        window.isIntroSequenceActive = false;
        if (window.hideIntroMenu) window.hideIntroMenu();
        beginSequence();
        return true;
    }

    window.jumpToIntroSequence = function () {
        if (!window.isGameBooted) return false;
        return startExistingIntroNow();
    };

    window.skipIntroToMainMenu = function () {
        if (!window.isGameBooted) return false;
        cancelPreIntroOverlay();
        enterTitleMenuDirectly();
        return true;
    };

    window.jumpToMainMenu = function () {
        return window.skipIntroToMainMenu();
    };

    window.resetIntroForBoot = function () {
        if (window.clearBootWaitForStart) window.clearBootWaitForStart();
        cancelPreIntroOverlay();
        preIntro.phase = 'idle';
        preIntro.completed = false;
        preIntro.active = false;
        preIntro.elapsed = 0;
        preIntro.forceIntro = false;
        preIntro.orbitElapsed = 0;
        sequence.phase = 'idle';
        sequence.elapsed = 0;
        sequence.duration = 0;
        sequence.baseDuration = 0;
        sequence.groundDelay = 0;
        sequence.groundStarted = true;
        sequence.menuShown = false;
        sequence.enter = null;
        window.isIntroSequenceActive = false;
        setPlayerControlEnabled(false);
        setBodyIntroMode(true);
        setBodyTitleMenuMode(true);
        if (window.setIntroMenuMode) window.setIntroMenuMode(false);
        if (window.hideIntroMenu) window.hideIntroMenu();
        resetPlayerAndCameraForIntro();
        preparePreIntroBlankVisualBackdrop();
        if (window.updateMobileControlsVisibility) window.updateMobileControlsVisibility();
        if (window.updateCursorVisibility) window.updateCursorVisibility();
    };

    // Orbit pose for a given elapsed time. Radius/height/pan ease over the travel duration.
    // Spin speed starts at startSpinPeriod and eases (with the same smoothstep as travel)
    // to endSpinPeriod; after travel ends the camera keeps spinning at endSpinPeriod even
    // while the menu waits for a click. Yaw tracks the beam at the origin; pitch pans up
    // from straight down by panUpAngle degrees.
    function applyOrbitPose(elapsed) {
        const cam = window.camera;
        if (!cam) return;
        const delay = Math.max(0, Number(INTRO_CAMERA.cameraStartDelay) || 0);
        const t = Math.max(0, elapsed - delay);
        const baseDuration = Math.max(0.1, sequence.baseDuration || sequence.duration || 1);
        const speedMultiplier = Math.max(0.05, Number(INTRO_CAMERA.moveSpeedMultiplier) || 2.1);
        const moveDuration = Math.max(0.1, baseDuration / speedMultiplier);
        const progress = clamp01(t / moveDuration);
        const travel = smoothstep01(progress);
        const radius = INTRO_CAMERA.endRadius * travel;
        const height = INTRO_CAMERA.startY + (INTRO_CAMERA.endY - INTRO_CAMERA.startY) * travel;

        const startPeriod = Math.max(0.1, Number(INTRO_CAMERA.startSpinPeriod) || 4);
        const endPeriod = Math.max(0.1, Number(INTRO_CAMERA.endSpinPeriod) || 50);
        const startOmega = (Math.PI * 2) / startPeriod;
        const endOmega = (Math.PI * 2) / endPeriod;
        const deltaOmega = endOmega - startOmega;
        // Integral of omega0 + deltaOmega * smoothstep(t / moveDuration) dt:
        // while travelling, smoothstep's integral is D * (p^3 - 0.5 * p^4); after travel
        // ends, spin continues at endOmega.
        const travelTime = Math.min(t, moveDuration);
        const travelProgress = clamp01(travelTime / moveDuration);
        const travelSpin = startOmega * travelTime + deltaOmega * moveDuration * (travelProgress * travelProgress * travelProgress - 0.5 * travelProgress * travelProgress * travelProgress * travelProgress);
        const spinAngle = travelSpin + endOmega * Math.max(0, t - moveDuration);
        const angle = INTRO_CAMERA.startAngle + spinAngle;
        const yaw = Math.PI / 2 - angle; // Faces the vertical beam at the origin
        const pitch = -Math.PI / 2 + INTRO_CAMERA.panUpAngle * travel;

        cam.position.set(
            Math.cos(angle) * radius,
            height,
            Math.sin(angle) * radius
        );
        cam.rotation.order = 'YXZ';
        cam.rotation.set(pitch, yaw, 0, 'YXZ');
    }

    function setPlayerControlEnabled(enabled) {
        window.isPlayerControlEnabled = !!enabled;
        if (!enabled && window.keysPressed) window.keysPressed = {};
    }

    function beginSequence() {
        if (sequence.phase !== 'idle') return;
        if (!window.isLandscape) return;
        if (window.clearBootWaitForStart) window.clearBootWaitForStart();
        if (window.hideBootLoader) window.hideBootLoader();
        if (preIntro.active) cancelPreIntroOverlay();
        window.__preIntroBlankGround = false;

        sequence.phase = 'intro';
        sequence.elapsed = 0;
        sequence.duration = 0;
        sequence.baseDuration = 0;
        sequence.groundDelay = 0;
        sequence.groundStarted = true;
        sequence.menuShown = false;
        sequence.enter = null;
        window.isIntroSequenceActive = true;
        setPlayerControlEnabled(false);
        setBodyIntroMode(true);
        setBodyTitleMenuMode(true);
        if (window.setIntroMenuMode) window.setIntroMenuMode(false);
        if (window.hideIntroMenu) window.hideIntroMenu();
        if (window.updateMobileControlsVisibility) window.updateMobileControlsVisibility();
        resetPlayerAndCameraForIntro();

        const playIntro = !window.gameSettings || window.gameSettings.playIntroOnLoad !== false;
        if (playIntro && window.startIntroAnimation) {
            // Ground wave + sky reveal start immediately so the first plus expands while
            // the camera is still holding its top-down start pose. The camera begins its
            // outward/up/pan/spin motion after cameraStartDelay.
            window.startIntroAnimation();
            const introState = window.__introState;
            const animDuration = Math.max(1, introState && introState.duration ? introState.duration : 5);
            const groundDelay = Math.max(0, Number(INTRO_CAMERA.groundStartDelay) || 0);
            sequence.baseDuration = animDuration;
            sequence.groundDelay = groundDelay;
            sequence.duration = animDuration + groundDelay;
            if (groundDelay > 0) {
                sequence.groundStarted = false;
                if (introState) introState.active = false;
            }
        } else {
            // Wave/sky intro disabled in settings: skip that reveal but keep the camera
            // orbit/title intro and show the full sky immediately.
            if (window.__introState) window.__introState.active = false;
            window.isIntroAnimationPlaying = false;
            if (window.setSkyBackgroundMode) window.setSkyBackgroundMode('full');
            const base = window.gameSettings && window.gameSettings.introAnimation
                ? Number(window.gameSettings.introAnimation.duration)
                : 5;
            sequence.baseDuration = Math.max(1, isFinite(base) ? base : 5);
            sequence.duration = sequence.baseDuration;
        }
        applyOrbitPose(0);

        if (window.updateCursorVisibility) window.updateCursorVisibility();
    }

    window.startIntroSequence = beginSequence;

    // Replays the existing intro from the start (used by the temporary Intro Tuner).
    window.restartIntroSequence = function () {
        if (!window.isLandscape) return;
        if (!window.isGameBooted && sequence.phase === 'idle') return;
        startExistingIntroNow();
    };

    // Called once preload tasks have finished and whenever orientation becomes landscape.
    window.tryStartIntroSequence = function () {
        if (!window.isGameBooted) return;
        if (window.isWaitingForStartInput) return;
        if (!window.isLandscape) return;
        if (preIntro.active) return;
        if (preIntro.completed && sequence.phase === 'idle') {
            continueAfterPreIntro(preIntro.forceIntro);
            return;
        }
        if (sequence.phase !== 'idle') return;
        if (preIntro.phase === 'idle') {
            startPreIntroSequence();
            return;
        }
        beginSequence();
    };

    window.updateIntroSequence = function (deltaTime) {
        const dt = Math.max(0, deltaTime || 0);
        if (sequence.phase === 'intro' || sequence.phase === 'menu') {
            sequence.elapsed += dt;

            // Optional ground/sky reveal delay (0 by default; tunable in the Intro Tuner).
            if (!sequence.groundStarted && sequence.elapsed >= sequence.groundDelay) {
                sequence.groundStarted = true;
                if (window.__introState) window.__introState.active = true;
            }

            applyOrbitPose(sequence.elapsed);

            if (!sequence.menuShown && sequence.duration > 0 &&
                (sequence.elapsed / sequence.duration) >= INTRO_CAMERA.menuRevealProgress) {
                sequence.menuShown = true;
                if (window.showIntroMenu) window.showIntroMenu();
            }
            if (sequence.phase === 'intro' && sequence.elapsed >= sequence.duration) {
                sequence.phase = 'menu';
                if (!sequence.menuShown) {
                    sequence.menuShown = true;
                    if (window.showIntroMenu) window.showIntroMenu();
                }
            }
        } else if (sequence.phase === 'entering' && sequence.enter) {
            sequence.elapsed += dt;
            const t = clamp01(sequence.elapsed / sequence.enter.duration);
            const e = easeInOutCubic(t);
            const cam = window.camera;
            cam.position.lerpVectors(sequence.enter.fromPos, sequence.enter.toPos, e);
            cam.quaternion.slerpQuaternions(
                sequence.enter.fromQuat,
                sequence.enter.toQuat,
                e
            );
            if (t >= 1) finishEntering(!!sequence.enter.resume);
        }
    };

    function finishEntering(isResume) {
        sequence.phase = 'done';
        sequence.elapsed = 0;
        sequence.enter = null;
        sequence.menuShown = false;
        window.isIntroSequenceActive = false;

        if (!isResume) {
            // Fresh entry from the title intro: place the player camera at the character.
            const cam = window.camera;
            if (cam) {
                cam.position.set(0, 5.0, 0);
                cam.rotation.order = 'YXZ';
                cam.rotation.set(0, 0, 0, 'YXZ');
            }
            window.cameraYaw = 0;
            window.cameraPitch = 0;
            window.currentBaseCameraHeight = 5.0;
            window.isFlying = false;
            window.isNoClipActive = false;
        }
        if (window.player) {
            if (window.player.velocity) window.player.velocity.set(0, 0, 0);
            window.player.onGround = true;
        }
        if (window.keysPressed) window.keysPressed = {};

        setPlayerControlEnabled(true);
        setBodyIntroMode(false);
        setBodyTitleMenuMode(false);
        if (window.hideIntroMenu) window.hideIntroMenu();
        if (window.updateMobileControlsVisibility) window.updateMobileControlsVisibility();
        if (window.updateCursorVisibility) window.updateCursorVisibility();
    }

    // Enter Your Canvas: smoothly hand the camera from the intro orbit to the character
    // camera, then re-enable movement. When resuming from an in-game pause, keep the
    // player's current position/view.
    window.enterCanvas = function () {
        if (sequence.phase === 'entering' || sequence.phase === 'done' || sequence.phase === 'idle') return;
        if (!sequence.menuShown && sequence.phase !== 'paused') return;

        // Request focus while we still have the button-click user gesture.
        if (window.requestGamePointerLock) window.requestGamePointerLock();
        if (window.requestGameFullscreen) window.requestGameFullscreen();

        if (sequence.phase === 'paused') {
            finishEntering(true);
            return;
        }

        const cam = window.camera;
        const toPos = new THREE.Vector3(0, 5.0, 0);
        const toQuat = new THREE.Quaternion();
        sequence.enter = {
            fromPos: cam.position.clone(),
            fromQuat: cam.quaternion.clone(),
            toPos: toPos,
            toQuat: toQuat,
            duration: INTRO_CAMERA.enterDuration,
            resume: false
        };
        sequence.phase = 'entering';
        sequence.elapsed = 0;
        if (window.hideIntroMenu) window.hideIntroMenu();
    };

    // Close the in-game pause menu and return to the player view (used by Escape).
    window.resumeFromPausedMenu = function () {
        if (sequence.phase !== 'paused') return false;
        window.enterCanvas();
        return true;
    };

    // Re-show the menu over the current player view (in-game pause menu = main menu variant).
    window.pauseIntroSequence = function () {
        if (sequence.phase !== 'done') return;
        sequence.phase = 'paused';
        sequence.elapsed = 0;
        sequence.menuShown = true;
        sequence.enter = null;
        window.isIntroSequenceActive = true;
        setPlayerControlEnabled(false);
        setBodyIntroMode(true);
        // Pause menu is a gameplay overlay, not the title screen: keep the dev HUD visible.
        setBodyTitleMenuMode(false);
        if (window.player) {
            if (window.player.velocity) window.player.velocity.set(0, 0, 0);
            window.player.onGround = true;
        }
        if (window.setIntroMenuMode) window.setIntroMenuMode(true);
        if (window.showIntroMenu) window.showIntroMenu();
        if (window.updateMobileControlsVisibility) window.updateMobileControlsVisibility();
        if (window.updateCursorVisibility) window.updateCursorVisibility();
    };
})();
