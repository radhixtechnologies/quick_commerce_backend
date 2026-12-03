const express = require('express');
const router = express.Router();
const deliveryController = require('../controllers/deliveryController');
const { authenticate } = require('../middlewares/authMiddleware');

// Public Driver Auth (OTP Login / Auto-Registration)
router.post('/auth/send-otp', deliveryController.sendOtp);
router.post('/auth/verify-otp', deliveryController.verifyOtp);

// Protected Driver APIs
router.use(authenticate);

router.post('/onboarding/submit', deliveryController.submitOnboarding);
router.get('/profile', deliveryController.getRiderProfile);
router.post('/toggle-online', deliveryController.toggleOnlineStatus);
router.post('/update-location', deliveryController.updateGPSLocation);

// Live Order Workflow (Vendor Accepted -> Driver Accept -> Pickup -> Deliver)
router.get('/orders/available', deliveryController.getAvailableOrders);
router.get('/orders/my-active', deliveryController.getMyActiveOrder);
router.get('/orders/history', deliveryController.getDriverOrderHistory);
router.post('/orders/:orderId/accept', deliveryController.acceptOrder);
router.post('/orders/:orderId/pickup', deliveryController.markOrderPickedUp);
router.post('/orders/:orderId/deliver', deliveryController.verifyAndDeliver);

// Legacy aliases
router.post('/dispatch-response', deliveryController.respondToDispatch);
router.post('/order/:orderId/deliver', deliveryController.verifyAndDeliver);

module.exports = router;
