const express = require('express');
const { authenticateToken, requireAdmin } = require('../middlewares/auth.middleware');
const vattuController = require('../controllers/vattu.controller');

const router = express.Router();
router.use(authenticateToken);

// Các route cố định ('/loai-list', '/thu-kho-list', '/export') phải đứng TRƯỚC '/:ma_vat_tu'
router.get('/', vattuController.list);
router.get('/loai-list', vattuController.loaiList);
router.get('/thu-kho-list', vattuController.thuKhoList);
router.get('/export', requireAdmin, vattuController.exportExcel);
router.get('/:ma_vat_tu', vattuController.getByMa);
router.post('/', requireAdmin, vattuController.create);
router.put('/:ma_vat_tu', requireAdmin, vattuController.update);
router.delete('/:ma_vat_tu', requireAdmin, vattuController.remove);

module.exports = router;
