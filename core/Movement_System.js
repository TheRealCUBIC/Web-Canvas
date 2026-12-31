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
window.NOCLIP_SPEED = 200;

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
window.isNoClipActive = false;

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
let gamepadButton3PreviouslyPressed = false;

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

// --- Main Update Function ---

window.updatePlayer = function (deltaTime) {
    if (!window.isLandscape) return;
    // Intro/menu/pause owns the camera until the player enters the canvas.
    if (!window.isPlayerControlEnabled) return;

    if (window.isNoClipActive) {
        window.player.velocity.set(0, 0, 0);
        const moveDirection = new THREE.Vector3();
        if (window.keysPressed['KeyW'] || window.keysPressed['ArrowUp']) moveDirection.z -= 1;
        if (window.keysPressed['KeyS'] || window.keysPressed['ArrowDown']) moveDirection.z += 1;
        if (window.keysPressed['KeyA'] || window.keysPressed['ArrowLeft']) moveDirection.x -= 1;
        if (window.keysPressed['KeyD'] || window.keysPressed['ArrowRight']) moveDirection.x += 1;
        if (window.keysPressed['Space']) moveDirection.y += 1;
        if (window.keysPressed['KeyC'] || window.keysPressed['ControlLeft']) moveDirection.y -= 1;

        if (moveDirection.lengthSq() > 0) {
            moveDirection.normalize();
            moveDirection.applyEuler(new THREE.Euler(window.cameraPitch, window.cameraYaw, 0, 'YXZ'));
            window.camera.position.add(moveDirection.multiplyScalar(window.NOCLIP_SPEED * deltaTime));
        }
        if (window.applyWorldBorderNudge) window.applyWorldBorderNudge(window.camera.position);

        handleGamepadMovement(deltaTime, true);

    } else {
        const isCrouching = window.keysPressed['ControlLeft'] || window.keysPressed['ControlRight'] || window.isCrouchingToggled;
        let targetBaseHeight = isCrouching ? crouchCameraHeight : normalCameraHeight;
        window.currentBaseCameraHeight += (targetBaseHeight - window.currentBaseCameraHeight) * 0.15;

        const onGroundNow = window.camera.position.y <= window.currentBaseCameraHeight + 0.01;
        if (onGroundNow && window.player.velocity.y < 0) {
            window.player.velocity.y = 0;
            window.camera.position.y = window.currentBaseCameraHeight;
        }
        window.player.onGround = onGroundNow;

        if (window.player.onGround) applyFriction(deltaTime);
        else window.player.velocity.y -= window.PM_GRAVITY * deltaTime;

        const wishDirection = new THREE.Vector3();
        if (window.keysPressed['KeyW'] || window.keysPressed['ArrowUp']) wishDirection.z -= 1;
        if (window.keysPressed['KeyS'] || window.keysPressed['ArrowDown']) wishDirection.z += 1;
        if (window.keysPressed['KeyA'] || window.keysPressed['ArrowLeft']) wishDirection.x -= 1;
        if (window.keysPressed['KeyD'] || window.keysPressed['ArrowRight']) wishDirection.x += 1;

        if (wishDirection.lengthSq() > 0) wishDirection.normalize();
        wishDirection.applyEuler(new THREE.Euler(0, window.cameraYaw, 0, 'YXZ'));

        let wishSpeed = 20.0;
        if (isCrouching) wishSpeed = 8.0;
        else if (window.keysPressed['ShiftLeft'] || window.keysPressed['ShiftRight'] || window.isSprintingToggled) wishSpeed = 50.0;

        const accel = window.player.onGround ? window.PM_ACCEL : window.PM_AIR_ACCEL;
        accelerate(wishDirection, wishSpeed, accel, deltaTime);

        const horizontalVelocity = new THREE.Vector2(window.player.velocity.x, window.player.velocity.z);
        if (horizontalVelocity.length() > window.MAX_SPEED) {
            horizontalVelocity.setLength(window.MAX_SPEED);
            window.player.velocity.x = horizontalVelocity.x;
            window.player.velocity.z = horizontalVelocity.y;
        }

        if (window.player.onGround && (window.keysPressed['Space'])) {
            window.player.velocity.y = window.PM_JUMP_STRENGTH;
            window.player.onGround = false;
        }

        handleGamepadMovement(deltaTime, false);

        window.camera.position.add(window.player.velocity.clone().multiplyScalar(deltaTime));
        if (window.camera.position.y < window.currentBaseCameraHeight) {
            window.camera.position.y = window.currentBaseCameraHeight;
            window.player.velocity.y = 0;
            window.player.onGround = true;
        }
        // Soft world-border nudge (keeps coords within a float-safe / intended range)
        if (window.applyWorldBorderNudge) window.applyWorldBorderNudge(window.camera.position);
    }

    // Apply Rotation
    window.camera.rotation.order = 'YXZ';
    window.camera.rotation.y = window.cameraYaw;
    window.camera.rotation.x = window.cameraPitch;
};

// --- Helper: Gamepad Handling ---

function handleGamepadMovement(deltaTime, isNoClip) {
    if (window.gamepadIndex !== -1) {
        const gamepads = navigator.getGamepads();
        const gamepad = gamepads[window.gamepadIndex];
        if (gamepad) {
            const rightStickX = gamepad.axes[2];
            const rightStickY = gamepad.axes[3];
            if (Math.abs(rightStickX) > gamepadDeadzone) window.cameraYaw -= rightStickX * window.gameSettings.mouseSensitivity * 25;
            if (Math.abs(rightStickY) > gamepadDeadzone) window.cameraPitch -= rightStickY * window.gameSettings.mouseSensitivity * 25;
            window.cameraPitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, window.cameraPitch));

            if (isNoClip) {
                const leftStickX = gamepad.axes[0];
                const leftStickY = gamepad.axes[1];
                const gamepadMoveDirection = new THREE.Vector3();
                if (Math.abs(leftStickX) > gamepadDeadzone) gamepadMoveDirection.x += leftStickX;
                if (Math.abs(leftStickY) > gamepadDeadzone) gamepadMoveDirection.z += leftStickY;
                if (gamepad.buttons[0].pressed) gamepadMoveDirection.y += 1;
                if (gamepad.buttons[1].pressed) gamepadMoveDirection.y -= 1;

                if (gamepadMoveDirection.lengthSq() > 0) {
                    gamepadMoveDirection.normalize();
                    gamepadMoveDirection.applyEuler(new THREE.Euler(window.cameraPitch, window.cameraYaw, 0, 'YXZ'));
                    window.camera.position.add(gamepadMoveDirection.multiplyScalar(window.NOCLIP_SPEED * deltaTime));
                }
                if (window.applyWorldBorderNudge) window.applyWorldBorderNudge(window.camera.position);
            }

            if (gamepad.buttons[3].pressed && !gamepadButton3PreviouslyPressed && window.isDevMode) window.toggleNoClip();
            gamepadButton3PreviouslyPressed = gamepad.buttons[3].pressed;
        }
    }
}

// --- Movement Toggles ---

window.toggleSprint = function () {
    window.isSprintingToggled = !window.isSprintingToggled;
    if (window.updateButtonActiveState) window.updateButtonActiveState('sprint-button', window.isSprintingToggled);
    window.keysPressed['ShiftLeft'] = window.isSprintingToggled;
    if (window.updateButtonSprites) window.updateButtonSprites();
};

window.toggleCrouch = function () {
    window.isCrouchingToggled = !window.isCrouchingToggled;
    if (window.updateButtonActiveState) window.updateButtonActiveState('crouch-button', window.isCrouchingToggled);
    window.keysPressed['ControlLeft'] = window.isCrouchingToggled;
    if (window.updateButtonSprites) window.updateButtonSprites();
};

window.toggleNoClip = function () {
    window.isNoClipActive = !window.isNoClipActive;
    if (window.isNoClipActive) {
        window.player.velocity.set(0, 0, 0);
        if (window.createAnnouncement) window.createAnnouncement("NoClip Enabled", "assests/images/Blanck_Canvas/Global_Sprites/Dev_Mode_ON.webp");
    } else {
        window.player.velocity.y = 0;
        if (window.createAnnouncement) window.createAnnouncement("NoClip Disabled", "assests/images/Blanck_Canvas/Global_Sprites/Dev_Mode_OFF.webp");
    }
    if (window.updateButtonSprites) window.updateButtonSprites();
};

// --- Camera Input Helper ---

window.handleCameraInput = function (movementX, movementY) {
    if (!window.isPlayerControlEnabled) return;
    window.cameraYaw -= movementX * window.gameSettings.mouseSensitivity;
    window.cameraPitch -= movementY * window.gameSettings.mouseSensitivity * (window.gameSettings.invertY ? -1 : 1);
    window.cameraPitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, window.cameraPitch));
};