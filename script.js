const items = document.querySelectorAll('summary, li a');
const allDetails = document.querySelectorAll('details');
// đóng các thư mục nhỏ khi mở các thư mục lớn
allDetails.forEach(details => {
    details.addEventListener('toggle', function (){
        if (!this.open){
            this.querySelectorAll('details').forEach(child => {
                child.removeAttribute('open');
            });
        }
    });
});
items.forEach(item => {
    item.addEventListener('click', function (e) {
        e.stopPropagation();

        items.forEach(el => el.classList.remove('active-item'));
        this.classList.add('active-item');
        document.body.classList.add('has-active');
        if (this.tagName === 'SUMMARY'){
            const current = this.parentElement;
            allDetails.forEach(d => {
                if (!d.contains(current)){
                    d.removeAttribute('open');
                }
            });
        }
    });
});

// --- DỮ LIỆU HÌNH ẢNH & THÔNG SỐ ---

// [MỚI THÊM - KẾT NỐI SQL SERVER] Tự động kiểm tra kết nối tới api_sqlserver.php (nếu chạy qua localhost)
async function fetchSeriesFromSqlServerIfAvailable(seriesKey) {
    if (window.location.protocol === 'file:') return null;
    try {
        const res = await fetch('api_sqlserver.php?action=series&key=' + encodeURIComponent(seriesKey));
        if (!res.ok) return null;
        const json = await res.json();
        if (json && json.success && Array.isArray(json.images) && json.images.length > 0) {
            Data[seriesKey] = {
                images: json.images,
                specs: json.specs
            };
            return Data[seriesKey];
        }
    } catch (err) {
        // Nếu không chạy qua PHP/Apache thì dùng trực tiếp dữ liệu từ data.js
    }
    return null;
}
// =========================================================================
// ĐIỀU KHIỂN HIỂN THỊ NỘI DUNG BÊN PHẢI, SLIDER ẢNH & CÁC TÍNH NĂNG MỚI
// =========================================================================
let slideIndex = 1;
let currentModel = null;
let currentMode = 'cautao'; // [MỚI THÊM] Lưu trạng thái chế độ đang xem ('cautao' hoặc 'thongso')
let currentZoomScale = 1;   // [MỚI THÊM] Tỷ lệ phóng to ảnh trong Modal Lightbox

// [MỚI THÊM] Hàm trích xuất mã sản phẩm ngắn gọn của từng tấm ảnh để hiển thị trên Thumbnail & Nhãn góc trái
function getModelCodeForSlide(data, idxZeroBased) {
    if (!data || !data.images || !data.images[idxZeroBased]) return '';
    const rawSrc = data.images[idxZeroBased];
    let fileName = decodeURIComponent(rawSrc.split('/').pop().replace(/\.[^/.]+$/, ''));
    if (data.specs && Array.isArray(data.specs[0][0]) && data.specs[idxZeroBased]) {
        const codeRow = data.specs[idxZeroBased].find(r => r[0] === 'Mã sản phẩm');
        if (codeRow && codeRow[1]) {
            const codeOnly = codeRow[1].split(' - ')[0].trim();
            if (codeOnly) fileName = codeOnly;
        }
    } else if (fileName.startsWith('ENCODER (') || fileName === 'ENCODER') {
        const parts = rawSrc.split('/');
        if (parts.length >= 3) {
            const folder = decodeURIComponent(parts[parts.length - 2]);
            const shortName = folder.split(' ')[0];
            fileName = shortName + ' - ' + fileName;
        }
    }
    return fileName;
}

// Hàm hiển thị bảng thông số kỹ thuật theo từng ảnh
function renderSpecTable(data, idx) {
    if (!data || !data.specs || data.specs.length === 0) return;
    const currentSpecs = Array.isArray(data.specs[0][0])
        ? (data.specs[idx - 1] || data.specs[0])
        : data.specs;
    const specTable = document.getElementById('specTable');
    specTable.innerHTML = '<tr><th>Đặc tính kỹ thuật</th><th>Thông số chi tiết</th></tr>' +
        currentSpecs.map(row => `<tr><td>${row[0]}</td><td>${row[1]}</td></tr>`).join('');
}

// [NÂNG CẤP - MỤC 2, 3, 4] Hàm hiển thị thông tin dòng sản phẩm khi chọn từ cây thư mục hoặc ô tìm kiếm
function show_info(model, mode, initialSlideIdx = 1, skipSqlFetch = false) {
    const data = Data[model];
    if (!data) return;
    currentModel = model;
    currentMode = mode || 'cautao';

    // [MỚI THÊM - KẾT NỐI SQL SERVER] Nếu chạy qua localhost, tự động đồng bộ dữ liệu mới nhất từ TRIET\SQLEXPRESS
    if (!skipSqlFetch) {
        fetchSeriesFromSqlServerIfAvailable(model).then(freshData => {
            if (freshData && currentModel === model) {
                show_info(model, currentMode, slideIndex, true);
            }
        });
    }

    // Đóng menu danh mục nếu đang mở
    closeCategoryDropdown();

    // [MỚI THÊM - MỤC 3] Ẩn màn hình Trang chủ Dashboard khi bắt đầu xem thiết bị
    const dashboardEl = document.getElementById('welcomeDashboard');
    if (dashboardEl) dashboardEl.style.display = 'none';

    // Render danh sách ảnh chính và các chấm tròn (dots)
    const slidesWrapper = document.getElementById('slidesWrapper');
    const dotsWrapper = document.getElementById('dotsWrapper');
    slidesWrapper.innerHTML = data.images.map(src => `<div class="slide"><img src="${src}" alt="${model}"></div>`).join('');
    dotsWrapper.innerHTML = data.images.map((_, idx) => `<span class="dot" onclick="currentSlide(${idx + 1})"></span>`).join('');

    // [MỚI THÊM - MỤC 4] Render dải ảnh thu nhỏ (Thumbnail Strip) kèm tên mã sản phẩm bên dưới
    const thumbsWrapper = document.getElementById('thumbsWrapper');
    if (thumbsWrapper) {
        thumbsWrapper.innerHTML = data.images.map((src, idx) => {
            const shortCode = getModelCodeForSlide(data, idx);
            return `
                <div class="thumb-item" onclick="currentSlide(${idx + 1})" title="${shortCode}">
                    <img src="${src}" alt="${shortCode}" loading="lazy">
                    <span class="thumb-label">${shortCode}</span>
                </div>
            `;
        }).join('');
    }

    // Hiển thị khung nội dung chính
    document.getElementById('noiDung').style.display = 'flex';

    // [MỚI THÊM - MỤC 4] Cập nhật trạng thái nút chuyển đổi nhanh Cấu tạo / Thông số kỹ thuật
    setViewMode(currentMode);

    // [MỚI THÊM - MỤC 2] Cập nhật thanh đường dẫn vị trí (Breadcrumb)
    updateBreadcrumb(model);

    slideIndex = initialSlideIdx;
    showSlide(slideIndex);
}

// [MỚI THÊM - MỤC 4] Hàm chuyển đổi nhanh giữa chế độ "Cấu tạo" và "Thông số kỹ thuật" ngay trên khung phải
function setViewMode(mode) {
    currentMode = mode;
    const specBox = document.getElementById('bangThongSo');
    const btnCauTao = document.getElementById('btnModeCauTao');
    const btnThongSo = document.getElementById('btnModeThongSo');

    if (specBox) {
        specBox.style.display = (mode === 'thongso') ? 'block' : 'none';
    }
    if (btnCauTao && btnThongSo) {
        btnCauTao.classList.toggle('active', mode === 'cautao');
        btnThongSo.classList.toggle('active', mode === 'thongso');
    }
}

// [MỚI THÊM - MỤC 2] Lưu danh sách các thẻ <summary> tương ứng với từng cấp trên thanh Breadcrumb
let currentBreadcrumbSummaries = [];

// [MỚI THÊM - MỤC 2] Hàm tự động dò nhánh cây thư mục để tạo đường dẫn Breadcrumb có thể click từng cấp
function updateBreadcrumb(model) {
    const bcTextEl = document.getElementById('breadcrumbText');
    if (!bcTextEl) return;

    // Tìm thẻ <a> trong cây thư mục có chứa mã model này
    const targetLink = Array.from(document.querySelectorAll('.sidebar li a')).find(a => {
        const onclickAttr = a.getAttribute('onclick') || '';
        return onclickAttr.includes(`'${model}'`);
    });

    currentBreadcrumbSummaries = [];

    if (targetLink) {
        const pathNodes = [];
        let curr = targetLink.parentElement;
        while (curr && !curr.classList.contains('sidebar')) {
            if (curr.tagName === 'DETAILS') {
                const sum = curr.querySelector(':scope > summary');
                if (sum && sum.textContent.trim() !== 'KHÍ CỤ ĐIỆN') {
                    pathNodes.unshift(sum);
                }
            }
            curr = curr.parentElement;
        }
        currentBreadcrumbSummaries = pathNodes;
        bcTextEl.innerHTML = pathNodes.map((sumEl, i) => {
            const label = sumEl.textContent.trim();
            const isLast = (i === pathNodes.length - 1);
            const cls = isLast ? 'bc-item bc-current' : 'bc-item';
            return `<span class="${cls}" onclick="navigateBreadcrumb(${i})" title="Mở cây thư mục tại: ${label}">${label}</span>`;
        }).join(' <span class="bc-sep">›</span> ');
    } else {
        bcTextEl.innerHTML = `<strong class="bc-current">${model}</strong>`;
    }
}

// Khi click vào "Trang chủ" trên thanh Breadcrumb: về giao diện Dashboard và thu gọn các nhánh con
function navigateBreadcrumbHome() {
    closeCategoryDropdown();
    resetToRootDashboard();
    showWelcomeDashboard();
    collapseAllTree();
}

// Khi click vào bất kỳ cấp nào trên thanh Breadcrumb:
function navigateBreadcrumb(idx) {
    if (idx === 0) {
        navigateBreadcrumbHome();
        return;
    }
    const targetSummary = currentBreadcrumbSummaries[idx];
    if (!targetSummary) return;
    const targetDetails = targetSummary.parentElement;
    if (targetDetails && targetDetails.tagName === 'DETAILS') {
        const directLinks = targetDetails.querySelectorAll(':scope > ul > li > a');
        if (directLinks.length > 0) {
            const m = directLinks[0].getAttribute('onclick').match(/show_info\('([^']+)'/);
            if (m) show_info(m[1], 'thongso');
        } else {
            drillDownToDetails(targetDetails, true);
        }
    }
}

// Khi click nút "‹ Danh mục" ở thanh toolbar của màn hình chi tiết:
function backToDashboardCatalog() {
    if (currentBreadcrumbSummaries.length >= 2) {
        const parentSummary = currentBreadcrumbSummaries[currentBreadcrumbSummaries.length - 2];
        if (parentSummary && parentSummary.parentElement) {
            drillDownToDetails(parentSummary.parentElement, true);
            return;
        }
    }
    resetToRootDashboard();
    showWelcomeDashboard();
}

function changeSlide(n) {
    showSlide(slideIndex += n);
}

function currentSlide(n) {
    showSlide(slideIndex = n);
}

function showSlide(n) {
    let slides = document.getElementsByClassName("slide");
    let dots = document.getElementsByClassName("dot");
    let thumbs = document.getElementsByClassName("thumb-item");
    if (slides.length === 0) return;
    if (n > slides.length) { slideIndex = 1; }
    if (n < 1) { slideIndex = slides.length; }
    for (let i = 0; i < slides.length; i++) {
        slides[i].style.display = "none";
    }
    for (let i = 0; i < dots.length; i++) {
        dots[i].classList.remove("active");
    }
    // [MỚI THÊM - MỤC 4] Đồng bộ trạng thái active cho dải ảnh thu nhỏ (Thumbnail) và tự cuộn vào vùng nhìn
    for (let i = 0; i < thumbs.length; i++) {
        thumbs[i].classList.remove("active");
    }

    slides[slideIndex - 1].style.display = "block";
    if (dots[slideIndex - 1]) dots[slideIndex - 1].classList.add("active");
    if (thumbs[slideIndex - 1]) {
        thumbs[slideIndex - 1].classList.add("active");
        thumbs[slideIndex - 1].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }

    // Cập nhật tên dòng / tên file ảnh lên góc trái banner
    const titleEl = document.getElementById('slideImageTitle');
    const counterEl = document.getElementById('slideCounter');
    const specHeaderEl = document.getElementById('specHeaderTitle');
    const data = Data[currentModel];

    if (titleEl && data && data.images && data.images[slideIndex - 1]) {
        const fileName = getModelCodeForSlide(data, slideIndex - 1);
        titleEl.textContent = fileName;
        titleEl.style.display = 'block';

        // [MỚI THÊM - MỤC 4] Cập nhật tiêu đề bảng thông số theo mã đang chọn
        if (specHeaderEl) {
            specHeaderEl.textContent = `THÔNG SỐ KỸ THUẬT: ${fileName}`;
        }
    } else if (titleEl) {
        titleEl.style.display = 'none';
    }

    // [MỚI THÊM - MỤC 4] Cập nhật bộ đếm số thứ tự ảnh ở góc phải trên
    if (counterEl && data && data.images) {
        counterEl.textContent = `${slideIndex} / ${data.images.length} ảnh`;
    }

    renderSpecTable(Data[currentModel], slideIndex);
}

// =========================================================================
// [MỚI THÊM] ĐIỀU KHIỂN TRUY CẬP NHANH ĐA CẤP (DRILL-DOWN CATALOG)
// Cho phép click từ 17 Danh mục -> Danh sách Hãng -> Danh sách Series -> Chi tiết
// =========================================================================
let initialRootGridHTML = '';
let drillDownHistory = [];

const ROOT_CATEGORY_IMAGES = {
    'PLC': 'Picture/PLC/Siemens/S7-1200/CPU (1211C, 1212C, 1214C, 1215C...)/3RK7243-2AA30-0XB0.jpg',
    'HMI': 'Picture/HMI/Delta/DOP-100/DOP-103BQ 4.3inch.jpg',
    'Biến tần': 'Picture/BienTan/ABB/ACS580 Series/ACS580-01-018A-4.jpg',
    'Servo': 'Picture/Servo/Mitsubishi/Dong_Co/HA Series/HA-LP15K24.jpg',
    'MCB': 'Picture/MCB/Schneider/1P/A9F74106 1P 6A.jpg',
    'MCCB': 'Picture/MCCB/Mitsubishi/3P/Mitsubishi-MCCB 3P 100A.jpg',
    'RCCB': 'Picture/RCCB/Schneider/Acti9 iID & iIDK 2P (1P+N)/30mA/A9R11291 2P 100A 30mA.jpg',
    'RCBO': 'Picture/RCBO/Schneider/Acti9/30mA/A9D31606 1P+N 6A 30mA.jpg',
    'Contactor': 'Picture/Contactor/Schneider/EasyPact TVS (LC1E)/LC1E50F7 50A 110V.jpg',
    'Relay trung gian': 'Picture/Relay-TrungGian/Omron/G2R Series (5-8 Chan Dep Mong)/G2R-1-S AC110 (5 chân dẹp).jpg',
    'Relay nhiệt': 'Picture/Relay-Nhiet/Mitsubishi/TH-N Series (Lắp Contactor S-N)/TH-N12 - TH-N20/TH-N120 (34-50A).jpg',
    'Timer': 'Picture/Timer/Omron/DH48S Series (Digital Key-Set)/DH48S-1Z.jpg',
    'Nút nhấn (Push)': 'Picture/Nut_Nhan/Nut_Nhan_Tu_Giu/Schneider/XA2 Series Ø22/XA2EH011-22MM.jpg',
    'Công tắc (Selector)': 'Picture/CongTac/Schneider/Ø22/Schneider-Switch 22MM.jpg',
    'Đèn báo': 'Picture/DenBao/Schneider/XA2 Series (Ø22)/XA2EVM4LC-Do-220V.jpg',
    'Cảm biến tiệm cận': 'Picture/CamBienTiemCan/Autonics/PR Series/2MM/PR08-2DN 2MM.jpg',
    'Cảm biến lưu lượng': 'Picture/CamBienLuuLuong/Keyence/FD Series/FD-G125.jpg',
    'Encoder': 'Picture/Encoder/Omron/E6B2-C Series/E6B2-CWZ6C (NPN)/E6B2-CWZ6C (1000PR).jpg'
};

function getRepresentativeImageForDetails(detailsEl, summaryName) {
    if (summaryName && ROOT_CATEGORY_IMAGES[summaryName]) {
        return ROOT_CATEGORY_IMAGES[summaryName];
    }
    const links = detailsEl.querySelectorAll('li a[onclick*="show_info"]');
    for (let i = 0; i < links.length; i++) {
        const match = (links[i].getAttribute('onclick') || '').match(/show_info\('([^']+)'/);
        if (match && Data[match[1]] && Data[match[1]].images && Data[match[1]].images.length > 0) {
            return Data[match[1]].images[0];
        }
    }
    return 'Picture/PLC/Siemens/S7-1200/CPU (1211C, 1212C, 1214C, 1215C...)/3RK7243-2AA30-0XB0.jpg';
}

function countStatsInDetails(detailsEl) {
    const seenKeys = new Set();
    let imagesCount = 0;
    const links = detailsEl.querySelectorAll('li a[onclick*="show_info"]');
    links.forEach(a => {
        const match = (a.getAttribute('onclick') || '').match(/show_info\('([^']+)'/);
        if (match && !seenKeys.has(match[1])) {
            seenKeys.add(match[1]);
            if (Data[match[1]] && Data[match[1]].images) {
                imagesCount += Data[match[1]].images.length;
            }
        }
    });
    return { seriesCount: seenKeys.size, imagesCount: imagesCount };
}

function showWelcomeDashboard() {
    const dashboardEl = document.getElementById('welcomeDashboard');
    const noiDungEl = document.getElementById('noiDung');
    if (noiDungEl) noiDungEl.style.display = 'none';
    if (dashboardEl) dashboardEl.style.display = 'flex';
}

function collapseAllTree() {
    const rootDetails = document.querySelector('.sidebar > details');
    allDetails.forEach(d => {
        if (d !== rootDetails) d.removeAttribute('open');
    });
    if (rootDetails) rootDetails.setAttribute('open', '');
    document.body.classList.remove('has-active');
    items.forEach(el => el.classList.remove('active-item'));
}

// Trạng thái chế độ hiển thị trang chủ ('3d' hoặc '2d')
let dashboardRootMode = '3d';

function setDashboardRootMode(mode) {
    dashboardRootMode = (mode === '2d') ? '2d' : '3d';
    const wrapper3d = document.getElementById('plc3dViewportWrapper');
    const grid = document.getElementById('dashboardCategoryGrid');
    const btn3d = document.getElementById('btnDashMode3D');
    const btn2d = document.getElementById('btnDashMode2D');
    const sectionTitle = document.getElementById('dashboardSectionTitleText');
    const sectionHint = document.getElementById('dashboardSectionHint');

    if (btn3d) btn3d.classList.toggle('active', dashboardRootMode === '3d');
    if (btn2d) btn2d.classList.toggle('active', dashboardRootMode === '2d');

    // Chỉ áp dụng ẩn/hiện 3D khi đang ở màn hình gốc (chưa drill-down vào danh mục)
    if (drillDownHistory.length === 0) {
        const titleLeft = document.getElementById('dashboardTitleLeft');
        if (titleLeft) titleLeft.style.display = 'none';
        if (wrapper3d) wrapper3d.style.display = (dashboardRootMode === '3d') ? 'flex' : 'none';
        if (grid) grid.style.display = (dashboardRootMode === '2d') ? 'grid' : 'none';
        if (sectionTitle) sectionTitle.textContent = '';
        if (sectionHint) {
            sectionHint.textContent = '';
            sectionHint.style.display = 'none';
        }
        if (dashboardRootMode === '3d' && window.plc3dResize) {
            requestAnimationFrame(() => window.plc3dResize());
        }
    }
}

function resetToRootDashboard() {
    drillDownHistory = [];
    const navBar = document.getElementById('dashboardNavBar');
    if (navBar) navBar.style.display = 'none';
    const viewSwitch = document.getElementById('dashboardViewSwitch');
    if (viewSwitch) viewSwitch.style.display = 'inline-flex';
    const grid = document.getElementById('dashboardCategoryGrid');
    if (grid && initialRootGridHTML) {
        grid.innerHTML = initialRootGridHTML;
    }
    setDashboardRootMode(dashboardRootMode);
    document.body.classList.remove('has-active');
    items.forEach(el => el.classList.remove('active-item'));
}

function drillDownToDetails(detailsEl, pushHistory = true) {
    closeCategoryDropdown();
    if (!detailsEl) return;
    showWelcomeDashboard();

    // Ẩn khung 3D và hiện lưới thẻ Hãng/Dòng khi đã chọn 1 danh mục
    const wrapper3d = document.getElementById('plc3dViewportWrapper');
    const viewSwitch = document.getElementById('dashboardViewSwitch');
    const gridEl = document.getElementById('dashboardCategoryGrid');
    const titleLeftEl = document.getElementById('dashboardTitleLeft');
    const hintEl = document.getElementById('dashboardSectionHint');
    if (wrapper3d) wrapper3d.style.display = 'none';
    if (viewSwitch) viewSwitch.style.display = 'none';
    if (gridEl) gridEl.style.display = 'grid';
    if (titleLeftEl) titleLeftEl.style.display = 'flex';
    if (hintEl) hintEl.style.display = '';

    const summaryText = (detailsEl.querySelector(':scope > summary') || {}).textContent || '';
    const cleanTitle = summaryText.trim();

    if (pushHistory) {
        if (drillDownHistory.length === 0 || drillDownHistory[drillDownHistory.length - 1].detailsEl !== detailsEl) {
            drillDownHistory.push({ title: cleanTitle, detailsEl: detailsEl });
        }
    }

    // Mở cây thư mục bên trái đồng bộ đúng nhánh:
    allDetails.forEach(d => {
        if (!detailsEl.contains(d) && !d.contains(detailsEl)) {
            d.removeAttribute('open');
        }
    });
    let curr = detailsEl;
    while (curr && curr.tagName !== 'BODY') {
        if (curr.tagName === 'DETAILS') curr.setAttribute('open', '');
        curr = curr.parentElement;
    }
    detailsEl.setAttribute('open', '');

    items.forEach(el => el.classList.remove('active-item'));
    const summaryEl = detailsEl.querySelector(':scope > summary');
    if (summaryEl) {
        summaryEl.classList.add('active-item');
        if (summaryEl.offsetParent !== null) summaryEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    document.body.classList.add('has-active');

    // Lấy các thẻ con trực tiếp của nhánh này
    const childDetails = Array.from(detailsEl.querySelectorAll(':scope > ul > li > details'));
    const grid = document.getElementById('dashboardCategoryGrid');

    if (childDetails.length === 0) {
        const directLink = detailsEl.querySelector('li a[onclick*="show_info"]');
        if (directLink) {
            const m = directLink.getAttribute('onclick').match(/show_info\('([^']+)'/);
            if (m) { openSeriesFromDashboard(m[1]); return; }
        }
    }

    const isSeriesList = childDetails.some(c => c.querySelectorAll(':scope > ul > li > a').length > 0);

    const cardsHtml = childDetails.map((child, idx) => {
        const title = (child.querySelector(':scope > summary') || {}).textContent.trim();
        const directLinks = child.querySelectorAll(':scope > ul > li > a');

        if (directLinks.length > 0) {
            // Thẻ này là dòng Series!
            const m = directLinks[0].getAttribute('onclick').match(/show_info\('([^']+)'/);
            const modelKey = m ? m[1] : '';
            const entry = Data[modelKey];
            const imgSrc = (entry && entry.images && entry.images[0]) || getRepresentativeImageForDetails(child, title);
            const safeKey = modelKey.replace(/'/g, "\\'");
            return `
                <div class="cat-card" onclick="openSeriesFromDashboard('${safeKey}')">
                    <div class="cat-img-box">
                        <img src="${imgSrc}" alt="${title}" loading="lazy">
                    </div>
                    <div class="cat-title-bar">
                        <h4>${title}</h4>
                    </div>
                </div>
            `;
        } else {
            // Thẻ này là Hãng hoặc Phân loại (ví dụ: Delta, Siemens, Keyence...)
            const imgSrc = getRepresentativeImageForDetails(child, title);
            if (!child.id) child.id = 't_node_' + Math.random().toString(36).substr(2, 9);
            return `
                <div class="cat-card" onclick="drillDownDashboardById('${child.id}')">
                    <div class="cat-img-box">
                        <img src="${imgSrc}" alt="${title}" loading="lazy">
                    </div>
                    <div class="cat-title-bar">
                        <h4>${title}</h4>
                    </div>
                </div>
            `;
        }
    }).join('');

    if (grid) grid.innerHTML = cardsHtml;

    // Cập nhật Breadcrumb & Nút quay lại trên Dashboard
    const navBar = document.getElementById('dashboardNavBar');
    const navBreadcrumb = document.getElementById('dashBreadcrumb');
    const sectionTitle = document.getElementById('dashboardSectionTitleText');
    const sectionHint = document.getElementById('dashboardSectionHint');

    if (navBar) navBar.style.display = 'flex';
    if (navBreadcrumb) {
        let bcHtml = `<span class="dash-crumb-link" onclick="resetToRootDashboard()">Trang chủ</span>`;
        drillDownHistory.forEach((h, i) => {
            bcHtml += ` <span class="dash-crumb-sep">›</span> `;
            if (i === drillDownHistory.length - 1) {
                bcHtml += `<span class="dash-crumb-current">${h.title}</span>`;
            } else {
                bcHtml += `<span class="dash-crumb-link" onclick="jumpToHistoryIndex(${i})">${h.title}</span>`;
            }
        });
        navBreadcrumb.innerHTML = bcHtml;
    }

    if (sectionTitle) {
        sectionTitle.textContent = isSeriesList
            ? `DANH SÁCH DÒNG SẢN PHẨM (SERIES): ${cleanTitle.toUpperCase()}`
            : `DANH SÁCH HÃNG SẢN XUẤT: ${cleanTitle.toUpperCase()}`;
    }
    if (sectionHint) {
        sectionHint.textContent = isSeriesList
            ? 'Bấm vào một Series cụ thể để mở hình ảnh cấu tạo, thông số kỹ thuật và phóng to'
            : 'Bấm vào một hãng để xem các dòng Series tương ứng';
    }
}

function drillDownDashboardById(nodeId) {
    const targetEl = document.getElementById(nodeId);
    if (targetEl) drillDownToDetails(targetEl, true);
}

function drillUpDashboard() {
    if (drillDownHistory.length <= 1) {
        resetToRootDashboard();
        return;
    }
    drillDownHistory.pop();
    const prev = drillDownHistory[drillDownHistory.length - 1];
    drillDownToDetails(prev.detailsEl, false);
}

function jumpToHistoryIndex(historyIndex) {
    if (historyIndex < 0 || historyIndex >= drillDownHistory.length) return;
    drillDownHistory = drillDownHistory.slice(0, historyIndex + 1);
    const target = drillDownHistory[drillDownHistory.length - 1];
    drillDownToDetails(target.detailsEl, false);
}

// Khi bấm vào 1 trong 17 thẻ danh mục trên màn hình Dashboard:
function openCategoryFromDashboard(summaryName) {
    const targetSummary = Array.from(document.querySelectorAll('.sidebar summary')).find(
        s => s.textContent.trim().toLowerCase() === summaryName.toLowerCase() ||
             s.textContent.trim().toLowerCase().startsWith(summaryName.toLowerCase())
    );
    if (targetSummary && targetSummary.parentElement) {
        drillDownToDetails(targetSummary.parentElement, true);
    }
}

// Khi bấm vào một Series cụ thể từ lưới thẻ:
function openSeriesFromDashboard(modelKey) {
    const targetLink = Array.from(document.querySelectorAll('.sidebar li a')).find(a => {
        const onclickAttr = a.getAttribute('onclick') || '';
        return onclickAttr.includes(`'${modelKey}'`) && onclickAttr.includes(`'thongso'`);
    });

    if (targetLink) {
        allDetails.forEach(d => d.removeAttribute('open'));
        let curr = targetLink.parentElement;
        while (curr && curr.tagName !== 'BODY') {
            if (curr.tagName === 'DETAILS') curr.setAttribute('open', '');
            curr = curr.parentElement;
        }
        items.forEach(el => el.classList.remove('active-item'));
        targetLink.classList.add('active-item');
        document.body.classList.add('has-active');
        if (targetLink.offsetParent !== null) targetLink.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    show_info(modelKey, 'thongso');
}

// =========================================================================
// [MỚI THÊM - MỤC 2] TÌM KIẾM NHANH TOÀN CỤC (INSTANT SEARCH)
// Tự động lập chỉ mục toàn bộ 401 dòng Series và hàng nghìn mã thiết bị trong Data
// =========================================================================
let searchIndex = [];

function buildSearchIndex() {
    searchIndex = [];
    let totalImagesCount = 0;

    // Map từng key với đường dẫn thư mục trên Sidebar
    const keyToBreadcrumbMap = {};
    document.querySelectorAll('.sidebar li a').forEach(a => {
        const onclickAttr = a.getAttribute('onclick') || '';
        const m = onclickAttr.match(/show_info\('([^']+)'/);
        if (m && !keyToBreadcrumbMap[m[1]]) {
            const parts = [];
            let curr = a.parentElement;
            while (curr && !curr.classList.contains('sidebar')) {
                if (curr.tagName === 'DETAILS') {
                    const s = curr.querySelector(':scope > summary');
                    if (s && s.textContent.trim() !== 'KHÍ CỤ ĐIỆN') {
                        parts.unshift(s.textContent.trim());
                    }
                }
                curr = curr.parentElement;
            }
            keyToBreadcrumbMap[m[1]] = parts.join(' › ');
        }
    });

    Object.keys(Data).forEach(key => {
        const entry = Data[key];
        if (!entry || !entry.images) return;
        const pathLabel = keyToBreadcrumbMap[key] || key;
        totalImagesCount += entry.images.length;

        // Thêm mục tìm kiếm cấp Series
        searchIndex.push({
            type: 'series',
            key: key,
            slideIdx: 1,
            title: pathLabel.split(' › ').pop() || key,
            path: pathLabel,
            count: entry.images.length,
            searchStr: (pathLabel + ' ' + key).toLowerCase()
        });

        // Thêm từng mã model cụ thể trong Series
        entry.images.forEach((imgSrc, idx) => {
            const modelCode = getModelCodeForSlide(entry, idx);
            let desc = '';
            if (entry.specs && Array.isArray(entry.specs[0][0]) && entry.specs[idx]) {
                const row0 = entry.specs[idx][0];
                if (row0 && row0[1]) desc = row0[1];
            }
            searchIndex.push({
                type: 'model',
                key: key,
                slideIdx: idx + 1,
                title: modelCode,
                path: pathLabel,
                thumb: imgSrc,
                searchStr: (modelCode + ' ' + desc + ' ' + pathLabel).toLowerCase()
            });
        });
    });

    // Cập nhật con số thống kê thực tế lên màn hình Dashboard
    const statSeriesEl = document.getElementById('statSeries');
    const statModelsEl = document.getElementById('statModels');
    if (statSeriesEl) statSeriesEl.textContent = Object.keys(Data).length.toLocaleString('vi-VN');
    if (statModelsEl) statModelsEl.textContent = totalImagesCount.toLocaleString('vi-VN');
}

function selectSearchResult(key, slideIdx) {
    const dropdown = document.getElementById('searchResultsDropdown');
    if (dropdown) dropdown.style.display = 'none';

    // Mở nhánh cây tương ứng bên Sidebar
    const targetLink = Array.from(document.querySelectorAll('.sidebar li a')).find(a => {
        const onclickAttr = a.getAttribute('onclick') || '';
        return onclickAttr.includes(`'${key}'`) && onclickAttr.includes(`'thongso'`);
    });

    if (targetLink) {
        allDetails.forEach(d => d.removeAttribute('open'));
        let curr = targetLink.parentElement;
        while (curr && curr.tagName !== 'BODY') {
            if (curr.tagName === 'DETAILS') curr.setAttribute('open', '');
            curr = curr.parentElement;
        }
        items.forEach(el => el.classList.remove('active-item'));
        targetLink.classList.add('active-item');
        document.body.classList.add('has-active');
        if (targetLink.offsetParent !== null) targetLink.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // Mở ngay ảnh & bảng thông số kỹ thuật của mã vừa tìm được
    show_info(key, 'thongso', slideIdx);
}

function clearSearchInput() {
    const input = document.getElementById('treeSearchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    const dropdown = document.getElementById('searchResultsDropdown');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (clearBtn) clearBtn.style.display = 'none';
    if (dropdown) dropdown.style.display = 'none';
}

// =========================================================================
// [MỚI THÊM - MỤC 4] ĐIỀU KHIỂN MODAL PHÓNG TO ẢNH (LIGHTBOX ZOOM)
// =========================================================================
function openZoomModal() {
    if (!currentModel || !Data[currentModel]) return;
    const data = Data[currentModel];
    const imgSrc = data.images[slideIndex - 1];
    if (!imgSrc) return;

    const modal = document.getElementById('imageZoomModal');
    const modalImg = document.getElementById('zoomModalImg');
    const modalTitle = document.getElementById('zoomModalTitle');

    currentZoomScale = 1;
    modalImg.style.transform = `scale(${currentZoomScale})`;
    modalImg.src = imgSrc;
    modalTitle.textContent = `${getModelCodeForSlide(data, slideIndex - 1)} (${slideIndex}/${data.images.length})`;
    modal.style.display = 'flex';
}

function closeZoomModal(e) {
    const modal = document.getElementById('imageZoomModal');
    if (modal) modal.style.display = 'none';
}

function adjustZoom(delta) {
    currentZoomScale = Math.min(3.5, Math.max(0.5, currentZoomScale + delta));
    const modalImg = document.getElementById('zoomModalImg');
    if (modalImg) modalImg.style.transform = `scale(${currentZoomScale})`;
}

function resetZoom() {
    currentZoomScale = 1;
    const modalImg = document.getElementById('zoomModalImg');
    if (modalImg) modalImg.style.transform = 'scale(1)';
}

// =========================================================================
// [MỚI THÊM] MENU DROPDOWN 2 CỘT "DANH MỤC THIẾT BỊ" (ĐỌC TỰ ĐỘNG TỪ CÂY GỐC)
// Cột trái: 5 nhóm thiết bị chính | Cột phải: Chỉ hiện các khí cụ (không hiện hãng)
// =========================================================================
const CATEGORY_GROUP_DISPLAY_NAMES = {
    'BỘ ĐIỀU KHIỂN TRUNG TÂM & GIÁM SÁT': 'Bộ điều khiển trung tâm & Giám sát',
    'KHÍ CỤ ĐIỆN ĐÓNG CẮT VÀ BẢO VỆ': 'Khí cụ điện đóng cắt và bảo vệ',
    'KHÍ CỤ ĐIỆN ĐIỀU KHIỂN': 'Khí cụ điện điều khiển',
    'CƠ CẤU CHẤP HÀNH': 'Cơ cấu chấp hành',
    'THIẾT BỊ ĐẦU VÀO & CẢM BIẾN': 'Thiết bị đầu vào & Cảm biến'
};

let megaMenuGroupsData = [];
let activeMegaGroupIndex = 0;

function formatGroupDisplayName(rawName) {
    const key = (rawName || '').trim().toUpperCase();
    return CATEGORY_GROUP_DISPLAY_NAMES[key] || (rawName || '').trim();
}

function extractEquipmentItemsForGroup(groupDetailsEl) {
    const itemsList = [];
    const level2Details = Array.from(groupDetailsEl.querySelectorAll(':scope > ul > li > details'));
    level2Details.forEach(d2 => {
        const s2 = d2.querySelector(':scope > summary');
        const label2 = s2 ? s2.textContent.trim() : '';
        const level3Details = Array.from(d2.querySelectorAll(':scope > ul > li > details'));
        // Nếu node cấp 2 là nhóm trung gian (VD: "Công tắc, nút nhấn", "Cảm biến") bọc các khí cụ gốc -> mở phẳng 1 cấp
        const isWrapperGroup = level3Details.length > 0 && level3Details.some(d3 => {
            const s3 = d3.querySelector(':scope > summary');
            const label3 = s3 ? s3.textContent.trim() : '';
            return Boolean(ROOT_CATEGORY_IMAGES[label3]);
        });
        if (isWrapperGroup) {
            level3Details.forEach(d3 => {
                const s3 = d3.querySelector(':scope > summary');
                const label3 = s3 ? s3.textContent.trim() : '';
                if (label3) itemsList.push({ label: label3, detailsEl: d3 });
            });
        } else if (label2) {
            itemsList.push({ label: label2, detailsEl: d2 });
        }
    });
    return itemsList;
}

function renderMegaItemsColumn(groupIdx) {
    const groupsCol = document.getElementById('megaGroupsCol');
    const itemsCol = document.getElementById('megaItemsCol');
    if (!groupsCol || !itemsCol || !megaMenuGroupsData[groupIdx]) return;

    activeMegaGroupIndex = groupIdx;
    Array.from(groupsCol.querySelectorAll('.mega-group-btn')).forEach((btn, idx) => {
        btn.classList.toggle('active', idx === groupIdx);
    });

    const group = megaMenuGroupsData[groupIdx];
    itemsCol.innerHTML = '';
    group.items.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mega-item-btn';
        btn.textContent = item.label;
        btn.addEventListener('click', () => {
            closeCategoryDropdown();
            drillDownHistory = [];
            drillDownToDetails(item.detailsEl, true);
        });
        itemsCol.appendChild(btn);
    });
}

function buildCategoryDropdownMenu() {
    const groupsCol = document.getElementById('megaGroupsCol');
    const itemsCol = document.getElementById('megaItemsCol');
    if (!groupsCol || !itemsCol) return;

    const groupNodes = Array.from(document.querySelectorAll('.sidebar > details > ul > li > details'));
    megaMenuGroupsData = groupNodes.map(groupEl => {
        const sumEl = groupEl.querySelector(':scope > summary');
        const rawTitle = sumEl ? sumEl.textContent.trim() : '';
        return {
            title: formatGroupDisplayName(rawTitle),
            detailsEl: groupEl,
            items: extractEquipmentItemsForGroup(groupEl)
        };
    }).filter(g => g.title && g.items.length > 0);

    groupsCol.innerHTML = '';
    megaMenuGroupsData.forEach((group, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mega-group-btn' + (idx === 0 ? ' active' : '');
        btn.innerHTML = `<span>${group.title}</span><span class="mega-group-chevron">&#8250;</span>`;
        btn.addEventListener('mouseenter', () => renderMegaItemsColumn(idx));
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            renderMegaItemsColumn(idx);
        });
        groupsCol.appendChild(btn);
    });

    if (megaMenuGroupsData.length > 0) {
        renderMegaItemsColumn(0);
    }
}

function toggleCategoryDropdown(e) {
    if (e) e.stopPropagation();
    const panel = document.getElementById('categoryDropdownPanel');
    const btn = document.getElementById('btnCategoryDropdown');
    if (!panel || !btn) return;
    const isOpening = !panel.classList.contains('open');
    panel.classList.toggle('open', isOpening);
    btn.classList.toggle('open', isOpening);
    btn.setAttribute('aria-expanded', isOpening ? 'true' : 'false');

    if (isOpening) {
        const searchDd = document.getElementById('searchResultsDropdown');
        if (searchDd) searchDd.style.display = 'none';
        if (megaMenuGroupsData.length > 0) {
            renderMegaItemsColumn(activeMegaGroupIndex);
        }
    }
}

function closeCategoryDropdown() {
    const panel = document.getElementById('categoryDropdownPanel');
    const btn = document.getElementById('btnCategoryDropdown');
    if (panel) panel.classList.remove('open');
    if (btn) {
        btn.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
    }
}

function triggerSearchFocus() {
    const input = document.getElementById('treeSearchInput');
    if (!input) return;
    input.focus();
    if (input.value.trim().length > 0) {
        input.dispatchEvent(new Event('input'));
    }
}

// Khởi tạo sự kiện Tìm kiếm, Phím tắt bàn phím và Lăn chuột Zoom khi trang tải xong
window.addEventListener('DOMContentLoaded', () => {
    const catGrid = document.getElementById('dashboardCategoryGrid');
    if (catGrid) initialRootGridHTML = catGrid.innerHTML;

    buildSearchIndex();
    buildCategoryDropdownMenu();
    requestAnimationFrame(() => {
        if (window.plc3dResize) window.plc3dResize();
    });
    window.addEventListener('resize', () => {
        requestAnimationFrame(() => {
            if (window.plc3dResize) window.plc3dResize();
        });
    });

    const searchInput = document.getElementById('treeSearchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    const dropdown = document.getElementById('searchResultsDropdown');

    if (searchInput) {
        searchInput.addEventListener('input', function () {
            const q = this.value.trim().toLowerCase();
            clearBtn.style.display = q.length > 0 ? 'block' : 'none';
            if (q.length < 1) {
                dropdown.style.display = 'none';
                return;
            }

            // Lọc tối đa 25 kết quả phù hợp nhất (ưu tiên khớp mã hoặc tên dòng)
            const tokens = q.split(/\s+/);
            const matches = searchIndex.filter(item =>
                tokens.every(t => item.searchStr.includes(t))
            ).slice(0, 25);

            if (matches.length === 0) {
                dropdown.innerHTML = `<div class="search-empty">Không tìm thấy thiết bị khớp với "<strong>${this.value}</strong>"</div>`;
            } else {
                dropdown.innerHTML = matches.map(m => {
                    const safeKey = m.key.replace(/'/g, "\\'");
                    if (m.type === 'series') {
                        return `
                            <div class="search-item series-match" onclick="selectSearchResult('${safeKey}', 1)">
                                <div class="s-badge">DÒNG</div>
                                <div class="s-info">
                                    <div class="s-title">${m.title} <span class="s-count">(${m.count} ảnh)</span></div>
                                    <div class="s-path">${m.path}</div>
                                </div>
                            </div>
                        `;
                    } else {
                        return `
                            <div class="search-item model-match" onclick="selectSearchResult('${safeKey}', ${m.slideIdx})">
                                <img class="s-thumb" src="${m.thumb}" alt="${m.title}" loading="lazy">
                                <div class="s-info">
                                    <div class="s-title">${m.title}</div>
                                    <div class="s-path">${m.path}</div>
                                </div>
                            </div>
                        `;
                    }
                }).join('');
            }
            dropdown.style.display = 'block';
        });
    }

    // Đóng dropdown tìm kiếm khi click ra ngoài
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#categoryMenuAnchor')) {
            closeCategoryDropdown();
        }
        if (dropdown && !e.target.closest('.search-box-wrapper')) {
            dropdown.style.display = 'none';
        }
    });

    // Hỗ trợ phím mũi tên Trái / Phải để chuyển ảnh và phím ESC để đóng Zoom
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT') return;
        if (e.key === 'Escape') closeCategoryDropdown();
        const zoomModal = document.getElementById('imageZoomModal');
        if (zoomModal && zoomModal.style.display === 'flex') {
            if (e.key === 'Escape') closeZoomModal();
            if (e.key === 'ArrowLeft') { changeSlide(-1); openZoomModal(); }
            if (e.key === 'ArrowRight') { changeSlide(1); openZoomModal(); }
            return;
        }
        const noiDung = document.getElementById('noiDung');
        if (noiDung && noiDung.style.display === 'flex') {
            if (e.key === 'ArrowLeft') changeSlide(-1);
            if (e.key === 'ArrowRight') changeSlide(1);
        }
    });

    // Lăn chuột phóng to / thu nhỏ ảnh trong Modal Zoom
    const zoomBody = document.getElementById('zoomModalBody');
    if (zoomBody) {
        zoomBody.addEventListener('wheel', (e) => {
            e.preventDefault();
            adjustZoom(e.deltaY < 0 ? 0.2 : -0.2);
        }, { passive: false });
    }
});
