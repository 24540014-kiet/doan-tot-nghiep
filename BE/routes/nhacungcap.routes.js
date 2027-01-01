const express = require('express');
const { authenticateToken, requireAdmin } = require('../middlewares/auth.middleware');
const nhacungcapController = require('../controllers/nhacungcap.controller');

const router = express.Router();
router.use(authenticateToken);

// '/export' phải đứng TRƯỚC '/:ma_ncc'
router.get('/', nhacungcapController.list);
router.get('/export', requireAdmin, nhacungcapController.exportExcel);
router.get('/:ma_ncc', nhacungcapController.getByMa);
router.post('/', requireAdmin, nhacungcapController.create);
router.put('/:ma_ncc', requireAdmin, nhacungcapController.update);
router.delete('/:ma_ncc', requireAdmin, nhacungcapController.remove);

module.exports = router;





