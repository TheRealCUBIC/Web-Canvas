/* Intro_System.js
   Responsibilities: Intro camera animation, menu reveal timing, camera hand-over to the
   player, and pausing/resuming the intro sequence. Visual sky/ground intro timing stays in
   Visual_Engine.js, UI overlay markup/animation lives in index.html, UI_System.js and CSS.
*/

(function () {
    // Camera intro: starts directly above the origin looking straight down. It holds that
    // pose while the first ground plus expands, then spirals outward around the vertical
    // beam at (0, 0) while panning up 90 degrees to level.
    // Kept mutable so the temporary Intro Tuner can adjust it live.
    const INTRO_CAMERA = {
        startY: 5.0,                 // Starting height above the ground
        endY: 25.0,                  // Final height
        endRadius: 80.0,             // Final distance from the middle
        startAngle: Math.PI / 2,     // Matches the top-down initial orientation at radius 0
        spinPeriod: 24.0,            // Seconds per clockwise revolution (slower, calmer orbit)
        moveSpeedMultiplier: 1.5,    // Outward travel + pan up relative to intro animation duration
        panUpAngle: Math.PI / 2,     // Pans up 90 degrees from straight down (-90) to level (0)
        cameraStartDelay: 0.5,       // Hold the top-down start pose while the first plus expands
        groundStartDelay: 0.0,       // Ground/sky reveal starts immediately by default
        menuRevealProgress: 0.5,     // Logo/buttons appear halfway through the intro
        enterDuration: 1.35          // Smooth orbit -> player camera transition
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

    function clamp01(v) {
        return Math.max(0, Math.min(1, v));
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
        if (window.isNoClipActive) window.isNoClipActive = false;
    }

    // Orbit pose for a given elapsed time. The camera first holds its top-down start pose
    // for cameraStartDelay so the first ground plus is clearly visible, then radius/height/
    // pan ease over the faster travel duration while the clockwise spin runs at a constant
    // angular speed (even while the menu waits for a click). Yaw tracks the beam at the
    // origin; pitch pans up from straight down by panUpAngle degrees.
    function applyOrbitPose(elapsed) {
        const cam = window.camera;
        if (!cam) return;
        const delay = Math.max(0, Number(INTRO_CAMERA.cameraStartDelay) || 0);
        const t = Math.max(0, elapsed - delay);
        const baseDuration = Math.max(0.1, sequence.baseDuration || sequence.duration || 1);
        const speedMultiplier = Math.max(0.05, Number(INTRO_CAMERA.moveSpeedMultiplier) || 1.5);
        const moveDuration = Math.max(0.1, baseDuration / speedMultiplier);
        const progress = clamp01(t / moveDuration);
        const travel = smoothstep01(progress);
        const radius = INTRO_CAMERA.endRadius * travel;
        const height = INTRO_CAMERA.startY + (INTRO_CAMERA.endY - INTRO_CAMERA.startY) * travel;
        const spinPeriod = Math.max(0.1, Number(INTRO_CAMERA.spinPeriod) || 24);
        const angle = INTRO_CAMERA.startAngle + ((Math.PI * 2) / spinPeriod) * t;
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

    // Replays the whole intro from the start (used by the temporary Intro Tuner).
    window.restartIntroSequence = function () {
        if (!window.isLandscape) return;
        if (!window.isGameBooted && sequence.phase === 'idle') return;
        sequence.phase = 'idle';
        sequence.elapsed = 0;
        sequence.enter = null;
        window.isIntroSequenceActive = false;
        beginSequence();
    };

    // Called once preload tasks have finished and whenever orientation becomes landscape.
    window.tryStartIntroSequence = function () {
        if (!window.isGameBooted) return;
        if (!window.isLandscape) return;
        if (sequence.phase !== 'idle') return;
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
        }
        if (window.player) {
            if (window.player.velocity) window.player.velocity.set(0, 0, 0);
            window.player.onGround = true;
        }
        if (window.keysPressed) window.keysPressed = {};

        setPlayerControlEnabled(true);
        setBodyIntroMode(false);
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
