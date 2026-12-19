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
    document.body.addEventListener('click', handleDocumentClick);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', (e) => console.error('Pointer Lock Error:', e));

    // Mobile / Touch
    if (window.isMobileDevice()) {
        document.addEventListener('touchstart', onDocumentTouchStart, { passive: false });
        document.addEventListener('touchmove', onDocumentTouchMove, { passive: false });
        document.addEventListener('touchend', onDocumentTouchEnd, { passive: false });

        window.addEventListener('orientationchange', window.checkOrientation);
        window.addEventListener('resize', window.checkOrientation); // Check orientation on resize too

        // Fullscreen API changes
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
        document.addEventListener('mozFullscreenChange', handleFullscreenChange);
        document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    }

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

    if (window.isMobileDevice()) {
        if (window.innerHeight > window.innerWidth) {
            window.isLandscape = false;
            if (orientationMessage) orientationMessage.style.display = 'flex';
            if (gameElementsWrapper) gameElementsWrapper.style.display = 'none';
        } else {
            window.isLandscape = true;
            if (orientationMessage) orientationMessage.style.display = 'none';
            if (gameElementsWrapper) gameElementsWrapper.style.display = 'contents';
        }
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
    if (window.updateMobileControlsVisibility) {
        window.updateMobileControlsVisibility();
    }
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
    const mobileWindowToggles = document.getElementById('mobile-window-toggles');
    const loadingScreen = document.getElementById('loading-screen');

    // Auto-fullscreen on first touch in landscape
    if (window.isMobileDevice() && !document.fullscreenElement && window.isLandscape) {
        const element = document.body;
        try {
            if (element.requestFullscreen) element.requestFullscreen();
            else if (element.webkitRequestFullscreen) element.webkitRequestFullscreen();
        } catch (e) { console.error("Error requesting fullscreen:", e); }
    }

    // Dismiss loading screen on touch
    if (window.isMobileDevice() && !hasMobileInteractionStarted && window.isLandscape) {
        if (loadingScreen) {
            loadingScreen.style.opacity = '0';
            loadingScreen.style.pointerEvents = 'none';
        }
        hasMobileInteractionStarted = true;
    }

    // Handle Camera Touch Logic
    if ((window.isPointerLocked || (window.isMobileDevice() && hasMobileInteractionStarted)) && window.isLandscape) {
        for (let i = 0; i < event.changedTouches.length; i++) {
            const touch = event.changedTouches[i];
            // Ignore touches on UI elements
            const isJoystick = joystickContainer && joystickContainer.contains(touch.target);
            const isButton = touch.target.classList.contains('action-button');
            const isToggle = mobileWindowToggles && mobileWindowToggles.contains(touch.target);
            const isFps = touch.target.id === 'fps-counter';

            if (!isJoystick && !isButton && !isToggle && !isFps) {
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
    const minigamesWindow = document.getElementById('minigames-window');
    const cubicShopWindow = document.getElementById('cubic-shop-window');
    const settingsWindow = document.getElementById('settings-window');
    const mobileWindowToggles = document.getElementById('mobile-window-toggles');

    // Safety checks in case elements aren't loaded yet
    if (!minigamesWindow || !cubicShopWindow || !settingsWindow || !mobileWindowToggles) return;

    const clickedInsideMinigames = minigamesWindow.contains(event.target);
    const clickedInsideCubicShop = cubicShopWindow.contains(event.target);
    const clickedInsideSettings = settingsWindow.contains(event.target);
    const clickedInsideMobileToggles = mobileWindowToggles.contains(event.target);

    // Close windows if clicked outside, or lock pointer
    if (!clickedInsideMinigames && !clickedInsideCubicShop && !clickedInsideSettings && !clickedInsideMobileToggles) {
        if (window.isMinigamesOpen && window.toggleMinigamesWindow) window.toggleMinigamesWindow();
        if (window.isCubicShopOpen && window.toggleCubicShopWindow) window.toggleCubicShopWindow();

        if (!window.isPointerLocked && !window.isMobileDevice() && settingsWindow.style.display !== 'block') {
            try {
                if (window.renderer && window.renderer.domElement) window.renderer.domElement.requestPointerLock();
            } catch (e) { console.error("Error requesting pointer lock:", e); }
        }
    }
}

function onKeyDown(event) {
    if (!window.isLandscape) return;

    // UI Toggles
    if (event.code === 'KeyE' && window.toggleMinigamesWindow) { window.toggleMinigamesWindow(); return; }
    if (event.code === 'KeyQ' && window.toggleCubicShopWindow) { window.toggleCubicShopWindow(); return; }
    if (event.code === 'KeyM' && window.toggleSettingsWindow) { window.toggleSettingsWindow(); return; }

    // Dev Tools
    if (event.code === 'KeyN' && window.isDevMode && window.toggleNoClip) window.toggleNoClip();
    if (event.code === 'F3' && window.toggleDevMode) { event.preventDefault(); window.toggleDevMode(); }

    const gameControlKeys = ['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ControlLeft', 'Escape', 'KeyC', 'KeyN'];
    if (gameControlKeys.includes(event.code)) event.preventDefault();

    window.keysPressed[event.code] = true;
    notifyInputTypeChange('keyboard');

    if (event.code === 'Escape') {
        const loadingScreen = document.getElementById('loading-screen');
        const settingsWindow = document.getElementById('settings-window');
        document.exitPointerLock();
        if (loadingScreen) {
            loadingScreen.style.opacity = '1';
            loadingScreen.style.pointerEvents = 'auto';
        }
        if (window.isMinigamesOpen && window.toggleMinigamesWindow) window.toggleMinigamesWindow();
        if (window.isCubicShopOpen && window.toggleCubicShopWindow) window.toggleCubicShopWindow();
        if (settingsWindow && settingsWindow.style.display === 'block' && window.toggleSettingsWindow) window.toggleSettingsWindow();
    }
}

function onKeyUp(event) {
    if (!window.isLandscape) return;
    window.keysPressed[event.code] = false;
    if (!window.isMobileDevice()) {
        if (event.code === 'ShiftLeft') window.keysPressed['ShiftLeft'] = false;
        else if (event.code === 'ControlLeft') window.keysPressed['ControlLeft'] = false;
    }
}

function onPointerLockChange() {
    const loadingScreen = document.getElementById('loading-screen');
    const settingsWindow = document.getElementById('settings-window');
    const anyWindowOpen = window.isMinigamesOpen || window.isCubicShopOpen || (settingsWindow && settingsWindow.style.display === 'block');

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