/* Movement_System.js
   Responsibilities: Player Physics, Camera Orientation, Movement Logic.
   Dependent on: Visual_Engine.js (for camera), UI_System.js (for overlays).
*/

// --- Physics Constants ---
window.PM_ACCEL = 30.0;
window.PM_AIR_ACCEL = 10.0;
window.PM_FRICTION = 7.0;
window.PM_GRAVITY = 50.0;
window.PM_JUMP_STRENGTH = 20.0;
window.MAX_SPEED = 100;
window.NOCLIP_SPEED = 100;
window.FLY_SPEED = 50.0;
window.FLY_VERTICAL_SPEED = 37.5;
window.FLIGHT_SPRINT_MULTIPLIER = 2.0;

// --- Player State ---
window.player = {
    velocity: new THREE.Vector3(),
    onGround: false
};

// --- Camera & Orientation State ---
window.cameraYaw = 0;
window.cameraPitch = 0;
window.currentBaseCameraHeight = 5.0;

const normalCameraHeight = 5.0;
const crouchCameraHeight = 2.0;

// --- Movement Flags ---
window.isSprintingToggled = false;
window.isCrouchingToggled = false;
window.isFlying = false;
window.isNoClipActive = false;
// True only when NoClip itself turned flight on; turning NoClip off then also
// ends flight. If the player was already flying before NoClip, flight remains.
let noClipAutoFlying = false;

// Double-tap jump to toggle flight (keyboard Space, mobile Jump, gamepad A).
const jumpDoubleTapWindow = 300;
let lastJumpPressTime = -Infinity;

// --- World border (Minecraft-style precision limit, but soft) ---
// JS numbers are integer-exact to 2^53, but Three.js/WebGL float32 matrices and
// texture UVs lose sub-unit precision far earlier (the same precision wall that
// creates Minecraft's Far Lands / world border, scaled down for WebGL). At 1,000,000
// units float32 resolution is ~0.06m — still finer than the thinnest grid line.
// Crossing the border nudges the player a few meters back instead of teleporting to
// 0,0,0, so you stay right where you were near the edge.
const WORLD_BORDER = 1000000;
const WORLD_BORDER_NUDGE = 8; // meters to step back inside the border

window.applyWorldBorderNudge = function (pos) {
    if (!pos) return;
    if (pos.x > WORLD_BORDER) pos.x = WORLD_BORDER - WORLD_BORDER_NUDGE;
    else if (pos.x < -WORLD_BORDER) pos.x = -WORLD_BORDER + WORLD_BORDER_NUDGE;
    if (pos.y > WORLD_BORDER) pos.y = WORLD_BORDER - WORLD_BORDER_NUDGE;
    else if (pos.y < -WORLD_BORDER) pos.y = -WORLD_BORDER + WORLD_BORDER_NUDGE;
    if (pos.z > WORLD_BORDER) pos.z = WORLD_BORDER - WORLD_BORDER_NUDGE;
    else if (pos.z < -WORLD_BORDER) pos.z = -WORLD_BORDER + WORLD_BORDER_NUDGE;
};

// --- Gamepad Config ---
const gamepadDeadzone = 0.1;
let gamepadButton0PreviouslyPressed = false;
let gamepadButton3PreviouslyPressed = false;

function getActiveGamepad() {
    if (window.gamepadIndex === -1 || !navigator.getGamepads) return null;
    const gamepads = navigator.getGamepads();
    if (!gamepads) return null;
    return gamepads[window.gamepadIndex] || null;
}

function updateGamepadLook(gamepad) {
    if (!gamepad) return;
    const rightStickX = gamepad.axes[2] || 0;
    const rightStickY = gamepad.axes[3] || 0;
    if (Math.abs(rightStickX) > gamepadDeadzone) window.cameraYaw -= rightStickX * window.gameSettings.mouseSensitivity * 25;
    if (Math.abs(rightStickY) > gamepadDeadzone) window.cameraPitch -= rightStickY * window.gameSettings.mouseSensitivity * 25;
    window.cameraPitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, window.cameraPitch));
}

function pollGamepadButtons(gamepad) {
    const jumpPressed = !!(gamepad && gamepad.buttons[0] && gamepad.buttons[0].pressed);
    if (jumpPressed && !gamepadButton0PreviouslyPressed && window.handleJumpPress) {
        window.handleJumpPress();
    }
    gamepadButton0PreviouslyPressed = jumpPressed;

    const devButtonPressed = !!(gamepad && gamepad.buttons[3] && gamepad.buttons[3].pressed);
    if (devButtonPressed && !gamepadButton3PreviouslyPressed && window.isDevMode && window.toggleNoClip) {
        window.toggleNoClip();
    }
    gamepadButton3PreviouslyPressed = devButtonPressed;
}

// --- Core Physics Functions ---

function accelerate(wishDir, wishSpeed, accel, dt) {
    const currentSpeed = window.player.velocity.dot(wishDir);
    const addSpeed = wishSpeed - currentSpeed;

    if (addSpeed <= 0) return;

    let accelSpeed = accel * wishSpeed * dt;
    if (accelSpeed > addSpeed) accelSpeed = addSpeed;

    window.player.velocity.add(wishDir.clone().multiplyScalar(accelSpeed));
}

function applyFriction(dt) {
    const speed = window.player.velocity.length();
    if (speed < 0.1) {
        window.player.velocity.x = 0;
        window.player.velocity.z = 0;
        return;
    }

    let control = speed < window.PM_FRICTION ? window.PM_FRICTION : speed;
    let drop = control * window.PM_FRICTION * dt;

    let newSpeed = speed - drop;
    if (newSpeed < 0) newSpeed = 0;

    newSpeed /= speed;
    window.player.velocity.x *= newSpeed;
    window.player.velocity.z *= newSpeed;
}

// --- Flight / NoClip Input & Movement ---

function getFlightInput(gamepad, inputEnabled) {
    let x = 0;
    let z = 0;
    if (inputEnabled) {
        if (window.keysPressed['KeyW'] || window.keysPressed['ArrowUp']) z -= 1;
        if (window.keysPressed['KeyS'] || window.keysPressed['ArrowDown']) z += 1;
        if (window.keysPressed['KeyA'] || window.keysPressed['ArrowLeft']) x -= 1;
        if (window.keysPressed['KeyD'] || window.keysPressed['ArrowRight']) x += 1;
    }

    if (gamepad) {
        const leftStickX = gamepad.axes[0] || 0;
        const leftStickY = gamepad.axes[1] || 0;
        if (Math.abs(leftStickX) > gamepadDeadzone) x += leftStickX;
        if (Math.abs(leftStickY) > gamepadDeadzone) z += leftStickY;
    }

    // Flight movement: WASD moves horizontally relative to yaw; Space ascends,
    // Ctrl descends, and Shift sprints. Looking up/down does not steer.
    const wishDirection = new THREE.Vector3(x, 0, z);
    if (wishDirection.lengthSq() > 0) wishDirection.normalize();
    wishDirection.applyEuler(new THREE.Euler(0, window.cameraYaw, 0, 'YXZ'));

    let verticalInput = 0;
    if (inputEnabled && window.keysPressed['Space']) verticalInput += 1;
    if (inputEnabled && (window.keysPressed['ControlLeft'] || window.keysPressed['ControlRight'])) {
        verticalInput -= 1;
    }
    if (gamepad) {
        if (gamepad.buttons[0] && gamepad.buttons[0].pressed) verticalInput += 1;
        if (gamepad.buttons[1] && gamepad.buttons[1].pressed) verticalInput -= 1;
    }
    verticalInput = Math.max(-1, Math.min(1, verticalInput));

    const sprinting = !!(inputEnabled &&
        (window.keysPressed['ShiftLeft'] || window.keysPressed['ShiftRight'] || window.isSprintingToggled));
    return { wishDirection, verticalInput, sprinting };
}

function updateFlyingMovement(dt, gamepad, inputEnabled) {
    const isNoClip = window.isNoClipActive;
    const input = getFlightInput(gamepad, inputEnabled);
    const sprintMultiplier = input.sprinting ? window.FLIGHT_SPRINT_MULTIPLIER : 1;
    const moveSpeed = (isNoClip ? window.NOCLIP_SPEED : window.FLY_SPEED) * sprintMultiplier;
    const verticalSpeed = (isNoClip ? window.NOCLIP_SPEED : window.FLY_VERTICAL_SPEED) * sprintMultiplier;

    // Flight ignores crouch; ease the base height back to normal.
    window.currentBaseCameraHeight += (normalCameraHeight - window.currentBaseCameraHeight) * 0.15;
    const blend = 1 - Math.exp(-12 * dt);
    const targetVX = input.wishDirection.x * moveSpeed;
    const targetVZ = input.wishDirection.z * moveSpeed;
    window.player.velocity.x += (targetVX - window.player.velocity.x) * blend;
    window.player.velocity.z += (targetVZ - window.player.velocity.z) * blend;
    window.player.velocity.y = input.verticalInput * verticalSpeed;

    window.camera.position.addScaledVector(window.player.velocity, dt);

    if (!isNoClip) {
        const floor = window.currentBaseCameraHeight;
        if (window.camera.position.y <= floor) {
            window.camera.position.y = floor;
            window.player.velocity.y = 0;
            if (input.verticalInput <= 0) {
                // Touching down ends creative flight, like Minecraft.
                window.setFlying(false, { silent: true });
                window.player.onGround = true;
            }
        } else {
            window.player.onGround = false;
        }
    } else {
        window.player.onGround = false;
    }

    if (window.applyWorldBorderNudge) window.applyWorldBorderNudge(window.camera.position);
}

// --- Walking / Jumping Movement ---

function updateWalkingMovement(dt, gamepad, inputEnabled) {
    const isCrouching = !!(inputEnabled &&
        (window.keysPressed['ControlLeft'] || window.keysPressed['ControlRight'] || window.isCrouchingToggled));
    let targetBaseHeight = isCrouching ? crouchCameraHeight : normalCameraHeight;
    window.currentBaseCameraHeight += (targetBaseHeight - window.currentBaseCameraHeight) * 0.15;

    const onGroundNow = window.camera.position.y <= window.currentBaseCameraHeight + 0.01;
    if (onGroundNow && window.player.velocity.y < 0) {
        window.player.velocity.y = 0;
        window.camera.position.y = window.currentBaseCameraHeight;
    }
    window.player.onGround = onGroundNow;

    if (window.player.onGround) applyFriction(dt);
    else window.player.velocity.y -= window.PM_GRAVITY * dt;

    const wishDirection = new THREE.Vector3();
    if (inputEnabled) {
        if (window.keysPressed['KeyW'] || window.keysPressed['ArrowUp']) wishDirection.z -= 1;
        if (window.keysPressed['KeyS'] || window.keysPressed['ArrowDown']) wishDirection.z += 1;
        if (window.keysPressed['KeyA'] || window.keysPressed['ArrowLeft']) wishDirection.x -= 1;
        if (window.keysPressed['KeyD'] || window.keysPressed['ArrowRight']) wishDirection.x += 1;
    }

    if (wishDirection.lengthSq() > 0) wishDirection.normalize();
    wishDirection.applyEuler(new THREE.Euler(0, window.cameraYaw, 0, 'YXZ'));

    let wishSpeed = 20.0;
    if (isCrouching) wishSpeed = 8.0;
    else if (inputEnabled && (window.keysPressed['ShiftLeft'] || window.keysPressed['ShiftRight'] || window.isSprintingToggled)) wishSpeed = 50.0;

    const accel = window.player.onGround ? window.PM_ACCEL : window.PM_AIR_ACCEL;
    accelerate(wishDirection, wishSpeed, accel, dt);

    const horizontalVelocity = new THREE.Vector2(window.player.velocity.x, window.player.velocity.z);
    if (horizontalVelocity.length() > window.MAX_SPEED) {
        horizontalVelocity.setLength(window.MAX_SPEED);
        window.player.velocity.x = horizontalVelocity.x;
        window.player.velocity.z = horizontalVelocity.y;
    }

    const gamepadJump = !!(gamepad && gamepad.buttons[0] && gamepad.buttons[0].pressed);
    if (inputEnabled && window.player.onGround && (window.keysPressed['Space'] || gamepadJump)) {
        window.player.velocity.y = window.PM_JUMP_STRENGTH;
        window.player.onGround = false;
    }

    window.camera.position.addScaledVector(window.player.velocity, dt);
    if (window.camera.position.y < window.currentBaseCameraHeight) {
        window.camera.position.y = window.currentBaseCameraHeight;
        window.player.velocity.y = 0;
        window.player.onGround = true;
    }
    // Soft world-border nudge (keeps coords within a float-safe / intended range)
    if (window.applyWorldBorderNudge) window.applyWorldBorderNudge(window.camera.position);
}

// --- Main Update Function ---

window.updatePlayer = function (deltaTime) {
    if (!window.isLandscape) return;
    // Intro/menu/pause owns the camera until the player enters the canvas.
    if (!window.isPlayerControlEnabled) return;
    const dt = Math.max(0, deltaTime || 0);

    // NoClip only works in Dev Mode, and it is an extension of flying.
    if (window.isNoClipActive && !window.isDevMode) {
        window.setNoClip(false, { silent: true });
    }
    if (window.isNoClipActive && !window.isFlying) {
        window.setFlying(true, { silent: true });
    }

    // Chat blocks gameplay input but not physics/world simulation (unlike pause).
    const inputEnabled = !window.isChatOpen;
    const gamepad = inputEnabled ? getActiveGamepad() : null;
    if (inputEnabled) {
        updateGamepadLook(gamepad);
        pollGamepadButtons(gamepad);
    }

    if (window.isFlying) {
        updateFlyingMovement(dt, gamepad, inputEnabled);
    } else {
        updateWalkingMovement(dt, gamepad, inputEnabled);
    }

    // Apply Rotation
    window.camera.rotation.order = 'YXZ';
    window.camera.rotation.y = window.cameraYaw;
    window.camera.rotation.x = window.cameraPitch;
};

// --- Movement Toggles ---

window.handleJumpPress = function () {
    if (!window.isLandscape || !window.isPlayerControlEnabled || window.isChatOpen) return;
    if (window.isNoClipActive && !window.isDevMode) window.setNoClip(false, { silent: true });
    const now = performance.now();
    if (now - lastJumpPressTime <= jumpDoubleTapWindow) {
        lastJumpPressTime = -Infinity;
        window.setFlying(!window.isFlying);
    } else {
        lastJumpPressTime = now;
    }
};

window.setFlying = function (active, options) {
    active = !!active;
    const silent = !!(options && options.silent);
    if (active && window.isNoClipActive && !window.isDevMode) active = false;
    if (active === window.isFlying) return;

    if (!active && window.isNoClipActive) {
        // Turning flight off also ends NoClip, since NoClip builds on flying.
        // Mark flight off first so NoClip's auto-flight cleanup doesn't recurse.
        window.isFlying = false;
        window.setNoClip(false, { silent: silent });
    }

    window.isFlying = active;
    if (active) {
        // Cancel crouch/descend input so it doesn't force downward movement in flight.
        // Sprint stays active (Shift/ShiftRight and the sprint toggle sprint in flight).
        if (window.isCrouchingToggled) {
            window.isCrouchingToggled = false;
            if (window.updateButtonActiveState) window.updateButtonActiveState('crouch-button', false);
        }
        if (window.keysPressed) {
            window.keysPressed['ControlLeft'] = false;
            window.keysPressed['ControlRight'] = false;
        }
        if (window.player) {
            window.player.onGround = false;
            window.player.velocity.y = 0;
        }
        if (window.camera) {
            const floor = window.currentBaseCameraHeight || normalCameraHeight;
            if (window.camera.position.y <= floor + 0.01) {
                window.camera.position.y = floor + 0.35;
            }
        }
    }
    if (window.updateButtonSprites) window.updateButtonSprites();
};

window.setNoClip = function (active, options) {
    active = !!active;
    const silent = !!(options && options.silent);
    if (active && !window.isDevMode) active = false;

    if (active) {
        const wasActive = window.isNoClipActive;
        if (!wasActive) {
            noClipAutoFlying = !window.isFlying;
            if (noClipAutoFlying) window.setFlying(true, { silent: true });
        }
        window.isNoClipActive = true;
        if (window.player) {
            window.player.onGround = false;
            window.player.velocity.y = 0;
        }
        if (!wasActive && !silent && window.createAnnouncement) {
            window.createAnnouncement("NoClip Enabled", "assests/images/Blanck_Canvas/Global_Sprites/Dev_Mode_ON.webp");
        }
    } else {
        const wasActive = window.isNoClipActive;
        const shouldDisableFlying = wasActive && noClipAutoFlying;
        window.isNoClipActive = false;
        noClipAutoFlying = false;
        if (shouldDisableFlying && window.isFlying) {
            window.setFlying(false, { silent: true });
        }
        if (wasActive && !silent && window.createAnnouncement) {
            window.createAnnouncement("NoClip Disabled", "assests/images/Blanck_Canvas/Global_Sprites/Dev_Mode_OFF.webp");
        }
    }
    if (window.updateButtonSprites) window.updateButtonSprites();
    return window.isNoClipActive;
};

window.toggleNoClip = function () {
    if (!window.isDevMode && !window.isNoClipActive) return;
    window.setNoClip(!window.isNoClipActive);
};

window.toggleSprint = function () {
    window.isSprintingToggled = !window.isSprintingToggled;
    if (window.updateButtonActiveState) window.updateButtonActiveState('sprint-button', window.isSprintingToggled);
    window.keysPressed['ShiftLeft'] = window.isSprintingToggled;
    if (window.updateButtonSprites) window.updateButtonSprites();
};

window.toggleCrouch = function () {
    if (window.isFlying) return;
    window.isCrouchingToggled = !window.isCrouchingToggled;
    if (window.updateButtonActiveState) window.updateButtonActiveState('crouch-button', window.isCrouchingToggled);
    window.keysPressed['ControlLeft'] = window.isCrouchingToggled;
    if (window.updateButtonSprites) window.updateButtonSprites();
};

// --- Camera Input Helper ---

window.handleCameraInput = function (movementX, movementY) {
    if (!window.isPlayerControlEnabled) return;
    window.cameraYaw -= movementX * window.gameSettings.mouseSensitivity;
    window.cameraPitch -= movementY * window.gameSettings.mouseSensitivity * (window.gameSettings.invertY ? -1 : 1);
    window.cameraPitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, window.cameraPitch));
};

// --- Camera Zoom ---

const CAMERA_ZOOM_FACTOR = 3;
let currentCameraZoom = 1;

// Hold C to zoom while in control; release, pause, or chat smooths it back out.
window.updateCameraZoom = function (deltaTime) {
    if (!window.camera) return;
    const dt = Math.max(0, deltaTime || 0);
    const zooming = !!window.isPlayerControlEnabled &&
        !window.isChatOpen &&
        !!(window.keysPressed && window.keysPressed['KeyC']);
    const targetZoom = zooming ? CAMERA_ZOOM_FACTOR : 1;
    const blend = dt > 0 ? 1 - Math.exp(-(zooming ? 14 : 12) * dt) : 0;
    currentCameraZoom += (targetZoom - currentCameraZoom) * blend;
    if (Math.abs(targetZoom - currentCameraZoom) < 0.0005) currentCameraZoom = targetZoom;
    if (Math.abs(window.camera.zoom - currentCameraZoom) > 0.00001) {
        window.camera.zoom = currentCameraZoom;
        window.camera.updateProjectionMatrix();
    }
};
