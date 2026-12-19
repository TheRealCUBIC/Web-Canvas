/* Settings_System.js
   Responsibilities: Manage Game Settings, Load/Save to LocalStorage.
*/

window.gameSettings = {
    antialias: true,
    pixelRatio: 1.5,
    shadowMapSize: 1024,
    mouseSensitivity: 0.00025,
    toneMapping: THREE.LinearToneMapping,
    toneMappingExposure: 1.0,
    fogEnabled: false,
    fogDensity: 0.00025,
    gridTransition: 0.0,
    textureSize: 20,
    gridSpacing: 20,
    gridCrossLength: 8,
    gridCrossWidth: 1,
    gridBarWidth: 0.5,

    // Physics Defaults
    pm_accel: 30.0,
    pm_air_accel: 10.0,
    pm_friction: 7.0,
    pm_gravity: 50.0,
    pm_jump_strength: 20.0,
    max_speed: 100,
    noclip_speed: 200
};

window.loadSettings = function () {
    const savedSettings = localStorage.getItem('blankCanvasSettings');
    if (savedSettings) {
        const parsed = JSON.parse(savedSettings);
        Object.assign(window.gameSettings, parsed);

        window.gameSettings.gridSpacing = window.gameSettings.textureSize;

        // Apply Physics Settings to Global Variables used by Movement_System
        if (typeof window.PM_ACCEL !== 'undefined') {
            window.PM_ACCEL = window.gameSettings.pm_accel;
            window.PM_AIR_ACCEL = window.gameSettings.pm_air_accel;
            window.PM_FRICTION = window.gameSettings.pm_friction;
            window.PM_GRAVITY = window.gameSettings.pm_gravity;
            window.PM_JUMP_STRENGTH = window.gameSettings.pm_jump_strength;
            window.MAX_SPEED = window.gameSettings.max_speed;
            window.NOCLIP_SPEED = window.gameSettings.noclip_speed;
        }
    }
};

window.saveSettings = function () {
    // Sync globals back to settings object before saving
    if (typeof window.PM_ACCEL !== 'undefined') {
        window.gameSettings.pm_accel = window.PM_ACCEL;
        window.gameSettings.pm_air_accel = window.PM_AIR_ACCEL;
        window.gameSettings.pm_friction = window.PM_FRICTION;
        window.gameSettings.pm_gravity = window.PM_GRAVITY;
        window.gameSettings.pm_jump_strength = window.PM_JUMP_STRENGTH;
        window.gameSettings.max_speed = window.MAX_SPEED;
        window.gameSettings.noclip_speed = window.NOCLIP_SPEED;
    }
    localStorage.setItem('blankCanvasSettings', JSON.stringify(window.gameSettings));
};