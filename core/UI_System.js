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

    announcement.appendChild(imageElement);
    announcement.appendChild(textElement);
    announcementContainer.appendChild(announcement);
    const destroyCorners = attachAnnouncementCorners(announcement);
    setTimeout(() => {
        destroyCorners();
        announcement.remove();
    }, 5000);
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
// The actual capture runs right after renderer.render(...) in the main loop so the
// WebGL drawing buffer is still valid (preserveDrawingBuffer is false).

window.requestScreenshot = function () {
    window.__screenshotRequested = true;
};

window.captureScreenshotNow = function () {
    const canvas = window.renderer && window.renderer.domElement;
    if (!canvas) return;

    const download = function (href, revoke) {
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
    };

    if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
            if (blob) {
                download(URL.createObjectURL(blob), true);
            } else {
                try { download(canvas.toDataURL('image/png'), false); } catch (e) { }
            }
        }, 'image/png');
    } else {
        try { download(canvas.toDataURL('image/png'), false); } catch (e) { }
    }
};