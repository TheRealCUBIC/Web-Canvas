/* UI_System.js
    Handles User Interface, DOM manipulation, Settings Menu, HUD, and Mobile Controls.
*/

// --- UI Globals ---
let fpsCounterElement;
let introMenuElement, introLogoElement, introEnterButton, introCubicButton;
let joystickContainer, joystick, mobileControlsElement, orientationMessage, gameElementsWrapper;
let sprintSpriteDisplayElement, crouchSpriteDisplayElement, flyingSpriteDisplayElement;
let announcementContainer, devOverlayElement;
let fpsGraphCanvas, fpsGraphCtx;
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

function preloadBootImage(src) {
    return new Promise(function (resolve, reject) {
        const img = new Image();
        img.onload = function () {
            if (typeof img.decode === 'function') {
                img.decode().then(resolve).catch(resolve);
            } else {
                resolve();
            }
        };
        img.onerror = function () {
            reject(new Error('Failed to load ' + src));
        };
        img.src = src;
    });
}

function initUI() {
    // DOM Element Retrieval
    fpsCounterElement = document.getElementById('fps-counter');
    introMenuElement = document.getElementById('intro-menu');
    introLogoElement = document.getElementById('intro-logo');
    introEnterButton = document.getElementById('intro-enter-button');
    introCubicButton = document.getElementById('intro-cubic-button');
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
    setupIntroMenuListeners();

    // Preload the menu logo and Minecraft font before the intro is allowed to start.
    if (window.BootPreloader) {
        window.BootPreloader.add('blank-canvas-logo', function () {
            const logo = introLogoElement;
            if (!logo) return Promise.resolve();
            if (logo.complete) {
                return logo.naturalWidth > 0
                    ? Promise.resolve()
                    : Promise.reject(new Error('Blank Canvas logo failed to load'));
            }
            return new Promise(function (resolve, reject) {
                logo.addEventListener('load', resolve, { once: true });
                logo.addEventListener('error', function () {
                    reject(new Error('Blank Canvas logo failed to load'));
                }, { once: true });
            });
        });
        window.BootPreloader.add('menu-font', function () {
            if (document.fonts && document.fonts.load) {
                return document.fonts.load('1em Minecraft').then(function () {
                    return document.fonts.ready;
                });
            }
            return Promise.resolve();
        });
        window.BootPreloader.add('corner-sprites', function () {
            return Promise.all([
                preloadBootImage('assests/images/header/L_corner_of_the_selected.webp'),
                preloadBootImage('assests/images/header/R_corner_of_the_selected.webp')
            ]);
        });
        window.BootPreloader.add('fatal-error-background', function () {
            return preloadBootImage('assests/images/Blanck_Canvas/Global_Sprites/Error.webp');
        });
    }

    // Initialize visibility based on current Dev Mode state
    if (fpsGraphCanvas) fpsGraphCanvas.style.display = window.isDevMode ? 'block' : 'none';
    if (devOverlayElement) devOverlayElement.style.display = window.isDevMode ? 'block' : 'none';
}

function setupIntroMenuListeners() {
    if (introEnterButton) {
        introEnterButton.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            if (window.enterCanvas) window.enterCanvas();
        });
    }

    // Explore a Canvas / Settings / Credits are intentionally inert for now, but still
    // swallow the click so it never reaches the game/canvas below.
    const inertButtons = introMenuElement
        ? introMenuElement.querySelectorAll('.intro-button[data-inert="true"]')
        : [];
    inertButtons.forEach(function (button) {
        button.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
        });
    });

    if (introCubicButton) {
        introCubicButton.addEventListener('click', function (event) {
            // Let the anchor navigate normally, but don't expose the click to the game.
            event.stopPropagation();
        });
    }

    // Clicking the menu panel itself must not fall through to the canvas.
    if (introMenuElement) {
        introMenuElement.addEventListener('click', function (event) {
            event.stopPropagation();
        });
    }
}

window.setIntroMenuMode = function (isPauseMenu) {
    if (!introEnterButton) return;
    const label = introEnterButton.querySelector('.intro-button-label') || introEnterButton;
    label.textContent = isPauseMenu ? 'Return to Your Canvas' : 'Enter Your Canvas';
};

window.showIntroMenu = function () {
    if (!introMenuElement) return;
    introMenuElement.classList.add('is-visible');
    introMenuElement.removeAttribute('inert');
    introMenuElement.setAttribute('aria-hidden', 'false');
};

window.hideIntroMenu = function () {
    if (!introMenuElement) return;
    introMenuElement.classList.remove('is-visible');
    introMenuElement.setAttribute('inert', '');
    introMenuElement.setAttribute('aria-hidden', 'true');
};

function setupUIEventListeners() {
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
                if (window.isPlayerControlEnabled && window.handleJumpPress) window.handleJumpPress();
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
            crouchButton.addEventListener('touchstart', (e) => {
                e.preventDefault();
                if (window.isFlying) {
                    window.keysPressed['ControlLeft'] = true;
                } else {
                    window.toggleCrouch();
                }
            }, { passive: false });
            crouchButton.addEventListener('touchend', (e) => {
                e.preventDefault();
                window.keysPressed['ControlLeft'] = false;
            }, { passive: false });
        }
        document.getElementById('sprint-button').addEventListener('touchstart', (e) => {
            e.preventDefault();
            window.toggleSprint(); // Updated to Movement_System
        }, { passive: false });
    }
}

// --- Dev Mode Logic ---

window.toggleDevMode = function () {
    window.setDevMode(!window.isDevMode, true);
};

window.setDevMode = function (enabled, announce) {
    window.isDevMode = !!enabled;

    // Toggle FPS Graph visibility
    if (fpsGraphCanvas) {
        fpsGraphCanvas.style.display = window.isDevMode ? 'block' : 'none';
    }

    // Toggle Dev Overlay visibility
    if (devOverlayElement) {
        devOverlayElement.style.display = window.isDevMode ? 'block' : 'none';
        if (!window.isDevMode) devOverlayElement.textContent = "";
    }

    // NoClip only works in Dev Mode: leaving Dev Mode ends NoClip (flying remains).
    if (!window.isDevMode && window.isNoClipActive && window.setNoClip) {
        window.setNoClip(false, { silent: true });
    }

    // Persist
    if (window.gameSettings) window.gameSettings.devMode = window.isDevMode;
    if (window.saveSettings) window.saveSettings();
    if (window.updateGroundDebugVisuals) window.updateGroundDebugVisuals();

    // The F2 Intro Tuner stays available regardless of Dev Mode.
    if (window.setIntroTunerDevMode) window.setIntroTunerDevMode(window.isDevMode);

    // Announcement
    if (announce && window.createAnnouncement) {
        if (window.isDevMode) {
            window.createAnnouncement("Dev Mode Enabled", "assests/images/Blanck_Canvas/Global_Sprites/Dev_Mode_ON.webp");
        } else {
            window.createAnnouncement("Dev Mode Disabled", "assests/images/Blanck_Canvas/Global_Sprites/Dev_Mode_OFF.webp");
        }
    }
};

function updateMobileControlsVisibility() {
    if (isMobileDevice()) {
        const isFullscreen = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
        if (isFullscreen && window.isLandscape && window.isPlayerControlEnabled) {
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

// Announcement corner markers are fixed elements attached to <body> so their
// backdrop luminance threshold samples the 3D scene behind them instead of
// being isolated inside the announcement's animated stacking context.
function attachAnnouncementCorners(announcement) {
    const positions = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
    const corners = positions.map(pos => {
        const span = document.createElement('span');
        span.className = `announcement-corner ${pos}`;
        span.setAttribute('aria-hidden', 'true');
        document.body.appendChild(span);
        return span;
    });
    let active = true;
    let rafId = 0;

    function destroy() {
        if (!active) return;
        active = false;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        corners.forEach(corner => corner.remove());
    }

    function updateCorners() {
        if (!active) return;
        if (!announcement.isConnected) {
            destroy();
            return;
        }
        const rect = announcement.getBoundingClientRect();
        const opacity = parseFloat(getComputedStyle(announcement).opacity);
        if (rect.width <= 0 || rect.height <= 0 || !isFinite(opacity) || opacity <= 0.001) {
            corners.forEach(corner => { corner.style.opacity = '0'; });
        } else {
            const rootStyle = getComputedStyle(document.documentElement);
            const size = parseFloat(rootStyle.getPropertyValue('--announcement-corner-size')) || 30;
            const offset = parseFloat(rootStyle.getPropertyValue('--announcement-corner-offset')) || 10;
            const leftX = rect.left - offset;
            const rightX = rect.right - size + offset;
            const topY = rect.top - offset;
            const bottomY = rect.bottom - size + offset;
            corners[0].style.left = `${leftX}px`;
            corners[0].style.top = `${topY}px`;
            corners[1].style.left = `${rightX}px`;
            corners[1].style.top = `${topY}px`;
            corners[2].style.left = `${leftX}px`;
            corners[2].style.top = `${bottomY}px`;
            corners[3].style.left = `${rightX}px`;
            corners[3].style.top = `${bottomY}px`;
            const clampedOpacity = Math.max(0, Math.min(1, opacity));
            corners.forEach(corner => { corner.style.opacity = String(clampedOpacity); });
        }
        rafId = requestAnimationFrame(updateCorners);
    }

    rafId = requestAnimationFrame(updateCorners);
    return destroy;
}

// Expose these for other modules to use
window.createAnnouncement = function (textOrOptions, imageUrl) {
    const options = (textOrOptions && typeof textOrOptions === 'object' && !Array.isArray(textOrOptions))
        ? Object.assign({}, textOrOptions)
        : { text: textOrOptions, imageUrl: imageUrl };

    const announcement = document.createElement('div');
    announcement.className = 'announcement';
    if (options.persistent || (Array.isArray(options.actions) && options.actions.length)) {
        announcement.classList.add('announcement-persistent');
    }

    const imageElement = document.createElement('img');
    imageElement.alt = 'Announcement Icon';
    const resolvedImageUrl = options.imageUrl;
    if (resolvedImageUrl) {
        imageElement.src = resolvedImageUrl;
        imageElement.onerror = () => { imageElement.style.display = 'none'; };
    } else {
        imageElement.style.display = 'none';
    }

    const body = document.createElement('div');
    body.className = 'announcement-body';

    const textElement = document.createElement('p');
    textElement.className = 'announcement-text';
    textElement.textContent = options.text == null ? '' : String(options.text);
    body.appendChild(textElement);

    if (options.detail) {
        const detailElement = document.createElement('div');
        detailElement.className = 'announcement-detail';
        detailElement.textContent = String(options.detail);
        body.appendChild(detailElement);
    }

    const actions = Array.isArray(options.actions) ? options.actions : [];
    let actionRow = null;
    if (actions.length) {
        actionRow = document.createElement('div');
        actionRow.className = 'announcement-actions';
        actions.forEach((action) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'announcement-action' + (action && action.primary ? ' is-primary' : '');
            btn.textContent = action && action.label ? String(action.label) : 'OK';
            btn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                let shouldClose = true;
                try {
                    if (action && typeof action.onClick === 'function') {
                        const result = action.onClick();
                        if (result === false) shouldClose = false;
                    }
                } finally {
                    if (shouldClose && announcement.isConnected) {
                        closeAnnouncement();
                    }
                }
            });
            actionRow.appendChild(btn);
        });
        body.appendChild(actionRow);
    }

    announcement.appendChild(imageElement);
    announcement.appendChild(body);
    announcementContainer.appendChild(announcement);

    const destroyCorners = attachAnnouncementCorners(announcement);
    let closed = false;
    function closeAnnouncement() {
        if (closed) return;
        closed = true;
        destroyCorners();
        announcement.remove();
    }

    if (!options.persistent) {
        const duration = Number.isFinite(options.duration) ? options.duration : 5000;
        setTimeout(() => {
            closeAnnouncement();
        }, duration);
    }

    return { element: announcement, close: closeAnnouncement };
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
    const noclipStatus = `Flying: ${window.isFlying ? 'ON' : 'OFF'}\nNoClip: ${window.isNoClipActive ? 'ON' : 'OFF'}`;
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
        if (window.toggleDevMode) window.toggleDevMode();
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
        // The sprite is used as a CSS mask, so only its opaque pixels take part in
        // the adaptive black/white backdrop threshold.
        if (element.dataset.spriteUrl === url && element.classList.contains('sprite-button')) return;
        const img = new Image();
        img.onload = () => {
            element.dataset.spriteUrl = url;
            element.style.setProperty('--action-mask', `url("${url}")`);
            element.style.backgroundImage = 'none';
            element.style.backgroundColor = '';
            element.classList.add('sprite-button');
            element.textContent = '';
        };
        img.onerror = () => {
            element.classList.remove('sprite-button');
            element.style.removeProperty('--action-mask');
            element.style.backgroundImage = 'none';
            element.style.backgroundColor = 'red';
            element.textContent = 'ERROR';
        };
        img.src = url;
    };

    try {
        if (jumpButton) loadImage(SPRITE_JUMP, jumpButton);
        if (sprintButton) loadImage(SPRITE_SPRINT, sprintButton);
        if (crouchButton) {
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
    if (window.isFlying) activeSprites.push({ element: flyingSpriteDisplayElement, sprite: SPRITE_STANDING });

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
    if (window.isPointerLocked) renderer.domElement.style.cursor = 'none';
    else if (window.isIntroSequenceActive || !window.isPlayerControlEnabled) renderer.domElement.style.cursor = 'default';
    else if (window.isGamepadConnected && window.isGamepadConnected() && !window.isMouseActive) {
        renderer.domElement.style.cursor = 'none';
    } else renderer.domElement.style.cursor = 'grab';
}

// --- F1: Hide / show all UI -------------------------------------------------

window.isUIHidden = false;

window.setUIHidden = function (hidden) {
    window.isUIHidden = !!hidden;
    if (document.body) document.body.classList.toggle('ui-hidden', window.isUIHidden);
};

window.toggleUIHidden = function () {
    window.setUIHidden(!window.isUIHidden);
};

// --- F4: Screenshot ---------------------------------------------------------
// The WebGL canvas is snapshotted synchronously right after renderer.render(...)
// (before its drawing buffer is cleared), then the live DOM UI is cloned onto the
// same frame through an SVG foreignObject. The saved PNG is therefore the whole
// screen: scene, HUD, chat, menus, tuner, announcements and adaptive overlays.
(function () {
    const XHTML_NS = 'http://www.w3.org/1999/xhtml';
    const assetCache = new Map();
    let stylesheetCache = { href: '', text: '' };

    const SNAPSHOT_PROPS = [
        'display', 'position', 'z-index', 'visibility', 'opacity',
        'transform', 'transform-origin', 'translate', 'rotate', 'scale',
        'top', 'right', 'bottom', 'left', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
        'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'box-sizing', 'overflow-x', 'overflow-y',
        'font-family', 'font-size', 'font-weight', 'font-style', 'line-height',
        'letter-spacing', 'text-align', 'text-transform', 'text-decoration-line', 'white-space', 'word-spacing', 'text-shadow',
        'color', 'background-color',
        'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
        'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
        'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
        'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
        'box-shadow', 'filter', 'backdrop-filter', '-webkit-backdrop-filter',
        'outline-width', 'outline-style', 'outline-color', 'outline-offset',
        'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-self', 'align-content',
        'row-gap', 'column-gap', 'flex-grow', 'flex-shrink', 'flex-basis',
        'grid-template-columns', 'grid-template-rows', 'grid-auto-flow', 'grid-column', 'grid-row',
        'object-fit', 'object-position', 'vertical-align',
        'clip-path', 'mask-size', 'mask-position', 'mask-repeat',
        'border-collapse', 'border-spacing', 'table-layout', 'list-style-type'
    ];

    function blobToDataURL(blob) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.onload = function () { resolve(reader.result); };
            reader.onerror = function () { reject(reader.error || new Error('FileReader failed')); };
            reader.readAsDataURL(blob);
        });
    }

    function dataURLToBlob(dataUrl) {
        const comma = dataUrl.indexOf(',');
        if (comma < 0) throw new Error('Invalid data URL');
        const header = dataUrl.slice(0, comma);
        const payload = dataUrl.slice(comma + 1);
        const mime = header.match(/^data:([^;,]+)/);
        const binary = header.indexOf(';base64') !== -1 ? atob(payload) : decodeURIComponent(payload);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return new Blob([bytes], { type: mime ? mime[1] : 'application/octet-stream' });
    }

    function resolveRef(ref) {
        if (!ref) return '';
        const trimmed = String(ref).trim();
        if (/^data:/i.test(trimmed)) return trimmed;
        try {
            return new URL(trimmed, document.baseURI).href;
        } catch (e) {
            return trimmed;
        }
    }

    function fetchAssetDataURL(ref) {
        const abs = resolveRef(ref);
        if (!abs || /^data:/i.test(abs)) return Promise.resolve(abs);
        if (assetCache.has(abs)) return Promise.resolve(assetCache.get(abs));
        return fetch(abs, { cache: 'force-cache' }).then(function (resp) {
            if (!resp.ok) throw new Error('Asset fetch failed: ' + resp.status + ' ' + abs);
            return resp.blob();
        }).then(blobToDataURL).then(function (dataUrl) {
            assetCache.set(abs, dataUrl);
            return dataUrl;
        }).catch(function () {
            return null;
        });
    }

    function extractCssUrls(cssText) {
        const refs = [];
        const re = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/g;
        let match;
        while ((match = re.exec(cssText))) {
            refs.push(match[1] || match[2] || match[3] || '');
        }
        return refs;
    }

    function rewriteCssUrls(cssText, refMap) {
        return cssText.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/g, function (full, dq, sq, bare) {
            const ref = dq || sq || bare || '';
            const abs = resolveRef(ref);
            if (/^data:/i.test(abs)) return full;
            if (refMap[abs]) return 'url("' + refMap[abs] + '")';
            return full;
        });
    }

    function getStylesheetText(href) {
        if (stylesheetCache.text && stylesheetCache.href === href) {
            return Promise.resolve(stylesheetCache.text);
        }
        return fetch(href, { cache: 'force-cache' }).then(function (resp) {
            if (!resp.ok) throw new Error('Stylesheet fetch failed: ' + resp.status);
            return resp.text();
        }).catch(function () {
            // Fallback for contexts where fetch is restricted (e.g. file://).
            try {
                const parts = [];
                for (const sheet of Array.from(document.styleSheets)) {
                    for (const rule of Array.from(sheet.cssRules || [])) parts.push(rule.cssText);
                }
                return parts.join('\n');
            } catch (e) {
                return '';
            }
        }).then(function (text) {
            if (text) stylesheetCache = { href: href, text: text };
            return text;
        });
    }

    function syncFormState(orig, clone) {
        const tag = orig.tagName;
        if (tag === 'INPUT') {
            const type = (orig.getAttribute('type') || orig.type || 'text').toLowerCase();
            if (type === 'checkbox' || type === 'radio') {
                if (orig.checked) clone.setAttribute('checked', '');
                else clone.removeAttribute('checked');
            } else if (type !== 'file') {
                clone.setAttribute('value', orig.value);
            }
        } else if (tag === 'TEXTAREA') {
            clone.textContent = orig.value;
        } else if (tag === 'SELECT') {
            const options = clone.querySelectorAll('option');
            for (let i = 0; i < options.length; i++) {
                if (i === orig.selectedIndex) options[i].setAttribute('selected', '');
                else options[i].removeAttribute('selected');
            }
        } else if (tag === 'DETAILS') {
            if (orig.open) clone.setAttribute('open', '');
            else clone.removeAttribute('open');
        }
    }

    function makeImageFromCanvas(clone, src) {
        const img = document.createElementNS(XHTML_NS, 'img');
        for (let i = 0; i < clone.attributes.length; i++) {
            const attr = clone.attributes[i];
            if (attr.name === 'width' || attr.name === 'height') continue;
            img.setAttribute(attr.name, attr.value);
        }
        img.setAttribute('src', src);
        img.setAttribute('alt', '');
        if (clone.parentNode) clone.parentNode.replaceChild(img, clone);
        return img;
    }

    function parseScrollbarColors(value) {
        const matches = value ? String(value).match(/(?:rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-fA-F]{3,8})/g) : null;
        if (matches && matches.length >= 2) return { thumb: matches[0], track: matches[1] };
        return { thumb: 'rgba(128, 128, 128, 0.8)', track: 'transparent' };
    }

    // Native scrollbars always paint from scrollTop 0 in a detached snapshot, so
    // reproduce the real thumb/arrow positions as a fixed overlay.
    function makeScrollbarOverlay(metrics) {
        const trackWidth = metrics.rect.width - metrics.borderLeft - metrics.borderRight - metrics.clientWidth;
        if (trackWidth <= 0.5) return null;
        if (metrics.scrollHeight <= metrics.clientHeight + 0.5) return null;
        const left = metrics.rect.left + metrics.borderLeft + metrics.clientWidth;
        const top = metrics.rect.top + metrics.borderTop;
        const height = metrics.clientHeight;
        if (height <= 0) return null;
        const colors = parseScrollbarColors(metrics.scrollbarColor);
        const buttonHeight = Math.min(12, Math.max(0, height / 4));
        const trackHeight = Math.max(0, height - buttonHeight * 2);
        const thumbHeight = Math.max(18, Math.min(trackHeight, trackHeight * metrics.clientHeight / Math.max(metrics.scrollHeight, metrics.clientHeight)));
        const maxScroll = Math.max(0, metrics.scrollHeight - metrics.clientHeight);
        const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, metrics.scrollTop / maxScroll)) : 0;
        const thumbTop = top + buttonHeight + ratio * (trackHeight - thumbHeight);
        const thumbWidth = Math.max(3, trackWidth - 4);

        const root = document.createElementNS(XHTML_NS, 'div');
        root.setAttribute('data-shot-scrollbar', '');
        root.style.cssText = 'position:fixed;left:' + left + 'px;top:' + top + 'px;width:' + trackWidth + 'px;height:' + height +
            'px;pointer-events:none;z-index:2147483000;';
        if (colors.track && colors.track !== 'transparent' && colors.track !== 'rgba(0, 0, 0, 0)') {
            const track = document.createElementNS(XHTML_NS, 'div');
            track.style.cssText = 'position:absolute;inset:0;background:' + colors.track + ';';
            root.appendChild(track);
        }
        const arrowLeft = (trackWidth - 6) / 2;
        const upPoints = '33.33% 0,66.67% 0,66.67% 33.33%,83.33% 33.33%,83.33% 66.67%,100% 66.67%,100% 100%,0 100%,0 66.67%,16.67% 66.67%,16.67% 33.33%,33.33% 33.33%';
        const downPoints = '0 0,100% 0,100% 33.33%,83.33% 33.33%,83.33% 66.67%,66.67% 66.67%,66.67% 100%,33.33% 100%,33.33% 66.67%,16.67% 66.67%,16.67% 33.33%,0 33.33%';
        const up = document.createElementNS(XHTML_NS, 'div');
        up.style.cssText = 'position:absolute;left:' + arrowLeft + 'px;top:4px;width:6px;height:3px;background:' + colors.thumb +
            ';clip-path:polygon(' + upPoints + ');';
        root.appendChild(up);
        const down = document.createElementNS(XHTML_NS, 'div');
        down.style.cssText = 'position:absolute;left:' + arrowLeft + 'px;bottom:4px;width:6px;height:3px;background:' + colors.thumb +
            ';clip-path:polygon(' + downPoints + ');';
        root.appendChild(down);
        const thumb = document.createElementNS(XHTML_NS, 'div');
        thumb.style.cssText = 'position:absolute;left:' + ((trackWidth - thumbWidth) / 2) + 'px;top:' + (thumbTop - top) +
            'px;width:' + thumbWidth + 'px;height:' + thumbHeight + 'px;background:' + colors.thumb +
            ';border-radius:' + (thumbWidth / 2) + 'px;box-sizing:border-box;';
        root.appendChild(thumb);
        return root;
    }

    function applySnapshotStyle(orig, clone, computed) {
        const isScrollContainer = (computed.overflowY === 'auto' || computed.overflowY === 'scroll' ||
            computed.overflowX === 'auto' || computed.overflowX === 'scroll');
        for (let i = 0; i < SNAPSHOT_PROPS.length; i++) {
            const prop = SNAPSHOT_PROPS[i];
            // Freezing a scroll container's resolved width would double-count its scrollbar.
            if (isScrollContainer && (prop === 'width' || prop === 'min-width' || prop === 'max-width')) continue;
            const value = computed.getPropertyValue(prop);
            if (!value) continue;
            try {
                clone.style.setProperty(prop, value, 'important');
            } catch (e) { }
        }
    }

    // Synchronous part: clone the visible UI and freeze its current visual state.
    function buildScreenshotSnapshot(sourceCanvas, gameFrame) {
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const cloneRoot = document.documentElement.cloneNode(true);
        const pairs = [];

        function collect(orig, clone, hiddenAncestor) {
            if (!orig || !clone || orig.nodeType !== 1 || clone.nodeType !== 1) return;
            if (hiddenAncestor) return;
            const tag = orig.tagName;
            if (tag === 'SCRIPT' || tag === 'LINK' || tag === 'META' || tag === 'TITLE' ||
                tag === 'STYLE' || tag === 'HEAD' || tag === 'BASE') {
                return;
            }
            const computed = window.getComputedStyle(orig);
            pairs.push({ orig: orig, clone: clone, computed: computed });
            if (computed.display === 'none') return;
            const oc = orig.children;
            const cc = clone.children;
            const n = Math.min(oc.length, cc.length);
            for (let i = 0; i < n; i++) collect(oc[i], cc[i], false);
        }
        collect(document.documentElement, cloneRoot, false);

        const scrollEntries = [];
        const scrollbarOverlays = [];
        for (let i = 0; i < pairs.length; i++) {
            const entry = pairs[i];
            const orig = entry.orig;
            let clone = entry.clone;
            if (!clone.parentNode && clone !== cloneRoot) continue;

            syncFormState(orig, clone);

            if (orig.tagName === 'CANVAS') {
                let dataUrl;
                if (orig === sourceCanvas) {
                    dataUrl = gameFrame;
                } else {
                    try { dataUrl = orig.toDataURL('image/png'); } catch (e) { dataUrl = ''; }
                }
                if (dataUrl) {
                    clone = makeImageFromCanvas(clone, dataUrl);
                    if (!clone.parentNode) continue;
                }
            }

            applySnapshotStyle(orig, clone, entry.computed);

            const st = orig.scrollTop || 0;
            const sl = orig.scrollLeft || 0;
            if (st > 0 || sl > 0) {
                scrollEntries.push({ clone: clone, st: st, sl: sl });
                const cs = entry.computed;
                const rect = orig.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0 && cs.visibility !== 'hidden') {
                    const scrollsY = cs.overflowY === 'auto' || cs.overflowY === 'scroll';
                    if (scrollsY && orig.scrollHeight > orig.clientHeight + 0.5) {
                        clone.classList.add('shot-scroll-quiet');
                        scrollbarOverlays.push(makeScrollbarOverlay({
                            rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
                            borderLeft: parseFloat(cs.borderLeftWidth) || 0,
                            borderRight: parseFloat(cs.borderRightWidth) || 0,
                            borderTop: parseFloat(cs.borderTopWidth) || 0,
                            borderBottom: parseFloat(cs.borderBottomWidth) || 0,
                            clientWidth: orig.clientWidth,
                            clientHeight: orig.clientHeight,
                            scrollWidth: orig.scrollWidth,
                            scrollHeight: orig.scrollHeight,
                            scrollTop: orig.scrollTop,
                            scrollLeft: orig.scrollLeft,
                            scrollbarColor: cs.getPropertyValue('scrollbar-color') || cs.scrollbarColor
                        }));
                    }
                }
            }
        }

        // Shift scrolled content after snapshot styles so the translation wins.
        for (let i = 0; i < scrollEntries.length; i++) {
            const entry = scrollEntries[i];
            if (!entry.clone.children || !entry.clone.children.length) continue;
            for (let c = 0; c < entry.clone.children.length; c++) {
                const child = entry.clone.children[c];
                const existing = child.style.getPropertyValue('transform');
                const shift = 'translate(' + (-entry.sl) + 'px, ' + (-entry.st) + 'px)';
                child.style.setProperty('transform', existing && existing !== 'none' ? shift + ' ' + existing : shift, 'important');
            }
        }

        // Remove executable/external tags; the stylesheet is inlined later.
        const removable = cloneRoot.querySelectorAll('link, script, style');
        for (let i = 0; i < removable.length; i++) removable[i].remove();

        const head = cloneRoot.querySelector('head');
        const styleElement = document.createElementNS(XHTML_NS, 'style');
        if (head) head.appendChild(styleElement);

        const body = cloneRoot.querySelector('body');
        if (body) {
            for (let i = 0; i < scrollbarOverlays.length; i++) {
                if (scrollbarOverlays[i]) body.appendChild(scrollbarOverlays[i]);
            }
        }

        const refs = new Set();
        const styledNodes = cloneRoot.querySelectorAll('[style]');
        for (let i = 0; i < styledNodes.length; i++) {
            extractCssUrls(styledNodes[i].getAttribute('style') || '').forEach(function (ref) {
                if (ref && !/^data:/i.test(ref)) refs.add(resolveRef(ref));
            });
        }
        const imgNodes = cloneRoot.querySelectorAll('img[src]');
        for (let i = 0; i < imgNodes.length; i++) {
            const src = imgNodes[i].getAttribute('src') || '';
            if (src && !/^data:/i.test(src)) refs.add(resolveRef(src));
        }

        const linkElement = document.querySelector('link[rel="stylesheet"]');
        return {
            viewportWidth: viewportWidth,
            viewportHeight: viewportHeight,
            targetWidth: sourceCanvas.width || viewportWidth,
            targetHeight: sourceCanvas.height || viewportHeight,
            cloneRoot: cloneRoot,
            styleElement: styleElement,
            styledNodes: styledNodes,
            imgNodes: imgNodes,
            refs: refs,
            cssHref: linkElement ? linkElement.href : new URL('Web Canvas_styles.css', document.baseURI).href
        };
    }

    async function composeScreenshotCanvas(snapshot) {
        let cssText = await getStylesheetText(snapshot.cssHref);
        extractCssUrls(cssText).forEach(function (ref) {
            if (ref && !/^data:/i.test(ref)) snapshot.refs.add(resolveRef(ref));
        });

        const refMap = {};
        const entries = Array.from(snapshot.refs);
        const assets = await Promise.all(entries.map(function (abs) { return fetchAssetDataURL(abs); }));
        for (let i = 0; i < entries.length; i++) {
            if (assets[i]) refMap[entries[i]] = assets[i];
        }

        cssText = rewriteCssUrls(cssText, refMap);
        cssText += '\nhtml, body { background: transparent !important; margin: 0 !important; overflow: hidden !important; }\n';
        cssText += '*, *::before, *::after { animation: none !important; transition: none !important; }\n';
        cssText += '.shot-scroll-quiet { scrollbar-color: transparent transparent !important; }\n';
        cssText += '.shot-scroll-quiet::-webkit-scrollbar-thumb, .shot-scroll-quiet::-webkit-scrollbar-track, ' +
            '.shot-scroll-quiet::-webkit-scrollbar-corner, .shot-scroll-quiet::-webkit-scrollbar-button { ' +
            'background: transparent !important; border-color: transparent !important; }\n';
        snapshot.styleElement.textContent = cssText;

        for (let i = 0; i < snapshot.styledNodes.length; i++) {
            const node = snapshot.styledNodes[i];
            const raw = node.getAttribute('style') || '';
            node.setAttribute('style', rewriteCssUrls(raw, refMap));
        }
        for (let i = 0; i < snapshot.imgNodes.length; i++) {
            const node = snapshot.imgNodes[i];
            const abs = resolveRef(node.getAttribute('src') || '');
            if (refMap[abs]) node.setAttribute('src', refMap[abs]);
        }

        const xhtml = new XMLSerializer().serializeToString(snapshot.cloneRoot);
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + snapshot.targetWidth + '" height="' + snapshot.targetHeight +
            '" viewBox="0 0 ' + snapshot.viewportWidth + ' ' + snapshot.viewportHeight + '">' +
            '<foreignObject x="0" y="0" width="' + snapshot.viewportWidth + '" height="' + snapshot.viewportHeight + '">' +
            xhtml + '</foreignObject></svg>';

        const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        const svgDataUrl = await blobToDataURL(svgBlob);
        const image = new Image();
        await new Promise(function (resolve, reject) {
            image.onload = resolve;
            image.onerror = function () { reject(new Error('UI screenshot image failed to load')); };
            image.src = svgDataUrl;
        });

        const out = document.createElement('canvas');
        out.width = snapshot.targetWidth;
        out.height = snapshot.targetHeight;
        const ctx = out.getContext('2d');
        ctx.drawImage(image, 0, 0, snapshot.targetWidth, snapshot.targetHeight);
        return out;
    }

    function deliverScreenshot(href, revoke) {
        const now = new Date();
        const pad = function (n) { return String(n).padStart(2, '0'); };
        const stamp = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
            '_' + pad(now.getHours()) + '-' + pad(now.getMinutes()) + '-' + pad(now.getSeconds());
        const link = document.createElement('a');
        link.download = 'blank-canvas-' + stamp + '.png';
        link.href = href;
        document.body.appendChild(link);
        link.click();
        link.remove();
        if (revoke) setTimeout(function () { URL.revokeObjectURL(href); }, 1000);
        if (!window.isUIHidden && window.createAnnouncement) {
            window.createAnnouncement('Screenshot Saved');
        }
    }

    function saveFrameDataURL(frameDataUrl) {
        try {
            deliverScreenshot(URL.createObjectURL(dataURLToBlob(frameDataUrl)), true);
        } catch (e) {
            try { deliverScreenshot(frameDataUrl, false); } catch (e2) { }
        }
    }

    function saveCanvas(canvas) {
        if (canvas.toBlob) {
            try {
                canvas.toBlob(function (blob) {
                    if (blob) deliverScreenshot(URL.createObjectURL(blob), true);
                    else {
                        try { deliverScreenshot(canvas.toDataURL('image/png'), false); } catch (e) { }
                    }
                }, 'image/png');
                return;
            } catch (e) { }
        }
        try { deliverScreenshot(canvas.toDataURL('image/png'), false); } catch (e) { }
    }

    window.requestScreenshot = function () {
        window.__screenshotRequested = true;
    };

    window.captureScreenshotNow = function () {
        const canvas = window.renderer && window.renderer.domElement;
        if (!canvas) return;

        let gameFrame;
        try {
            gameFrame = canvas.toDataURL('image/png');
        } catch (e) {
            return;
        }

        const uiVisible = document.body && !window.isUIHidden && !document.body.classList.contains('ui-hidden');
        if (!uiVisible) {
            saveFrameDataURL(gameFrame);
            return;
        }

        let snapshot;
        try {
            snapshot = buildScreenshotSnapshot(canvas, gameFrame);
        } catch (e) {
            console.warn('UI screenshot snapshot failed; saving canvas only.', e);
            saveFrameDataURL(gameFrame);
            return;
        }

        composeScreenshotCanvas(snapshot).then(function (outCanvas) {
            saveCanvas(outCanvas);
        }).catch(function (e) {
            console.warn('UI screenshot composition failed; saving canvas only.', e);
            saveFrameDataURL(gameFrame);
        });
    };
})();