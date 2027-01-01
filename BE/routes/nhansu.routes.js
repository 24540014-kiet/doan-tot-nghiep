const express = require('express');
const { authenticateToken, requireAdmin } = require('../middlewares/auth.middleware');
const nhansuController = require('../controllers/nhansu.controller');

const router = express.Router();
router.use(authenticateToken);

// Thứ tự quan trọng: '/export' phải đứng TRƯỚC '/:id', nếu không "export" bị hiểu là một :id
router.get('/', nhansuController.list);
router.get('/export', requireAdmin, nhansuController.exportExcel);
router.get('/:id', nhansuController.getById);
router.post('/', requireAdmin, nhansuController.create);
router.put('/:id', requireAdmin, nhansuController.update);
router.put('/:id/reset-password', requireAdmin, nhansuController.resetPassword);
router.delete('/:id', requireAdmin, nhansuController.remove);

module.exports = router;
