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
let hasMobileInteractionStarted = false;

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

window.requestGameFullscreen = function () {
    if (window.isFullscreenActive()) return Promise.resolve();
    const element = document.documentElement || document.body;
    try {
        let p;
        if (element.requestFullscreen) p = element.requestFullscreen();
        else if (element.webkitRequestFullscreen) p = element.webkitRequestFullscreen();
        else if (element.mozRequestFullScreen) p = element.mozRequestFullScreen();
        else if (element.msRequestFullscreen) p = element.msRequestFullscreen();
        if (p && typeof p.catch === 'function') return p.catch((e) => console.warn('Fullscreen request failed:', e));
        return Promise.resolve();
    } catch (e) {
        console.warn('Fullscreen request failed:', e);
        return Promise.resolve();
    }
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

        if (window.updateInstructions) window.updateInstructions();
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
    // If the user exits fullscreen (F11/ESC at browser level), also release pointer lock
    // so focus is truly "out" of the game.
    if (!window.isFullscreenActive() && window.isPointerLocked) {
        window.exitGamePointerLock();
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
    const loadingScreen = document.getElementById('loading-screen');

    // Auto-fullscreen on first touch in landscape (catch rejected permissions promises)
    if (window.isMobileDevice() && !window.isFullscreenActive() && window.isLandscape) {
        if (window.requestGameFullscreen) window.requestGameFullscreen();
    }

    // Dismiss loading screen on touch
    if (window.isMobileDevice() && !hasMobileInteractionStarted && window.isLandscape) {
        if (loadingScreen) {
            loadingScreen.style.opacity = '0';
            loadingScreen.style.pointerEvents = 'none';
        }
        hasMobileInteractionStarted = true;
        if (window.startIntroOnEnter) window.startIntroOnEnter();
    }

    // Handle Camera Touch Logic
    if ((window.isPointerLocked || (window.isMobileDevice() && hasMobileInteractionStarted)) && window.isLandscape) {
        for (let i = 0; i < event.changedTouches.length; i++) {
            const touch = event.changedTouches[i];
            // Ignore touches on UI elements
            const isJoystick = joystickContainer && joystickContainer.contains(touch.target);
            const isButton = touch.target.classList.contains('action-button');
            const isFps = touch.target.id === 'fps-counter';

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
    const settingsWindow = document.getElementById('settings-window');

    // Safety checks in case elements aren't loaded yet
    if (!settingsWindow) return;

    const clickedInsideSettings = settingsWindow.contains(event.target);

    // Lock pointer + fullscreen when clicking into the game (and not on the settings window)
    if (!clickedInsideSettings) {
        if (!window.isPointerLocked && !window.isMobileDevice() && settingsWindow.style.display !== 'block') {
            // Always enter fullscreen when focusing into the game (F11 is the only way out).
            // Request pointer lock first while the click gesture is fresh, then fullscreen.
            if (window.requestGamePointerLock) window.requestGamePointerLock();
            if (window.requestGameFullscreen) window.requestGameFullscreen();
            if (window.startIntroOnEnter) window.startIntroOnEnter();
        }
    }
}

function onKeyDown(event) {
    if (!window.isLandscape) return;

    // While focused in-game (fullscreen/pointer lock), ignore browser inputs.
    // F11 is the only in/out-of-focus control and is left to the browser.
    const gameFocused = window.isGameFocused && window.isGameFocused();
    const typing = isTypingTarget(event.target);
    if (gameFocused && !typing && event.code !== 'F11' && event.key !== 'F11') {
        // Let Escape reach the browser so it can exit fullscreen (F11 also works).
        if (event.code !== 'Escape') event.preventDefault();
    }

    // Don't capture game controls while typing in an actual input field.
    if (typing) return;

    // UI Toggles
    if (event.code === 'KeyM' && window.toggleSettingsWindow) { window.toggleSettingsWindow(); return; }

    // Dev Tools
    if (event.code === 'KeyN' && window.isDevMode && window.toggleNoClip) window.toggleNoClip();
    if (event.code === 'F3' && window.toggleDevMode) { event.preventDefault(); window.toggleDevMode(); }

    const gameControlKeys = ['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ControlLeft', 'Escape', 'KeyC', 'KeyN'];
    if (gameControlKeys.includes(event.code)) event.preventDefault();

    window.keysPressed[event.code] = true;
    notifyInputTypeChange('keyboard');

    if (event.code === 'Escape') {
        // In fullscreen game-focus mode, F11 is the intended in/out control.
        // (Browsers may still exit fullscreen on Esc themselves; fullscreenchange will sync state.)
        if (window.isFullscreenActive && window.isFullscreenActive()) {
            return;
        }
        const loadingScreen = document.getElementById('loading-screen');
        const settingsWindow = document.getElementById('settings-window');
        window.exitGamePointerLock();
        if (loadingScreen) {
            loadingScreen.style.opacity = '1';
            loadingScreen.style.pointerEvents = 'auto';
        }
        if (settingsWindow && settingsWindow.style.display === 'block' && window.toggleSettingsWindow) window.toggleSettingsWindow();
    }
}

function onKeyUp(event) {
    if (!window.isLandscape) return;
    const gameFocused = window.isGameFocused && window.isGameFocused();
    if (gameFocused && event.code !== 'F11' && event.key !== 'F11') {
        if (event.code !== 'Escape') event.preventDefault();
    }
    if (isTypingTarget(event.target)) return;
    window.keysPressed[event.code] = false;
    if (!window.isMobileDevice()) {
        if (event.code === 'ShiftLeft') window.keysPressed['ShiftLeft'] = false;
        else if (event.code === 'ControlLeft') window.keysPressed['ControlLeft'] = false;
    }
}

function onPointerLockChange() {
    const loadingScreen = document.getElementById('loading-screen');
    const settingsWindow = document.getElementById('settings-window');
    const anyWindowOpen = settingsWindow && settingsWindow.style.display === 'block';

    if (document.pointerLockElement === window.renderer.domElement) {
        window.isPointerLocked = true;
        if (loadingScreen) {
            loadingScreen.style.opacity = '0';
            loadingScreen.style.pointerEvents = 'none';
        }
        window.renderer.domElement.style.cursor = 'none';
    } else {
        window.isPointerLocked = false;
        if (!anyWindowOpen && loadingScreen) {
            loadingScreen.style.opacity = '1';
            loadingScreen.style.pointerEvents = 'auto';
        }
        window.renderer.domElement.style.cursor = 'grab';
    }
    if (window.updateCursorVisibility) window.updateCursorVisibility();
}