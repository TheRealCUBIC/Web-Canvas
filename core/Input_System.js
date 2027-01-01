/* Input_System.js
   Responsibilities: Handle User Input (Keyboard, Mouse, Touch, Gamepad), Window Resize, and Orientation.
*/

// --- Input Globals ---
window.keysPressed = {};
window.isPointerLocked = false;
window.gamepadIndex = -1;
window.isLandscape = false;
window.isMouseActive = true;
window.currentInputType = 'keyboard';

// Internal Input State
let lastInputTypeChangeTime = 0;
const inputSwitchCooldown = 1000;
let mouseActivityTimeout;
let touchCameraActive = false;
let lastTouchX, lastTouchY;
let touchIdentifierForCamera = null;

// --- Setup ---

window.setupInputListeners = function () {
    // Keyboard & Mouse
    document.addEventListener('mousemove', onDocumentMouseMove);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    // Capture-phase suppression: block browser shortcuts while the game has focus.
    window.addEventListener('keydown', suppressBrowserShortcuts, true);
    window.addEventListener('keyup', suppressBrowserShortcuts, true);
    window.addEventListener('keypress', suppressBrowserShortcuts, true);
    document.addEventListener('contextmenu', (e) => { if (window.isGameFocused && window.isGameFocused()) e.preventDefault(); });
    document.body.addEventListener('click', handleDocumentClick);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    // Denied pointer lock (e.g. no fresh user gesture) is expected; handle quietly.
    document.addEventListener('pointerlockerror', () => { });

    // Mobile / Touch
    if (window.isMobileDevice()) {
        document.addEventListener('touchstart', onDocumentTouchStart, { passive: false });
        document.addEventListener('touchmove', onDocumentTouchMove, { passive: false });
        document.addEventListener('touchend', onDocumentTouchEnd, { passive: false });
    }

    // Orientation checks on all platforms (covers real devices, emulation, narrow windows)
    window.addEventListener('orientationchange', window.checkOrientation);
    window.addEventListener('resize', window.checkOrientation);

    // Fullscreen API changes (all platforms)
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    // Focused game always goes fullscreen: retry when the window regains focus or
    // the player interacts with the page (browsers need a user gesture for this).
    window.addEventListener('focus', function () {
        if (window.isLandscape && window.ensureGameFullscreen) {
            window.ensureGameFullscreen();
        }
    });
    document.addEventListener('pointerdown', function (event) {
        if (window.isLandscape && !isTypingTarget(event.target) && window.ensureGameFullscreen) {
            window.ensureGameFullscreen();
        }
    }, true);

    // Window Resize (General)
    window.addEventListener('resize', onWindowResize, false);

    // Gamepad
    window.addEventListener("gamepadconnected", (e) => {
        window.gamepadIndex = e.gamepad.index;
        notifyInputTypeChange('gamepad', "Controller Detected", "assests/images/Blanck_Canvas/Global_Sprites/PS_Controller.webp");
    });

    window.addEventListener("gamepaddisconnected", (e) => {
        if (window.gamepadIndex === e.gamepad.index) window.gamepadIndex = -1;
        if (!window.isMobileDevice()) notifyInputTypeChange('keyboard');
    });
};

// --- Helper Functions ---

window.isMobileDevice = function () {
    return /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

window.isGamepadConnected = function () {
    const gamepads = navigator.getGamepads();
    for (let i = 0; i < gamepads.length; i++) {
        if (gamepads[i]) return true;
    }
    return false;
};

window.isFullscreenActive = function () {
    return !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
};

window.isGameFocused = function () {
    // "Focused in game" = pointer locked to the game canvas (and we also force fullscreen).
    return !!(window.isPointerLocked || (window.isFullscreenActive() && !window.isMobileDevice()));
};

// Captures Escape while fullscreen so it opens the pause menu instead of leaving
// fullscreen/focus. F11 remains the browser-owned way in/out of fullscreen.
window.lockGameKeyboard = function () {
    if (!navigator.keyboard || typeof navigator.keyboard.lock !== 'function') return;
    try {
        const p = navigator.keyboard.lock(['Escape']);
        if (p && typeof p.catch === 'function') p.catch(() => null);
    } catch (e) { }
};

window.unlockGameKeyboard = function () {
    if (!navigator.keyboard || typeof navigator.keyboard.unlock !== 'function') return;
    try {
        navigator.keyboard.unlock();
    } catch (e) { }
};

window.requestGameFullscreen = function (options) {
    const silent = !!(options && options.silent);
    const warn = function (message, error) {
        if (!silent) console.warn(message, error);
    };
    if (window.isFullscreenActive()) {
        window.lockGameKeyboard();
        return Promise.resolve();
    }
    const element = document.documentElement || document.body;
    try {
        let p;
        if (element.requestFullscreen) p = element.requestFullscreen();
        else if (element.webkitRequestFullscreen) p = element.webkitRequestFullscreen();
        else if (element.mozRequestFullScreen) p = element.mozRequestFullScreen();
        else if (element.msRequestFullscreen) p = element.msRequestFullscreen();
        if (p && typeof p.then === 'function') {
            return p.then(() => {
                window.lockGameKeyboard();
            }).catch((e) => warn('Fullscreen request failed:', e));
        }
        window.lockGameKeyboard();
        return Promise.resolve();
    } catch (e) {
        warn('Fullscreen request failed:', e);
        return Promise.resolve();
    }
};

// Keep fullscreen tied to game focus without spamming warnings when the browser
// refuses a request that did not come from a user gesture.
window.ensureGameFullscreen = function () {
    if (window.isFullscreenActive()) {
        window.lockGameKeyboard();
        return;
    }
    if (window.requestGameFullscreen) window.requestGameFullscreen({ silent: true });
};

window.exitGameFullscreen = function () {
    if (!window.isFullscreenActive()) return Promise.resolve();
    try {
        let p;
        if (document.exitFullscreen) p = document.exitFullscreen();
        else if (document.webkitExitFullscreen) p = document.webkitExitFullscreen();
        else if (document.mozCancelFullScreen) p = document.mozCancelFullScreen();
        else if (document.msExitFullscreen) p = document.msExitFullscreen();
        if (p && typeof p.catch === 'function') return p.catch((e) => console.warn('Exit fullscreen failed:', e));
        return Promise.resolve();
    } catch (e) {
        console.warn('Exit fullscreen failed:', e);
        return Promise.resolve();
    }
};

window.requestGamePointerLock = function () {
    if (window.isPointerLocked || window.isMobileDevice()) return Promise.resolve();
    const canvas = window.renderer && window.renderer.domElement;
    if (!canvas || typeof canvas.requestPointerLock !== 'function') return Promise.resolve();
    try {
        // Modern browsers return a Promise here; an unhandled rejection (e.g. no fresh
        // user gesture) would surface as an uncaught error. Swallow expected denials.
        const p = canvas.requestPointerLock();
        if (p && typeof p.catch === 'function') return p.catch(() => null);
        return Promise.resolve();
    } catch (e) {
        return Promise.resolve();
    }
};

window.exitGamePointerLock = function () {
    if (!window.isPointerLocked || typeof document.exitPointerLock !== 'function') return Promise.resolve();
    try {
        const p = document.exitPointerLock();
        if (p && typeof p.catch === 'function') return p.catch(() => null);
        return Promise.resolve();
    } catch (e) {
        return Promise.resolve();
    }
};

function isTypingTarget(target) {
    return !!(target && (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
    ));
}

function suppressBrowserShortcuts(event) {
    // Only suppress when the game is focused (fullscreen/pointer-locked gameplay).
    if (!window.isGameFocused || !window.isGameFocused()) return;

    // F11 is the only way in/out of focus (browser handles it). Don't interfere.
    if (event.code === 'F11' || event.key === 'F11') return;

    // When typing in an actual UI field, don't nuke basic editing keys.
    if (isTypingTarget(event.target)) return;

    // Prevent browser defaults (Ctrl+W close tab, Ctrl+S save, space scroll, etc.)
    // Do NOT stop propagation so our game handlers still receive the event.
    event.preventDefault();
}

function notifyInputTypeChange(type, announcementText, announcementIcon) {
    const currentTime = performance.now();
    if (window.currentInputType !== type && (currentTime - lastInputTypeChangeTime > inputSwitchCooldown)) {
        window.currentInputType = type;
        lastInputTypeChangeTime = currentTime;

        if (window.updateCursorVisibility) window.updateCursorVisibility();

        if (announcementText && window.createAnnouncement) {
            window.createAnnouncement(announcementText, announcementIcon);
        }
    }
}

// --- Window & Orientation Handlers ---

window.checkOrientation = function () {
    const orientationMessage = document.getElementById('orientation-message');
    const gameElementsWrapper = document.getElementById('game-elements-wrapper');

    const isPortraitCapable = window.isMobileDevice() ||
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        window.innerWidth <= 600;
    const isPortrait = window.innerHeight > window.innerWidth;

    if (isPortraitCapable && isPortrait) {
        window.isLandscape = false;
        window.keysPressed = {};
        if (orientationMessage) {
            orientationMessage.style.display = 'flex';
            orientationMessage.style.position = 'fixed';
            orientationMessage.style.zIndex = '10000';
        }
        if (gameElementsWrapper) gameElementsWrapper.style.display = 'none';
    } else {
        window.isLandscape = true;
        if (orientationMessage) orientationMessage.style.display = 'none';
        if (gameElementsWrapper) gameElementsWrapper.style.display = 'contents';
    }
    onWindowResize();
    handleFullscreenChange();
    // Starts the intro only once boot preload is complete and the screen is landscape.
    // If we rotated back from portrait, the paused intro simply resumes from its old state.
    if (window.isLandscape && window.tryStartIntroSequence) window.tryStartIntroSequence();
};

function onWindowResize() {
    const gameElementsWrapper = document.getElementById('game-elements-wrapper');
    // Only resize visuals if the game is actually visible
    if (gameElementsWrapper && gameElementsWrapper.style.display !== 'none') {
        // Call Visual_Engine resize logic if available
        if (typeof handleVisualResize === 'function') {
            handleVisualResize(window.gameSettings);
        }
        if (window.renderer && window.renderer.domElement) {
            window.renderer.domElement.style.width = '100vw';
            window.renderer.domElement.style.height = '100vh';
        }
    }
}

function handleFullscreenChange() {
    if (window.isFullscreenActive()) {
        window.lockGameKeyboard();
    } else {
        window.unlockGameKeyboard();
        // Exiting fullscreen (F11 or browser-level) releases pointer lock and pauses.
        if (window.isPointerLocked) window.exitGamePointerLock();
        if (window.isPlayerControlEnabled && window.pauseIntroSequence) {
            window.pauseIntroSequence();
        }
    }
    if (window.updateMobileControlsVisibility) {
        window.updateMobileControlsVisibility();
    }
    if (window.updateCursorVisibility) window.updateCursorVisibility();
}

// --- Event Handlers ---

function onDocumentMouseMove(event) {
    if (window.isPointerLocked && window.isLandscape) {
        // Delegate camera movement to Movement_System
        if (window.handleCameraInput) {
            window.handleCameraInput(event.movementX, event.movementY);
        }
    }

    notifyInputTypeChange('keyboard');

    window.isMouseActive = true;
    clearTimeout(mouseActivityTimeout);
    mouseActivityTimeout = setTimeout(() => {
        window.isMouseActive = false;
        if (window.updateCursorVisibility) window.updateCursorVisibility();
    }, 1000);
    if (window.updateCursorVisibility) window.updateCursorVisibility();
}

function onDocumentTouchStart(event) {
    const joystickContainer = document.getElementById('joystick-container');

    // Auto-fullscreen on touch in landscape (catch rejected permissions promises)
    if (window.isMobileDevice() && !window.isFullscreenActive() && window.isLandscape) {
        if (window.requestGameFullscreen) window.requestGameFullscreen();
    }

    // Handle Camera Touch Logic only while player controls are active (never during intro/menu)
    if (window.isLandscape && window.isPlayerControlEnabled && !window.isChatOpen &&
        (window.isPointerLocked || window.isMobileDevice())) {
        for (let i = 0; i < event.changedTouches.length; i++) {
            const touch = event.changedTouches[i];
            const target = touch.target;
            // Ignore touches on UI elements (menu/buttons/joystick/FPS)
            const isJoystick = joystickContainer && joystickContainer.contains(target);
            const isButton = !!(target && target.closest && target.closest('.action-button, #intro-menu, #intro-tuner, button, a, input, label, select, textarea'));
            const isFps = !!(target && target.id === 'fps-counter');

            if (!isJoystick && !isButton && !isFps) {
                touchCameraActive = true;
                lastTouchX = touch.clientX;
                lastTouchY = touch.clientY;
                touchIdentifierForCamera = touch.identifier;
                break;
            }
        }
    }
}

function onDocumentTouchMove(event) {
    if (touchCameraActive && window.isLandscape) {
        event.preventDefault();
        let currentTouch = null;
        for (let i = 0; i < event.changedTouches.length; i++) {
            if (event.changedTouches[i].identifier === touchIdentifierForCamera) {
                currentTouch = event.changedTouches[i];
                break;
            }
        }

        if (currentTouch) {
            const mobileSensitivityMultiplier = 5;
            const movementX = currentTouch.clientX - lastTouchX;
            const movementY = currentTouch.clientY - lastTouchY;

            if (window.handleCameraInput) {
                window.handleCameraInput(movementX * mobileSensitivityMultiplier, movementY * mobileSensitivityMultiplier);
            }

            lastTouchX = currentTouch.clientX;
            lastTouchY = currentTouch.clientY;
        }
    }
}

function onDocumentTouchEnd(event) {
    for (let i = 0; i < event.changedTouches.length; i++) {
        if (event.changedTouches[i].identifier === touchIdentifierForCamera) {
            touchCameraActive = false;
            touchIdentifierForCamera = null;
            break;
        }
    }
}

function handleDocumentClick(event) {
    if (!window.isPlayerControlEnabled) return;
    if (window.isChatOpen) return;
    const target = event.target;
    if (target && target.closest && target.closest('#intro-menu, #intro-tuner, #chat-container, button, a, input, textarea, select, label')) return;

    // Lock pointer + fullscreen when clicking into the game
    if (!window.isPointerLocked && !window.isMobileDevice()) {
        // Always enter fullscreen when focusing into the game (F11 is the only way out).
        // Request pointer lock first while the click gesture is fresh, then fullscreen.
        if (window.requestGamePointerLock) window.requestGamePointerLock();
        if (window.requestGameFullscreen) window.requestGameFullscreen();
    }
}

function onKeyDown(event) {
    if (!window.isLandscape) return;
    const typing = isTypingTarget(event.target);
    if (event.code !== 'F11' && event.key !== 'F11' && !typing && window.ensureGameFullscreen) {
        window.ensureGameFullscreen();
    }

    // While focused in-game (fullscreen/pointer lock), ignore browser inputs.
    // F11 is the only in/out-of-focus control and is left to the browser.
    const gameFocused = window.isGameFocused && window.isGameFocused();
    if (gameFocused && !typing && event.code !== 'F11' && event.key !== 'F11') {
        // F11 is the only browser-level focus/fullscreen control.
        event.preventDefault();
    }

    // F1 hides/shows all UI; F4 saves a screenshot of the current frame.
    if (event.code === 'F1' || event.key === 'F1') {
        event.preventDefault();
        if (!event.repeat && window.toggleUIHidden) window.toggleUIHidden();
        return;
    }
    if (event.code === 'F4' || event.key === 'F4') {
        event.preventDefault();
        if (!event.repeat && window.requestScreenshot) window.requestScreenshot();
        return;
    }

    // Dev Mode toggle is always available (F3).
    if (event.code === 'F3' && window.toggleDevMode) { event.preventDefault(); if (!event.repeat) window.toggleDevMode(); return; }

    // Don't capture game controls while typing in an actual input field.
    if (typing) return;

    // Chat owns gameplay keys while it is open.
    if (window.isChatOpen) return;

    // Escape closes the in-game pause menu and returns to the player view.
    if ((event.code === 'Escape' || event.key === 'Escape') && window.resumeFromPausedMenu) {
        if (window.resumeFromPausedMenu()) {
            event.preventDefault();
            return;
        }
    }

    // Movement and gameplay keys are disabled while the intro/menu/pause owns the camera.
    if (!window.isPlayerControlEnabled) return;

    // Dev Tools
    if (event.code === 'KeyV' && window.isDevMode && window.toggleNoClip) window.toggleNoClip();

    const gameControlKeys = ['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ControlLeft', 'Escape', 'KeyC', 'KeyV'];
    if (gameControlKeys.includes(event.code)) event.preventDefault();

    // Double-tap jump toggles flying (works in normal and Dev Mode).
    if (event.code === 'Space' && !event.repeat && window.handleJumpPress) window.handleJumpPress();

    window.keysPressed[event.code] = true;
    notifyInputTypeChange('keyboard');

    if (event.code === 'Escape') {
        // Escape only opens the in-game pause menu (a variant of the main menu).
        // Stay in fullscreen/focus: F11 is the only way out.
        event.preventDefault();
        window.keysPressed['Escape'] = false;
        if (window.pauseIntroSequence) window.pauseIntroSequence();
        if (window.isPointerLocked) window.exitGamePointerLock();
        return;
    }
}

function onKeyUp(event) {
    if (!window.isLandscape) return;
    const gameFocused = window.isGameFocused && window.isGameFocused();
    if (gameFocused && event.code !== 'F11' && event.key !== 'F11') {
        event.preventDefault();
    }
    if (isTypingTarget(event.target)) return;
    window.keysPressed[event.code] = false;
    if (!window.isMobileDevice()) {
        if (event.code === 'ShiftLeft') window.keysPressed['ShiftLeft'] = false;
        else if (event.code === 'ControlLeft') window.keysPressed['ControlLeft'] = false;
    }
}

function onPointerLockChange() {
    if (document.pointerLockElement === window.renderer.domElement) {
        window.isPointerLocked = true;
        window.renderer.domElement.style.cursor = 'none';
        // Pointer-locked gameplay focus always implies fullscreen.
        if (window.ensureGameFullscreen) window.ensureGameFullscreen();
    } else {
        const wasLocked = window.isPointerLocked;
        window.isPointerLocked = false;
        window.renderer.domElement.style.cursor = window.isPlayerControlEnabled ? 'grab' : 'default';
        // Losing pointer lock during gameplay (e.g. browser-level exit) pauses into the
        // menu, unless pointer lock was released deliberately to type in chat.
        const releasedByChat = window.__chatReleasedPointerLockAt &&
            (performance.now() - window.__chatReleasedPointerLockAt < 1500);
        if (releasedByChat) window.__chatReleasedPointerLockAt = 0;
        if (wasLocked && window.isPlayerControlEnabled && !window.isChatOpen && !releasedByChat &&
            window.pauseIntroSequence) {
            window.pauseIntroSequence();
        }
    }
    if (window.updateCursorVisibility) window.updateCursorVisibility();
}