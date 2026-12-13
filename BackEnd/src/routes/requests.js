const router = require('express').Router();
const { authenticate, requireRole } = require('../middleware/auth');
const { submitRequest, myRequests } = require('../controllers/requestController');

router.use(authenticate, requireRole('USER'));
router.post('/', submitRequest);
router.get('/my', myRequests);

module.exports = router;
