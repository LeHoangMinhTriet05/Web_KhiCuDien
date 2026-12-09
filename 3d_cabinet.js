import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const NODE_TO_CATEGORY_RULES = [
    // Tách riêng Contactor & Rơ-le nhiệt (cả 2 đều nằm trong contactor_TH:2..4)
    { match: /^NXC-06-16-AC|^MC_MC65A/i, category: 'Contactor', label: 'Contactor' },
    { match: /^TOR_MT63/i, category: 'Relay nhiệt', label: 'Relay nhiệt' },

    // Bộ điều khiển & giám sát
    {
        match: /Siemens.*S7-1200|Siemens.*SM-1223|6ES7211|6ES7223|7877967/i,
        category: 'PLC',
        label: 'PLC',
        groupKey: 'plc_cluster',
    },
    //HMI
    { match: /6av21232jb030ax0/i, category: 'HMI', label: 'HMI' },
    //Biến tần
    { match: /FRN0005G2S/i, category: 'Biến tần', label: 'Biến tần (Inverter)' },
    // Đóng cắt & Bảo vệ
    { match: /EZC100B3060/i, category: 'MCCB', label: 'MCCB' },
    { match: /NXB-125/i, category: 'MCB', label: 'MCB' },

    // Điều khiển trung gian & thời gian (khớp cả thân + đế cắm)
    { match: /MY2N|^Relay:?\d+$/i, category: 'Relay trung gian', label: 'Relay trung gian' },

    // Nút nhấn, Đèn báo & Công tắc xoay trên mặt tủ
    { match: /MCADID0005479/i, category: 'Công tắc (Selector)', label: 'Công tắc xoay' },
    { match: /XB7NA3331/i, category: 'Nút nhấn (Push)', label: 'Nút nhấn' },
    { match: /^(red|green|yellow):?\d+(_\d+)?$/i, category: 'Đèn báo', label: 'Đèn báo' },
];

const MODEL_URLS = ['Layout3d/Cabinet-v1.glb', 'Cabinet-v1.glb'];
const DRACO_DECODER_URL = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

// Cấu hình 2 cánh tủ đóng/mở (giới hạn góc 0° -> 145°)
const DOOR_MAX_ANGLE_DEG = 145;
const DOOR_MAX_ANGLE_RAD = THREE.MathUtils.degToRad(DOOR_MAX_ANGLE_DEG);
const DOOR_CONFIGS = [
    {
        id: 'window1',
        match: /^window1:?1?$/i,
        hingeMatch: /^HL044-2:?[12]$/i,
        label: 'Click để mở tủ',
        openAngle: DOOR_MAX_ANGLE_RAD,
    },
    {
        id: 'window2',
        match: /^window2:?1?$/i,
        hingeMatch: /^HL044-2:?[34]$/i,
        label: 'Click để mở tủ',
        openAngle: DOOR_MAX_ANGLE_RAD,
    },
];

function initPlc3DViewer() {
    const host = document.getElementById('plc3dCanvasHost');
    const wrapper = document.getElementById('plc3dViewportWrapper');
    const loaderEl = document.getElementById('plc3dLoader');
    const loaderTextEl = document.getElementById('plc3dLoaderText');
    const tooltipEl = document.getElementById('plc3dTooltip');
    const tooltipTitleEl = document.getElementById('plc3dTooltipTitle');
    const tooltipSubEl = tooltipEl ? tooltipEl.querySelector('.plc3d-tooltip-sub') : null;
    const btnReset = document.getElementById('btnPlc3dReset');

    if (!host || !wrapper) return;

    // -------------------------------------------------------------------------------------
    // 2. KHỞI TẠO SCENE, CAMERA, RENDERER & ÁNH SÁNG STUDIO
    // -------------------------------------------------------------------------------------
    const scene = new THREE.Scene();
    // Dùng nền đặc trực tiếp trong WebGL (alpha: false) để Chrome không phải blend trong suốt cả triệu pixel mỗi frame
    scene.background = new THREE.Color(0xeef2f6);

    const width = host.clientWidth || 800;
    const height = host.clientHeight || 540;
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.01, 500);

    const sharpPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    const dragPixelRatio = 0.85;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(sharpPixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
    host.appendChild(renderer.domElement);

    // Hệ thống ánh sáng CAD 3 điểm nhẹ GPU (không cần RoomEnvironment PBR hay ShadowMap)
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
    keyLight.position.set(4, 7, 6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.55);
    fillLight.position.set(-5, 3, 4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.4);
    rimLight.position.set(0, 4, -6);
    scene.add(rimLight);

    // OrbitControls xoay / zoom mượt
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 1.0;
    controls.maxPolarAngle = Math.PI * 0.85;

    // Lưu trạng thái góc nhìn mặc định để Reset
    let defaultCamPos = new THREE.Vector3(-2.25, 1.45, 2.85);
    let defaultTarget = new THREE.Vector3(0, 0.05, 0);

    // Quản lý tương tác, cánh tủ đóng/mở & viền CAD (gộp viền CAD theo từng khối để giảm draw calls)
    const interactiveMeshes = [];
    const groupMeshesMap = new Map(); // groupNode / doorCtrl -> [mesh, ...]
    const doorControllers = [];
    let mergedCadEdgesObj = null;
    let cadEdgesVisible = true;
    let hoveredGroup = null;
    let hoveredRule = null;
    let hoveredDoor = null;
    let needsRender = true;
    let isOrbiting = false;

    // Giới hạn vùng di chuyển (Pan) để không bao giờ kéo tủ 3D trôi ra khỏi khung hình
    const minPan = new THREE.Vector3(-0.85, -0.95, -0.85);
    const maxPan = new THREE.Vector3(0.85, 0.95, 0.85);
    const _panBeforeClamp = new THREE.Vector3();

    function clampPanTarget() {
        _panBeforeClamp.copy(controls.target);
        controls.target.clamp(minPan, maxPan);
        // Dịch camera theo đúng phần chênh lệch bị kẹp để không làm giật góc xoay
        camera.position.add(controls.target).sub(_panBeforeClamp);
    }

    function requestRender() {
        needsRender = true;
    }

    controls.addEventListener('start', () => {
        isOrbiting = true;
        // Hạ nhẹ độ phân giải lúc đang kéo xoay (kỹ thuật của Sketchfab/Autodesk) để mượt trên màn hình lớn
        if (renderer.getPixelRatio() !== dragPixelRatio) {
            renderer.setPixelRatio(dragPixelRatio);
        }
        requestRender();
    });
    controls.addEventListener('change', () => {
        clampPanTarget();
        requestRender();
    });
    controls.addEventListener('end', () => {
        isOrbiting = false;
        // Thả chuột ra lập tức trả về độ phân giải sắc nét
        if (renderer.getPixelRatio() !== sharpPixelRatio) {
            renderer.setPixelRatio(sharpPixelRatio);
        }
        requestRender();
    });

    const HIGHLIGHT_COLOR = new THREE.Color(0x0ea5e9);

    function findMatchingRuleAndGroup(obj) {
        let curr = obj;
        while (curr) {
            const name = curr.name || '';
            for (const rule of NODE_TO_CATEGORY_RULES) {
                const isMatch = (rule.match instanceof RegExp)
                    ? rule.match.test(name)
                    : name.includes(rule.match);
                if (isMatch) {
                    return { groupNode: rule.groupKey || curr, rule };
                }
            }
            curr = curr.parent;
        }
        return null;
    }

    function setGroupHighlight(groupNode, enabled, intensity = 0.38) {
        if (!groupNode) return;
        const meshes = groupMeshesMap.get(groupNode) || [];
        for (const mesh of meshes) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
                if (!mat || !('emissive' in mat)) continue;
                if (enabled) {
                    if (!mat.userData._origEmissive) {
                        mat.userData._origEmissive = mat.emissive.clone();
                        mat.userData._origEmissiveIntensity = mat.emissiveIntensity ?? 1;
                    }
                    mat.emissive.copy(HIGHLIGHT_COLOR);
                    mat.emissiveIntensity = intensity;
                } else if (mat.userData._origEmissive) {
                    mat.emissive.copy(mat.userData._origEmissive);
                    mat.emissiveIntensity = mat.userData._origEmissiveIntensity;
                }
            }
        }
    }

    // -------------------------------------------------------------------------------------
    // 3. TẢI FILE Cabinet-v1.glb & TỰ ĐỘNG VẼ VIỀN KỸ THUẬT KIỂU CAD
    // -------------------------------------------------------------------------------------
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(DRACO_DECODER_URL);

    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);

    const edgeMaterial = new THREE.LineBasicMaterial({
        color: 0x1e293b,
        transparent: true,
        opacity: 0.42
    });

    // Chuyển đổi vật liệu PBR nặng (đặc biệt KHR_materials_transmission gây vẽ gấp đôi cả scene!)
    // sang MeshLambertMaterial siêu nhẹ chuẩn phong cách CAD
    function toFastCadMaterial(srcMat) {
        const color = (srcMat && srcMat.color) ? srcMat.color.clone() : new THREE.Color(0xd1d5db);
        const hasMap = Boolean(srcMat && srcMat.map);
        const isTransparent = Boolean(srcMat && (srcMat.transparent || (srcMat.transmission && srcMat.transmission > 0.1)));
        const opacity = (srcMat && srcMat.transmission && srcMat.transmission > 0.1)
            ? 0.45
            : (srcMat && typeof srcMat.opacity === 'number' ? srcMat.opacity : 1);

        return new THREE.MeshLambertMaterial({
            color,
            map: hasMap ? srcMat.map : null,
            transparent: isTransparent,
            opacity,
            side: (srcMat && srcMat.side !== undefined) ? srcMat.side : THREE.FrontSide
        });
    }

    function getMaterialBucketKey(srcMat) {
        if (!srcMat) return 'default';
        const c = srcMat.color ? srcMat.color.getHexString() : 'd1d5db';
        const m = srcMat.map ? srcMat.map.uuid : 'nomap';
        const t = (srcMat.transparent || (srcMat.transmission && srcMat.transmission > 0.1)) ? 'tr' : 'op';
        const o = Math.round(((srcMat.opacity ?? 1) * 100));
        return `${c}_${m}_${t}_${o}`;
    }

    function prepareGeoForMerge(rawGeo, worldMatrix, keepUv) {
        // Giữ nguyên Indexed Geometry (không dùng toNonIndexed) để không nhân 3 số lượng đỉnh GPU!
        const g = rawGeo.clone();
        g.applyMatrix4(worldMatrix);
        if (!g.attributes.normal) {
            g.computeVertexNormals();
        }
        if (!g.index) {
            const count = g.attributes.position.count;
            const indices = new Uint32Array(count);
            for (let i = 0; i < count; i++) indices[i] = i;
            g.setIndex(new THREE.BufferAttribute(indices, 1));
        }
        // Chuẩn hóa chỉ giữ lại đúng các thuộc tính khớp nhau để mergeGeometries không lỗi
        for (const attrName of Object.keys(g.attributes)) {
            if (attrName === 'position' || attrName === 'normal') continue;
            if (keepUv && attrName === 'uv') continue;
            g.deleteAttribute(attrName);
        }
        if (keepUv && !g.attributes.uv) {
            const count = g.attributes.position.count;
            g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        return g;
    }

    const onModelLoaded = (gltf) => {
            const root = gltf.scene;

            // Căn giữa mô hình vào gốc tọa độ (0,0,0) và chuẩn hóa kích thước
            const box = new THREE.Box3().setFromObject(root);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            const maxDim = Math.max(size.x, size.y, size.z) || 1;
            const scaleFactor = 2.2 / maxDim;

            root.scale.setScalar(scaleFactor);
            root.position.set(
                -center.x * scaleFactor,
                -center.y * scaleFactor,
                -center.z * scaleFactor
            );
            root.updateMatrixWorld(true);

            // Đặt góc nhìn chéo 3/4 phía trước-trái để khi 2 cánh tủ mở sang phải (145°) nhìn rõ cả bên trong lẫn mặt cánh
            defaultTarget.set(0.05, 0.0, 0);
            defaultCamPos.set(-1.55, 0.75, 3.15);
            camera.position.copy(defaultCamPos);
            controls.target.copy(defaultTarget);
            controls.minDistance = 0.8;
            controls.maxDistance = 6.0;
            controls.update();

            const optimizedRoot = new THREE.Group();

            // -----------------------------------------------------------------------------
            // THIẾT LẬP TRỤC BẢN LỀ ẢO (HINGE PIVOT) CHO TỪNG CÁNH TỦ (0° <-> 145°)
            // -----------------------------------------------------------------------------
            const doorRootToCtrl = new Map();
            for (const cfg of DOOR_CONFIGS) {
                let doorNode = null;
                const hingeNodes = [];

                root.traverse((node) => {
                    const name = node.name || '';
                    if (!doorNode && cfg.match.test(name)) {
                        doorNode = node;
                    }
                    if (cfg.hingeMatch && cfg.hingeMatch.test(name)) {
                        hingeNodes.push(node);
                    }
                });

                if (!doorNode) continue;

                // Tính vị trí trục bản lề (trung bình vị trí các bản lề HL044-2 tương ứng)
                const pivotWorldPos = new THREE.Vector3();
                if (hingeNodes.length > 0) {
                    const tmp = new THREE.Vector3();
                    for (const h of hingeNodes) {
                        h.getWorldPosition(tmp);
                        pivotWorldPos.add(tmp);
                    }
                    pivotWorldPos.divideScalar(hingeNodes.length);
                } else {
                    // Dự phòng: lấy mép phải của cánh tủ làm trục bản lề
                    const doorBox = new THREE.Box3().setFromObject(doorNode);
                    const doorCenter = doorBox.getCenter(new THREE.Vector3());
                    pivotWorldPos.set(doorBox.max.x, doorCenter.y, doorBox.max.z);
                }

                const hingePivot = new THREE.Group();
                hingePivot.name = `DoorPivot_${cfg.id}`;
                hingePivot.position.copy(pivotWorldPos);
                hingePivot.updateMatrixWorld(true);

                const pivotInvMatrix = hingePivot.matrixWorld.clone().invert();
                const doorCtrl = {
                    id: cfg.id,
                    label: cfg.label,
                    pivot: hingePivot,
                    rootNode: doorNode,
                    invMatrix: pivotInvMatrix,
                    isOpen: false,
                    currentAngle: 0,
                    targetAngle: 0,
                    openAngle: cfg.openAngle,
                    staticBuckets: new Map(),
                    interactiveBuckets: new Map(),
                    edgeGeometries: [],
                    doorMeshes: [],
                };

                doorControllers.push(doorCtrl);
                doorRootToCtrl.set(doorNode, doorCtrl);
                optimizedRoot.add(hingePivot);
            }

            function findDoorForObject(obj) {
                let curr = obj;
                while (curr) {
                    if (doorRootToCtrl.has(curr)) return doorRootToCtrl.get(curr);
                    curr = curr.parent;
                }
                return null;
            }

            // Gom nhóm để gộp mesh lẻ thành vài chục mesh duy nhất (giảm draw calls gấp 15-20 lần!)
            const staticBuckets = new Map();       // matKey -> { srcMat, geos: [] }
            const interactiveBuckets = new Map();  // groupNode -> Map(matKey -> { srcMat, rule, geos: [] })
            const edgeGeometries = [];
            const _localMatrix = new THREE.Matrix4();

            root.traverse((child) => {
                if (!child.isMesh || !child.geometry) return;
                // Bỏ qua multi-material phức tạp hiếm gặp -> lấy material đầu tiên
                const srcMat = Array.isArray(child.material) ? child.material[0] : child.material;
                const matKey = getMaterialBucketKey(srcMat);
                const keepUv = Boolean(srcMat && srcMat.map);

                const doorCtrl = findDoorForObject(child);
                const targetMatrix = doorCtrl
                    ? _localMatrix.multiplyMatrices(doorCtrl.invMatrix, child.matrixWorld)
                    : child.matrixWorld;

                // Tạo đường viền cạnh CAD (ngưỡng 35 độ) để gộp riêng cho thân tủ & từng cánh tủ
                const edgesGeo = new THREE.EdgesGeometry(child.geometry, 35);
                if (edgesGeo.attributes.position && edgesGeo.attributes.position.count > 0) {
                    edgesGeo.applyMatrix4(targetMatrix);
                    if (doorCtrl) {
                        doorCtrl.edgeGeometries.push(edgesGeo);
                    } else {
                        edgeGeometries.push(edgesGeo);
                    }
                } else {
                    edgesGeo.dispose();
                }

                const preparedGeo = prepareGeoForMerge(child.geometry, targetMatrix, keepUv);
                const matched = findMatchingRuleAndGroup(child);

                const targetInteractive = doorCtrl ? doorCtrl.interactiveBuckets : interactiveBuckets;
                const targetStatic = doorCtrl ? doorCtrl.staticBuckets : staticBuckets;

                if (matched) {
                    if (!targetInteractive.has(matched.groupNode)) {
                        targetInteractive.set(matched.groupNode, new Map());
                    }
                    const groupMap = targetInteractive.get(matched.groupNode);
                    if (!groupMap.has(matKey)) {
                        groupMap.set(matKey, { srcMat, rule: matched.rule, geos: [] });
                    }
                    groupMap.get(matKey).geos.push(preparedGeo);
                } else {
                    if (!targetStatic.has(matKey)) {
                        targetStatic.set(matKey, { srcMat, geos: [] });
                    }
                    targetStatic.get(matKey).geos.push(preparedGeo);
                }
            });

            // 1) Tạo các mesh tĩnh của thân tủ (khung tủ, máng dây, thanh DIN, domino...)
            for (const bucket of staticBuckets.values()) {
                const merged = mergeGeometries(bucket.geos, false);
                bucket.geos.forEach((g) => g.dispose());
                if (!merged) continue;
                const mesh = new THREE.Mesh(merged, toFastCadMaterial(bucket.srcMat));
                optimizedRoot.add(mesh);
            }

            // 2) Tạo các mesh khí cụ tương tác trên thân tủ
            for (const [groupNode, groupMap] of interactiveBuckets.entries()) {
                const groupMeshList = [];
                for (const bucket of groupMap.values()) {
                    const merged = mergeGeometries(bucket.geos, false);
                    bucket.geos.forEach((g) => g.dispose());
                    if (!merged) continue;
                    const mesh = new THREE.Mesh(merged, toFastCadMaterial(bucket.srcMat));
                    mesh.userData.plc3dGroup = groupNode;
                    mesh.userData.plc3dRule = bucket.rule;
                    optimizedRoot.add(mesh);
                    interactiveMeshes.push(mesh);
                    groupMeshList.push(mesh);
                }
                groupMeshesMap.set(groupNode, groupMeshList);
            }

            // 3) Tạo mesh & viền CAD riêng cho từng cánh tủ (gắn vào hingePivot để xoay mượt)
            for (const doorCtrl of doorControllers) {
                // Phần thân cánh tủ -> click vào sẽ đóng / mở cánh tủ
                for (const bucket of doorCtrl.staticBuckets.values()) {
                    const merged = mergeGeometries(bucket.geos, false);
                    bucket.geos.forEach((g) => g.dispose());
                    if (!merged) continue;
                    const mesh = new THREE.Mesh(merged, toFastCadMaterial(bucket.srcMat));
                    mesh.userData.plc3dDoor = doorCtrl;
                    doorCtrl.pivot.add(mesh);
                    interactiveMeshes.push(mesh);
                    doorCtrl.doorMeshes.push(mesh);
                }
                groupMeshesMap.set(doorCtrl, doorCtrl.doorMeshes);

                // Các khí cụ gắn trên cánh tủ (HMI, nút nhấn, công tắc) -> xoay theo cánh & vẫn click chọn được
                for (const [groupNode, groupMap] of doorCtrl.interactiveBuckets.entries()) {
                    const groupMeshList = [];
                    for (const bucket of groupMap.values()) {
                        const merged = mergeGeometries(bucket.geos, false);
                        bucket.geos.forEach((g) => g.dispose());
                        if (!merged) continue;
                        const mesh = new THREE.Mesh(merged, toFastCadMaterial(bucket.srcMat));
                        mesh.userData.plc3dGroup = groupNode;
                        mesh.userData.plc3dRule = bucket.rule;
                        doorCtrl.pivot.add(mesh);
                        interactiveMeshes.push(mesh);
                        groupMeshList.push(mesh);
                    }
                    groupMeshesMap.set(groupNode, groupMeshList);
                }

                // Viền CAD của cánh tủ -> gắn vào hingePivot để xoay theo cánh
                if (doorCtrl.edgeGeometries.length > 0) {
                    const mergedDoorEdges = mergeGeometries(doorCtrl.edgeGeometries, false);
                    doorCtrl.edgeGeometries.forEach((g) => g.dispose());
                    if (mergedDoorEdges) {
                        const doorEdgesObj = new THREE.LineSegments(mergedDoorEdges, edgeMaterial);
                        doorEdgesObj.raycast = () => {};
                        doorEdgesObj.visible = cadEdgesVisible;
                        doorCtrl.pivot.add(doorEdgesObj);
                    }
                }
            }

            scene.add(optimizedRoot);

            // 4) Gộp toàn bộ đường viền CAD thân tủ thành 1 LineSegments duy nhất
            if (edgeGeometries.length > 0) {
                const mergedGeo = mergeGeometries(edgeGeometries, false);
                edgeGeometries.forEach((g) => g.dispose());
                if (mergedGeo) {
                    mergedCadEdgesObj = new THREE.LineSegments(mergedGeo, edgeMaterial);
                    mergedCadEdgesObj.raycast = () => {};
                    mergedCadEdgesObj.visible = cadEdgesVisible;
                    scene.add(mergedCadEdgesObj);
                }
            }

            // Ẩn màn hình loading và vẽ khung hình đầu tiên
            if (loaderEl) loaderEl.classList.add('hidden');
            requestRender();
    };

    const onModelProgress = (xhr) => {
        if (loaderTextEl && xhr.total > 0) {
            const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
            loaderTextEl.textContent = `Đang tải mô hình Tủ điện 3D... (${pct}%)`;
        }
    };

    function loadModelWithFallback(index = 0) {
        if (index >= MODEL_URLS.length) {
            if (loaderTextEl) {
                loaderTextEl.innerHTML =
                    'Không tải được mô hình 3D.<br><small>Hãy kiểm tra lại file Cabinet-v1.glb hoặc chuyển sang chế độ Danh sách thẻ 2D.</small>';
            }
            return;
        }
        gltfLoader.load(
            MODEL_URLS[index],
            onModelLoaded,
            onModelProgress,
            (err) => {
                console.warn(`Không tìm thấy tại "${MODEL_URLS[index]}", thử đường dẫn dự phòng...`, err);
                loadModelWithFallback(index + 1);
            }
        );
    }

    loadModelWithFallback(0);

    // -------------------------------------------------------------------------------------
    // 4. BẮT SỰ KIỆN RÊ CHUỘT (HOVER) & CLICK CHỌN TỪNG KHÍ CỤ (RAYCASTING)
    // -------------------------------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    function updateHover(clientX, clientY) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(interactiveMeshes, false);

        if (hits.length > 0) {
            const hitMesh = hits[0].object;
            const groupNode = hitMesh.userData.plc3dGroup;
            const rule = hitMesh.userData.plc3dRule;
            const door = hitMesh.userData.plc3dDoor;

            if (rule && groupNode) {
                if (hoveredGroup !== groupNode) {
                    setGroupHighlight(hoveredGroup, false);
                    hoveredGroup = groupNode;
                    hoveredRule = rule;
                    hoveredDoor = null;
                    setGroupHighlight(hoveredGroup, true, 0.38);
                    requestRender();
                }

                host.classList.add('hovering-part');
                if (tooltipEl && tooltipTitleEl) {
                    tooltipTitleEl.textContent = rule.label;
                    if (tooltipSubEl) {
                        tooltipSubEl.textContent = 'Click để xem các Hãng & Dòng sản phẩm';
                    }
                    const wrapRect = wrapper.getBoundingClientRect();
                    let tx = clientX - wrapRect.left + 16;
                    let ty = clientY - wrapRect.top - 12;
                    if (tx + 240 > wrapRect.width) tx = clientX - wrapRect.left - 240;
                    if (ty < 48) ty = 48;
                    tooltipEl.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
                    tooltipEl.classList.add('visible');
                }
            } else if (door) {
                if (hoveredGroup !== door) {
                    setGroupHighlight(hoveredGroup, false);
                    hoveredGroup = door;
                    hoveredRule = null;
                    hoveredDoor = door;
                    setGroupHighlight(hoveredGroup, true, 0.14);
                    requestRender();
                }

                host.classList.add('hovering-part');
                if (tooltipEl) tooltipEl.classList.remove('visible');
            } else {
                clearHover();
            }
        } else {
            clearHover();
        }
    }

    function clearHover() {
        if (hoveredGroup) {
            setGroupHighlight(hoveredGroup, false);
            hoveredGroup = null;
            hoveredRule = null;
            hoveredDoor = null;
            requestRender();
        }
        host.classList.remove('hovering-part');
        if (tooltipEl) tooltipEl.classList.remove('visible');
    }

    let lastHoverTime = 0;
    renderer.domElement.addEventListener('pointermove', (e) => {
        if (e.buttons !== 0 || isOrbiting) {
            clearHover();
            return;
        }
        const now = performance.now();
        if (now - lastHoverTime < 40) return; // Giới hạn raycast 25 lần/giây cho mượt CPU
        lastHoverTime = now;
        updateHover(e.clientX, e.clientY);
    });

    renderer.domElement.addEventListener('pointerleave', clearHover);

    renderer.domElement.addEventListener('pointerdown', (e) => {
        pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    renderer.domElement.addEventListener('pointerup', (e) => {
        if (e.button !== 0) return;
        const dx = e.clientX - pointerDownPos.x;
        const dy = e.clientY - pointerDownPos.y;
        // Chỉ xem là Click chọn khí cụ nếu chuột di chuyển < 6px (không phải thao tác kéo xoay)
        if (Math.hypot(dx, dy) > 6) return;

        updateHover(e.clientX, e.clientY);
        if (hoveredDoor) {
            hoveredDoor.isOpen = !hoveredDoor.isOpen;
            hoveredDoor.targetAngle = hoveredDoor.isOpen ? hoveredDoor.openAngle : 0;
            requestRender();
        } else if (hoveredRule && typeof window.openCategoryFromDashboard === 'function') {
            const targetCategory = hoveredRule.category;
            clearHover();
            window.openCategoryFromDashboard(targetCategory);
        }
    });

    // -------------------------------------------------------------------------------------
    // 5. NÚT ĐIỀU KHIỂN: RESET GÓC NHÌN VỀ MẶC ĐỊNH (ICON HOME)
    // -------------------------------------------------------------------------------------
    if (btnReset) {
        btnReset.addEventListener('click', () => {
            camera.position.copy(defaultCamPos);
            controls.target.copy(defaultTarget);
            controls.update();
            requestRender();
        });
    }

    // -------------------------------------------------------------------------------------
    // 6. TỰ ĐỘNG CO GIÃN KHUNG 3D & VÒNG LẶP RENDER (CHỈ VẼ KHI CÓ THAY ĐỔI -> SIÊU MƯỢT)
    // -------------------------------------------------------------------------------------
    function resizeViewer() {
        const w = host.clientWidth;
        const h = host.clientHeight;
        if (w <= 0 || h <= 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
    }

    window.plc3dResize = resizeViewer;

    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(resizeViewer);
        ro.observe(host);
    } else {
        window.addEventListener('resize', resizeViewer);
    }

    function animate() {
        requestAnimationFrame(animate);
        if (wrapper.style.display === 'none') return;

        // Cập nhật góc xoay mượt mà cho các cánh tủ (giới hạn chặt 0° <-> 145°)
        let doorsAnimating = false;
        for (const door of doorControllers) {
            const diff = door.targetAngle - door.currentAngle;
            if (Math.abs(diff) > 0.0008) {
                door.currentAngle += diff * 0.12;
                const minAng = Math.min(0, door.openAngle);
                const maxAng = Math.max(0, door.openAngle);
                door.currentAngle = Math.max(minAng, Math.min(maxAng, door.currentAngle));
                door.pivot.rotation.y = door.currentAngle;
                doorsAnimating = true;
            } else if (door.currentAngle !== door.targetAngle) {
                door.currentAngle = door.targetAngle;
                door.pivot.rotation.y = door.currentAngle;
                doorsAnimating = true;
            }
        }

        const dampingActive = controls.update();
        if (needsRender || dampingActive || isOrbiting || doorsAnimating) {
            renderer.render(scene, camera);
            needsRender = false;
        }
    }
    animate();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPlc3DViewer);
} else {
    initPlc3DViewer();
}
