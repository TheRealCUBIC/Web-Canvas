/* UI_System.js
    Handles User Interface, DOM manipulation, Settings Menu, HUD, and Mobile Controls.
*/

// --- UI Globals ---
let fpsCounterElement, loadingScreen, instructionsElement;
let joystickContainer, joystick, mobileControlsElement, orientationMessage, gameElementsWrapper;
let sprintSpriteDisplayElement, crouchSpriteDisplayElement, flyingSpriteDisplayElement;
let announcementContainer, devOverlayElement;
let settingsWindow, devModeToggle;
let fpsGraphCanvas, fpsGraphCtx;
let isDraggingSettings = false;
let dragOffsetX, dragOffsetY;
let lastFPSTouchTime = 0;
let fpsTouchCount = 0;
const doubleTapThreshold = 300;
const fpsHistory = [];
const maxFpsHistory = 50;

// Sprites
const SPRITE_JUMP = 'assests/images/Blanck_Canvas/Mobile_Sprites/Jump_button_Sprite.webp';
const SPRITE_DOWN = 'assests/images/Blanck_Canvas/Mobile_Sprites/DOWN_button_Sprite.webp';
const SPRITE_UP = 'assests/images/Blanck_Canvas/Mobile_Sprites/UP_button_Sprite.webp';
const SPRITE_SPRINT = 'assests/images/Blanck_Canvas/Mobile_Sprites/Sprint_button_Sprite.webp';
const SPRITE_CROUCH = 'assests/images/Blanck_Canvas/Mobile_Sprites/Crouch_button_Sprite.webp';
const SPRITE_STANDING = 'assests/images/Blanck_Canvas/Mobile_Sprites/Standing_Button_Sprite.webp';

// Joystick State
let joystickActive = false;
let joystickStartX, joystickStartY, joystickCurrentX, joystickCurrentY;
let touchIdentifierForJoystick = null;

function initUI() {
    // DOM Element Retrieval
    loadingScreen = document.getElementById('loading-screen');
    fpsCounterElement = document.getElementById('fps-counter');
    instructionsElement = document.getElementById('instructions');
    orientationMessage = document.getElementById('orientation-message');
    announcementContainer = document.getElementById('announcement-container');
    devOverlayElement = document.getElementById('dev-overlay');
    gameElementsWrapper = document.getElementById('game-elements-wrapper');
    mobileControlsElement = document.getElementById('mobile-controls');
    joystickContainer = document.getElementById('joystick-container');
    joystick = document.getElementById('joystick');
    sprintSpriteDisplayElement = document.getElementById('sprint-sprite-display');
    crouchSpriteDisplayElement = document.getElementById('crouch-sprite-display');
    flyingSpriteDisplayElement = document.getElementById('flying-sprite-display');

    devModeToggle = document.getElementById('dev-mode-toggle');

    fpsGraphCanvas = document.getElementById('fps-graph');
    fpsGraphCtx = fpsGraphCanvas.getContext('2d');

    // Error Handler Visuals (centralized in index.html; keep this as a fallback)
    window.onerror = function (message, source, lineno, colno, error) {
        if (window.reportError) {
            window.reportError(message, source, lineno, colno, error);
        } else if (window.isDevMode) {
            const src = source ? String(source).split('/').pop() : '';
            const errorMsg = `Error: ${message}${src ? ` at ${src}:${lineno}` : ''}`;
            createAnnouncement(errorMsg, "assests/images/Blanck_Canvas/Global_Sprites/Error.webp");
        }
        return false;
    };

    // Mobile Sprite Initialization
    if (sprintSpriteDisplayElement) sprintSpriteDisplayElement.style.backgroundImage = `url(${SPRITE_SPRINT})`;
    if (crouchSpriteDisplayElement) crouchSpriteDisplayElement.style.backgroundImage = `url(${SPRITE_CROUCH})`;
    if (flyingSpriteDisplayElement) flyingSpriteDisplayElement.style.backgroundImage = `url(${SPRITE_STANDING})`;

    setupUIEventListeners();
    setupSettingsWindow();

    // Initialize visibility based on current Dev Mode state
    if (devModeToggle) devModeToggle.checked = window.isDevMode;
    if (fpsGraphCanvas) fpsGraphCanvas.style.display = window.isDevMode ? 'block' : 'none';
    if (devOverlayElement) devOverlayElement.style.display = window.isDevMode ? 'block' : 'none';
}

function setupUIEventListeners() {
    // Stop propagation on settings window so clicks don't fall through
    if (settingsWindow) settingsWindow.addEventListener('mousedown', (e) => e.stopPropagation());

    // Mobile specific UI listeners
    if (isMobileDevice()) {
        fpsCounterElement.addEventListener('touchstart', onFPSTouchStart, { passive: false });

        // Joystick
        joystickContainer.addEventListener('touchstart', onJoystickTouchStart, { passive: false });
        joystickContainer.addEventListener('touchmove', onJoystickTouchMove, { passive: false });
        joystickContainer.addEventListener('touchend', onJoystickTouchEnd, { passive: false });

        // Buttons
        const jumpButton = document.getElementById('jump-button');
        if (jumpButton) {
            jumpButton.addEventListener('touchstart', (e) => {
                e.preventDefault();
                window.keysPressed['Space'] = true;
                updateButtonActiveState('jump-button', true);
            });
            jumpButton.addEventListener('touchend', (e) => {
                e.preventDefault();
                window.keysPressed['Space'] = false;
                updateButtonActiveState('jump-button', false);
            });
        }
        const crouchButton = document.getElementById('crouch-button');
        if (crouchButton) {
            // Updated to call window.toggleCrouch (Movement_System)
            crouchButton.addEventListener('touchstart', (e) => { e.preventDefault(); window.toggleCrouch(); }, { passive: false });
        }
        document.getElementById('sprint-button').addEventListener('touchstart', (e) => {
            e.preventDefault();
            window.toggleSprint(); // Updated to Movement_System
        }, { passive: false });
    }
}

// --- Window & UI Management ---

function toggleSettingsWindow() {
    const isVisible = settingsWindow.style.display === 'block';
    if (isVisible) {
        settingsWindow.style.display = 'none';
        if (!isMobileDevice() && window.requestGamePointerLock) {
            window.requestGamePointerLock();
        }
    } else {
        settingsWindow.style.display = 'block';
        if (window.isPointerLocked && window.exitGamePointerLock) window.exitGamePointerLock();
    }
}

// --- Dev Mode Logic ---

window.toggleDevMode = function () {
    window.setDevMode(!window.isDevMode, true);
};

window.setDevMode = function (enabled, announce) {
    window.isDevMode = !!enabled;

    // Keep the visible Dev Mode checkbox in sync with F3 / persisted state
    if (devModeToggle) devModeToggle.checked = window.isDevMode;

    // Toggle FPS Graph visibility
    if (fpsGraphCanvas) {
        fpsGraphCanvas.style.display = window.isDevMode ? 'block' : 'none';
    }

    // Toggle Dev Overlay visibility
    if (devOverlayElement) {
        devOverlayElement.style.display = window.isDevMode ? 'block' : 'none';
        if (!window.isDevMode) devOverlayElement.textContent = "";
    }

    // Persist
    if (window.gameSettings) window.gameSettings.devMode = window.isDevMode;
    if (window.saveSettings) window.saveSettings();

    // Announcement
    if (announce && window.createAnnouncement) {
        if (window.isDevMode) {
            window.createAnnouncement("Dev Mode Enabled", "assests/images/Blanck_Canvas/Global_Sprites/Dev_Mode_ON.webp");
        } else {
            window.createAnnouncement("Dev Mode Disabled", "assests/images/Blanck_Canvas/Global_Sprites/Dev_Mode_OFF.webp");
        }
    }
};

// --- Settings Window Logic ---

function onSettingsMouseDown(e) {
    isDraggingSettings = true;
    dragOffsetX = e.clientX - settingsWindow.offsetLeft;
    dragOffsetY = e.clientY - settingsWindow.offsetTop;
}

function onSettingsMouseMove(e) {
    if (isDraggingSettings) {
        let newX = e.clientX - dragOffsetX;
        let newY = e.clientY - dragOffsetY;
        const maxX = window.innerWidth - settingsWindow.offsetWidth;
        const maxY = window.innerHeight - settingsWindow.offsetHeight;
        settingsWindow.style.left = `${Math.max(0, Math.min(newX, maxX))}px`;
        settingsWindow.style.top = `${Math.max(0, Math.min(newY, maxY))}px`;
        if (settingsWindow.style.transform !== 'none') settingsWindow.style.transform = 'none';
    }
}

function onSettingsMouseUp() {
    isDraggingSettings = false;
}

function makeEditable(spanElement, sliderElement, formatFunction) {
    spanElement.addEventListener('click', () => {
        if (spanElement.dataset.editing === 'true') return;
        const currentValue = parseFloat(spanElement.textContent);
        const input = document.createElement('input');
        input.type = 'number';
        input.value = currentValue;
        input.min = sliderElement.min;
        input.max = sliderElement.max;
        input.step = 'any';
        spanElement.dataset.editing = 'true';
        spanElement.parentNode.insertBefore(input, spanElement);
        spanElement.parentNode.removeChild(spanElement);
        input.focus();

        const finalizeEdit = () => {
            if (spanElement.dataset.editing !== 'true') return;
            // Removing a focused input can fire 'blur' synchronously; finish state and
            // detach listeners before mutating the DOM to prevent re-entrant replaceChild.
            spanElement.dataset.editing = 'false';
            input.removeEventListener('blur', finalizeEdit);
            input.removeEventListener('keydown', handleKeydown);

            const parent = input.parentNode;
            if (!parent) return;

            let newValue = parseFloat(input.value);
            if (isNaN(newValue)) newValue = parseFloat(sliderElement.value);
            newValue = Math.max(parseFloat(input.min), Math.min(parseFloat(input.max), newValue));
            const step = parseFloat(sliderElement.step);
            if (!isNaN(step) && step !== 0) newValue = Math.round(newValue / step) * step;
            sliderElement.value = newValue;
            spanElement.textContent = formatFunction(newValue);
            parent.replaceChild(spanElement, input);
            sliderElement.dispatchEvent(new Event('input', { bubbles: true }));
        };
        const handleKeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); finalizeEdit(); } };
        input.addEventListener('blur', finalizeEdit);
        input.addEventListener('keydown', handleKeydown);
    });
}

function setupSettingsWindow() {
    settingsWindow = document.getElementById('settings-window');
    const settingsHeader = settingsWindow.querySelector('.window-header');
    settingsHeader.addEventListener('mousedown', onSettingsMouseDown);
    document.addEventListener('mousemove', onSettingsMouseMove);
    document.addEventListener('mouseup', onSettingsMouseUp);

    const gameSettings = window.gameSettings;

    // Graphic Elements
    const antialiasingToggle = document.getElementById('antialiasing-toggle');
    const pixelRatioSlider = document.getElementById('pixel-ratio-slider');
    const pixelRatioValue = document.getElementById('pixel-ratio-value');
    const shadowMapSlider = document.getElementById('shadow-map-slider');
    const shadowMapValue = document.getElementById('shadow-map-value');
    const toneMappingSelect = document.getElementById('tone-mapping-select');
    const exposureSlider = document.getElementById('exposure-slider');
    const exposureValue = document.getElementById('exposure-value');
    const fogToggle = document.getElementById('fog-toggle');
    const fogDensitySlider = document.getElementById('fog-density-slider');
    const fogDensityValue = document.getElementById('fog-density-value');

    // Init Values
    antialiasingToggle.checked = gameSettings.antialias;
    pixelRatioSlider.value = gameSettings.pixelRatio;
    pixelRatioValue.textContent = gameSettings.pixelRatio.toFixed(2);
    shadowMapSlider.value = gameSettings.shadowMapSize;
    shadowMapValue.textContent = gameSettings.shadowMapSize;
    toneMappingSelect.value = gameSettings.toneMapping;
    exposureSlider.value = gameSettings.toneMappingExposure;
    exposureValue.textContent = gameSettings.toneMappingExposure.toFixed(1);
    fogToggle.checked = gameSettings.fogEnabled;
    fogDensitySlider.value = gameSettings.fogDensity;
    fogDensityValue.textContent = gameSettings.fogDensity.toFixed(5);

    // Graphic Listeners
    antialiasingToggle.addEventListener('change', (e) => {
        gameSettings.antialias = e.target.checked;
        saveSettings();
        createAnnouncement("Refresh required for this setting to take effect.", "assests/images/Blanck_Canvas/Global_Sprites/Alert.webp");
    });
    pixelRatioSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.pixelRatio = value;
        pixelRatioValue.textContent = value.toFixed(2);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, value));
        saveSettings();
    });
    shadowMapSlider.addEventListener('input', (e) => {
        const value = parseInt(e.target.value);
        gameSettings.shadowMapSize = value;
        shadowMapValue.textContent = value;
        directionalLight.shadow.mapSize.width = value;
        directionalLight.shadow.mapSize.height = value;
        if (directionalLight.shadow.map) {
            directionalLight.shadow.map.dispose();
            directionalLight.shadow.map = null;
        }
        saveSettings();
    });
    toneMappingSelect.addEventListener('change', (e) => {
        const value = parseInt(e.target.value);
        renderer.toneMapping = value;
        gameSettings.toneMapping = value;
        saveSettings();
    });
    exposureSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        renderer.toneMappingExposure = value;
        gameSettings.toneMappingExposure = value;
        exposureValue.textContent = value.toFixed(1);
        saveSettings();
    });
    fogToggle.addEventListener('change', (e) => {
        gameSettings.fogEnabled = e.target.checked;
        if (window.updateSceneFog) window.updateSceneFog();
        saveSettings();
    });
    fogDensitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.fogDensity = value;
        fogDensityValue.textContent = value.toFixed(5);
        if (window.updateSceneFog) window.updateSceneFog();
        saveSettings();
    });

    const showChunksToggle = document.getElementById('show-chunks-toggle');
    const showLODsToggle = document.getElementById('show-lods-toggle');
    showChunksToggle.checked = !!gameSettings.showChunks;
    showLODsToggle.checked = !!gameSettings.showLODs;
    const onDebugToggle = () => {
        gameSettings.showChunks = showChunksToggle.checked;
        gameSettings.showLODs = showLODsToggle.checked;
        if (window.updateGroundDebugVisuals) window.updateGroundDebugVisuals();
        saveSettings();
    };
    showChunksToggle.addEventListener('change', onDebugToggle);
    showLODsToggle.addEventListener('change', onDebugToggle);

    // Ground grid distance-fade controls
    const gridFadeStartSlider = document.getElementById('grid-fade-start-slider');
    const gridFadeStartValue = document.getElementById('grid-fade-start-value');
    const gridFadeEndSlider = document.getElementById('grid-fade-end-slider');
    const gridFadeEndValue = document.getElementById('grid-fade-end-value');
    const gridFadeStartMin = parseFloat(gridFadeStartSlider.min);
    const gridFadeEndMax = parseFloat(gridFadeEndSlider.max);
    gameSettings.gridFadeStart = Math.max(gridFadeStartMin, Math.min(parseFloat(gridFadeStartSlider.max), Number(gameSettings.gridFadeStart) || 0.05));
    gameSettings.gridFadeEnd = Math.max(parseFloat(gridFadeEndSlider.min), Math.min(gridFadeEndMax, Number(gameSettings.gridFadeEnd) || 0.22));
    if (gameSettings.gridFadeEnd <= gameSettings.gridFadeStart) {
        gameSettings.gridFadeEnd = Math.min(gridFadeEndMax, gameSettings.gridFadeStart + 0.02);
    }
    const syncGridFadeSliders = () => {
        gridFadeStartSlider.value = gameSettings.gridFadeStart;
        gridFadeStartValue.textContent = Number(gameSettings.gridFadeStart).toFixed(3);
        gridFadeEndSlider.value = gameSettings.gridFadeEnd;
        gridFadeEndValue.textContent = Number(gameSettings.gridFadeEnd).toFixed(3);
    };
    syncGridFadeSliders();
    gridFadeStartSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.gridFadeStart = value;
        if (value > gameSettings.gridFadeEnd - 0.01) {
            gameSettings.gridFadeEnd = Math.min(gridFadeEndMax, value + 0.02);
        }
        syncGridFadeSliders();
        if (window.updateGridFadeSettings) window.updateGridFadeSettings(gameSettings);
        saveSettings();
    });
    gridFadeEndSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.gridFadeEnd = value;
        if (value < gameSettings.gridFadeStart + 0.01) {
            gameSettings.gridFadeStart = Math.max(gridFadeStartMin, value - 0.02);
        }
        syncGridFadeSliders();
        if (window.updateGridFadeSettings) window.updateGridFadeSettings(gameSettings);
        saveSettings();
    });

    makeEditable(pixelRatioValue, pixelRatioSlider, (val) => val.toFixed(2));
    makeEditable(shadowMapValue, shadowMapSlider, (val) => val.toString());
    makeEditable(exposureValue, exposureSlider, (val) => val.toFixed(1));
    makeEditable(fogDensityValue, fogDensitySlider, (val) => val.toFixed(5));
    makeEditable(gridFadeStartValue, gridFadeStartSlider, (val) => val.toFixed(3));
    makeEditable(gridFadeEndValue, gridFadeEndSlider, (val) => val.toFixed(3));

    // Controls
    const mouseSensitivitySlider = document.getElementById('mouse-sensitivity-slider');
    const mouseSensitivityValue = document.getElementById('mouse-sensitivity-value');
    mouseSensitivitySlider.value = gameSettings.mouseSensitivity;
    mouseSensitivityValue.textContent = gameSettings.mouseSensitivity.toFixed(4);
    mouseSensitivitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.mouseSensitivity = value;
        mouseSensitivityValue.textContent = value.toFixed(4);
        saveSettings();
    });
    makeEditable(mouseSensitivityValue, mouseSensitivitySlider, (val) => val.toFixed(4));

    const invertYToggle = document.getElementById('invert-y-toggle');
    invertYToggle.checked = !!gameSettings.invertY;
    window.isYAxisInverted = !!gameSettings.invertY;
    invertYToggle.addEventListener('change', (e) => {
        gameSettings.invertY = e.target.checked;
        window.isYAxisInverted = e.target.checked;
        saveSettings();
    });

    const fovSlider = document.getElementById('fov-slider');
    const fovValue = document.getElementById('fov-value');
    fovSlider.value = gameSettings.fov;
    fovValue.textContent = String(gameSettings.fov);
    window.camera.fov = gameSettings.fov;
    window.camera.updateProjectionMatrix();
    fovSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.fov = value;
        fovValue.textContent = String(value);
        window.camera.fov = value;
        window.camera.updateProjectionMatrix();
        saveSettings();
    });
    makeEditable(fovValue, fovSlider, (val) => val.toFixed(0));

    // Intro Animation controls
    const introSliders = [
        ['intro-duration-slider', 'intro-duration-value', 'duration', (v) => v.toFixed(1)],
        ['intro-exp-power-slider', 'intro-exp-power-value', 'expPower', (v) => v.toFixed(1)],
        ['intro-end-radius-slider', 'intro-end-radius-value', 'endRadius', (v) => v.toFixed(0)],
        ['intro-plus-start-slider', 'intro-plus-start-value', 'plusStart', (v) => v.toFixed(3)],
        ['intro-plus-grow-slider', 'intro-plus-grow-value', 'plusGrow', (v) => v.toFixed(3)],
        ['intro-line-start-slider', 'intro-line-start-value', 'lineStart', (v) => v.toFixed(3)],
        ['intro-line-grow-slider', 'intro-line-grow-value', 'lineGrow', (v) => v.toFixed(3)],
        ['intro-sky-start-slider', 'intro-sky-start-value', 'skyStart', (v) => v.toFixed(2)],
        ['intro-sky-end-slider', 'intro-sky-end-value', 'skyEnd', (v) => v.toFixed(2)],
        ['intro-sky-duration-slider', 'intro-sky-duration-value', 'skyDuration', (v) => v.toFixed(2) + 'x'],
        ['intro-sky-ease-slider', 'intro-sky-ease-value', 'skyEase', (v) => v.toFixed(1)],
        ['intro-sky-feather-slider', 'intro-sky-feather-value', 'skyFeather', (v) => v.toFixed(3)],
        ['intro-sky-tile-size-slider', 'intro-sky-tile-size-value', 'skyTileSize', (v) => v.toFixed(2)],
        ['intro-sky-float-slider', 'intro-sky-float-value', 'skyFloat', (v) => v.toFixed(2)],
        ['intro-sky-wave-slider', 'intro-sky-wave-value', 'skyWave', (v) => v.toFixed(2)],
        ['intro-transition-start-slider', 'intro-transition-start-value', 'transitionStart', (v) => v.toFixed(2)],
        ['intro-transition-end-slider', 'intro-transition-end-value', 'transitionEnd', (v) => v.toFixed(2)]
    ];
    gameSettings.introAnimation = gameSettings.introAnimation || {};

    const syncIntroSliders = () => {
        for (const [sliderId, valueId, key, fmt] of introSliders) {
            const slider = document.getElementById(sliderId);
            const label = document.getElementById(valueId);
            slider.value = gameSettings.introAnimation[key];
            label.textContent = fmt(parseFloat(slider.value));
        }
    };
    syncIntroSliders();

    for (const [sliderId, valueId, key, fmt] of introSliders) {
        const slider = document.getElementById(sliderId);
        const label = document.getElementById(valueId);
        slider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            gameSettings.introAnimation[key] = value;
            label.textContent = fmt(value);
            // Ensure end times stay after their corresponding start times
            if (key === 'transitionStart' && value >= gameSettings.introAnimation.transitionEnd) {
                gameSettings.introAnimation.transitionEnd = Math.min(1, value + 0.05);
                syncIntroSliders();
            }
            if (key === 'skyStart' && value >= gameSettings.introAnimation.skyEnd - 0.08) {
                gameSettings.introAnimation.skyEnd = Math.min(0.98, value + 0.08);
                syncIntroSliders();
            }
            if (key === 'skyEnd' && value <= gameSettings.introAnimation.skyStart + 0.08) {
                gameSettings.introAnimation.skyStart = Math.max(0.05, value - 0.08);
                syncIntroSliders();
            }
            if (key === 'skyTileSize' && window.rebuildIntroSkyTiles) {
                window.rebuildIntroSkyTiles();
            }
            saveSettings();
        });
        makeEditable(label, slider, fmt);
    }

    const introEnabledToggle = document.getElementById('intro-enabled-toggle');
    introEnabledToggle.checked = gameSettings.playIntroOnLoad !== false;
    introEnabledToggle.addEventListener('change', (e) => {
        gameSettings.playIntroOnLoad = e.target.checked;
        saveSettings();
    });

    document.getElementById('intro-reset-defaults-btn').addEventListener('click', () => {
        const defaults = {
            duration: 5.0, expPower: 20.0, endRadius: 1500, waveReach: 1.0,
            plusStart: 0.004, plusGrow: 0.025, lineStart: 0.006, lineGrow: 0.04,
            skyStart: 0.30, skyEnd: 0.88, skyDuration: 2.5, skyEase: 1.6, skyFeather: 0.055,
            skyTileSize: 1.0, skyFloat: 0.35, skyWave: 0.25,
            transitionStart: 0.65, transitionEnd: 0.95
        };
        gameSettings.introAnimation = defaults;
        syncIntroSliders();
        saveSettings();
        if (window.rebuildIntroSkyTiles) window.rebuildIntroSkyTiles();
        createAnnouncement('Intro animation reset to defaults', "assests/images/Blanck_Canvas/Global_Sprites/Alert.webp");
    });

    document.getElementById('replay-intro-btn').addEventListener('click', () => {
        if (window.startIntroAnimation) {
            // The intro's ground wave expands from the world origin, so return the
            // player to the start before replaying (the old boundary reset used to do
            // this implicitly). Keeps the intro correct from anywhere in the endless world.
            if (window.camera) {
                window.camera.position.set(0, 5.0, 0);
                window.cameraYaw = 0;
                window.cameraPitch = 0;
                window.currentBaseCameraHeight = 5.0;
                if (window.player && window.player.velocity) window.player.velocity.set(0, 0, 0);
                if (window.updateInfiniteGround) window.updateInfiniteGround();
            }
            window.startIntroAnimation();
            createAnnouncement('Replaying intro animation', "assests/images/Blanck_Canvas/Global_Sprites/Alert.webp");
        }
    });

    // System
    if (devModeToggle) {
        devModeToggle.checked = window.isDevMode;
        devModeToggle.addEventListener('change', (e) => window.setDevMode(e.target.checked, true));
    }

    document.getElementById('reset-settings-btn').addEventListener('click', () => {
        localStorage.removeItem('blankCanvasSettings');
        location.reload();
    });
}

function updateInstructions() {
    let instructionsText = "";

    // Check if input type just changed to prevent flickering
    if (isMobileDevice()) {
        instructionsText = `Tap to Enter!<br>Double-tap FPS to open Settings`;
    } else if (window.isGamepadConnected()) {
        instructionsText = `Press Start to Play<br>L Joystick to move<br>R Joystick to look around<br>A / X to jump<br>B / O to Crouch<br>X / Square to Sprint`;
    } else {
        instructionsText = `Click to enter!<br>Use Arrow Keys or WASD to move<br>M for Settings<br>Press ESC to release mouse<br>Hold SHIFT for Sprint<br>Hold CTRL for Crouch<br>Press SPACE to Jump`;
    }

    if (instructionsElement) instructionsElement.innerHTML = instructionsText;
}

function updateMobileControlsVisibility() {
    if (isMobileDevice()) {
        const isFullscreen = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
        if (isFullscreen && window.isLandscape) {
            mobileControlsElement.style.display = 'flex';
            mobileControlsElement.classList.add('active');
            window.updateButtonSprites(); // Called from Movement_System via window
        } else {
            mobileControlsElement.style.display = 'none';
            mobileControlsElement.classList.remove('active');
        }
    } else {
        mobileControlsElement.style.display = 'none';
    }
}

// Expose these for other modules to use
window.createAnnouncement = function (text, imageUrl) {
    const announcement = document.createElement('div');
    announcement.className = 'announcement';
    const textElement = document.createElement('p');
    textElement.textContent = text;
    const imageElement = document.createElement('img');
    imageElement.alt = 'Announcement Icon';
    if (imageUrl) {
        imageElement.src = imageUrl;
        imageElement.onerror = () => { imageElement.style.display = 'none'; };
    } else {
        imageElement.style.display = 'none';
    }

    ['top-left', 'top-right', 'bottom-left', 'bottom-right'].forEach(pos => {
        const span = document.createElement('span');
        span.className = `corner ${pos}`;
        announcement.appendChild(span);
    });

    announcement.appendChild(imageElement);
    announcement.appendChild(textElement);
    announcementContainer.appendChild(announcement);
    setTimeout(() => { announcement.remove(); }, 5000);
}

window.updateDevOverlay = function (deltaTime) {
    if (!window.isDevMode || !window.isLandscape) return;
    const coords = `X: ${window.camera.position.x.toFixed(2)}, Y: ${window.camera.position.y.toFixed(2)}, Z: ${window.camera.position.z.toFixed(2)}`;
    let ramUsage = 'N/A';
    if (performance.memory) {
        const usedHeap = (performance.memory.usedJSHeapSize / 1024 / 1024).toFixed(2);
        const totalHeap = (performance.memory.totalJSHeapSize / 1024 / 1024).toFixed(2);
        ramUsage = `${usedHeap}MB / ${totalHeap}MB`;
    }
    const renderInfo = renderer.info.render;
    const gpuInfo = `Calls: ${renderInfo.calls}, Tris: ${renderInfo.triangles.toLocaleString()}`;
    const horizontalSpeed = new THREE.Vector2(window.player.velocity.x, window.player.velocity.z).length();
    const speedInfo = `Speed: ${horizontalSpeed.toFixed(2)}`;
    const noclipStatus = `NoClip: ${window.isNoClipActive ? 'ON' : 'OFF'}`;
    let chunkInfo = '';
    if (window.groundChunks && window.groundChunks.size) {
        const gc = window.groundChunks;
        const s = gc.size;
        const cc = `X: ${Math.floor(window.camera.position.x / s)}, Y: ${Math.floor(window.camera.position.y / s)}, Z: ${Math.floor(window.camera.position.z / s)}`;
        const lod0 = gc.chunks.filter(c => c.visible && c.material === gc.materialFull).length;
        const lod1 = gc.chunks.filter(c => c.visible && c.material === gc.materialSimple).length;
        chunkInfo = `\nChunk: ${cc}\nLOD0: ${lod0}, LOD1: ${lod1}, Far: ${window.camera.far}`;
    }
    devOverlayElement.textContent = `Coords: ${coords}\nRAM: ${ramUsage}\nGPU (Render): ${gpuInfo}\n${speedInfo}\n${noclipStatus}${chunkInfo}`;
}

window.updateFPSGraph = function (fps) {
    if (!window.isDevMode) return;
    fpsHistory.push(fps);
    if (fpsHistory.length > maxFpsHistory) fpsHistory.shift();
    const w = fpsGraphCanvas.width;
    const h = fpsGraphCanvas.height;
    fpsGraphCtx.clearRect(0, 0, w, h);
    const maxFps = Math.max(...fpsHistory, 60);
    fpsGraphCtx.beginPath();
    fpsGraphCtx.strokeStyle = 'rgba(0, 140, 255, 1)';
    fpsGraphCtx.moveTo(0, h);
    for (let i = 0; i < fpsHistory.length; i++) {
        const x = (i / (maxFpsHistory - 1)) * w;
        const y = h - (fpsHistory[i] / maxFps) * h;
        fpsGraphCtx.lineTo(x, y);
    }
    fpsGraphCtx.stroke();
    fpsGraphCtx.lineTo(w, h);
    fpsGraphCtx.closePath();
    fpsGraphCtx.fillStyle = 'rgba(0, 140, 255, 0.5)';
    fpsGraphCtx.fill();
}

// --- Joystick Logic ---

function onJoystickTouchStart(event) {
    if (!window.isLandscape) return;
    event.preventDefault();
    const touch = event.changedTouches[0];
    joystickActive = true;
    joystickStartX = touch.clientX;
    joystickStartY = touch.clientY;
    touchIdentifierForJoystick = touch.identifier;
    joystick.style.transition = 'none';
}

function onJoystickTouchMove(event) {
    if (!joystickActive || !window.isLandscape) return;
    event.preventDefault();
    let currentTouch = null;
    for (let i = 0; i < event.changedTouches.length; i++) {
        if (event.changedTouches[i].identifier === touchIdentifierForJoystick) {
            currentTouch = event.changedTouches[i];
            break;
        }
    }

    if (currentTouch) {
        joystickCurrentX = currentTouch.clientX;
        joystickCurrentY = currentTouch.clientY;
        const deltaX = joystickCurrentX - joystickStartX;
        const deltaY = joystickCurrentY - joystickStartY;
        const maxDistance = joystickContainer.offsetWidth / 2 - joystick.offsetWidth / 2;
        const distance = Math.min(maxDistance, Math.sqrt(deltaX * deltaX + deltaY * deltaY));
        const angle = Math.atan2(deltaY, deltaX);
        const newPosX = distance * Math.cos(angle);
        const newPosY = distance * Math.sin(angle);
        joystick.style.transform = `translate(-50%, -50%) translate(${newPosX}px, ${newPosY}px)`;
        const normalizedX = newPosX / maxDistance;
        const normalizedY = newPosY / maxDistance;

        // Write to global keysPressed for physics
        window.keysPressed['KeyW'] = normalizedY < -0.1;
        window.keysPressed['KeyS'] = normalizedY > 0.1;
        window.keysPressed['KeyA'] = normalizedX < -0.1;
        window.keysPressed['KeyD'] = normalizedX > 0.1;
    }
}

function onJoystickTouchEnd(event) {
    if (!window.isLandscape) return;
    for (let i = 0; i < event.changedTouches.length; i++) {
        if (event.changedTouches[i].identifier === touchIdentifierForJoystick) {
            joystickActive = false;
            touchIdentifierForJoystick = null;
            joystick.style.transition = 'transform 0.1s ease-out';
            joystick.style.transform = 'translate(-50%, -50%)';
            window.keysPressed['KeyW'] = false;
            window.keysPressed['KeyS'] = false;
            window.keysPressed['KeyA'] = false;
            window.keysPressed['KeyD'] = false;
            break;
        }
    }
}

function onFPSTouchStart(event) {
    if (!window.isLandscape) return;
    event.preventDefault();
    const currentTime = performance.now();
    if (currentTime - lastFPSTouchTime < doubleTapThreshold) fpsTouchCount++;
    else fpsTouchCount = 1;
    lastFPSTouchTime = currentTime;
    if (fpsTouchCount === 2) {
        toggleSettingsWindow();
        fpsTouchCount = 0;
    }
}

// Expose these helpers
window.updateButtonActiveState = function (buttonId, isActive) {
    const button = document.getElementById(buttonId);
    if (button) {
        if (isActive) button.classList.add('active');
        else button.classList.remove('active');
    }
}

window.updateButtonSprites = function () {
    if (!isMobileDevice() || !window.isLandscape) return;
    const jumpButton = document.getElementById('jump-button');
    const sprintButton = document.getElementById('sprint-button');
    const crouchButton = document.getElementById('crouch-button');

    const loadImage = (url, element) => {
        const img = new Image();
        img.onload = () => { element.style.backgroundImage = `url(${url})`; element.textContent = ''; };
        img.onerror = () => { element.style.backgroundImage = 'none'; element.style.backgroundColor = 'red'; element.textContent = 'ERROR'; };
        img.src = url;
    };

    try {
        if (jumpButton) { jumpButton.classList.add('sprite-button'); loadImage(SPRITE_JUMP, jumpButton); }
        if (sprintButton) { sprintButton.classList.add('sprite-button'); loadImage(SPRITE_SPRINT, sprintButton); }
        if (crouchButton) {
            crouchButton.classList.add('sprite-button');
            const crouchSprite = window.isCrouchingToggled ? SPRITE_STANDING : SPRITE_CROUCH;
            loadImage(crouchSprite, crouchButton);
        }
    } catch (error) { console.error("Error in updateButtonSprites:", error); }
}

window.updateGamepadSpriteDisplays = function () {
    if (!window.isLandscape) return;
    sprintSpriteDisplayElement.style.opacity = '0';
    sprintSpriteDisplayElement.style.transform = 'translateY(100px)';
    crouchSpriteDisplayElement.style.opacity = '0';
    crouchSpriteDisplayElement.style.transform = 'translateY(100px)';
    flyingSpriteDisplayElement.style.opacity = '0';
    flyingSpriteDisplayElement.style.transform = 'translateY(100px)';

    if (!window.isGamepadConnected()) return;

    const baseRightOffset = 30;
    const spriteWidth = 80;
    const spacing = 10;
    let currentRightPosition = baseRightOffset;

    const activeSprites = [];
    if (window.isSprintingToggled) activeSprites.push({ element: sprintSpriteDisplayElement, sprite: SPRITE_SPRINT });
    if (window.isCrouchingToggled) activeSprites.push({ element: crouchSpriteDisplayElement, sprite: SPRITE_CROUCH });
    if (window.isNoClipActive) activeSprites.push({ element: flyingSpriteDisplayElement, sprite: SPRITE_STANDING });

    for (let i = 0; i < activeSprites.length; i++) {
        const spriteInfo = activeSprites[i];
        spriteInfo.element.style.right = `${currentRightPosition}px`;
        spriteInfo.element.style.opacity = '1';
        spriteInfo.element.style.transform = 'translateY(0)';
        spriteInfo.element.style.backgroundImage = `url(${spriteInfo.sprite})`;
        currentRightPosition += spriteWidth + spacing;
    }
}

window.updateCursorVisibility = function () {
    const anyWindowOpen = settingsWindow && settingsWindow.style.display === 'block';
    if (anyWindowOpen || window.isLoadingScreenVisible) renderer.domElement.style.cursor = 'grab';
    else if (window.isPointerLocked) renderer.domElement.style.cursor = 'none';
    else if (window.isGamepadConnected()) renderer.domElement.style.cursor = window.isMouseActive ? 'grab' : 'none';
    else renderer.domElement.style.cursor = 'grab';
}