const express = require('express');
const { authenticateToken, requireStaff } = require('../middlewares/auth.middleware');
const baocaoController = require('../controllers/baocao.controller');

const router = express.Router();
router.use(authenticateToken);

// '/export' phải đứng TRƯỚC '/:id'.
// Sửa/xóa không dùng requireStaff: nhân viên vẫn sửa/xóa được phiếu của mình trong ngày,
// quyền chi tiết do controller kiểm (assertCanModify).
router.get('/', baocaoController.list);
router.get('/export', baocaoController.exportExcel);
router.get('/:id', baocaoController.getById);
router.post('/', baocaoController.create);
router.put('/:id', baocaoController.update);
router.delete('/:id', baocaoController.remove);
router.patch('/:id/loi-chuan', requireStaff, baocaoController.setLoiChuan);

module.exports = router;
