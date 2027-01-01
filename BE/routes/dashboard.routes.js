const express = require('express');
const { authenticateToken, requireStaff } = require('../middlewares/auth.middleware');
const dashboardController = require('../controllers/dashboard.controller');

const router = express.Router();
router.use(authenticateToken);

// 1. Theo nhân sự
router.get('/nhansu', requireStaff, dashboardController.theoNhanSu);
router.get('/nhansu/export', requireStaff, dashboardController.theoNhanSuExport);
router.get('/nhansu/vattu', requireStaff, dashboardController.nhanSuVatTu);
router.get('/nhansu/vattu/export', requireStaff, dashboardController.nhanSuVatTuExport);

// 3. Theo lô
router.get('/lo', requireStaff, dashboardController.theoLo);
router.get('/lo/chi-tiet', requireStaff, dashboardController.loChiTiet);
router.get('/lo/export', requireStaff, dashboardController.theoLoExport);

// 4. Báo công (giờ làm) theo lô - CỐ Ý không requireStaff: mở cho mọi role đăng nhập
router.get('/baocong-lo', dashboardController.baoCongLo);
router.get('/baocong-lo/export', dashboardController.baoCongLoExport);

// 6. Sản lượng & hư bỏ theo lô
router.get('/hu-bo', requireStaff, dashboardController.huBo);
router.get('/hu-bo/chi-tiet', requireStaff, dashboardController.huBoChiTiet);
router.get('/hu-bo/export', requireStaff, dashboardController.huBoExport);

module.exports = router;
