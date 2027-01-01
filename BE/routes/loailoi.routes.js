const express = require('express');
const { authenticateToken, requireStaff } = require('../middlewares/auth.middleware');
const loailoiController = require('../controllers/loailoi.controller');

const router = express.Router();
router.use(authenticateToken);

// Các route cố định ('/export') và '/:id/tac-dong' phải đứng TRƯỚC '/:id'
router.get('/', loailoiController.list);
router.get('/export', requireStaff, loailoiController.exportExcel);
router.get('/:id/tac-dong', loailoiController.tacDong);
router.get('/:id', loailoiController.getById);
router.post('/', requireStaff, loailoiController.create);
router.put('/:id', requireStaff, loailoiController.update);
router.delete('/:id', requireStaff, loailoiController.remove);

module.exports = router;
