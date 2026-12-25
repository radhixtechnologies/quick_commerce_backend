const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const adminSecurityController = require('../controllers/adminSecurityController');
const adminExtendedController = require('../controllers/adminExtendedController');
const { authenticate, authorize, requirePermission } = require('../middlewares/authMiddleware');
const { ROLES, ADMIN_PANEL_ROLES } = require('../config/constants');

// ============================================================================
// PUBLIC ADMIN AUTHENTICATION ROUTES (Rate-limited)
// ============================================================================
router.post('/auth/login', adminSecurityController.adminLogin);
router.post('/auth/verify-2fa', adminSecurityController.adminVerify2FA);
router.post('/auth/forgot-password', adminSecurityController.adminForgotPassword);
router.post('/auth/reset-password', adminSecurityController.adminResetPassword);

// ============================================================================
// PROTECTED ADMIN PANEL ROUTES (Requires valid Admin/Manager/Support session)
// ============================================================================
router.use(authenticate, authorize(...ADMIN_PANEL_ROLES));

router.get('/auth/me', adminSecurityController.adminMe);
router.post('/auth/logout', adminSecurityController.adminLogout);
router.get('/global-search', adminExtendedController.getGlobalSearch);

// 4.1 Dashboard
router.get('/dashboard-kpis', requirePermission('dashboard'), adminController.getDashboardKPIs);
router.get('/dashboard/kpis', requirePermission('dashboard'), adminController.getDashboardKPIs);

// 4.2 Customer Management
router.get('/customers', requirePermission('customers'), adminController.getAllCustomers);
router.post('/customers', requirePermission('customers'), adminExtendedController.createCustomer);
router.patch('/customers/:id/status', requirePermission('customers'), adminController.toggleCustomerStatus);

// 4.3 Vendor Management
router.get('/vendors', requirePermission('vendors'), adminController.getAllVendors);
router.post('/vendors/invite', requirePermission('vendors'), adminExtendedController.inviteVendor);
router.patch('/vendors/:id/approval', requirePermission('vendors'), adminController.updateVendorApproval);
router.put('/vendors/:id/approval', requirePermission('vendors'), adminController.updateVendorApproval);
router.patch('/vendors/:id/status', requirePermission('vendors'), adminController.updateVendorApproval);
router.post('/vendors/:id/status', requirePermission('vendors'), adminController.updateVendorApproval);
router.patch('/vendors/:id/documents', requirePermission('vendors'), adminController.updateVendorDocumentStatus);
router.put('/vendors/:id/documents', requirePermission('vendors'), adminController.updateVendorDocumentStatus);

// 4.4 Delivery Boy Management
router.get('/delivery-boys', requirePermission('delivery-boys'), adminController.getAllDeliveryBoys);
router.post('/delivery-boys', requirePermission('delivery-boys'), adminExtendedController.createDeliveryBoy);
router.patch('/delivery-boys/:id/approval', requirePermission('delivery-boys'), adminController.updateDeliveryBoyApproval);
router.patch('/delivery-boys/:id/documents', requirePermission('delivery-boys'), adminController.updateDeliveryBoyDocumentStatus);

// 4.5 Category & Subcategory Management
router.get('/categories', requirePermission('categories'), adminController.getAllCategories);
router.post('/categories', requirePermission('categories'), adminController.createCategory);
router.put('/categories/:id', requirePermission('categories'), adminExtendedController.updateCategory);
router.patch('/categories/:id/status', requirePermission('categories'), adminController.toggleCategoryStatus);
router.delete('/categories/:id', requirePermission('categories'), adminController.deleteCategory);

router.get('/subcategories', requirePermission('categories'), adminController.getAllSubcategories);
router.post('/subcategories', requirePermission('categories'), adminController.createSubcategory);
router.patch('/subcategories/:id/status', requirePermission('categories'), adminController.toggleSubcategoryStatus);
router.delete('/subcategories/:id', requirePermission('categories'), adminController.deleteSubcategory);

// 4.6 Product Management
router.get('/products', requirePermission('products'), adminController.getAllProducts);
router.post('/products', requirePermission('products'), adminController.createProduct);
router.post('/products/bulk-import', requirePermission('products'), adminExtendedController.bulkImportProducts);
router.patch('/products/:id/status', requirePermission('products'), adminController.toggleProductStatus);

// 4.7 Order Management
router.get('/orders', requirePermission('orders'), adminController.getAllOrders);
router.patch('/orders/:orderId/status', requirePermission('orders'), adminController.adminChangeOrderStatus);

// 4.11 Coupons & Offers
router.get('/coupons', requirePermission('coupons'), adminController.getAllCoupons);
router.post('/coupons', requirePermission('coupons'), adminController.createCoupon);

// 4.12 Banners
router.get('/banners', requirePermission('banners'), adminController.getAllBanners);
router.post('/banners', requirePermission('banners'), adminController.createBanner);
router.put('/banners/:id', requirePermission('banners'), adminController.updateBanner);
router.patch('/banners/:id/status', requirePermission('banners'), adminController.toggleBannerStatus);
router.delete('/banners/:id', requirePermission('banners'), adminController.deleteBanner);

// 4.13 Notifications
router.post('/notifications/broadcast', requirePermission('notifications'), adminController.sendBroadcastNotification);

// 4.14 Reports Engine
router.get('/reports/:type', requirePermission('reports'), adminController.getReport);

// 4.15 Reviews & Ratings
router.get('/reviews', requirePermission('reviews'), adminController.getAllReviews);
router.patch('/reviews/:id/status', requirePermission('reviews'), adminController.updateReviewStatus);

// 4.16 CMS Pages
router.get('/cms', requirePermission('cms'), adminController.getCMSPages);
router.put('/cms/:slug', requirePermission('cms'), adminController.updateCMSPage);

// 4.17 Settings
router.get('/settings', requirePermission('settings'), adminController.getSettings);
router.put('/settings', requirePermission('settings'), adminController.updateSettings);

// 4.18 Secure Database Inspector (Super Admin Only + Password Verification + PII Masked)
router.get('/db-inspector', authorize(ROLES.SUPER_ADMIN), (req, res) => {
  res.status(403).json({
    success: false,
    message: 'Password verification required. Use the unlock modal to access Database Inspector.'
  });
});
router.post('/db-inspector/unlock', authorize(ROLES.SUPER_ADMIN), adminSecurityController.getSecureDatabaseInspector);

// 4.19 Danger Zone & Backup (Super Admin Only + Password + Type DELETE)
router.get('/backup/download', authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN), adminSecurityController.downloadDatabaseBackup);
router.post('/reset-all-data', authorize(ROLES.SUPER_ADMIN), adminSecurityController.secureResetAllData);

// 4.20 Bulk / Multi-Select Delete & Trash Restore
router.post('/bulk-delete', requirePermission('orders'), adminController.bulkDeleteRecords);
router.get('/trash', requirePermission('trash'), adminSecurityController.getTrashItems);
router.post('/trash/:id/restore', requirePermission('trash'), adminSecurityController.restoreTrashItem);
router.delete('/trash/:id', authorize(ROLES.SUPER_ADMIN, ROLES.ADMIN), adminSecurityController.permanentlyDeleteTrashItem);

// 4.21 Header Hero Videos
router.get('/hero-videos', requirePermission('hero-videos'), adminController.getAllHeroVideos);
router.post('/hero-videos', requirePermission('hero-videos'), adminController.createHeroVideo);
router.put('/hero-videos/:id', requirePermission('hero-videos'), adminController.updateHeroVideo);
router.patch('/hero-videos/:id/status', requirePermission('hero-videos'), adminController.toggleHeroVideoStatus);
router.delete('/hero-videos/:id', requirePermission('hero-videos'), adminController.deleteHeroVideo);

// ============================================================================
// P0 & P3 NEW ADMIN MODULES
// ============================================================================
// Audit Logs
router.get('/audit-logs', requirePermission('audit-logs'), adminSecurityController.getAuditLogs);

// Admin Users & RBAC (Super Admin Only)
router.get('/admin-users', authorize(ROLES.SUPER_ADMIN), adminSecurityController.getAdminUsers);
router.post('/admin-users', authorize(ROLES.SUPER_ADMIN), adminSecurityController.createAdminUser);
router.patch('/admin-users/:id', authorize(ROLES.SUPER_ADMIN), adminSecurityController.updateAdminUser);

// Refunds
router.get('/refunds', requirePermission('refunds'), adminExtendedController.getRefunds);
router.post('/refunds', requirePermission('refunds'), adminExtendedController.createRefund);
router.patch('/refunds/:id', requirePermission('refunds'), adminExtendedController.updateRefundStatus);

// Support Tickets
router.get('/support-tickets', requirePermission('support-tickets'), adminExtendedController.getSupportTickets);
router.patch('/support-tickets/:id', requirePermission('support-tickets'), adminExtendedController.updateSupportTicket);

// Service Zones
router.get('/service-zones', requirePermission('service-zones'), adminExtendedController.getServiceZones);
router.post('/service-zones', requirePermission('service-zones'), adminExtendedController.createServiceZone);
router.delete('/service-zones/:id', requirePermission('service-zones'), adminExtendedController.deleteServiceZone);

// Tax & GST Rules
router.get('/tax-rules', requirePermission('tax-gst'), adminExtendedController.getTaxRules);
router.post('/tax-rules', requirePermission('tax-gst'), adminExtendedController.createTaxRule);
router.delete('/tax-rules/:id', requirePermission('tax-gst'), adminExtendedController.deleteTaxRule);

module.exports = router;
