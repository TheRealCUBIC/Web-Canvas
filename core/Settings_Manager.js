/* Settings_System.js
   Responsibilities: Manage Game Settings, Load/Save to LocalStorage.
*/

window.gameSettings = {
    antialias: true,
    pixelRatio: 2,
    shadowMapSize: 1024,
    mouseSensitivity: 0.0025,
    toneMapping: THREE.LinearToneMapping,
    toneMappingExposure: 0.8,
    fogEnabled: true,
    fogDensity: 0.00005,
    showChunks: false,
    showLODs: false,
    gridTransition: 0.0,
    textureSize: 20,
    gridSpacing: 20,
    // Ratios derived from Blank_Plane.png so 3D grid matches the 2D texture exactly
    gridCrossLength: 9.2,
    gridCrossWidth: 1.2,
    gridBarWidth: 0.6,
    gridMatchedToTexture: true,
    // View-angle band (controlled from Settings > Ground Grid) over which the
    // grid lines fade to white with distance from the camera (larger = survive farther).
    gridFadeStart: 0.25,
    gridFadeEnd: 0.8,

    // Physics Defaults
    pm_accel: 30.0,
    pm_air_accel: 10.0,
    pm_friction: 7.0,
    pm_gravity: 50.0,
    pm_jump_strength: 20.0,
    max_speed: 100,
    noclip_speed: 100,

    // Intro Animation Parameters (exponentially expanding radial wave)
    introAnimation: {
        duration: 7.0,          // Total animation time in seconds
        expPower: 20.0,         // >1: slow at start, very fast at the end
        endRadius: 1500,        // Distance the expanding circle travels (world units)
        waveReach: 1.0,         // Fraction of endRadius reached by the animated wave
        plusStart: 0.004,       // Arrival delay before a tiny plus becomes visible
        plusGrow: 0.025,        // Time for a visible tiny plus to grow to full size
        lineStart: 0.006,       // Delay after plus completion before its line starts growing
        lineGrow: 0.04,         // Time for one line to grow from plus to the next plus
        skyStart: 0.30,         // Fraction of duration when the sky scan begins
        skyEnd: 0.88,           // Fraction of duration when the sky scan finishes
        skyDuration: 2.5,       // Multiplier for the sky scan duration (0.25 = faster, 3 = slower)
        skyEase: 1.6,           // Scan acceleration: slower at the bottom, faster overhead
        skyFeather: 0.055,      // Softness of the rising circular scan edge
        skyTileSize: 1.0,       // Sky square size multiplier (smaller = more squares)
        skyFloat: 0.35,         // How far in front of its destination each square starts
        skyWave: 0.25,          // Random wave strength for each row of sky squares
        transitionStart: 0.65,  // Fraction of duration when the 2D floor crossfade begins
        transitionEnd: 0.95     // Fraction of duration when the 2D floor is fully shown
    },

    // System
    devMode: false,
    invertY: false,
    fov: 90,
    playIntroOnLoad: true,
    skipLongIntro: false
};

window.loadSettings = function () {
    const savedSettings = localStorage.getItem('blankCanvasSettings');
    if (savedSettings) {
        const parsed = JSON.parse(savedSettings);
        const defaultIntroAnimation = Object.assign({}, window.gameSettings.introAnimation);
        Object.assign(window.gameSettings, parsed);
        delete window.gameSettings.chatFade;
        // Keep all intro animation keys even if the saved settings came from an older version
        window.gameSettings.introAnimation = Object.assign(
            {},
            defaultIntroAnimation,
            parsed.introAnimation || {}
        );

        // One-time upgrade: earlier skyDuration defaults (1.0 / 2.0) are now 2.5.
        // Only bump saves that still carry an old default, without overriding later choices.
        if (!localStorage.getItem('blankCanvasSkyDurationV3')) {
            const sd = window.gameSettings.introAnimation.skyDuration;
            if (sd === 1.0 || sd === 2.0) {
                window.gameSettings.introAnimation.skyDuration = 2.5;
            }
            localStorage.setItem('blankCanvasSkyDurationV3', '1');
        }

        // One-time upgrade: earlier base intro duration default (5.0) is now 7.0.
        // Only bump saves that still carry the old default, without overriding tuned values.
        if (!localStorage.getItem('blankCanvasIntroDurationV2')) {
            if (window.gameSettings.introAnimation.duration === 5.0) {
                window.gameSettings.introAnimation.duration = 7.0;
            }
            localStorage.setItem('blankCanvasIntroDurationV2', '1');
        }

        window.gameSettings.gridSpacing = window.gameSettings.textureSize;

        // Migrate the old mouse sensitivity default so existing saves get the new default
        if (window.gameSettings.mouseSensitivity === 0.00025) {
            window.gameSettings.mouseSensitivity = 0.0025;
        }

        // Re-apply texture-matched 3D grid dimensions for saved settings created before
        // the grid was matched to Blank_Plane.png (unless the user customized them).
        if (window.gameSettings.gridMatchedToTexture !== false && window.getTextureMatchedGrid) {
            Object.assign(window.gameSettings, window.getTextureMatchedGrid(window.gameSettings.textureSize));
        }

        // One-time upgrade: earlier noclip base speed default (200) is now 100;
        // holding Shift sprints it back to 200.
        if (!localStorage.getItem('blankCanvasNoClipSpeedV2')) {
            if (window.gameSettings.noclip_speed === 200) {
                window.gameSettings.noclip_speed = 100;
            }
            localStorage.setItem('blankCanvasNoClipSpeedV2', '1');
        }

        // One-time upgrade: older saves still had the early grid fade defaults
        // (0.05 / 0.22) even after the grid fade was turned off by default
        // (0.25 / 0.8). Update them and persist so reloads keep the new default.
        if (!localStorage.getItem('blankCanvasGridFadeOffV2')) {
            const gs = window.gameSettings;
            if (Number(gs.gridFadeStart) === 0.05 && Number(gs.gridFadeEnd) === 0.22) {
                gs.gridFadeStart = 0.25;
                gs.gridFadeEnd = 0.8;
            }
            localStorage.setItem('blankCanvasGridFadeOffV2', '1');
            localStorage.setItem('blankCanvasSettings', JSON.stringify(gs));
        }

        // One-time upgrade: older saves rested on the 2D texture (gridTransition = 1),
        // which bypassed the 3D grid's distance fade entirely. Restore the default 3D
        // grid (0) so the tuned horizon fade applies.
        if (!localStorage.getItem('blankCanvasGridTransitionV2')) {
            const gs = window.gameSettings;
            if (Number(gs.gridTransition) === 1) {
                gs.gridTransition = 0;
            }
            localStorage.setItem('blankCanvasGridTransitionV2', '1');
            localStorage.setItem('blankCanvasSettings', JSON.stringify(gs));
        }

        // One-time upgrade: the Skip Long Intro default changed back to false.
        // Earlier builds force-enabled and saved it, so clear that old value once
        // (including on mobile, where the persisted setting otherwise keeps skipping).
        if (!localStorage.getItem('blankCanvasSkipLongIntroV3')) {
            if (window.gameSettings.skipLongIntro === true) {
                window.gameSettings.skipLongIntro = false;
                localStorage.setItem('blankCanvasSettings', JSON.stringify(window.gameSettings));
            }
            localStorage.setItem('blankCanvasSkipLongIntroV3', '1');
        }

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

    // Restore persisted dev mode state
    window.isDevMode = !!window.gameSettings.devMode;
};

// Returns the 3D grid dimensions that exactly match the 2D Blank_Plane.png texture
// for a given tile size (textureSize / gridSpacing in world units).
window.getTextureMatchedGrid = function (spacing) {
    const s = Number(spacing) || 20;
    const round = (value) => Number(value.toFixed(6));
    return {
        gridCrossLength: round(0.46 * s), // 2 * 230px / 1000px
        gridCrossWidth: round(0.06 * s),  // 2 * 30px / 1000px
        gridBarWidth: round(0.03 * s)     // 2 * 15px / 1000px
    };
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
    window.gameSettings.devMode = !!window.isDevMode;
    localStorage.setItem('blankCanvasSettings', JSON.stringify(window.gameSettings));
};