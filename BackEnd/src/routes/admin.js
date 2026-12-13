const router = require('express').Router();
const { authenticate, requireRole } = require('../middleware/auth');
const { listUsers, setQuota, reports } = require('../controllers/adminController');

router.use(authenticate, requireRole('ADMIN'));
router.get('/users', listUsers);
router.put('/quota/:userId', setQuota);
router.get('/reports', reports);

module.exports = router;
