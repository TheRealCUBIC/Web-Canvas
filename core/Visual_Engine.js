/* Visual_Engine.js
   Responsibilities: Three.js Scene, Camera, Renderer, Lighting, Grid Generation
*/

function initVisuals(settings) {
    // 1. Scene - Attach to window to make accessible to script.js
    window.scene = new THREE.Scene();
    if (settings.fogEnabled) {
        window.scene.fog = new THREE.FogExp2(0x0A0A2A, settings.fogDensity);
    }

    // 2. Camera - Attach to window
    window.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
    window.camera.position.set(0, 5.0, 0);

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

    // 5. Skybox (set a visible fallback immediately)
    window.scene.background = new THREE.Color(0x87CEEB);
    const pmremGenerator = new THREE.PMREMGenerator(window.renderer);
    pmremGenerator.compileEquirectangularShader();
    new THREE.RGBELoader()
        .load('assests/images/Blanck_Canvas/textures/Sky/Cloudy_Sky.hdr', function (texture) {
            const envMap = pmremGenerator.fromEquirectangular(texture).texture;
            window.scene.background = envMap;
            window.scene.environment = envMap;
            texture.dispose();
            pmremGenerator.dispose();
        }, undefined, (error) => {
            console.error('An error occurred while loading the HDR file.', error);
            window.scene.background = new THREE.Color(0x87CEEB);
        });

    // 6. World Generation
    createGroundSystem(settings);
    createInstancedGrid(settings);
}

function createGroundSystem(settings) {
    const groundGeometry = new THREE.PlaneGeometry(2500, 2500);
    groundGeometry.rotateX(-Math.PI / 2);
    const groundMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff, metalness: 0.2, roughness: 0.6, transparent: true
    });
    window.ground = new THREE.Mesh(groundGeometry, groundMaterial);
    window.ground.receiveShadow = true;
    window.scene.add(window.ground);

    const textureLoader = new THREE.TextureLoader();
    const loadedGroundTexture = textureLoader.load('assests/images/Blanck_Canvas/textures/Ground/Blank_Plane.png', (texture) => {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.offset.set(0.5, 0.5);
        updateTextureSize(settings);
    });

    const texturedGroundMaterial = new THREE.MeshStandardMaterial({
        map: loadedGroundTexture, metalness: 0.2, roughness: 0.6, transparent: true
    });

    window.groundTextureMesh = new THREE.Mesh(groundGeometry, texturedGroundMaterial);
    window.groundTextureMesh.receiveShadow = true;
    window.groundTextureMesh.position.y = -0.01;
    window.scene.add(window.groundTextureMesh);

    window.instancedGridGroup = new THREE.Group();
    window.scene.add(window.instancedGridGroup);

    updateGridTransition(settings);
}

function createInstancedGrid(settings) {
    // Safety check for group existence
    if (!window.instancedGridGroup) return;

    while (window.instancedGridGroup.children.length > 0) {
        const child = window.instancedGridGroup.children[0];
        window.instancedGridGroup.remove(child);
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
    }

    const plusSignSpacing = settings.gridSpacing || 20; // Default safety
    const crossLength = settings.gridCrossLength;
    const crossWidth = settings.gridCrossWidth;
    const crossHeight = 0.1;
    const connectingBarWidth = settings.gridBarWidth;
    const connectingBarLength = plusSignSpacing - crossLength;

    if (connectingBarLength < 0) return;

    const patternMaterial = new THREE.MeshLambertMaterial({ color: 0x000000, transparent: true });
    const horizontalCrossGeometry = new THREE.BoxGeometry(crossLength, crossHeight, crossWidth);
    const verticalCrossGeometry = new THREE.BoxGeometry(crossWidth, crossHeight, crossLength);
    const horizontalBarGeometry = new THREE.BoxGeometry(connectingBarLength, 0.1, connectingBarWidth);
    const verticalBarGeometry = new THREE.BoxGeometry(connectingBarWidth, 0.1, connectingBarLength);

    const halfGround = 1250;
    const startCoord = -Math.floor(halfGround / plusSignSpacing) * plusSignSpacing;
    const endCoord = Math.ceil(halfGround / plusSignSpacing) * plusSignSpacing;

    let numCrosses = 0, numHBars = 0, numVBars = 0;

    for (let x = startCoord; x <= endCoord; x += plusSignSpacing) {
        for (let z = startCoord; z <= endCoord; z += plusSignSpacing) {
            numCrosses++;
            if (x + plusSignSpacing <= endCoord && x !== endCoord) numHBars++;
            if (z + plusSignSpacing <= endCoord && z !== endCoord) numVBars++;
        }
    }

    const hCrossInstancedMesh = new THREE.InstancedMesh(horizontalCrossGeometry, patternMaterial, numCrosses);
    const vCrossInstancedMesh = new THREE.InstancedMesh(verticalCrossGeometry, patternMaterial, numCrosses);
    const horizontalBarInstancedMesh = new THREE.InstancedMesh(horizontalBarGeometry, patternMaterial, numHBars);
    const verticalBarInstancedMesh = new THREE.InstancedMesh(verticalBarGeometry, patternMaterial, numVBars);

    [hCrossInstancedMesh, vCrossInstancedMesh, horizontalBarInstancedMesh, verticalBarInstancedMesh].forEach(mesh => {
        mesh.receiveShadow = true;
    });

    const dummy = new THREE.Object3D();
    let hCrossIndex = 0, vCrossIndex = 0, hBarIndex = 0, vBarIndex = 0;

    for (let x = startCoord; x <= endCoord; x += plusSignSpacing) {
        for (let z = startCoord; z <= endCoord; z += plusSignSpacing) {
            dummy.position.set(x, 0.01, z);
            dummy.updateMatrix();
            hCrossInstancedMesh.setMatrixAt(hCrossIndex++, dummy.matrix);
            vCrossInstancedMesh.setMatrixAt(vCrossIndex++, dummy.matrix);

            if (x + plusSignSpacing <= endCoord && x !== endCoord) {
                dummy.position.set(x + plusSignSpacing / 2, 0.01, z);
                dummy.updateMatrix();
                horizontalBarInstancedMesh.setMatrixAt(hBarIndex++, dummy.matrix);
            }

            if (z + plusSignSpacing <= endCoord && z !== endCoord) {
                dummy.position.set(x, 0.01, z + plusSignSpacing / 2);
                dummy.updateMatrix();
                verticalBarInstancedMesh.setMatrixAt(vBarIndex++, dummy.matrix);
            }
        }
    }

    window.instancedGridGroup.add(hCrossInstancedMesh);
    window.instancedGridGroup.add(vCrossInstancedMesh);
    window.instancedGridGroup.add(horizontalBarInstancedMesh);
    window.instancedGridGroup.add(verticalBarInstancedMesh);

    hCrossInstancedMesh.instanceMatrix.needsUpdate = true;
    vCrossInstancedMesh.instanceMatrix.needsUpdate = true;
    horizontalBarInstancedMesh.instanceMatrix.needsUpdate = true;
    verticalBarInstancedMesh.instanceMatrix.needsUpdate = true;
}

function updateGridTransition(settings) {
    if (window.groundTextureMesh && window.instancedGridGroup && window.ground) {
        const transition = settings.gridTransition;
        const inverseTransition = 1.0 - transition;

        window.groundTextureMesh.material.opacity = transition;
        window.groundTextureMesh.visible = transition > 0.01;

        window.ground.material.opacity = inverseTransition;
        window.ground.visible = transition < 0.99;

        window.instancedGridGroup.visible = transition < 0.99;
        if (window.instancedGridGroup.visible) {
            window.instancedGridGroup.children.forEach(child => {
                if (child.isInstancedMesh) child.material.opacity = inverseTransition;
            });
        }
    }
}

function updateTextureSize(settings) {
    if (window.groundTextureMesh && window.groundTextureMesh.material.map) {
        const repeatValue = 2500 / settings.textureSize;
        window.groundTextureMesh.material.map.repeat.set(repeatValue, repeatValue);
        window.groundTextureMesh.material.map.needsUpdate = true;
    }
}

function handleVisualResize(settings) {
    if (window.camera && window.renderer) {
        window.camera.aspect = window.innerWidth / window.innerHeight;
        window.camera.updateProjectionMatrix();
        window.renderer.setSize(window.innerWidth, window.innerHeight);
        window.renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.pixelRatio));
    }
}   