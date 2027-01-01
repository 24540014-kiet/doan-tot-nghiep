const express = require('express');
const { authenticateToken } = require('../middlewares/auth.middleware');
const loginLimit = require('../middlewares/loginLimit.middleware');
const authController = require('../controllers/auth.controller');

const router = express.Router();

// POST /api/auth/login - đăng nhập (công khai, không cần token)
router.post('/login', loginLimit, authController.login);

// GET /api/auth/me - lấy thông tin người đang đăng nhập
router.get('/me', authenticateToken, authController.me);

// PUT /api/auth/change-password - người dùng tự đổi mật khẩu của mình
router.put('/change-password', authenticateToken, authController.changePassword);

module.exports = router;
