/* Intro_System.js
   Responsibilities: Intro camera animation, menu reveal timing, camera hand-over to the
   player, and pausing/resuming the intro sequence. Visual sky/ground intro timing stays in
   Visual_Engine.js, UI overlay markup/animation lives in index.html, UI_System.js and CSS.
*/

(function () {
    // Camera intro: starts directly above the origin looking straight down, then spirals
    // outward while continuously orbiting clockwise around the vertical beam at (0, 0).
    const INTRO_CAMERA = Object.freeze({
        startY: 5.0,                 // Start pose y=5 (reconciles the "2 -> 10" rise as 5 -> 10)
        endY: 10.0,                  // Slowly rise to this height
        endRadius: 30.0,             // Move this far away from the middle
        startAngle: Math.PI / 2,     // Matches the top-down initial orientation at radius 0
        angularSpeed: (Math.PI * 2) / 6, // Clockwise, one full turn every 6 seconds (always spinning)
        menuRevealProgress: 0.5,     // Logo/buttons appear halfway through the intro
        enterDuration: 1.35          // Smooth orbit -> player camera transition
    });
    window.INTRO_CAMERA = INTRO_CAMERA;

    const sequence = {
        phase: 'idle', // idle | intro | menu | entering | paused | done
        elapsed: 0,
        duration: 0,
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

    // Orbit pose for a given elapsed time. Radius/height ease over the intro duration,
    // while the clockwise spin keeps running at a constant angular speed (even while the
    // menu waits for a click). The camera always points at the beam base at (0, 0, 0).
    function applyOrbitPose(elapsed) {
        const cam = window.camera;
        if (!cam) return;
        const duration = sequence.duration;
        const progress = duration > 0 ? clamp01(elapsed / duration) : 1;
        const travel = smoothstep01(progress);
        const radius = INTRO_CAMERA.endRadius * travel;
        const height = INTRO_CAMERA.startY + (INTRO_CAMERA.endY - INTRO_CAMERA.startY) * travel;
        const angle = INTRO_CAMERA.startAngle + INTRO_CAMERA.angularSpeed * elapsed;

        if (radius < 1e-4) {
            cam.position.set(0, height, 0);
            cam.rotation.order = 'YXZ';
            cam.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
        } else {
            cam.position.set(
                Math.cos(angle) * radius,
                height,
                Math.sin(angle) * radius
            );
            cam.up.set(0, 1, 0);
            cam.lookAt(0, 0, 0);
        }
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
        sequence.menuShown = false;
        sequence.enter = null;
        window.isIntroSequenceActive = true;
        setPlayerControlEnabled(false);
        setBodyIntroMode(true);
        if (window.hideIntroMenu) window.hideIntroMenu();
        if (window.updateMobileControlsVisibility) window.updateMobileControlsVisibility();
        resetPlayerAndCameraForIntro();

        const playIntro = !window.gameSettings || window.gameSettings.playIntroOnLoad !== false;
        if (playIntro && window.startIntroAnimation) {
            // Run the existing settings-driven grid wave + sky reveal alongside the camera orbit.
            window.startIntroAnimation();
            const introState = window.__introState;
            sequence.duration = Math.max(1, introState && introState.duration ? introState.duration : 5);
        } else {
            // Wave/sky intro disabled in settings: skip that reveal but keep the camera
            // orbit/title intro and show the full sky immediately.
            if (window.setSkyBackgroundMode) window.setSkyBackgroundMode('full');
            const base = window.gameSettings && window.gameSettings.introAnimation
                ? Number(window.gameSettings.introAnimation.duration)
                : 5;
            sequence.duration = Math.max(1, isFinite(base) ? base : 5);
        }
        applyOrbitPose(0);

        if (window.updateCursorVisibility) window.updateCursorVisibility();
    }

    window.startIntroSequence = beginSequence;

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

    // Re-show the menu over the current player view (replacement for the old pause screen).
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
        if (window.showIntroMenu) window.showIntroMenu();
        if (window.updateMobileControlsVisibility) window.updateMobileControlsVisibility();
        if (window.updateCursorVisibility) window.updateCursorVisibility();
    };
})();
