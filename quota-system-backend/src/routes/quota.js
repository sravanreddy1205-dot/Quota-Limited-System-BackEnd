const router = require('express').Router();
const { authenticate, requireRole } = require('../middleware/auth');
const { myQuota } = require('../controllers/quotaController');

router.get('/me', authenticate, requireRole('USER'), myQuota);

module.exports = router;
