const router = require('express').Router();
const { authenticate, requireRole } = require('../middleware/auth');

const {
  listUsers,
  setQuota,
  reports,
  cancelRequest,
  rejectRequest,
} = require('../controllers/adminController');

router.use(authenticate, requireRole('ADMIN'));

router.get('/users', listUsers);
router.put('/quota/:userId', setQuota);
router.get('/reports', reports);

router.put('/requests/:requestId/cancel', cancelRequest);
router.put('/requests/:requestId/reject', rejectRequest);

module.exports = router;
