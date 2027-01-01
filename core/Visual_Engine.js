/* Visual_Engine.js
   Responsibilities: Three.js Scene, Camera, Renderer, Lighting, Grid Generation
*/

// --- Boot preloader ---
// Any system can register asynchronous work that must finish before the intro begins
// (for example future asset/audio/data loads). Failed tasks are reported but never block
// the game forever; the intro still starts with whatever fallback state is available.
window.BootPreloader = window.BootPreloader || (function () {
    const tasks = [];
    const listeners = new Set();
    let started = false;
    const preloader = {
        add(name, taskFactory) {
            const entry = { name: name, status: 'pending' };
            tasks.push(entry);
            notify();
            entry.promise = Promise.resolve()
                .then(() => taskFactory())
                .then((result) => {
                    entry.status = 'done';
                    notify();
                    return result;
                })
                .catch((error) => {
                    entry.status = 'failed';
                    notify();
                    const err = error instanceof Error ? error : new Error(String(error));
                    if (window.reportError) {
                        window.reportError(`Preload failed (${name}): ${err.message}`, '', 0, 0, err);
                    } else {
                        console.warn(`Preload failed (${name}):`, err);
                    }
                    return null;
                });
            if (started) entry.promise.catch(() => {});
            return entry.promise;
        },
        whenReady() {
            started = true;
            notify();
            return Promise.all(tasks.map((task) => task.promise));
        },
        getTasks() {
            return tasks.map((task) => ({ name: task.name, status: task.status }));
        },
        subscribe(listener) {
            if (typeof listener !== 'function') return function () { };
            listeners.add(listener);
            try { listener(preloader.getTasks()); } catch (e) { }
            return function () { listeners.delete(listener); };
        }
    };
    function notify() {
        if (!listeners.size) return;
        const snapshot = preloader.getTasks();
        listeners.forEach((listener) => {
            try { listener(snapshot); } catch (e) { }
        });
    }
    return preloader;
})();

// Soft hazy blue sampled from the HDRI horizon so fog blends the floor into the sky.
const FOG_COLOR = 0x98AFD8;

function initVisuals(settings) {
    // 1. Scene - Attach to window to make accessible to script.js
    window.scene = new THREE.Scene();
    if (settings.fogEnabled) {
        window.scene.fog = new THREE.FogExp2(FOG_COLOR, settings.fogDensity);
    }

    // 2. Camera - Attach to window
    // Far matches the world border (1,000,000) so the floor reaches the true geometric
    // horizon instead of ending at a visible distance. Near is 0.5 (camera never gets
    // closer than the player height of 5 to any surface) for better depth precision.
    window.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.5, 1000000);
    // Pre-intro pose: directly above the origin at eye height, looking straight down at the ground.
    window.camera.position.set(0, 5.0, 0);
    window.camera.rotation.order = 'YXZ';
    window.camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');

    // 3. Renderer - Attach to window
    window.renderer = new THREE.WebGLRenderer({ antialias: settings.antialias });
    window.renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.pixelRatio));
    window.renderer.setSize(window.innerWidth, window.innerHeight);
    window.renderer.shadowMap.enabled = true;
    window.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    window.renderer.toneMapping = settings.toneMapping;
    window.renderer.toneMappingExposure = settings.toneMappingExposure;
    window.renderer.outputEncoding = THREE.sRGBEncoding;
    window.renderer.domElement.style.position = 'fixed';
    window.renderer.domElement.style.top = '0';
    window.renderer.domElement.style.left = '0';
    window.renderer.domElement.style.width = '100%';
    window.renderer.domElement.style.height = '100%';
    window.renderer.domElement.style.zIndex = '0';
    document.body.appendChild(window.renderer.domElement);

    // 4. Lights
    const hemiLight = new THREE.HemisphereLight(0xADD8E6, 0x1A1A3A, 0.5);
    window.scene.add(hemiLight);

    window.directionalLight = new THREE.DirectionalLight(0xC0C0C0, 0.3);
    window.directionalLight.position.set(100, 200, 100);
    window.directionalLight.castShadow = true;
    window.directionalLight.shadow.mapSize.width = settings.shadowMapSize;
    window.directionalLight.shadow.mapSize.height = settings.shadowMapSize;
    window.directionalLight.shadow.camera.near = 0.5;
    window.directionalLight.shadow.camera.far = 500;
    window.directionalLight.shadow.camera.left = -200;
    window.directionalLight.shadow.camera.right = 200;
    window.directionalLight.shadow.camera.top = 200;
    window.directionalLight.shadow.camera.bottom = -200;
    window.scene.add(window.directionalLight);

    // 5. Sky: the HDRI stays off until the intro animation reveals it. The visible sky
    // (during and after the intro) is drawn by the raw-equirect dome shader so the mosaic
    // tiles and the final background match exactly; PMREM is only used for scene lighting.
    window.scene.background = new THREE.Color(0xffffff);
    window.skyBackgroundMode = 'off';
    const pmremGenerator = new THREE.PMREMGenerator(window.renderer);
    pmremGenerator.compileEquirectangularShader();
    let resolveHdriReady, rejectHdriReady;
    const hdriReady = new Promise((resolve, reject) => {
        resolveHdriReady = resolve;
        rejectHdriReady = reject;
    });
    if (window.BootPreloader) window.BootPreloader.add('hdri-sky', () => hdriReady);
    new THREE.RGBELoader()
        .load('assests/images/Blanck_Canvas/textures/Sky/Cloudy_Sky.hdr', function (texture) {
            const envMap = pmremGenerator.fromEquirectangular(texture).texture;
            // Keep the raw equirectangular HDR so the intro's 2D squares can reveal
            // their exact patch of the sky while the dome is white.
            window.skyEnvMap = envMap;
            window.hdriEquirect = texture;
            texture.wrapS = THREE.RepeatWrapping;
            texture.wrapT = THREE.ClampToEdgeWrapping;
            window.scene.environment = envMap;
            if (window.introSkyUniforms) {
                window.introSkyUniforms.uHdri.value = texture;
                window.introSkyUniforms.uHasHdri.value = 1.0;
            }
            if (window.updateSkyBackground) window.updateSkyBackground();
            pmremGenerator.dispose();
            resolveHdriReady();
        }, undefined, (error) => {
            window.skyEnvMap = null;
            window.hdriEquirect = null;
            pmremGenerator.dispose();
            rejectHdriReady(error instanceof Error ? error : new Error('Failed to load Cloudy_Sky.hdr'));
        });

    // 6. World Generation
    createGroundSystem(settings);
    createInstancedGrid(settings);
    createIntroSkySystem(settings);
    // HDRI lighting and fog are off until the sky scan reveals the HDRI
    applyIntroSkyEnvironment(0);
}

// Cubic-chunk ground system (Minecraft-style addressing, infinite in X/Y/Z coords).
// The world is partitioned into fixed-size chunks on all 3 axes (chunk coords are
// tracked per-axis so the border/precision logic applies cubically). The rendered
// floor (y = 0) uses a clipmap: a 5x5 grid of fine 500-unit chunks centered on the
// chunk anchor (half-size (2+0.5)*500 = 1250), surrounded by 5 non-overlapping LOD
// rings whose half-size quadruples each step (1250 -> 5000 -> 20000 -> 80000 ->
// 320000 -> 1,280,000). That reaches past camera.far (1,000,000) with only 45 meshes,
// so the white floor extends to the true horizon while distant rings use cheaper LODs.
const GROUND_CHUNK_SIZE = 500;   // world units per fine chunk (divides cleanly by default 20)
const GROUND_LOD0_RADIUS = 2;    // 5x5 fine chunks => half-size (2 + 0.5) * 500 = 1250
const GROUND_LOD_RINGS = 5;      // outer half-size = 1250 * 4^5 = 1,280,000
const GROUND_DEBUG_Y_LAYERS = 2; // chunk debug shows 2 cubic chunks above & below current

function worldToChunkCoord(v) {
    return Math.floor(v / GROUND_CHUNK_SIZE);
}
function chunkToWorldOrigin(c) {
    return c * GROUND_CHUNK_SIZE;
}

function createGroundSystem(settings) {
    const textureLoader = new THREE.TextureLoader();
    let resolveGroundTextureReady, rejectGroundTextureReady;
    const groundTextureReady = new Promise((resolve, reject) => {
        resolveGroundTextureReady = resolve;
        rejectGroundTextureReady = reject;
    });
    if (window.BootPreloader) window.BootPreloader.add('ground-texture', () => groundTextureReady);
    const loadedGroundTexture = textureLoader.load('assests/images/Blanck_Canvas/textures/Ground/Blank_Plane.png', (texture) => {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        // Keep anisotropy at the hardware default (1) on purpose. At grazing ground
        // angles the high mip levels average the thin lines into the bright floor,
        // recreating the original "lines fade to white with distance" look. From a
        // top-down view the texture derivatives are isotropic, so the whole grid
        // stays clearly visible (e.g. while flying up).
        texture.anisotropy = 1;
        updateTextureSize(settings);
        resolveGroundTextureReady();
    }, undefined, (error) => {
        rejectGroundTextureReady(error instanceof Error ? error : new Error('Failed to load Blank_Plane.png'));
    });

    const gridUniforms = {
        uTransition: { value: settings.gridTransition || 0 },
        uSpacing: { value: settings.gridSpacing || settings.textureSize || 20 },
        // World size of one Blank_Plane.png tile (used for world-locked texture UVs)
        uTextureSize: { value: settings.textureSize || 20 },
        uCrossLength: { value: settings.gridCrossLength },
        uCrossWidth: { value: settings.gridCrossWidth },
        uBarWidth: { value: settings.gridBarWidth },
        uGridFadeStart: { value: settings.gridFadeStart },
        uGridFadeEnd: { value: settings.gridFadeEnd },
        // Intro wave state (radius grows exponentially: slow start, fast finish)
        uIntroT: { value: 0 },
        uIntroEndRadius: { value: 0 },
        uIntroPower: { value: 3.2 },
        uIntroWaveRadius: { value: 900 },
        uPlusStart: { value: 0 },
        uPlusGrow: { value: 0 },
        uLineStart: { value: 0 },
        uLineGrow: { value: 0 },
        uIntro2DMix: { value: 0 }
    };

    const makeGroundMaterial = (withMap) => {
        const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: withMap ? loadedGroundTexture : null,
            metalness: 0.2,
            roughness: 0.6
        });
        mat.extensions = { derivatives: true };
        mat.userData.gridUniforms = gridUniforms;

        mat.onBeforeCompile = function (shader) {
            Object.assign(shader.uniforms, gridUniforms);

            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;')
                .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;');

            const common = `#include <common>
                varying vec2 vWorldXZ;
                uniform float uTransition;
                uniform float uSpacing;
                uniform float uTextureSize;
                uniform float uCrossLength;
                uniform float uCrossWidth;
                uniform float uBarWidth;
                uniform float uGridFadeStart;
                uniform float uGridFadeEnd;
                uniform float uIntroT;
                uniform float uIntroEndRadius;
                uniform float uIntroPower;
                uniform float uIntroWaveRadius;
                uniform float uPlusStart;
                uniform float uPlusGrow;
                uniform float uLineStart;
                uniform float uLineGrow;
                uniform float uIntro2DMix;

                float boxCoverage1D( float d, float halfSize, float fw ) {
                    // Fraction of the pixel covered by a box of half-size halfSize at
                    // distance d. Unlike a fixed smoothstep transition this stays exact
                    // when the box is thinner than a pixel (sub-pixel lines fade by
                    // width instead of leaving a 50% dotted moire).
                    float pixel = max( fw * 2.0, 0.0001 );
                    float coverage = ( halfSize + fw - d ) / pixel;
                    return clamp( coverage, 0.0, min( 1.0, halfSize / pixel * 2.0 ) );
                }

                float gridBoxMask( vec2 d, vec2 halfSize, vec2 fw ) {
                    return boxCoverage1D( d.x, halfSize.x, fw.x )
                        * boxCoverage1D( d.y, halfSize.y, fw.y );
                }

                // 0 before start, linear 0..1 across duration (clamped at 1)
                float introgress( float t, float start, float duration ) {
                    return clamp( ( t - start ) / max( duration, 0.0001 ), 0.0, 1.0 );
                }

                // Exact arrival time of r(t) = endRadius * (power^t - 1) / (power - 1)
                float introArrival( float r ) {
                    float radiusAt = max( uIntroEndRadius, 1.0 );
                    float pMinusOne = max( uIntroPower - 1.0, 0.0001 );
                    return log( 1.0 + pMinusOne * r / radiusAt ) / log( max( uIntroPower, 1.0001 ) );
                }

                // ONE full-length line per pair of plus signs, growing from the inner
                // (already grown) plus toward the outer plus. dir is a unit axis vector.
                float introLineMask( vec2 p, vec2 owner, vec2 dir, float s, vec2 fw ) {
                    float readyDelay = uPlusStart + uPlusGrow + uLineStart;
                    float grow = introgress( uIntroT - introArrival( length( owner ) ) - readyDelay, 0.0, uLineGrow );
                    // Zero-length boxes still produce an AA hairline; fade in as they start growing
                    float show = smoothstep( 0.0, 0.04, grow );
                    float reach = s * 0.5 * grow;
                    vec2 center = owner + dir * reach;
                    vec2 halfSize = abs( dir.x ) > 0.5
                        ? vec2( reach + fw.x * 2.0 + 0.001, uBarWidth * 0.5 )
                        : vec2( uBarWidth * 0.5, reach + fw.y * 2.0 + 0.001 );
                    return gridBoxMask( abs( p - center ), halfSize, fw ) * show;
                }

                float proceduralGridMask( vec2 p, float introTime, bool animated ) {
                    float s = max( uSpacing, 0.001 );
                    vec2 fw = max( fwidth( p ) * 0.5, vec2( 0.0001 ) );
                    vec2 nearestCross = floor( p / s + 0.5 ) * s;
                    vec2 d = abs( p - nearestCross );

                    float hBarHalf = s * 0.5 + fw.x * 2.0 + 0.001;
                    float vBarHalf = s * 0.5 + fw.y * 2.0 + 0.001;
                    // Directional lattice anti-aliasing: each family of bars is
                    // dissolved only when its own repeat period drops below a pixel.
                    // This keeps horizon-reaching lines visible from ground level
                    // without letting foreshortened cross-bars turn into moire.
                    float xPeriodFade = 1.0 - smoothstep( 0.8, 2.5, fwidth( p.x ) / s );
                    float yPeriodFade = 1.0 - smoothstep( 0.8, 2.5, fwidth( p.y ) / s );
                    float hArm = gridBoxMask( d, vec2( uCrossLength * 0.5, uCrossWidth * 0.5 ), fw ) * yPeriodFade;
                    float vArm = gridBoxMask( d, vec2( uCrossWidth * 0.5, uCrossLength * 0.5 ), fw ) * xPeriodFade;
                    float hBar = gridBoxMask( d, vec2( hBarHalf, uBarWidth * 0.5 ), fw ) * yPeriodFade;
                    float vBar = gridBoxMask( d, vec2( uBarWidth * 0.5, vBarHalf ), fw ) * xPeriodFade;
                    float fullMask = max( max( hArm, vArm ), max( hBar, vBar ) );

                    if ( !animated ) {
                        return fullMask;
                    }

                    float crossRadius = length( nearestCross );
                    // Beyond the wave's reach, the floor stays white until full 3D takes over
                    if ( crossRadius > uIntroWaveRadius ) {
                        return 0.0;
                    }

                    float tau = introTime - introArrival( crossRadius );
                    float plusOpacity = introgress( tau, 0.0, uPlusStart );
                    float plusGrowth = 0.03 + 0.97 * introgress( tau, uPlusStart, uPlusGrow );
                    // Invisible & tiny -> visible & tiny -> full size
                    vec2 plusHalfSize = vec2( uCrossLength, uCrossWidth ) * 0.5 * plusGrowth;
                    float plusMask = max(
                        gridBoxMask( d, plusHalfSize, fw ),
                        gridBoxMask( d, plusHalfSize.yx, fw )
                    ) * plusOpacity;

                    // Four segments incident to this plus; each is owned solely by the
                    // endpoint closer to the center, so the link grows outward from the
                    // completed plus directly to the next plus with no midpoint join.
                    float lineMask = 0.0;
                    for ( int i = 0; i < 4; i++ ) {
                        vec2 dir = i == 0 ? vec2( 1.0, 0.0 ) :
                                   i == 1 ? vec2( -1.0, 0.0 ) :
                                   i == 2 ? vec2( 0.0, 1.0 ) : vec2( 0.0, -1.0 );
                        vec2 neighbor = nearestCross + dir * s;
                        bool ownerIsNearest = abs( dir.x ) > 0.5
                            ? ( abs( nearestCross.x ) <= abs( neighbor.x ) )
                            : ( abs( nearestCross.y ) <= abs( neighbor.y ) );
                        vec2 owner = ownerIsNearest ? nearestCross : neighbor;
                        vec2 growDir = ownerIsNearest ? dir : -dir;
                        lineMask = max( lineMask, introLineMask( p, owner, growDir, s, fw ) );
                    }

                    return max( plusMask, lineMask );
                }

                // Distance fade toward the floor. The fade is computed as a band of
                // view angles just below the horizon so it stays smooth on screen
                // (a world-distance footprint fade collapses into a hard cutoff
                // right at the horizon from ground level). Higher slider values
                // shrink the angle toward the horizon, keeping the grid visible farther.
                float gridDistanceFade( vec2 p, float spacing ) {
                    vec2 toFrag = p - cameraPosition.xz;
                    float camH = max( abs( cameraPosition.y ), 0.001 );
                    float sinDown = camH / sqrt( dot( toFrag, toFrag ) + camH * camH );

                    float startAngle = mix( 0.18, 0.016, clamp( ( uGridFadeStart - 0.005 ) / 0.245, 0.0, 1.0 ) );
                    float endAngle = mix( 0.05, 0.0004, clamp( ( uGridFadeEnd - 0.02 ) / 0.78, 0.0, 1.0 ) );
                    float fadeStartAngle = max( startAngle, endAngle + 0.0001 );
                    float fadeEndAngle = min( endAngle, fadeStartAngle - 0.0001 );
                    return smoothstep( fadeEndAngle, fadeStartAngle, sinDown );
                }`;

            const patternBlock = `
                // World-locked UVs: one tile spans uTextureSize world units. Sampling in
                // world space keeps the pattern stable as chunk meshes are recycled/moved.
                vec2 groundMapUv = vWorldXZ / max( uTextureSize, 0.0001 );
                #ifdef USE_MAP
                    vec4 texelColor = texture2D( map, groundMapUv );
                    texelColor = mapTexelToLinear( texelColor );
                    float textureMask = 1.0 - clamp( texelColor.r, 0.0, 1.0 );
                #else
                    float textureMask = 0.0;
                #endif
                bool introAnimated = uIntroEndRadius > 0.0;
                float gridMask = proceduralGridMask( vWorldXZ, uIntroT, introAnimated );
                float finalGridMask = introAnimated ? proceduralGridMask( vWorldXZ, 0.0, false ) : gridMask;
                // The resting grid shares the 2D ground's far-distance fade.
                finalGridMask *= gridDistanceFade( vWorldXZ, uSpacing );
                // Exact state the ground will rest in after the intro (3D grid, 2D texture or blend)
                float finalMask = mix( finalGridMask, textureMask, clamp( uTransition, 0.0, 1.0 ) );
                // Intro crossfades from the animated wave grid to that exact final pattern
                float introBlend = introAnimated ? clamp( uIntro2DMix, 0.0, 1.0 ) : 1.0;
                float patternMask = mix( gridMask, finalMask, introBlend );
                diffuseColor.rgb *= ( 1.0 - patternMask );
            `;

            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', common);
            // Full (textured) chunks: replace the map fragment so the pattern drives the color.
            // LOD chunks (no map): inject the pattern after color_fragment (no #ifdef USE_MAP block exists).
            if (withMap) {
                shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP\n${patternBlock}\n#endif`);
            } else {
                shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${patternBlock}`);
            }
        };
        return mat;
    };

    const groundMaterialFull = makeGroundMaterial(true);   // LOD0: textured 2D + procedural
    const groundMaterialSimple = makeGroundMaterial(false); // LOD1: procedural only (cheaper, far chunks)

    const makePlane = (width, depth, material) => {
        const geo = new THREE.PlaneGeometry(width, depth);
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, material);
        m.receiveShadow = true;
        m.frustumCulled = true;
        m.visible = false;
        window.scene.add(m);
        return m;
    };

    // LOD0: 5x5 fine chunks (25 meshes)
    const diameter = GROUND_LOD0_RADIUS * 2 + 1;
    const chunkGeometry = new THREE.PlaneGeometry(GROUND_CHUNK_SIZE, GROUND_CHUNK_SIZE);
    chunkGeometry.rotateX(-Math.PI / 2);
    const fineChunks = [];
    for (let i = 0; i < diameter * diameter; i++) {
        const m = new THREE.Mesh(chunkGeometry, groundMaterialFull);
        m.receiveShadow = true;
        m.frustumCulled = true;
        m.visible = false;
        window.scene.add(m);
        fineChunks.push(m);
    }

    // LOD1..LOD5: four non-overlapping rectangles per annulus (inner H -> outer 4H).
    // Together with the symmetric 5x5 fine square they tile the entire floor exactly.
    const rings = [];
    let innerHalf = (GROUND_LOD0_RADIUS + 0.5) * GROUND_CHUNK_SIZE; // 1250
    for (let k = 0; k < GROUND_LOD_RINGS; k++) {
        const outerHalf = innerHalf * 4;
        const band = outerHalf - innerHalf;
        const strips = [
            // [offsetX, offsetZ, width, depth]
            [0, -(innerHalf + outerHalf) * 0.5, outerHalf * 2, band],       // north
            [0,  (innerHalf + outerHalf) * 0.5, outerHalf * 2, band],       // south
            [-(innerHalf + outerHalf) * 0.5, 0, band, innerHalf * 2],       // west
            [ (innerHalf + outerHalf) * 0.5, 0, band, innerHalf * 2]        // east
        ];
        const meshes = strips.map(([ox, oz, w, d]) => {
            const m = makePlane(w, d, groundMaterialSimple);
            m.userData.offsetX = ox;
            m.userData.offsetZ = oz;
            return m;
        });
        rings.push({ innerHalf, outerHalf, strips, meshes });
        innerHalf = outerHalf;
    }

    const allMeshes = fineChunks.concat(...rings.map(r => r.meshes));

    // --- Optional debug overlays (Settings > Show Chunks / Show LODs) ---
    const makeSquareOutline = (half, color, y, order) => {
        const pos = new Float32Array([
            -half, y, -half,  half, y, -half,
             half, y, -half,  half, y,  half,
             half, y,  half, -half, y,  half,
            -half, y,  half, -half, y, -half
        ]);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
            color, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false
        }));
        line.renderOrder = order;
        line.frustumCulled = false;
        return line;
    };

    const lodColors = [0x2ecc71, 0x3498db, 0x9b59b6, 0xf1c40f, 0xe67e22, 0xe74c3c];
    const chunkDebugGroup = new THREE.Group();
    const lodDebugGroup = new THREE.Group();
    chunkDebugGroup.visible = false;
    lodDebugGroup.visible = false;
    window.scene.add(chunkDebugGroup);
    window.scene.add(lodDebugGroup);

    // Chunk debug (cubic chunks, Minecraft F3+G inspired):
    // Screen-space thick lines drawn on top of the floor so chunks above and below
    // (through the ground) are always visible. A 5x5x5 lattice of 500^3 chunks is
    // drawn around the camera's logical chunk (same coords as the dev overlay).
    //  - cyan: all surrounding cubic chunk edges
    //  - bright yellow: 4 vertical edges of the chunk the camera is inside
    //  - dark yellow: top & bottom face outlines of that current chunk
    //  - light yellow: Y-axis neighbors (vertical edges of the current chunk column
    //    above/below) and the horizontal chunk-level grids at the current chunk's
    //    top and bottom Y levels around it
    const gridCount = diameter + 1;                       // 6 boundary lines per axis
    const yLevels = 2 * GROUND_DEBUG_Y_LAYERS + 1 + 1;    // 6 horizontal levels (5 cells)
    const segmentCapacity = gridCount * gridCount * (yLevels - 1) // vertical edges, split per cell
        + gridCount * 2 * (yLevels - 2)                           // full horizontal grids on other Y levels
        + ((gridCount - 2) * 2 + 2 * 2 * 3) * 2;                  // split grids on bottom/top Y levels
    const chunkLinePos = new Float32Array(segmentCapacity * 2 * 3); // scratch endpoints
    const chunkLineCol = new Float32Array(segmentCapacity * 2 * 3); // scratch colors
    const chunkLineAlpha = new Float32Array(segmentCapacity);       // scratch per-segment alpha
    const chunkLineWidth = new Float32Array(segmentCapacity);       // scratch per-segment width scale
    const ribbonPos = new Float32Array(segmentCapacity * 4 * 3);
    const ribbonOther = new Float32Array(segmentCapacity * 4 * 3);
    const ribbonSide = new Float32Array(segmentCapacity * 4);
    const ribbonCol = new Float32Array(segmentCapacity * 4 * 3);
    const ribbonAlpha = new Float32Array(segmentCapacity * 4);
    const ribbonWidth = new Float32Array(segmentCapacity * 4);
    const ribbonIndex = new Uint16Array(segmentCapacity * 6);
    for (let i = 0; i < segmentCapacity; i++) {
        const v = i * 4, k = i * 6;
        ribbonSide[v] = -1; ribbonSide[v + 1] = 1;
        ribbonSide[v + 2] = -1; ribbonSide[v + 3] = 1;
        ribbonIndex[k] = v; ribbonIndex[k + 1] = v + 1; ribbonIndex[k + 2] = v + 2;
        ribbonIndex[k + 3] = v + 2; ribbonIndex[k + 4] = v + 1; ribbonIndex[k + 5] = v + 3;
    }
    const chunkLineGeo = new THREE.BufferGeometry();
    chunkLineGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPos, 3));
    chunkLineGeo.setAttribute('aOther', new THREE.BufferAttribute(ribbonOther, 3));
    chunkLineGeo.setAttribute('aSide', new THREE.BufferAttribute(ribbonSide, 1));
    chunkLineGeo.setAttribute('aColor', new THREE.BufferAttribute(ribbonCol, 3));
    chunkLineGeo.setAttribute('aAlpha', new THREE.BufferAttribute(ribbonAlpha, 1));
    chunkLineGeo.setAttribute('aWidth', new THREE.BufferAttribute(ribbonWidth, 1));
    chunkLineGeo.setIndex(new THREE.BufferAttribute(ribbonIndex, 1));
    const chunkLineMaterial = new THREE.ShaderMaterial({
        uniforms: {
            uResolution: { value: new THREE.Vector2(window.renderer.domElement.width, window.renderer.domElement.height) },
            uThickness: { value: 3.0 * window.renderer.getPixelRatio() }
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: `
            attribute vec3 aOther;
            attribute float aSide;
            attribute vec3 aColor;
            attribute float aAlpha;
            attribute float aWidth;
            uniform vec2 uResolution;
            uniform float uThickness;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
                vColor = aColor;
                vAlpha = aAlpha;
                vec4 ca = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
                vec4 cb = projectionMatrix * modelViewMatrix * vec4( aOther, 1.0 );
                vec2 delta = ( cb.xy / max( cb.w, 0.0001 ) - ca.xy / max( ca.w, 0.0001 ) ) * uResolution;
                float len = length( delta );
                vec2 dir = len > 0.0001 ? delta / len : vec2( 1.0, 0.0 );
                vec2 perp = vec2( -dir.y, dir.x );
                ca.xy += perp * aSide * uThickness * aWidth * ca.w / uResolution;
                gl_Position = ca;
            }
        `,
        fragmentShader: `
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
                gl_FragColor = vec4( vColor, vAlpha );
            }
        `
    });
    const chunkLines = new THREE.Mesh(chunkLineGeo, chunkLineMaterial);
    chunkLines.renderOrder = 22;
    chunkLines.frustumCulled = false;
    chunkDebugGroup.add(chunkLines);

    // LOD debug: boundary outlines per tier (no fills, no labels)
    const fineHalf = (GROUND_LOD0_RADIUS + 0.5) * GROUND_CHUNK_SIZE;
    const lodOutlines = [];
    for (let k = 0; k <= rings.length; k++) {
        const half = k === 0 ? fineHalf : rings[k - 1].outerHalf;
        const outline = makeSquareOutline(half, lodColors[k], 0.15 + k * 0.01, 18);
        lodDebugGroup.add(outline);
        lodOutlines.push(outline);
    }

    window.groundChunks = {
        size: GROUND_CHUNK_SIZE,
        radius: GROUND_LOD0_RADIUS,
        rings,
        chunks: allMeshes,
        fineChunks,
        materialFull: groundMaterialFull,
        materialSimple: groundMaterialSimple,
        debug: {
            chunkGroup: chunkDebugGroup,
            lodGroup: lodDebugGroup,
            chunkLines,
            chunkLineMaterial,
            chunkLinePos,
            chunkLineCol,
            chunkLineAlpha,
            chunkLineWidth,
            ribbonPos,
            ribbonOther,
            ribbonCol,
            ribbonAlpha,
            ribbonWidth,
            segmentCapacity,
            segmentCount: 0,
            lodOutlines
        },
        lastCX: null,
        lastCY: null,
        lastCZ: null
    };

    // Compatibility aliases (existing code reads material/userData.gridUniforms off these)
    window.ground = fineChunks[0];
    window.groundTextureMesh = fineChunks[0];
    window.instancedGridGroup = new THREE.Group();
    window.scene.add(window.instancedGridGroup);

    updateTextureSize(settings);
    updateGridTransition(settings);
    // Initial placement happens on the first animate() frame via
    // window.updateInfiniteGround().
}

// Recenter the cubic-chunk clipmap around the camera. The shader derives the pattern
// from world XZ, so moving the meshes never makes it swim; it only guarantees floor
// geometry exists all the way to camera.far (the visible horizon).
window.updateInfiniteGround = function () {
    const cam = window.camera;
    const gc = window.groundChunks;
    if (!cam || !gc) return;

    const size = gc.size;
    const r = gc.radius;
    const cx = worldToChunkCoord(cam.position.x);
    const cy = worldToChunkCoord(cam.position.y); // cubic Y tracking (vertical chunk coord)
    const cz = worldToChunkCoord(cam.position.z);

    const movedChunk = !(cx === gc.lastCX && cy === gc.lastCY && cz === gc.lastCZ);
    gc.lastCX = cx; gc.lastCY = cy; gc.lastCZ = cz;

    // When 2D texture blending or the intro wave is active, every tier needs the full
    // textured material so the pattern is consistent across the whole floor. Otherwise
    // distant rings use the cheaper procedural-only LOD (distance fade hides detail).
    const uniforms = gc.materialFull.userData.gridUniforms;
    const needsTexture = (uniforms.uTransition.value > 0.01) || (uniforms.uIntroEndRadius.value > 0.0);
    const needsRefresh = movedChunk || needsTexture !== gc._lastNeedsTexture;
    gc._lastNeedsTexture = needsTexture;
    if (!needsRefresh) return;

    const anchorX = chunkToWorldOrigin(cx);
    const anchorZ = chunkToWorldOrigin(cz);

    let i = 0;
    for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
            const chunkX = cx + dx;
            const chunkZ = cz + dz;
            const m = gc.fineChunks[i++];
            // Symmetric around anchor: fine square spans +/- (r + 0.5) * size = 1250,
            // matching the inner edge of the first LOD ring exactly (no gaps/overlap).
            m.position.set(anchorX + dx * size, 0, anchorZ + dz * size);
            m.material = gc.materialFull;
            m.visible = true;
            m.userData.chunkKey = chunkX + ',' + cy + ',' + chunkZ;
            m.userData.chunkCoord = { x: chunkX, y: cy, z: chunkZ };
        }
    }

    for (let k = 0; k < gc.rings.length; k++) {
        const ring = gc.rings[k];
        const mat = needsTexture ? gc.materialFull : gc.materialSimple;
        for (let j = 0; j < ring.meshes.length; j++) {
            const m = ring.meshes[j];
            m.position.set(anchorX + m.userData.offsetX, 0, anchorZ + m.userData.offsetZ);
            if (m.material !== mat) m.material = mat;
            m.visible = true;
            m.userData.chunkKey = (k + 1) + ':' + cx + ',' + cy + ',' + cz;
            m.userData.chunkCoord = { x: cx, y: cy, z: cz, lod: k + 1 };
        }
    }

    window.updateGroundDebugVisuals();
};

// Position and toggle the two independent debug overlays (chunk cubes and LOD bounds).
window.updateGroundDebugVisuals = function () {
    const gc = window.groundChunks;
    if (!gc || !gc.debug) return;
    const dbg = gc.debug;
    const s = window.gameSettings || {};
    const devMode = !!window.isDevMode;
    const showChunks = !!s.showChunks && devMode;
    const showLODs = !!s.showLODs && devMode;
    dbg.chunkGroup.visible = showChunks;
    dbg.lodGroup.visible = showLODs;
    if (!showChunks && !showLODs) return;

    const size = gc.size;
    const r = gc.radius;
    const diameter = r * 2 + 1;
    const cx = gc.lastCX ?? 0;
    const cy = gc.lastCY ?? 0;
    const cz = gc.lastCZ ?? 0;
    const anchorX = chunkToWorldOrigin(cx);
    const anchorY = chunkToWorldOrigin(cy);
    const anchorZ = chunkToWorldOrigin(cz);

    if (showChunks) {
        const p = dbg.chunkLinePos;
        const colArr = dbg.chunkLineCol;
        const alphaArr = dbg.chunkLineAlpha;
        const widthArr = dbg.chunkLineWidth;
        const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
        const cyan = hex(0x00e5ff);       // surrounding cubic chunk lattice (subtle)
        const bright = hex(0xffeb3b);     // current cubic chunk (vertical edges)
        const dark = hex(0xc27c00);       // top & bottom faces of current chunk
        const light = hex(0xffd54f);      // Y-axis neighbors above/below + their level grids
        const styleCyan = { alpha: 0.5, width: 0.75 };
        const styleLight = { alpha: 0.95, width: 1.05 };
        const styleDark = { alpha: 1.0, width: 1.2 };
        const styleBright = { alpha: 1.0, width: 1.25 };
        let si = 0;
        const seg = (x0, y0, z0, x1, y1, z1, c, style) => {
            const b = si * 6;
            p[b] = x0; p[b + 1] = y0; p[b + 2] = z0;
            p[b + 3] = x1; p[b + 4] = y1; p[b + 5] = z1;
            colArr[b] = c[0]; colArr[b + 1] = c[1]; colArr[b + 2] = c[2];
            colArr[b + 3] = c[0]; colArr[b + 4] = c[1]; colArr[b + 5] = c[2];
            alphaArr[si] = style.alpha;
            widthArr[si] = style.width;
            si++;
        };

        dbg.chunkLineMaterial.uniforms.uResolution.value.set(
            window.renderer.domElement.width, window.renderer.domElement.height
        );
        dbg.chunkLineMaterial.uniforms.uThickness.value = 3.0 * window.renderer.getPixelRatio();

        // Logical chunk grid boundaries: chunk c spans [c*size, (c+1)*size], the same
        // addressing used by the dev overlay. The current chunk is cell CUR (= r) on
        // every axis; the lattice covers r chunks on either side (5x5x5 cubic chunks).
        const CUR = r;
        const gridCount = diameter + 1;               // 6 boundaries per axis
        const yLevels = 2 * GROUND_DEBUG_Y_LAYERS + 2; // 6 Y boundaries (5 cells)
        const bx = [], bz = [], by = [];
        for (let i = 0; i < gridCount; i++) {
            bx.push(anchorX + (i - CUR) * size);
            bz.push(anchorZ + (i - CUR) * size);
        }
        for (let k = 0; k < yLevels; k++) by.push(anchorY + (k - CUR) * size);
        const isCurEdge = (a, b) => (a === CUR || a === CUR + 1) && (b === CUR || b === CUR + 1);

        // 1. Vertical edges, split per Y cell so each cubic chunk band is colored.
        //    Current chunk: bright yellow. Same XZ column above/below: light yellow.
        //    Everywhere else: cyan.
        for (let i = 0; i < gridCount; i++) {
            for (let j = 0; j < gridCount; j++) {
                const inCurColumn = isCurEdge(i, j);
                for (let k = 0; k < yLevels - 1; k++) {
                    if (inCurColumn) {
                        if (k === CUR) seg(bx[i], by[k], bz[j], bx[i], by[k + 1], bz[j], bright, styleBright);
                        else seg(bx[i], by[k], bz[j], bx[i], by[k + 1], bz[j], light, styleLight);
                    } else {
                        seg(bx[i], by[k], bz[j], bx[i], by[k + 1], bz[j], cyan, styleCyan);
                    }
                }
            }
        }
        // 2. Horizontal chunk-boundary grids at each Y level. On the current chunk's
        //    bottom (k=CUR) and top (k=CUR+1) levels the surrounding grid is light
        //    yellow and the current chunk's own square outline is dark yellow.
        for (let k = 0; k < yLevels; k++) {
            const y = by[k];
            if (k !== CUR && k !== CUR + 1) {
                for (let j = 0; j < gridCount; j++) seg(bx[0], y, bz[j], bx[gridCount - 1], y, bz[j], cyan, styleCyan);
                for (let i = 0; i < gridCount; i++) seg(bx[i], y, bz[0], bx[i], y, bz[gridCount - 1], cyan, styleCyan);
                continue;
            }
            for (let j = 0; j < gridCount; j++) {
                if (j === CUR || j === CUR + 1) {
                    seg(bx[0], y, bz[j], bx[CUR], y, bz[j], light, styleLight);
                    seg(bx[CUR], y, bz[j], bx[CUR + 1], y, bz[j], dark, styleDark);
                    seg(bx[CUR + 1], y, bz[j], bx[gridCount - 1], y, bz[j], light, styleLight);
                } else {
                    seg(bx[0], y, bz[j], bx[gridCount - 1], y, bz[j], light, styleLight);
                }
            }
            for (let i = 0; i < gridCount; i++) {
                if (i === CUR || i === CUR + 1) {
                    seg(bx[i], y, bz[0], bx[i], y, bz[CUR], light, styleLight);
                    seg(bx[i], y, bz[CUR], bx[i], y, bz[CUR + 1], dark, styleDark);
                    seg(bx[i], y, bz[CUR + 1], bx[i], y, bz[gridCount - 1], light, styleLight);
                } else {
                    seg(bx[i], y, bz[0], bx[i], y, bz[gridCount - 1], light, styleLight);
                }
            }
        }

        // Expand scratch segments into screen-space ribbon quads.
        const rp = dbg.ribbonPos, ro = dbg.ribbonOther, rc = dbg.ribbonCol;
        const ra = dbg.ribbonAlpha, rw = dbg.ribbonWidth;
        let w = 0;
        for (let i = 0; i < si; i++) {
            const s = i * 6;
            const ax = p[s], ay = p[s + 1], az = p[s + 2];
            const ex = p[s + 3], ey = p[s + 4], ez = p[s + 5];
            const cr = colArr[s], cg = colArr[s + 1], cb = colArr[s + 2];
            const ca = alphaArr[i], cw = widthArr[i];
            for (let k = 0; k < 4; k++) {
                const isB = (k >= 2);
                rp[w] = isB ? ex : ax; rp[w + 1] = isB ? ey : ay; rp[w + 2] = isB ? ez : az;
                ro[w] = isB ? ax : ex; ro[w + 1] = isB ? ay : ey; ro[w + 2] = isB ? az : ez;
                rc[w] = cr; rc[w + 1] = cg; rc[w + 2] = cb;
                ra[i * 4 + k] = ca;
                rw[i * 4 + k] = cw;
                w += 3;
            }
        }
        dbg.segmentCount = si;
        dbg.chunkLines.geometry.setDrawRange(0, si * 6);
        dbg.chunkLines.geometry.attributes.position.needsUpdate = true;
        dbg.chunkLines.geometry.attributes.aOther.needsUpdate = true;
        dbg.chunkLines.geometry.attributes.aColor.needsUpdate = true;
        dbg.chunkLines.geometry.attributes.aAlpha.needsUpdate = true;
        dbg.chunkLines.geometry.attributes.aWidth.needsUpdate = true;
    }

    if (showLODs) {
        for (let k = 0; k < dbg.lodOutlines.length; k++) {
            dbg.lodOutlines[k].position.set(anchorX, 0.15 + k * 0.01, anchorZ);
        }
    }
};

// Kept for compatibility with UI sliders: updates the procedural 3D grid uniforms.
function createInstancedGrid(settings) {
    const u = window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
    if (!u) return;
    u.uSpacing.value = settings.gridSpacing || settings.textureSize || 20;
    u.uCrossLength.value = settings.gridCrossLength;
    u.uCrossWidth.value = settings.gridCrossWidth;
    u.uBarWidth.value = settings.gridBarWidth;
    window.updateGridFadeSettings(settings);
}

// Live-update the grid's distance-fade thresholds (also used by the Settings sliders).
window.updateGridFadeSettings = function (settings) {
    const u = window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
    if (!u) return;
    const start = Math.max(0.0001, Number(settings.gridFadeStart) || 0.25);
    const end = Math.max(start + 0.0001, Number(settings.gridFadeEnd) || 0.8);
    if (u.uGridFadeStart) u.uGridFadeStart.value = start;
    if (u.uGridFadeEnd) u.uGridFadeEnd.value = end;
};

// Middle phase of the intro: the HDRI sky starts white, then a soft wavy circular scan
// rises from the bottom of the world to the top. The traveling wave crest triggers each
// column of fine 2D squares as it crosses their row; each square slides a short distance
// from just in front of its own destination into the mosaic, fading in its exact patch of
// the HDRI. A fresh random wave (shape, direction, speed, phase) is generated per replay.
const INTRO_SKY = {
    radius: 1800,
    baseRows: 36,
    baseCols: 144,
    rows: 36,
    cols: 144,
    tileSize: 1.0,
    elevMin: -0.02,
    frontBase: 0.455,
    frontSpan: 0.60,
    waveAmp: 0.14,
    arrivalSamples: 96
};

const introSkyScratch = {
    worldUp: new THREE.Vector3(0, 1, 0),
    start: new THREE.Vector3(),
    target: new THREE.Vector3(),
    dummy: new THREE.Object3D()
};

function introSkyElevNorm(elev) {
    return Math.asin(Math.max(-1, Math.min(1, Math.sin(elev)))) / Math.PI + 0.5;
}

// Seamless multi-lobe traveling wave around the azimuth; integer harmonics keep 0 == 2*PI.
// This exact function is mirrored in the dome fragment shader so the wavy scan edge and
// the tile trigger line stay locked together.
function introSkyWave(az, freq, phase) {
    return 0.60 * Math.cos(freq * az - phase)
        + 0.25 * Math.cos((freq + 2) * az + 0.7 * phase)
        + 0.15 * Math.cos(Math.max(1, freq - 1) * az - 1.6 * phase);
}

function introSkyWaveAmp(skyT, state) {
    const fadeIn = Math.min(1, Math.max(0, skyT) / 0.08);
    const fadeOut = Math.min(1, Math.max(0, 1 - skyT) / 0.12);
    return INTRO_SKY.waveAmp * state.skyWave * Math.max(0, Math.min(fadeIn, fadeOut));
}

function introSkyWavePhase(skyT, state) {
    return state.skyScanPhase + skyT * state.skyWaveSpeed;
}

// Elevation norm of the wavy rising front at a given azimuth and sky phase
function introSkyFrontAt(skyT, az, state) {
    const s = Math.max(0, Math.min(1, skyT));
    return INTRO_SKY.frontBase + INTRO_SKY.frontSpan * Math.pow(s, Math.max(0.1, state.skyEase))
        + introSkyWaveAmp(s, state) * introSkyWave(az, state.skyWaveFreq, introSkyWavePhase(s, state));
}

// First sky phase where the sampled wavy front reaches elevation f (linear interpolation)
function introSkyFrontCrossing(samples, f) {
    const n = samples.length - 1;
    for (let k = 1; k <= n; k++) {
        if (samples[k] >= f) {
            const span = samples[k] - samples[k - 1];
            const frac = span > 1e-6 ? (f - samples[k - 1]) / span : 0;
            return (k - 1 + Math.max(0, Math.min(1, frac))) / n;
        }
    }
    return 1;
}

function disposeIntroSkySystem() {
    for (const key of ['introSkyDome', 'introSkySquares']) {
        const obj = window[key];
        if (!obj) continue;
        window.scene.remove(obj);
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
        window[key] = null;
    }
}

// Create/update/remove the scene fog from the current settings. Outside the intro
// fog always uses the full Fog Density slider value (including when the sky is 'off'
// or the intro is disabled). During the intro's rising sky scan it is scaled by the
// HDRI reveal factor (0..1) so it never pops at the handover.
function applySceneFog(reveal) {
    const scene = window.scene;
    if (!scene) return;
    const s = window.gameSettings || {};
    if (!s.fogEnabled) {
        if (scene.fog) scene.fog = null;
        return;
    }
    if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
        scene.fog = new THREE.FogExp2(FOG_COLOR, 0);
    } else if (scene.fog.color) {
        scene.fog.color.setHex(FOG_COLOR);
    }
    const density = Math.max(0, Number(s.fogDensity) || 0);
    let scale = 1;
    if (window.skyBackgroundMode === 'intro') {
        const r = typeof reveal === 'number' ? reveal : (window.__introSkyReveal || 0);
        scale = Math.max(0, Math.min(1, r));
    }
    scene.fog.density = density * scale;
}

// Re-apply scene fog using the current settings immediately (Settings UI).
window.updateSceneFog = function () {
    applySceneFog();
};

// HDRI environment lighting and fog ramp with the sky reveal so the intro never pops
// into (or out of) the normal game's lighting/fog state at the handover.
function applyIntroSkyEnvironment(reveal) {
    const r = Math.max(0, Math.min(1, reveal || 0));
    window.__introSkyReveal = r;
    // Ground/environment reflection only (scene.environment stays null; dome draws sky).
    // Apply to both chunk LOD materials (near/full and far/simple).
    if (window.groundChunks) {
        if (window.groundChunks.materialFull) window.groundChunks.materialFull.envMapIntensity = r;
        if (window.groundChunks.materialSimple) window.groundChunks.materialSimple.envMapIntensity = r;
    } else if (window.ground && window.ground.material) {
        window.ground.material.envMapIntensity = r;
    }
    applySceneFog(r);
}

// Persistent full-sky mode: reuses the intro dome shader (raw equirectangular HDRI,
// same RGBE decode/tone mapping/encoding as the tiles) so the normal background looks
// pixel-identical to the HDRI revealed during the animation.
window.updateSkyBackground = function () {
    const dome = window.introSkyDome;
    const squares = window.introSkySquares;
    const u = window.introSkyUniforms;
    if (!dome || !squares || !u) return;
    if (window.skyBackgroundMode === 'full') {
        u.uFront.value = 2.0;
        u.uWaveAmp.value = 0;
        u.uScanActive.value = 0;
        dome.position.copy(window.camera.position);
        dome.visible = true;
        squares.visible = false;
        applyIntroSkyEnvironment(1);
    } else if (window.skyBackgroundMode === 'off') {
        dome.visible = false;
        squares.visible = false;
        applyIntroSkyEnvironment(0);
    } else if (window.skyBackgroundMode === 'intro') {
        // Keep lighting/fog in sync when settings change mid-intro
        applyIntroSkyEnvironment(window.__introSkyReveal || 0);
    }
    // 'intro' dome/tile visibility is driven by updateIntroSkySystem
};

window.setSkyBackgroundMode = function (mode) {
    window.skyBackgroundMode = mode;
    window.updateSkyBackground();
};

function createIntroSkySystem(settings) {
    disposeIntroSkySystem();

    const introCfg = (settings && settings.introAnimation) || {};
    const num = (v, d) => (v !== undefined && v !== null && !isNaN(Number(v))) ? Number(v) : d;
    const tileSize = Math.max(0.5, Math.min(3, num(introCfg.skyTileSize, 1.0)));
    INTRO_SKY.tileSize = tileSize;
    INTRO_SKY.rows = Math.max(4, Math.min(96, Math.round(INTRO_SKY.baseRows / tileSize)));
    INTRO_SKY.cols = Math.max(8, Math.min(384, Math.round(INTRO_SKY.baseCols / tileSize)));

    const uniforms = {
        uHdri: { value: window.hdriEquirect || null },
        uHasHdri: { value: window.hdriEquirect ? 1.0 : 0.0 },
        uFront: { value: 0 },
        uWaveAmp: { value: 0 },
        uWaveFreq: { value: 3.0 },
        uWavePhase: { value: 0 },
        uScanActive: { value: 0 },
        uFeather: { value: 0.055 }
    };
    window.introSkyUniforms = uniforms;

    const domeMaterial = new THREE.ShaderMaterial({
        uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: true,
        vertexShader: `
            varying vec3 vDir;
            void main() {
                vDir = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
            }
        `,
        fragmentShader: `
            #include <common>
            uniform sampler2D uHdri;
            uniform float uHasHdri;
            uniform float uFront;
            uniform float uWaveAmp;
            uniform float uWaveFreq;
            uniform float uWavePhase;
            uniform float uScanActive;
            uniform float uFeather;
            varying vec3 vDir;

            float introSkyWave( float az, float freq, float phase ) {
                return 0.60 * cos( freq * az - phase )
                    + 0.25 * cos( ( freq + 2.0 ) * az + 0.7 * phase )
                    + 0.15 * cos( max( 1.0, freq - 1.0 ) * az - 1.6 * phase );
            }
            void main() {
                vec3 dir = normalize( vDir );
                float elev = asin( clamp( dir.y, -1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
                float az = atan( dir.z, dir.x );
                // Rising circular front with a traveling multi-lobe wave and feathered edge
                float front = ${INTRO_SKY.frontBase.toFixed(4)} + ${INTRO_SKY.frontSpan.toFixed(4)} * uFront
                    + uWaveAmp * introSkyWave( az, uWaveFreq, uWavePhase );
                float reveal = 1.0 - smoothstep( front - uFeather, front + uFeather, elev );
                vec3 hdr = uHasHdri > 0.5
                    ? RGBEToLinear( texture2D( uHdri, equirectUv( dir ) ) ).rgb
                    : vec3( 1.0 );
                // Very soft glow along the sweeping wavy crest
                float ring = exp( -pow( ( elev - front ) / max( 0.004, uFeather * 0.6 ), 2.0 ) ) * uScanActive;
                gl_FragColor = vec4( hdr, 1.0 );
                #include <tonemapping_fragment>
                #include <encodings_fragment>
                // Blend against pure display white AFTER tone mapping so the unrevealed
                // sky matches scene.background (0xffffff) with no brightness pop.
                gl_FragColor.rgb = mix( vec3( 1.0 ), gl_FragColor.rgb, reveal );
                gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( 0.86 ), ring * 0.40 );
            }
        `
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(INTRO_SKY.radius, 64, 32), domeMaterial);
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    dome.visible = false;
    window.introSkyDome = dome;
    window.scene.add(dome);

    const count = INTRO_SKY.rows * INTRO_SKY.cols;
    const tileGeometry = new THREE.PlaneGeometry(1, 1);
    // Each square samples the HDRI from its exact spherical direction, so its patch
    // matches the dome pixel-for-pixel when the mosaic hands over to the full sky.
    const dirData = new Float32Array(count * 3);
    const tanUData = new Float32Array(count * 3);
    const tanVData = new Float32Array(count * 3);
    const revealData = new Float32Array(count);
    const dirAttr = new THREE.InstancedBufferAttribute(dirData, 3);
    const tanUAttr = new THREE.InstancedBufferAttribute(tanUData, 3);
    const tanVAttr = new THREE.InstancedBufferAttribute(tanVData, 3);
    const revealAttr = new THREE.InstancedBufferAttribute(revealData, 1);
    tileGeometry.setAttribute('aTileDir', dirAttr);
    tileGeometry.setAttribute('aTileTanU', tanUAttr);
    tileGeometry.setAttribute('aTileTanV', tanVAttr);
    tileGeometry.setAttribute('aReveal', revealAttr);

    const tileMaterial = new THREE.ShaderMaterial({
        uniforms,
        side: THREE.DoubleSide,
        toneMapped: true,
        // Sky tiles live on the sky sphere (radius 1800). Never let their depth
        // occlude the ground: with the endless camera-centered floor it now
        // extends behind the sky sphere near the horizon.
        depthWrite: false,
        vertexShader: `
            #include <common>
            attribute vec3 aTileDir;
            attribute vec3 aTileTanU;
            attribute vec3 aTileTanV;
            attribute float aReveal;
            varying vec2 vUv;
            varying vec3 vTileDir;
            varying vec3 vTileTanU;
            varying vec3 vTileTanV;
            varying float vReveal;
            void main() {
                vUv = uv;
                vTileDir = aTileDir;
                vTileTanU = aTileTanU;
                vTileTanV = aTileTanV;
                vReveal = aReveal;
                gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
            }
        `,
        fragmentShader: `
            #include <common>
            uniform sampler2D uHdri;
            uniform float uHasHdri;
            varying vec2 vUv;
            varying vec3 vTileDir;
            varying vec3 vTileTanU;
            varying vec3 vTileTanV;
            varying float vReveal;
            void main() {
                vec3 dir = normalize( vTileDir
                    + ( vUv.x * 2.0 - 1.0 ) * vTileTanU
                    + ( vUv.y * 2.0 - 1.0 ) * vTileTanV );
                vec3 hdr = uHasHdri > 0.5
                    ? RGBEToLinear( texture2D( uHdri, equirectUv( dir ) ) ).rgb
                    : vec3( 0.53, 0.81, 0.92 );
                gl_FragColor = vec4( hdr, 1.0 );
                #include <tonemapping_fragment>
                #include <encodings_fragment>
                // White on white: tiles only become visible as their HDRI fades in,
                // blending to exact display white so they never dim the blank sky.
                gl_FragColor.rgb = mix( vec3( 1.0 ), gl_FragColor.rgb, clamp( vReveal, 0.0, 1.0 ) );
            }
        `
    });
    const squares = new THREE.InstancedMesh(tileGeometry, tileMaterial, count);
    squares.frustumCulled = false;
    squares.visible = false;
    // Draw the sky mosaic as a background layer (after the dome, before the
    // ground). The endless floor extends past the sky-sphere radius near the
    // horizon, so without this the late-rendered horizon tiles would paint over
    // the far ground and pop out when the mosaic is removed at handover.
    squares.renderOrder = -5;
    window.introSkySquares = squares;
    window.scene.add(squares);

    const tiles = [];
    const elevSpan = (Math.PI * 0.5 - INTRO_SKY.elevMin) / INTRO_SKY.rows;
    const azSpan = Math.PI * 2 / INTRO_SKY.cols;
    for (let r = 0; r < INTRO_SKY.rows; r++) {
        const elevLo = INTRO_SKY.elevMin + r * elevSpan;
        const elevHi = elevLo + elevSpan;
        const elevC = (elevLo + elevHi) * 0.5;
        const elevLoNorm = introSkyElevNorm(elevLo);
        const elevHiNorm = introSkyElevNorm(elevHi);
        for (let c = 0; c < INTRO_SKY.cols; c++) {
            const azLo = -Math.PI + c * azSpan;
            const azC = azLo + azSpan * 0.5;
            const i = r * INTRO_SKY.cols + c;
            const dir = new THREE.Vector3(
                Math.cos(elevC) * Math.cos(azC),
                Math.sin(elevC),
                Math.cos(elevC) * Math.sin(azC)
            );
            const halfAz = azSpan * 0.5 * 1.045;
            const halfEl = elevSpan * 0.5 * 1.045;
            dirData[i * 3 + 0] = dir.x;
            dirData[i * 3 + 1] = dir.y;
            dirData[i * 3 + 2] = dir.z;
            // Tangent directions scaled by the tile's angular half-extents
            tanUData[i * 3 + 0] = -Math.sin(azC) * halfAz;
            tanUData[i * 3 + 1] = 0;
            tanUData[i * 3 + 2] = Math.cos(azC) * halfAz;
            tanVData[i * 3 + 0] = -Math.sin(elevC) * Math.cos(azC) * halfEl;
            tanVData[i * 3 + 1] = Math.cos(elevC) * halfEl;
            tanVData[i * 3 + 2] = -Math.sin(elevC) * Math.sin(azC) * halfEl;
            tiles.push({
                index: i,
                row: r,
                col: c,
                az: azC,
                dir: dir,
                elevLoNorm: elevLoNorm,
                elevHiNorm: elevHiNorm,
                // Slight overlap prevents hairline seams between flat tangent squares
                width: 2 * INTRO_SKY.radius * Math.tan(halfAz),
                height: 2 * INTRO_SKY.radius * Math.tan(halfEl)
            });
        }
    }
    dirAttr.needsUpdate = true;
    tanUAttr.needsUpdate = true;
    tanVAttr.needsUpdate = true;
    window.__introSkyTiles = tiles;
    window.__introSkyRevealAttr = revealAttr;
}

// Precompute exactly when the wavy front crosses each tile's row at its azimuth,
// so the line of tiles animates along the same wave crest shown on the dome.
// Uses the existing random wave shape so live tuning does not reshuffle the sky.
function computeIntroSkyWaveSchedule(state) {
    const tiles = window.__introSkyTiles;
    if (!tiles || !state || !state.skyRowWaves || !state.skyRowWaves.length) return;
    const cols = INTRO_SKY.cols;
    const rows = INTRO_SKY.rows;
    const n = INTRO_SKY.arrivalSamples;
    const samples = new Float32Array(n + 1);
    const delays = new Float32Array(tiles.length);
    const durations = new Float32Array(tiles.length);
    for (let c = 0; c < cols; c++) {
        const az = tiles[c].az;
        for (let k = 0; k <= n; k++) samples[k] = introSkyFrontAt(k / n, az, state);
        let prevRowStart = 0;
        for (let r = 0; r < rows; r++) {
            const tile = tiles[r * cols + c];
            const t0 = introSkyFrontCrossing(samples, tile.elevLoNorm);
            const t1 = introSkyFrontCrossing(samples, tile.elevHiNorm);
            // Keep rows ordered at each azimuth so a row always finishes before the next starts
            const start = Math.max(t0, prevRowStart + 0.002);
            const end = Math.max(t1, start + 0.008);
            const slot = end - start;
            const rowWave = state.skyRowWaves[r];
            const wave01 = Math.max(0, Math.min(1,
                0.5 + state.skyWave * (
                    rowWave.weight * 0.45 * Math.sin(rowWave.freq * tile.az + rowWave.phase)
                    + (state.skyTileJitter[tile.index] - 0.5) * 0.35
                )
            ));
            const delay = start + slot * 0.30 * wave01;
            delays[tile.index] = delay;
            durations[tile.index] = Math.max(0.006, (end - delay) * 0.94);
            prevRowStart = start;
        }
    }
    state.skyTileDelay = delays;
    state.skyTileDur = durations;
}

function resetIntroSkyWave(state) {
    const tiles = window.__introSkyTiles;
    if (!tiles) return;
    state.skyScanPhase = Math.random() * Math.PI * 2;
    state.skyWaveFreq = 2 + Math.floor(Math.random() * 3); // integer 2..4 keeps the azimuth seamless
    state.skyWaveSpeed = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 6);
    state.skyRowWaves = [];
    for (let r = 0; r < INTRO_SKY.rows; r++) {
        state.skyRowWaves.push({
            phase: Math.random() * Math.PI * 2,
            freq: 1 + Math.random() * 2.5,
            weight: 0.55 + Math.random() * 0.45
        });
    }
    state.skyTileJitter = tiles.map(() => Math.random());
    // Per-tile variation multiplier for skyFloat (fraction of dome radius in front of destination)
    state.skyTileDist = tiles.map(() => 0.77 + Math.random() * 0.54);
    computeIntroSkyWaveSchedule(state);
}

// Live-update the tile wave timing after tuning Sky Row Wave / Scan Ease.
window.rebuildIntroSkyWave = function (state) {
    const st = state || window.__introState;
    if (!st) return;
    computeIntroSkyWaveSchedule(st);
    if (st.active) updateIntroSkySystem(st.elapsed / st.baseDuration, st);
};

// Called when the Square Size slider changes so the new tile density appears immediately.
window.rebuildIntroSkyTiles = function () {
    const s = window.gameSettings;
    if (!s) return;
    createIntroSkySystem(s);
    const state = window.__introState;
    if (state && state.active) {
        resetIntroSkyWave(state);
        updateIntroSkySystem(state.elapsed / state.baseDuration, state);
    } else if (window.skyBackgroundMode === 'full') {
        window.updateSkyBackground();
    }
};

function updateIntroSkySystem(t, state) {
    const dome = window.introSkyDome;
    const squares = window.introSkySquares;
    const u = window.introSkyUniforms;
    const tiles = window.__introSkyTiles;
    if (!dome || !squares || !u || !tiles) return;

    // At the very end, let the final HDRI background take over cleanly
    if (state.elapsed >= state.duration) {
        dome.visible = false;
        squares.visible = false;
        applyIntroSkyEnvironment(1);
        return;
    }

    const skyStart = state.skyStart;
    const skyEnd = Math.max(skyStart + 0.05, state.skyEnd);
    const skySpan = (skyEnd - skyStart) * Math.max(0.1, state.skyDuration || 1);
    const skyT = (t - skyStart) / skySpan;
    if (skyT < 0) {
        dome.visible = false;
        squares.visible = false;
        applyIntroSkyEnvironment(0);
        return;
    }
    dome.visible = true;
    squares.visible = skyT > 0 && skyT < 1;
    dome.position.copy(window.camera.position);

    const clampedSkyT = Math.max(0, Math.min(1, skyT));
    const reveal = clampedSkyT * clampedSkyT * (3 - 2 * clampedSkyT);
    applyIntroSkyEnvironment(reveal);
    const frontProgress = Math.pow(clampedSkyT, Math.max(0.1, state.skyEase));
    u.uFront.value = frontProgress;
    u.uFeather.value = Math.max(0.005, state.skyFeather);
    u.uWaveAmp.value = skyT >= 1 ? 0 : introSkyWaveAmp(clampedSkyT, state);
    u.uWaveFreq.value = state.skyWaveFreq;
    u.uWavePhase.value = introSkyWavePhase(clampedSkyT, state);
    u.uScanActive.value = skyT >= 1 ? 0
        : Math.min(1, skyT / 0.06) * Math.min(1, Math.max(0, (1 - skyT) / 0.08));

    // Per-tile arrival times are precomputed from the exact same traveling wave crest
    const delays = state.skyTileDelay;
    const durations = state.skyTileDur;
    const { worldUp, start, target, dummy } = introSkyScratch;
    const revealData = window.__introSkyRevealAttr.array;
    for (const tile of tiles) {
        const i = tile.index;
        const delay = delays ? delays[i] : 0;
        const dur = durations ? durations[i] : 1;
        const p = Math.max(0, Math.min(1, (skyT - delay) / dur));
        target.copy(window.camera.position).addScaledVector(tile.dir, INTRO_SKY.radius);
        if (p <= 0) {
            dummy.position.copy(target);
            dummy.scale.set(0.0001, 0.0001, 0.0001);
            dummy.updateMatrix();
            squares.setMatrixAt(i, dummy.matrix);
            revealData[i] = 0;
            continue;
        }
        // Start just in front of (and slightly below) this tile's own destination
        const floatDist = INTRO_SKY.radius * Math.max(0, state.skyFloat) * state.skyTileDist[i];
        start.copy(target)
            .addScaledVector(tile.dir, -floatDist)
            .addScaledVector(worldUp, -5);
        const e = 1 - Math.pow(1 - p, 3);
        dummy.position.lerpVectors(start, target, e);
        dummy.position.addScaledVector(worldUp, Math.sin(Math.PI * p) * 3);
        dummy.lookAt(window.camera.position);
        const grow = 0.55 + 0.45 * e;
        dummy.scale.set(tile.width * grow, tile.height * grow, 1);
        dummy.updateMatrix();
        squares.setMatrixAt(i, dummy.matrix);
        const q = Math.max(0, Math.min(1, (p - 0.05) / 0.90));
        revealData[i] = q * q * (3 - 2 * q);
    }
    squares.instanceMatrix.needsUpdate = true;
    window.__introSkyRevealAttr.needsUpdate = true;
}

function updateGridTransition(settings) {
    const u = window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
    if (!u) return;
    // Keep the ground in its blank pre-intro state while the white opening/ground
    // fade is still running; the intro takes over these uniforms once it starts.
    if (window.__preIntroBlankGround) return;
    if (!(window.isIntroAnimationPlaying && window.updateIntroAnimation)) {
        u.uTransition.value = settings.gridTransition || 0;
        u.uIntroT.value = 0;
        u.uIntroEndRadius.value = 0;
        u.uIntro2DMix.value = 0;
    }
}

// Radial intro animation: an exponentially expanding circle (slow start, fast finish)
// sweeps over a white floor. As the circle reaches each plus sign, that plus grows from
// invisible & tiny to full size, then ONE full-length line grows from that plus to the
// next plus outward. In the middle, a circular scan rises from the bottom of the white
// HDRI sky while randomized wave rows of 2D squares float in and reveal the sky patches.
// Once the wave has gone far enough, the floor crossfades to 2D.
function startIntroAnimation(opts) {
    const s = window.gameSettings;
    const params = Object.assign({}, s.introAnimation, opts || {});
    const u = window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
    if (!u) return;

    const num = (v, d) => (v !== undefined && v !== null && !isNaN(Number(v))) ? Number(v) : d;
    const baseDuration = Math.max(0.5, num(params.duration, 5));
    const power = Math.max(1.01, num(params.expPower, 20));
    const endRadius = Math.max(10, num(params.endRadius, 1500));
    const waveReach = Math.max(0.05, Math.min(1, num(params.waveReach, 1.0)));
    const plusStart = Math.max(0, num(params.plusStart, 0.004));
    const plusGrow = Math.max(0.005, num(params.plusGrow, 0.025));
    const lineStart = Math.max(0, num(params.lineStart, 0.006));
    const lineGrow = Math.max(0.01, num(params.lineGrow, 0.04));
    const skyStart = Math.max(0, Math.min(0.9, num(params.skyStart, 0.30)));
    const skyEnd = Math.max(skyStart + 0.05, Math.min(1, num(params.skyEnd, 0.88)));
    const skyDuration = Math.max(0.1, Math.min(5, num(params.skyDuration, 2.5)));
    const skyEase = Math.max(0.1, Math.min(5, num(params.skyEase, 1.6)));
    const skyFeather = Math.max(0.005, Math.min(0.3, num(params.skyFeather, 0.055)));
    const skyTileSize = Math.max(0.5, Math.min(3, num(params.skyTileSize, 1.0)));
    const skyFloat = Math.max(0, Math.min(1, num(params.skyFloat, 0.35)));
    const skyWave = Math.max(0, Math.min(1, num(params.skyWave, 0.25)));
    const transitionStart = Math.max(0, Math.min(0.95, num(params.transitionStart, 0.65)));
    const transitionEnd = Math.max(transitionStart + 0.05, Math.min(0.98, num(params.transitionEnd, 0.95)));

    if (Math.abs((INTRO_SKY.tileSize || 1) - skyTileSize) > 0.001) {
        createIntroSkySystem(s);
    }

    // The sky phase can run past the ground wave's duration when slowed down; extend the
    // intro length so it plays at its true pace with no rushed finish.
    const skyEndFrac = skyStart + (skyEnd - skyStart) * skyDuration;
    const duration = Math.max(baseDuration, baseDuration * skyEndFrac);

    const state = {
        active: true,
        elapsed: 0,
        duration: duration,
        baseDuration: baseDuration,
        power: power,
        endRadius: endRadius,
        plusStart: plusStart,
        plusGrow: plusGrow,
        lineStart: lineStart,
        lineGrow: lineGrow,
        skyStart: skyStart,
        skyEnd: skyEnd,
        skyDuration: skyDuration,
        skyEase: skyEase,
        skyFeather: skyFeather,
        skyFloat: skyFloat,
        skyWave: skyWave,
        transitionStart: transitionStart,
        transitionEnd: transitionEnd,
        targetTransition: typeof s.gridTransition === 'number' ? s.gridTransition : 0,
        skyScanPhase: 0,
        skyWaveFreq: 3,
        skyWaveSpeed: 8,
        skyRowWaves: [],
        skyTileJitter: [],
        skyTileDist: [],
        skyTileDelay: null,
        skyTileDur: null
    };
    resetIntroSkyWave(state);

    // Intro takes over the sky from the blank canvas; the HDRI only appears as it is revealed.
    window.skyBackgroundMode = 'intro';
    window.scene.background = new THREE.Color(0xffffff);
    updateIntroSkySystem(0, state);

    // Match the exact ground pattern the game will rest in after the intro
    u.uTransition.value = state.targetTransition;
    u.uIntroT.value = 0;
    u.uIntroEndRadius.value = endRadius;
    u.uIntroPower.value = power;
    u.uIntroWaveRadius.value = endRadius * waveReach;
    u.uPlusStart.value = plusStart;
    u.uPlusGrow.value = plusGrow;
    u.uLineStart.value = lineStart;
    u.uLineGrow.value = lineGrow;
    u.uIntro2DMix.value = 0;

    window.isIntroAnimationPlaying = true;
    window.__introState = state;
    window.startIntroAnimation = startIntroAnimation;
    window.updateIntroAnimation = updateIntroAnimation;
    window.updateIntroAnimation(0);
}

function updateIntroAnimation(deltaTime) {
    const state = window.__introState;
    const u = window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
    if (!state || !state.active || !u) return;

    state.elapsed += Math.max(0, deltaTime || 0);
    const t = Math.min(1, state.elapsed / state.duration);
    // Ground wave and 2D fade always finish within the base duration; only the sky
    // animation stretches when Sky Duration is increased.
    const groundT = Math.min(1, state.elapsed / state.baseDuration);

    u.uIntroT.value = groundT;

    // Rising sky scan + wave rows of 2D squares flying in with their HDRI patches.
    // Unlike the ground, the sky clock keeps running past groundT = 1 when slowed down.
    updateIntroSkySystem(state.elapsed / state.baseDuration, state);

    // After the wave has gone far enough, crossfade to the exact final ground state
    const mixT = Math.max(0, Math.min(1, (groundT - state.transitionStart) / (state.transitionEnd - state.transitionStart)));
    u.uIntro2DMix.value = mixT;
    u.uTransition.value = state.targetTransition;

    if (t >= 1) {
        state.active = false;
        window.isIntroAnimationPlaying = false;
        u.uIntroT.value = 0;
        u.uIntroEndRadius.value = 0;
        u.uIntro2DMix.value = 0;
        u.uTransition.value = state.targetTransition;
        // Hand over to the persistent raw-equirect dome (identical look to the mosaic)
        window.skyBackgroundMode = 'full';
        window.updateSkyBackground();
        if (window.gameSettings) window.gameSettings.gridTransition = state.targetTransition;
    }
}

function updateTextureSize(settings) {
    // The 2D texture is sampled with world-space UVs in the ground shader, so the
    // tile size is a shader uniform rather than a texture repeat/offset transform.
    const u = window.ground && window.ground.material && window.ground.material.userData.gridUniforms;
    if (u && u.uTextureSize) {
        u.uTextureSize.value = settings.textureSize || 20;
    }
    createInstancedGrid(settings);
}

function handleVisualResize(settings) {
    if (window.camera && window.renderer) {
        window.camera.aspect = window.innerWidth / window.innerHeight;
        window.camera.updateProjectionMatrix();
        window.renderer.setSize(window.innerWidth, window.innerHeight);
        window.renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.pixelRatio));
        const dbg = window.groundChunks && window.groundChunks.debug;
        if (dbg && dbg.chunkLineMaterial) {
            dbg.chunkLineMaterial.uniforms.uResolution.value.set(
                window.renderer.domElement.width, window.renderer.domElement.height
            );
            dbg.chunkLineMaterial.uniforms.uThickness.value = 3.0 * window.renderer.getPixelRatio();
        }
    }
}
