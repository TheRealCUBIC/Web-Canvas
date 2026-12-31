/* Intro_System.js
   Responsibilities: Intro camera animation, menu reveal timing, camera hand-over to the
   player, and pausing/resuming the intro sequence. Visual sky/ground intro timing stays in
   Visual_Engine.js, UI overlay markup/animation lives in index.html, UI_System.js and CSS.
*/

(function () {
    // Camera intro: starts directly above the origin looking straight down, then spirals
    // outward around the vertical beam at (0, 0) while panning up 90 degrees to level.
    const INTRO_CAMERA = Object.freeze({
        startY: 5.0,                 // Starting height above the ground
        endY: 25.0,                  // Further up from 10 to 25
        endRadius: 80.0,             // Previous 30, then 50 farther from the middle
        startAngle: Math.PI / 2,     // Matches the top-down initial orientation at radius 0
        angularSpeed: (Math.PI * 2) / 12, // Clockwise, 2x slower spin (one turn every 12 seconds)
        moveSpeedMultiplier: 1.5,    // Outward travel + pan up happen ~1.5x faster
        panUpAngle: Math.PI / 2,     // Pitches from straight down (-90 deg) up 90 deg to level (0 deg)
        groundStartDelay: 1.5,       // Camera starts this many seconds before the ground/sky reveal
        menuRevealProgress: 0.5,     // Logo/buttons appear halfway through the intro
        enterDuration: 1.35          // Smooth orbit -> player camera transition
    });
    window.INTRO_CAMERA = INTRO_CAMERA;

    const sequence = {
        phase: 'idle', // idle | intro | menu | entering | paused | done
        elapsed: 0,
        duration: 0,
        moveDuration: 0,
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

    // Orbit pose for a given elapsed time. Radius/height/pan ease over the faster travel
    // duration, while the clockwise spin keeps running at a constant angular speed (even
    // while the menu waits for a click). Yaw tracks the beam at the origin; pitch pans up
    // by exactly 90 degrees from straight down (-90 deg) to level (0 deg).
    function applyOrbitPose(elapsed) {
        const cam = window.camera;
        if (!cam) return;
        const duration = sequence.moveDuration || sequence.duration;
        const progress = duration > 0 ? clamp01(elapsed / duration) : 1;
        const travel = smoothstep01(progress);
        const radius = INTRO_CAMERA.endRadius * travel;
        const height = INTRO_CAMERA.startY + (INTRO_CAMERA.endY - INTRO_CAMERA.startY) * travel;
        const angle = INTRO_CAMERA.startAngle + INTRO_CAMERA.angularSpeed * elapsed;
        const yaw = Math.PI / 2 - angle; // Faces the vertical beam at the origin
        const pitch = -INTRO_CAMERA.panUpAngle * (1 - travel);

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
        sequence.moveDuration = 0;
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
            // Run the existing settings-driven grid wave + sky reveal after a camera-only
            // lead-in: the camera starts first while the ground and sky hold their blank
            // starting state, then the rest of the intro unfolds.
            window.startIntroAnimation();
            const introState = window.__introState;
            const animDuration = Math.max(1, introState && introState.duration ? introState.duration : 5);
            sequence.groundDelay = INTRO_CAMERA.groundStartDelay;
            sequence.groundStarted = false;
            sequence.duration = animDuration + sequence.groundDelay;
            sequence.moveDuration = Math.max(0.1, animDuration / INTRO_CAMERA.moveSpeedMultiplier);
            if (introState) introState.active = false;
        } else {
            // Wave/sky intro disabled in settings: skip that reveal but keep the camera
            // orbit/title intro and show the full sky immediately.
            if (window.setSkyBackgroundMode) window.setSkyBackgroundMode('full');
            const base = window.gameSettings && window.gameSettings.introAnimation
                ? Number(window.gameSettings.introAnimation.duration)
                : 5;
            sequence.duration = Math.max(1, isFinite(base) ? base : 5);
            sequence.moveDuration = Math.max(0.1, sequence.duration / INTRO_CAMERA.moveSpeedMultiplier);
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

            // The camera gets a head start: hold the ground/sky reveal at its blank
            // starting state until the lead-in finishes, then let it play.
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
