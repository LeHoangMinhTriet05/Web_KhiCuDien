// =========================================================================================
// [MỚI THÊM - MÔ HÌNH 3D PLC KIT] MODULE THREE.JS HIỂN THỊ & TƯƠNG TÁC TỦ PLC KIT 3D
// - Đọc trực tiếp file Layout3d/Assembly1_Draco.glb (có giải nén Draco)
// - Tự động vẽ đường viền kỹ thuật kiểu CAD (EdgesGeometry) giúp mô hình sắc nét
// - Rê chuột (Hover) làm sáng toàn bộ khối khí cụ + hiện tooltip tên khí cụ
// - Click vào từng khí cụ sẽ gọi openCategoryFromDashboard(...) để mở Hãng & Dòng sản phẩm
// =========================================================================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// -----------------------------------------------------------------------------------------
// 1. BẢNG ÁNH XẠ TÊN NODE TRONG FILE Assembly1_Draco.glb -> DANH MỤC TRÊN WEB
//    Lưu ý: Three.js GLTFLoader tự xóa dấu ":" và đổi dấu cách thành "_" khi load node
//    (VD: "Relay:1" -> "Relay1", "NXC-06-16-AC Contactor" -> "NXC-06-16-AC_Contactor"),
//    nên dùng RegExp (match) để khớp chính xác cả tên gốc lẫn tên sau khi Three.js chuẩn hóa.
// -----------------------------------------------------------------------------------------
const NODE_TO_CATEGORY_RULES = [
    // Tách riêng Contactor & Rơ-le nhiệt (cả 2 đều nằm trong contactor_TH:1..3)
    { match: /^NXC-06-16-AC/i, category: 'Contactor', label: 'Contactor' },
    { match: /^NXR-12-Thermal/i, category: 'Relay nhiệt', label: 'Relay nhiệt' },

    // Bộ điều khiển & giám sát
    { match: /fx5u-32m_a/i, category: 'PLC', label: 'PLC - Bộ điều khiển lập trình' },
    { match: /DOP-103BQ-103WQ/i, category: 'HMI', label: 'HMI - Màn hình giao diện' },
    { match: /e820-0_1k_a/i, category: 'Biến tần', label: 'Biến tần (Inverter)' },

    // Servo & Động cơ
    { match: /mr-j4-10arja_asm/i, category: 'Servo', label: 'Bộ điều khiển Servo (Driver)' },
    { match: /hk-kt053w_/i, category: 'Servo', label: 'Động cơ Servo' },
    { match: /2ik6a-sw2/i, category: 'Biến tần', label: 'Động cơ AC (Điều khiển qua Biến tần)' },

    // Đóng cắt & Bảo vệ
    { match: /EZC100B3060/i, category: 'MCCB', label: 'MCCB' },
    { match: /NXB-125/i, category: 'MCB', label: 'MCB' },

    // Điều khiển trung gian & thời gian (khớp cả thân + đế cắm)
    { match: /^Relay:?\d+$/i, category: 'Relay trung gian', label: 'Relay trung gian' },
    { match: /^Timer:?\d+$/i, category: 'Timer', label: 'Timer' },

    // Cảm biến
    { match: /CR18-8AO_CR18-8AC/i, category: 'Cảm biến tiệm cận', label: 'Cảm biến tiệm cận' },

    // Nút nhấn, Đèn báo, Dừng khẩn cấp & Công tắc xoay trên mặt tủ
    { match: /MCADID0005479/i, category: 'Công tắc (Selector)', label: 'Công tắc xoay (Selector Switch)' },
    { match: /SPRECHER-SCHUH-D7/i, category: 'Nút nhấn (Push)', label: 'Nút nhấn dừng khẩn cấp (E-Stop)' },
    { match: /XB7NA3331/i, category: 'Nút nhấn (Push)', label: 'Nút nhấn công nghiệp (Push Button)' },
];

const MODEL_URLS = ['Layout3d/Assembly1_Draco.glb', 'Assembly1_Draco.glb'];
const DRACO_DECODER_URL = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

function initPlc3DViewer() {
    const host = document.getElementById('plc3dCanvasHost');
    const wrapper = document.getElementById('plc3dViewportWrapper');
    const loaderEl = document.getElementById('plc3dLoader');
    const loaderTextEl = document.getElementById('plc3dLoaderText');
    const tooltipEl = document.getElementById('plc3dTooltip');
    const tooltipTitleEl = document.getElementById('plc3dTooltipTitle');
    const btnEdges = document.getElementById('btnPlc3dEdges');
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

    // Quản lý tương tác & viền CAD (gộp toàn bộ viền CAD vào 1 object duy nhất để giảm draw calls)
    const interactiveMeshes = [];
    const groupMeshesMap = new Map(); // groupNode -> [mesh, ...]
    let mergedCadEdgesObj = null;
    let cadEdgesVisible = true;
    let hoveredGroup = null;
    let hoveredRule = null;
    let needsRender = true;
    let isOrbiting = false;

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
    controls.addEventListener('change', requestRender);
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
                    return { groupNode: curr, rule };
                }
            }
            curr = curr.parent;
        }
        return null;
    }

    function setGroupHighlight(groupNode, enabled) {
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
                    mat.emissiveIntensity = 0.38;
                } else if (mat.userData._origEmissive) {
                    mat.emissive.copy(mat.userData._origEmissive);
                    mat.emissiveIntensity = mat.userData._origEmissiveIntensity;
                }
            }
        }
    }

    // -------------------------------------------------------------------------------------
    // 3. TẢI FILE Assembly1_Draco.glb & TỰ ĐỘNG VẼ VIỀN KỸ THUẬT KIỂU CAD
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

            // Đặt góc nhìn chéo 3/4 giống góc hiển thị trong phần mềm CAD (căn vừa khung hình)
            defaultTarget.set(0, 0.05, 0);
            defaultCamPos.set(-2.25, 1.45, 2.85);
            camera.position.copy(defaultCamPos);
            controls.target.copy(defaultTarget);
            controls.minDistance = 0.8;
            controls.maxDistance = 8.0;
            controls.update();

            // Gom nhóm để gộp ~810 mesh lẻ thành ~40-60 mesh duy nhất (giảm draw calls gấp 15-20 lần!)
            const staticBuckets = new Map();       // matKey -> { srcMat, geos: [] }
            const interactiveBuckets = new Map();  // groupNode -> Map(matKey -> { srcMat, rule, geos: [] })
            const edgeGeometries = [];

            root.traverse((child) => {
                if (!child.isMesh || !child.geometry) return;
                // Bỏ qua multi-material phức tạp hiếm gặp -> lấy material đầu tiên
                const srcMat = Array.isArray(child.material) ? child.material[0] : child.material;
                const matKey = getMaterialBucketKey(srcMat);
                const keepUv = Boolean(srcMat && srcMat.map);

                // Tạo đường viền cạnh CAD (ngưỡng 35 độ) để gộp vào 1 object duy nhất
                const edgesGeo = new THREE.EdgesGeometry(child.geometry, 35);
                if (edgesGeo.attributes.position && edgesGeo.attributes.position.count > 0) {
                    edgesGeo.applyMatrix4(child.matrixWorld);
                    edgeGeometries.push(edgesGeo);
                } else {
                    edgesGeo.dispose();
                }

                const preparedGeo = prepareGeoForMerge(child.geometry, child.matrixWorld, keepUv);
                const matched = findMatchingRuleAndGroup(child);

                if (matched) {
                    if (!interactiveBuckets.has(matched.groupNode)) {
                        interactiveBuckets.set(matched.groupNode, new Map());
                    }
                    const groupMap = interactiveBuckets.get(matched.groupNode);
                    if (!groupMap.has(matKey)) {
                        groupMap.set(matKey, { srcMat, rule: matched.rule, geos: [] });
                    }
                    groupMap.get(matKey).geos.push(preparedGeo);
                } else {
                    if (!staticBuckets.has(matKey)) {
                        staticBuckets.set(matKey, { srcMat, geos: [] });
                    }
                    staticBuckets.get(matKey).geos.push(preparedGeo);
                }
            });

            const optimizedRoot = new THREE.Group();

            // 1) Tạo các mesh tĩnh đã gộp (khung tủ, máng dây, thanh DIN, domino...)
            for (const bucket of staticBuckets.values()) {
                const merged = mergeGeometries(bucket.geos, false);
                bucket.geos.forEach((g) => g.dispose());
                if (!merged) continue;
                const mesh = new THREE.Mesh(merged, toFastCadMaterial(bucket.srcMat));
                optimizedRoot.add(mesh);
            }

            // 2) Tạo các mesh khí cụ tương tác đã gộp theo từng khí cụ (VD: 120 mesh Contactor -> ~3 mesh!)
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

            scene.add(optimizedRoot);

            // 3) Gộp toàn bộ đường viền CAD thành 1 LineSegments duy nhất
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
            loaderTextEl.textContent = `Đang tải mô hình PLC Kit 3D... (${pct}%)`;
        }
    };

    function loadModelWithFallback(index = 0) {
        if (index >= MODEL_URLS.length) {
            if (loaderTextEl) {
                loaderTextEl.innerHTML =
                    'Không tải được mô hình 3D.<br><small>Hãy kiểm tra lại file Assembly1_Draco.glb hoặc chuyển sang chế độ Danh sách thẻ 2D.</small>';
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

            if (hoveredGroup !== groupNode) {
                setGroupHighlight(hoveredGroup, false);
                hoveredGroup = groupNode;
                hoveredRule = rule;
                setGroupHighlight(hoveredGroup, true);
                requestRender();
            }

            host.classList.add('hovering-part');
            if (tooltipEl && tooltipTitleEl && rule) {
                tooltipTitleEl.textContent = rule.label;
                const wrapRect = wrapper.getBoundingClientRect();
                let tx = clientX - wrapRect.left + 16;
                let ty = clientY - wrapRect.top - 12;
                // Tránh tràn mép phải
                if (tx + 240 > wrapRect.width) tx = clientX - wrapRect.left - 240;
                if (ty < 48) ty = 48;
                tooltipEl.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
                tooltipEl.classList.add('visible');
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
        if (hoveredRule && typeof window.openCategoryFromDashboard === 'function') {
            const targetCategory = hoveredRule.category;
            clearHover();
            window.openCategoryFromDashboard(targetCategory);
        }
    });

    // -------------------------------------------------------------------------------------
    // 5. NÚT ĐIỀU KHIỂN: BẬT/TẮT VIỀN CAD & RESET GÓC NHÌN
    // -------------------------------------------------------------------------------------
    if (btnEdges) {
        btnEdges.addEventListener('click', () => {
            cadEdgesVisible = !cadEdgesVisible;
            if (mergedCadEdgesObj) {
                mergedCadEdgesObj.visible = cadEdgesVisible;
            }
            btnEdges.classList.toggle('active', cadEdgesVisible);
            btnEdges.textContent = cadEdgesVisible ? 'Viền CAD: Bật' : 'Viền CAD: Tắt';
            requestRender();
        });
    }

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
        const dampingActive = controls.update();
        if (needsRender || dampingActive || isOrbiting) {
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
