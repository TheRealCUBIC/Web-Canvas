/* UI_System.js
    Handles User Interface, DOM manipulation, Settings Menu, HUD, and Mobile Controls.
*/

// --- UI Globals ---
let fpsCounterElement, loadingScreen, darknessOverlayElement, warningTextElement, instructionsElement;
let joystickContainer, joystick, mobileControlsElement, orientationMessage, gameElementsWrapper;
let sprintSpriteDisplayElement, crouchSpriteDisplayElement, flyingSpriteDisplayElement;
let announcementContainer, devOverlayElement;
let minigamesWindow, cubicShopWindow, mobileWindowToggles, settingsWindow, movementSettingsContainer, gridSettingsContainer;
let fpsGraphCanvas, fpsGraphCtx;
let isDraggingSettings = false;
let dragOffsetX, dragOffsetY;
let lastFPSTouchTime = 0;
let fpsTouchCount = 0;
const doubleTapThreshold = 300;
const fpsHistory = [];
const maxFpsHistory = 50;
let lastSentenceChangeTime = 0;
const sentenceChangeInterval = 4000;
let currentBOBSentence = "";
const BOBSentences = [
    "there is no escape", "god is watching", "prove yourself", "no", "you are not alone",
    "give up", ":)", "too late", "do not fail", "i'm watching", "lose all hope",
    "only darkness awaits", "are you lost?", "still trying?", "nope", "h-hell nah", "bruh"
];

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
    darknessOverlayElement = document.getElementById('darkness-overlay');
    warningTextElement = document.getElementById('warning-text');
    instructionsElement = document.getElementById('instructions');
    orientationMessage = document.getElementById('orientation-message');
    announcementContainer = document.getElementById('announcement-container');
    devOverlayElement = document.getElementById('dev-overlay');
    gameElementsWrapper = document.getElementById('game-elements-wrapper');
    minigamesWindow = document.getElementById('minigames-window');
    cubicShopWindow = document.getElementById('cubic-shop-window');
    mobileWindowToggles = document.getElementById('mobile-window-toggles');
    mobileControlsElement = document.getElementById('mobile-controls');
    joystickContainer = document.getElementById('joystick-container');
    joystick = document.getElementById('joystick');
    sprintSpriteDisplayElement = document.getElementById('sprint-sprite-display');
    crouchSpriteDisplayElement = document.getElementById('crouch-sprite-display');
    flyingSpriteDisplayElement = document.getElementById('flying-sprite-display');

    movementSettingsContainer = document.getElementById('movement-settings-container');
    gridSettingsContainer = document.getElementById('grid-settings-container');

    fpsGraphCanvas = document.getElementById('fps-graph');
    fpsGraphCtx = fpsGraphCanvas.getContext('2d');

    // Error Handler Visuals
    window.onerror = function (message, source, lineno, colno, error) {
        if (window.isDevMode) {
            const errorMsg = `Error: ${message} at ${source.split('/').pop()}:${lineno}`;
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
    movementSettingsContainer.style.display = window.isDevMode ? 'block' : 'none';
    if (fpsGraphCanvas) fpsGraphCanvas.style.display = window.isDevMode ? 'block' : 'none';
    if (devOverlayElement) devOverlayElement.style.display = window.isDevMode ? 'block' : 'none';
}

function setupUIEventListeners() {
    // Window toggles
    const minigamesToggleButton = document.getElementById('minigames-toggle-button');
    if (minigamesToggleButton) minigamesToggleButton.addEventListener('click', toggleMinigamesWindow);
    const shopToggleButton = document.getElementById('shop-toggle-button');
    if (shopToggleButton) shopToggleButton.addEventListener('click', toggleCubicShopWindow);

    // Stop propagation on windows
    [settingsWindow, minigamesWindow, cubicShopWindow].forEach(win => {
        if (win) win.addEventListener('mousedown', (e) => e.stopPropagation());
    });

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

function toggleMinigamesWindow() {
    window.isMinigamesOpen = !window.isMinigamesOpen;
    minigamesWindow.classList.toggle('open', window.isMinigamesOpen);
    updateMouseForUI();
}

function toggleCubicShopWindow() {
    window.isCubicShopOpen = !window.isCubicShopOpen;
    cubicShopWindow.classList.toggle('open', window.isCubicShopOpen);
    updateMouseForUI();
}

function toggleSettingsWindow() {
    const isVisible = settingsWindow.style.display === 'block';
    if (isVisible) {
        settingsWindow.style.display = 'none';
        if (!window.isMinigamesOpen && !window.isCubicShopOpen && !isMobileDevice()) {
            try { renderer.domElement.requestPointerLock(); } catch (e) { }
        }
    } else {
        settingsWindow.style.display = 'block';
        if (window.isPointerLocked) document.exitPointerLock();
    }
}

function updateMouseForUI() {
    const anyWindowOpen = window.isMinigamesOpen || window.isCubicShopOpen || settingsWindow.style.display === 'block';
    if (anyWindowOpen) {
        if (window.isPointerLocked) document.exitPointerLock();
    } else {
        if (!window.isPointerLocked && !isMobileDevice()) {
            try { renderer.domElement.requestPointerLock(); } catch (e) { console.error("Error requesting pointer lock:", e); }
        }
    }
    updateCursorVisibility();
}

// --- Dev Mode Logic ---

window.toggleDevMode = function () {
    window.isDevMode = !window.isDevMode;

    // Toggle Movement Settings visibility in Settings Window
    if (movementSettingsContainer) {
        movementSettingsContainer.style.display = window.isDevMode ? 'block' : 'none';
    }

    // Toggle FPS Graph visibility
    if (fpsGraphCanvas) {
        fpsGraphCanvas.style.display = window.isDevMode ? 'block' : 'none';
    }

    // Toggle Dev Overlay visibility
    if (devOverlayElement) {
        devOverlayElement.style.display = window.isDevMode ? 'block' : 'none';
        if (!window.isDevMode) devOverlayElement.textContent = "";
    }

    // Announcement
    if (window.createAnnouncement) {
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
            if (input.parentNode && spanElement.dataset.editing === 'true') {
                let newValue = parseFloat(input.value);
                newValue = Math.max(parseFloat(input.min), Math.min(parseFloat(input.max), newValue));
                const step = parseFloat(sliderElement.step);
                if (!isNaN(step) && step !== 0) newValue = Math.round(newValue / step) * step;
                sliderElement.value = newValue;
                spanElement.textContent = formatFunction(newValue);
                input.parentNode.replaceChild(spanElement, input);
                spanElement.dataset.editing = 'false';
                const event = new Event('input', { bubbles: true });
                sliderElement.dispatchEvent(event);
            }
            input.removeEventListener('blur', finalizeEdit);
            input.removeEventListener('keydown', handleKeydown);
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
        if (gameSettings.fogEnabled) {
            scene.fog = new THREE.FogExp2(0x0A0A2A, gameSettings.fogDensity);
        } else {
            scene.fog = null;
        }
        saveSettings();
    });
    fogDensitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.fogDensity = value;
        fogDensityValue.textContent = value.toFixed(5);
        if (scene.fog) scene.fog.density = value;
        saveSettings();
    });

    makeEditable(pixelRatioValue, pixelRatioSlider, (val) => val.toFixed(2));
    makeEditable(shadowMapValue, shadowMapSlider, (val) => val.toString());
    makeEditable(exposureValue, exposureSlider, (val) => val.toFixed(1));
    makeEditable(fogDensityValue, fogDensitySlider, (val) => val.toFixed(5));

    // Grid Settings
    const gridStyleSlider = document.getElementById('grid-style-slider');
    const gridStyleValue = document.getElementById('grid-style-value');
    const textureSizeSlider = document.getElementById('texture-size-slider');
    const textureSizeValue = document.getElementById('texture-size-value');
    const gridCrossLengthSlider = document.getElementById('grid-cross-length-slider');
    const gridCrossLengthValue = document.getElementById('grid-cross-length-value');
    const gridCrossWidthSlider = document.getElementById('grid-cross-width-slider');
    const gridCrossWidthValue = document.getElementById('grid-cross-width-value');
    const gridBarWidthSlider = document.getElementById('grid-bar-width-slider');
    const gridBarWidthValue = document.getElementById('grid-bar-width-value');

    gridStyleSlider.value = gameSettings.gridTransition;
    updateGridStyleLabel(gameSettings.gridTransition);
    textureSizeSlider.value = gameSettings.textureSize;
    textureSizeValue.textContent = gameSettings.textureSize;
    gridCrossLengthSlider.value = gameSettings.gridCrossLength;
    gridCrossLengthValue.textContent = gameSettings.gridCrossLength.toFixed(1);
    gridCrossWidthSlider.value = gameSettings.gridCrossWidth;
    gridCrossWidthValue.textContent = gameSettings.gridCrossWidth.toFixed(1);
    gridBarWidthSlider.value = gameSettings.gridBarWidth;
    gridBarWidthValue.textContent = gameSettings.gridBarWidth.toFixed(1);

    gridStyleSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.gridTransition = value;
        updateGridStyleLabel(value);
        saveSettings();
    });

    textureSizeSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.textureSize = value;
        gameSettings.gridSpacing = value;
        textureSizeValue.textContent = value;
        updateTextureSize(gameSettings); // Call Visual_Engine
        saveSettings();
        createInstancedGrid(gameSettings); // Call Visual_Engine
    });

    const gridUpdateHandler = () => {
        createInstancedGrid(gameSettings); // Call Visual_Engine
        updateGridTransition(gameSettings); // Call Visual_Engine
        saveSettings();
    };

    gridCrossLengthSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.gridCrossLength = value;
        gridCrossLengthValue.textContent = value.toFixed(1);
        gridUpdateHandler();
    });
    gridCrossWidthSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.gridCrossWidth = value;
        gridCrossWidthValue.textContent = value.toFixed(1);
        gridUpdateHandler();
    });
    gridBarWidthSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        gameSettings.gridBarWidth = value;
        gridBarWidthValue.textContent = value.toFixed(1);
        gridUpdateHandler();
    });

    makeEditable(textureSizeValue, textureSizeSlider, (val) => val.toString());
    makeEditable(gridCrossLengthValue, gridCrossLengthSlider, (val) => val.toFixed(1));
    makeEditable(gridCrossWidthValue, gridCrossWidthSlider, (val) => val.toFixed(1));
    makeEditable(gridBarWidthValue, gridBarWidthSlider, (val) => val.toFixed(1));

    // Mouse Sensitivity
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

    // Physics Settings
    const pmAccelSlider = document.getElementById('pm-accel-slider');
    const pmAccelValue = document.getElementById('pm-accel-value');
    pmAccelSlider.value = gameSettings.pm_accel;
    pmAccelValue.textContent = gameSettings.pm_accel.toFixed(1);
    pmAccelSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        window.PM_ACCEL = value;
        pmAccelValue.textContent = value.toFixed(1);
        saveSettings();
    });

    const pmAirAccelSlider = document.getElementById('pm-air-accel-slider');
    const pmAirAccelValue = document.getElementById('pm-air-accel-value');
    pmAirAccelSlider.value = gameSettings.pm_air_accel;
    pmAirAccelValue.textContent = gameSettings.pm_air_accel.toFixed(1);
    pmAirAccelSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        window.PM_AIR_ACCEL = value;
        pmAirAccelValue.textContent = value.toFixed(1);
        saveSettings();
    });

    const pmFrictionSlider = document.getElementById('pm-friction-slider');
    const pmFrictionValue = document.getElementById('pm-friction-value');
    pmFrictionSlider.value = gameSettings.pm_friction;
    pmFrictionValue.textContent = gameSettings.pm_friction.toFixed(1);
    pmFrictionSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        window.PM_FRICTION = value;
        pmFrictionValue.textContent = value.toFixed(1);
        saveSettings();
    });

    const pmGravitySlider = document.getElementById('pm-gravity-slider');
    const pmGravityValue = document.getElementById('pm-gravity-value');
    pmGravitySlider.value = gameSettings.pm_gravity;
    pmGravityValue.textContent = gameSettings.pm_gravity.toFixed(0);
    pmGravitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        window.PM_GRAVITY = value;
        pmGravityValue.textContent = value.toFixed(0);
        saveSettings();
    });

    const pmJumpStrengthSlider = document.getElementById('pm-jump-strength-slider');
    const pmJumpStrengthValue = document.getElementById('pm-jump-strength-value');
    pmJumpStrengthSlider.value = gameSettings.pm_jump_strength;
    pmJumpStrengthValue.textContent = gameSettings.pm_jump_strength.toFixed(1);
    pmJumpStrengthSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        window.PM_JUMP_STRENGTH = value;
        pmJumpStrengthValue.textContent = value.toFixed(1);
        saveSettings();
    });

    const maxSpeedSlider = document.getElementById('max-speed-slider');
    const maxSpeedValue = document.getElementById('max-speed-value');
    maxSpeedSlider.value = gameSettings.max_speed;
    maxSpeedValue.textContent = gameSettings.max_speed.toFixed(0);
    maxSpeedSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        window.MAX_SPEED = value;
        maxSpeedValue.textContent = value.toFixed(0);
        saveSettings();
    });

    const noclipSpeedSlider = document.getElementById('noclip-speed-slider');
    const noclipSpeedValue = document.getElementById('noclip-speed-value');
    noclipSpeedSlider.value = gameSettings.noclip_speed;
    noclipSpeedValue.textContent = gameSettings.noclip_speed.toFixed(0);
    noclipSpeedSlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        window.NOCLIP_SPEED = value;
        noclipSpeedValue.textContent = value.toFixed(0);
        saveSettings();
    });

    makeEditable(pmAccelValue, pmAccelSlider, (val) => val.toFixed(1));
    makeEditable(pmAirAccelValue, pmAirAccelSlider, (val) => val.toFixed(1));
    makeEditable(pmFrictionValue, pmFrictionSlider, (val) => val.toFixed(1));
    makeEditable(pmGravityValue, pmGravitySlider, (val) => val.toFixed(0));
    makeEditable(pmJumpStrengthValue, pmJumpStrengthSlider, (val) => val.toFixed(1));
    makeEditable(maxSpeedValue, maxSpeedSlider, (val) => val.toFixed(0));
    makeEditable(noclipSpeedValue, noclipSpeedSlider, (val) => val.toFixed(0));
}

function updateGridStyleLabel(value) {
    const gridStyleValue = document.getElementById('grid-style-value');
    if (value <= 0.05) gridStyleValue.textContent = '3D';
    else if (value >= 0.95) gridStyleValue.textContent = '2D';
    else gridStyleValue.textContent = 'Mix';
}

function updateInstructions() {
    let instructionsText = "";

    // Check if input type just changed to prevent flickering
    if (isMobileDevice()) {
        instructionsText = `Tap to Enter!<br>Double-tap FPS to open Settings`;
    } else if (window.isGamepadConnected()) {
        instructionsText = `Press Start to Play<br>L Joystick to move<br>R Joystick to look around<br>A / X to jump<br>B / O to Crouch<br>X / Square to Sprint<br>D-pad Right for Minigames<br>D-pad Left for Shop`;
    } else {
        instructionsText = `Click to enter!<br>Use Arrow Keys or WASD to move<br>E for Minigames, Q for Shop<br>M for Settings<br>Press ESC to release mouse<br>Hold SHIFT for Sprint<br>Hold CTRL for Crouch<br>Press SPACE to Jump`;
    }

    if (instructionsElement) instructionsElement.innerHTML = instructionsText;
}

function updateMobileControlsVisibility() {
    if (isMobileDevice()) {
        const isFullscreen = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
        if (isFullscreen && window.isLandscape) {
            mobileControlsElement.style.display = 'flex';
            mobileControlsElement.classList.add('active');
            mobileWindowToggles.classList.add('active');
            window.updateButtonSprites(); // Called from Movement_System via window
        } else {
            mobileControlsElement.style.display = 'none';
            mobileControlsElement.classList.remove('active');
            mobileWindowToggles.classList.remove('active');
        }
    } else {
        mobileControlsElement.style.display = 'none';
        mobileWindowToggles.classList.remove('active');
    }
}

// Expose these for other modules to use
window.createAnnouncement = function (text, imageUrl) {
    const announcement = document.createElement('div');
    announcement.className = 'announcement';
    const textElement = document.createElement('p');
    textElement.textContent = text;
    const imageElement = document.createElement('img');
    imageElement.src = imageUrl;
    imageElement.alt = 'Announcement Icon';
    imageElement.onerror = () => { imageElement.style.display = 'none'; };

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
    devOverlayElement.textContent = `Coords: ${coords}\nRAM: ${ramUsage}\nGPU (Render): ${gpuInfo}\n${speedInfo}\n${noclipStatus}`;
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

// --- Boundary Visual Effects ---
window.updateBoundaryVisuals = function (speedLimitFactor, effectiveBoundaryDistance, boundaryRadius, slowdownStartDistance, maxFadeDistance, fadeEffectStartDistance) {
    const currentTime = performance.now();
    let currentDarknessOpacity = 0;
    let currentWarningTextOpacity = 0;

    if (effectiveBoundaryDistance > boundaryRadius) {
        let distanceBeyondBoundary = effectiveBoundaryDistance - boundaryRadius;

        if (distanceBeyondBoundary > fadeEffectStartDistance) {
            currentDarknessOpacity = Math.min(1, (distanceBeyondBoundary - fadeEffectStartDistance) / (maxFadeDistance - fadeEffectStartDistance));
            currentWarningTextOpacity = currentDarknessOpacity;
        }

        if (speedLimitFactor < 0.01 && effectiveBoundaryDistance >= (boundaryRadius + slowdownStartDistance)) {
            if (!window.isStoppedInBoundary) {
                window.isStoppedInBoundary = true;
                window.stopTime = currentTime;
                currentBOBSentence = BOBSentences[Math.floor(Math.random() * BOBSentences.length)];
            }
            darknessOverlayElement.style.opacity = 1;
            warningTextElement.style.opacity = 1;
            warningTextElement.textContent = currentBOBSentence;
        } else {
            if (window.isStoppedInBoundary) { window.isStoppedInBoundary = false; window.stopTime = 0; }
            darknessOverlayElement.style.opacity = currentDarknessOpacity;
            warningTextElement.style.opacity = currentWarningTextOpacity;
            if (currentWarningTextOpacity > 0 && currentTime - lastSentenceChangeTime > sentenceChangeInterval) {
                currentBOBSentence = BOBSentences[Math.floor(Math.random() * BOBSentences.length)];
                warningTextElement.textContent = currentBOBSentence;
                lastSentenceChangeTime = currentTime;
            } else if (currentWarningTextOpacity === 0) warningTextElement.textContent = "";
        }
    } else {
        darknessOverlayElement.style.opacity = 0;
        warningTextElement.style.opacity = 0;
        if (window.isStoppedInBoundary) { window.isStoppedInBoundary = false; window.stopTime = 0; }
    }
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
    const anyWindowOpen = window.isMinigamesOpen || window.isCubicShopOpen || (settingsWindow && settingsWindow.style.display === 'block');
    if (anyWindowOpen || window.isLoadingScreenVisible) renderer.domElement.style.cursor = 'grab';
    else if (window.isPointerLocked) renderer.domElement.style.cursor = 'none';
    else if (window.isGamepadConnected()) renderer.domElement.style.cursor = window.isMouseActive ? 'grab' : 'none';
    else renderer.domElement.style.cursor = 'grab';
}