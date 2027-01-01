const express = require('express');
const { authenticateToken, requireStaff } = require('../middlewares/auth.middleware');
const loController = require('../controllers/lo.controller');

const router = express.Router();
router.use(authenticateToken);

// '/export' phải đứng TRƯỚC '/:id'
router.get('/', loController.list);
router.get('/export', requireStaff, loController.exportExcel);
router.get('/:id', loController.getById);
router.post('/', requireStaff, loController.create);
router.put('/:id', requireStaff, loController.update);
router.delete('/:id', requireStaff, loController.remove);

module.exports = router;
