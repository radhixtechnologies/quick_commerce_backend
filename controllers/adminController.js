const db = require('../config/db');
const reportService = require('../services/reportService');
const { clearMemoryStore, clearMysqlTables } = require('../utils/clearAllData');
const { sanitizeErrorMessage, recordAuditLog } = require('../utils/adminHelpers');
const notificationService = require('../services/notificationService');
const orderService = require('../services/orderService');

// 4.1 DASHBOARD (12 KPI CARDS & ANALYTICS)
async function getDashboardKPIs(req, res) {
  try {
    let kpiData = {};

    if (db.isConnected()) {
      const [custRes] = await db.query("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'");
      const [vendRes] = await db.query('SELECT COUNT(*) AS count FROM vendors');
      const [riderRes] = await db.query('SELECT COUNT(*) AS count FROM delivery_boys');

      let defaultCommRate = 15.0;
      try {
        const commSetting = await db.query("SELECT setting_value FROM admin_settings WHERE setting_key = 'default_commission_rate'");
        if (commSetting.length > 0) defaultCommRate = parseFloat(commSetting[0].setting_value) || 15.0;
      } catch (_) {}

      const orderAgg = await db.query(`
        SELECT 
          COUNT(*) AS total_orders,
          SUM(CASE WHEN order_status IN ('placed', 'accepted', 'preparing', 'ready_for_pickup') THEN 1 ELSE 0 END) AS pending_orders,
          SUM(CASE WHEN order_status = 'delivered' THEN 1 ELSE 0 END) AS completed_orders,
          SUM(CASE WHEN order_status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_orders,
          SUM(CASE WHEN order_status = 'delivered' THEN total_amount ELSE 0 END) AS total_sales,
          SUM(CASE WHEN order_status = 'delivered' THEN COALESCE(NULLIF(platform_commission, 0), ROUND(total_amount * (? / 100), 2)) ELSE 0 END) AS commission,
          SUM(CASE WHEN order_status = 'delivered' THEN COALESCE(NULLIF(delivery_charge, 0), 25) ELSE 0 END) AS delivery_charges,
          SUM(CASE WHEN order_status = 'delivered' THEN COALESCE(NULLIF(vendor_earnings, 0), ROUND(total_amount - (total_amount * (? / 100)), 2)) ELSE 0 END) AS vendor_earnings,
          SUM(CASE WHEN order_status = 'delivered' THEN COALESCE(NULLIF(delivery_boy_earnings, 0), COALESCE(NULLIF(delivery_charge, 0), 25)) ELSE 0 END) AS delivery_boy_earnings
        FROM orders
      `, [defaultCommRate, defaultCommRate]);
      const o = orderAgg[0] || {};

      kpiData = {
        totalCustomers: custRes?.count || 0,
        totalVendors: vendRes?.count || 0,
        totalDeliveryBoys: riderRes?.count || 0,
        totalOrders: o.total_orders || 0,
        pendingOrders: o.pending_orders || 0,
        completedOrders: o.completed_orders || 0,
        cancelledOrders: o.cancelled_orders || 0,
        totalSales: o.total_sales || 0,
        commission: o.commission || 0,
        deliveryCharges: o.delivery_charges || 0,
        vendorEarnings: o.vendor_earnings || 0,
        deliveryBoyEarnings: o.delivery_boy_earnings || 0
      };
    } else {
      const customersCount = (db.memoryStore.users || []).filter(u => u.role === 'customer').length;
      const vendorsCount = (db.memoryStore.vendors || []).length;
      const ridersCount = (db.memoryStore.delivery_boys || []).length;
      const orders = db.memoryStore.orders || [];
      const totalOrders = orders.length;
      const pendingOrders = orders.filter(o => ['placed', 'accepted', 'preparing', 'ready_for_pickup'].includes(o.order_status)).length;
      const completedOrders = orders.filter(o => o.order_status === 'delivered').length;
      const cancelledOrders = orders.filter(o => o.order_status === 'cancelled').length;
      const totalSales = orders.filter(o => o.order_status === 'delivered').reduce((s, o) => s + parseFloat(o.total_amount || o.amount || 0), 0);
      const defRate = parseFloat(db.memoryStore.settings?.default_commission_rate || 15);
      const commission = orders.filter(o => o.order_status === 'delivered').reduce((s, o) => s + (parseFloat(o.platform_commission || 0) || Number((parseFloat(o.total_amount || o.amount || 0) * (defRate / 100)).toFixed(2))), 0);
      const deliveryCharges = orders.filter(o => o.order_status === 'delivered').reduce((s, o) => s + parseFloat(o.delivery_charge || 25), 0);
      const vendorEarnings = Math.max(0, totalSales - commission);
      const deliveryBoyEarnings = deliveryCharges;

      kpiData = {
        totalCustomers: customersCount,
        totalVendors: vendorsCount,
        totalDeliveryBoys: ridersCount,
        totalOrders,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        totalSales,
        commission,
        deliveryCharges,
        vendorEarnings,
        deliveryBoyEarnings
      };
    }

    // Compute real Mon..Sun order statistics from orders
    const completedByDay = [0, 0, 0, 0, 0, 0, 0];
    const pendingByDay = [0, 0, 0, 0, 0, 0, 0];
    const cancelledByDay = [0, 0, 0, 0, 0, 0, 0];

    if (db.isConnected()) {
      const weeklyRows = await db.query(`
        SELECT
          WEEKDAY(created_at) AS wd,
          SUM(CASE WHEN order_status = 'delivered' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN order_status IN ('placed', 'accepted', 'preparing', 'ready_for_pickup', 'assigned', 'picked_up', 'out_for_delivery') THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN order_status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
        FROM orders
        GROUP BY WEEKDAY(created_at)
      `);
      weeklyRows.forEach((row) => {
        const idx = parseInt(row.wd, 10);
        if (idx >= 0 && idx < 7) {
          completedByDay[idx] = Number(row.completed || 0);
          pendingByDay[idx] = Number(row.pending || 0);
          cancelledByDay[idx] = Number(row.cancelled || 0);
        }
      });
    } else {
      (db.memoryStore.orders || []).forEach((o) => {
        const d = o.created_at ? new Date(o.created_at) : new Date();
        const idx = (d.getDay() + 6) % 7; // Mon=0 .. Sun=6
        if (o.order_status === 'delivered') completedByDay[idx]++;
        else if (o.order_status === 'cancelled') cancelledByDay[idx]++;
        else pendingByDay[idx]++;
      });
    }

    // Dynamic Chart analytics & Tables
    const analytics = {
      orderStatistics: {
        days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        completed: completedByDay,
        pending: pendingByDay,
        cancelled: cancelledByDay
      },
      salesOverview: {
        months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'],
        revenue: [0, 0, 0, 0, 0, 0, 0]
      },
      platformGrowth: {
        customers: '0%',
        vendors: '0%',
        deliveryBoys: '0%',
        orders: '0%'
      },
      topVendors: (db.memoryStore.vendors || []).slice(0, 5).map(v => ({
        name: v.business_name,
        orders: `${v.total_orders || 0} orders`,
        sales: v.total_revenue || 0,
        type: (v.vendor_category || 'food').toUpperCase()
      })),
      topProducts: (db.memoryStore.products || []).slice(0, 5).map(p => ({
        name: p.name,
        price: p.price,
        orders: `${p.total_reviews || 0} orders`
      })),
      topCategories: (db.memoryStore.categories || []).slice(0, 4).map(c => ({
        name: c.name,
        productsCount: `${c.products_count || 0} products`,
        icon: c.icon_url || '📁'
      })),
      recentOrders: db.isConnected()
        ? await db.query(`
            SELECT o.id, o.order_code, u.name AS customer, v.business_name AS vendor, o.total_amount AS amount, o.order_status AS status
            FROM orders o
            JOIN users u ON o.customer_id = u.id
            JOIN vendors v ON o.vendor_id = v.id
            ORDER BY o.id DESC LIMIT 5
          `)
        : (db.memoryStore.orders || []).slice(0, 5).map((o) => ({
            id: o.id,
            order_code: o.order_code,
            customer: o.customer_name,
            vendor: o.vendor_name,
            amount: o.amount,
            status: o.order_status
          }))
    };

    res.json({ success: true, kpis: kpiData, analytics });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.2 CUSTOMER MANAGEMENT
async function getAllCustomers(req, res) {
  try {
    let customers = [];
    if (db.isConnected()) {
      customers = await db.query(
        "SELECT id, name, email, phone, avatar, status, created_at FROM users WHERE role = 'customer' ORDER BY id DESC"
      );
    } else {
      customers = db.memoryStore.users.filter((u) => u.role === 'customer');
    }
    res.json({ success: true, count: customers.length, customers });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function toggleCustomerStatus(req, res) {
  try {
    const { id } = req.params;
    const { status } = req.body; // 'active' or 'blocked'
    if (db.isConnected()) {
      await db.query('UPDATE users SET status = ? WHERE id = ?', [status, id]);
    } else {
      const u = db.memoryStore.users.find((item) => item.id == id);
      if (u) u.status = status;
    }
    res.json({ success: true, message: `Customer status updated to ${status}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.3 VENDOR MANAGEMENT (Category Filter & Role-wise KYC)
async function getAllVendors(req, res) {
  try {
    const { category, approval_status } = req.query;
    let vendors = [];
    if (db.isConnected()) {
      let sql = 'SELECT * FROM vendors WHERE 1=1';
      const params = [];
      if (category && category !== 'all') {
        sql += ' AND (vendor_category = ? OR business_type = ?)';
        params.push(category, category);
      }
      if (approval_status && approval_status !== 'all') {
        sql += ' AND approval_status = ?';
        params.push(approval_status);
      }
      sql += ' ORDER BY id DESC';
      vendors = await db.query(sql, params);
    } else {
      vendors = db.memoryStore.vendors.filter((v) => {
        if (category && category !== 'all' && (v.vendor_category !== category && v.business_type !== category)) return false;
        if (approval_status && approval_status !== 'all' && v.approval_status !== approval_status) return false;
        return true;
      });
    }
    res.json({ success: true, count: vendors.length, vendors });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateVendorApproval(req, res) {
  try {
    const { id } = req.params;
    const approval_status = req.body.approval_status || req.body.status;
    const { rejection_reason, commission_rate } = req.body;

    if (!approval_status) {
      return res.status(400).json({ success: false, message: 'Status or approval_status is required' });
    }

    if (db.isConnected()) {
      await db.query(
        'UPDATE vendors SET approval_status = ?, rejection_reason = ?, commission_rate = COALESCE(?, commission_rate) WHERE id = ?',
        [approval_status, rejection_reason || null, commission_rate || null, id]
      );
      if (approval_status === 'approved') {
        const rows = await db.query('SELECT document_verification_json FROM vendors WHERE id = ?', [id]);
        if (rows.length > 0) {
          let verif = rows[0].document_verification_json || {};
          if (typeof verif === 'string') {
            try { verif = JSON.parse(verif); } catch (e) { verif = {}; }
          }
          for (const k of Object.keys(verif)) {
            if (verif[k] === 'pending' || !verif[k]) verif[k] = 'approved';
          }
          await db.query('UPDATE vendors SET document_verification_json = ? WHERE id = ?', [JSON.stringify(verif), id]);
        }
      }
    } else {
      const v = db.memoryStore.vendors.find((item) => item.id == id);
      if (v) {
        v.approval_status = approval_status;
        if (rejection_reason) v.rejection_reason = rejection_reason;
        if (commission_rate) v.commission_rate = parseFloat(commission_rate);
        if (approval_status === 'approved' && v.document_verification_json) {
          for (const k of Object.keys(v.document_verification_json)) {
            if (v.document_verification_json[k] === 'pending' || !v.document_verification_json[k]) {
              v.document_verification_json[k] = 'approved';
            }
          }
        }
      }
    }

    // Real-time Socket.IO notification to the vendor app
    const io = req.app.get('io');
    if (io) {
      io.to(`vendor_${id}`).emit('vendor_status_updated', {
        vendorId: parseInt(id),
        approval_status,
        rejection_reason: rejection_reason || null
      });
      io.emit('vendor_status_updated', {
        vendorId: parseInt(id),
        approval_status,
        rejection_reason: rejection_reason || null
      });
    }

    res.json({ success: true, message: `Vendor approval status set to ${approval_status}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateVendorDocumentStatus(req, res) {
  try {
    const { id } = req.params;
    const { document_key, status, rejection_reason } = req.body;

    if (!document_key || !status) {
      return res.status(400).json({ success: false, message: 'document_key and status are required' });
    }

    if (db.isConnected()) {
      const rows = await db.query('SELECT document_verification_json FROM vendors WHERE id = ?', [id]);
      if (rows.length > 0) {
        const verif = rows[0].document_verification_json || {};
        verif[document_key] = status;
        await db.query('UPDATE vendors SET document_verification_json = ? WHERE id = ?', [JSON.stringify(verif), id]);
      }
    } else {
      const v = db.memoryStore.vendors.find((item) => item.id == id);
      if (v) {
        if (!v.document_verification_json) v.document_verification_json = {};
        v.document_verification_json[document_key] = status;
      }
    }

    res.json({
      success: true,
      message: `Document "${document_key}" marked as ${status}`,
      document_key,
      status
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.4 DELIVERY BOY MANAGEMENT
async function getAllDeliveryBoys(req, res) {
  try {
    let deliveryBoys = [];
    if (db.isConnected()) {
      deliveryBoys = await db.query('SELECT * FROM delivery_boys ORDER BY id DESC');
    } else {
      deliveryBoys = db.memoryStore.delivery_boys;
    }

    const parseSafe = (val, fb) => {
      if (!val) return fb;
      if (typeof val !== 'string') return val;
      try { return JSON.parse(val); } catch (_) { return fb; }
    };

    const enriched = deliveryBoys.map((b) => ({
      ...b,
      documents: parseSafe(b.documents_json, {}),
      vehicle_details: parseSafe(b.vehicle_details_json, {}),
      bank_details: parseSafe(b.bank_details_json, {}),
      modes: parseSafe(b.modes_json, { ride: true, delivery: true })
    }));

    res.json({ success: true, count: enriched.length, deliveryBoys: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateDeliveryBoyDocumentStatus(req, res) {
  try {
    const { id } = req.params;
    const { doc_key, status, rejection_reason } = req.body;
    if (!doc_key || !['approved', 'rejected', 'pending'].includes(status)) {
      return res.status(400).json({ success: false, message: 'doc_key and valid status required' });
    }

    let rider = null;
    if (db.isConnected()) {
      const rows = await db.query('SELECT * FROM delivery_boys WHERE id = ?', [id]);
      rider = rows[0];
    } else {
      rider = db.memoryStore.delivery_boys.find((b) => b.id == id);
    }
    if (!rider) return res.status(404).json({ success: false, message: 'Driver not found' });

    let docs = {};
    try {
      docs = typeof rider.documents_json === 'string' ? JSON.parse(rider.documents_json || '{}') : (rider.documents_json || {});
    } catch (_) {
      docs = {};
    }

    if (!docs[doc_key]) {
      docs[doc_key] = { key: doc_key, title: doc_key };
    }
    docs[doc_key].status = status;
    docs[doc_key].rejection_reason = status === 'rejected' ? (rejection_reason || 'Document unclear') : '';

    const updatedJson = JSON.stringify(docs);
    if (db.isConnected()) {
      await db.query('UPDATE delivery_boys SET documents_json = ?, updated_at = NOW() WHERE id = ?', [updatedJson, id]);
    } else {
      rider.documents_json = updatedJson;
    }

    res.json({ success: true, message: `Document '${doc_key}' marked as ${status}`, documents: docs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateDeliveryBoyApproval(req, res) {
  try {
    const { id } = req.params;
    const { approval_status, rejection_reason } = req.body;

    if (db.isConnected()) {
      await db.query(
        'UPDATE delivery_boys SET approval_status = ?, rejection_reason = ? WHERE id = ?',
        [approval_status, rejection_reason || null, id]
      );
    } else {
      const b = db.memoryStore.delivery_boys.find((item) => item.id == id);
      if (b) {
        b.approval_status = approval_status;
        if (rejection_reason) b.rejection_reason = rejection_reason;
      }
    }
    res.json({ success: true, message: `Delivery boy approval status set to ${approval_status}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.5 CATEGORY & SUBCATEGORY MANAGEMENT
async function getAllCategories(req, res) {
  try {
    const { module_type } = req.query;
    let categories = [];

    if (db.isConnected()) {
      let sql = `
        SELECT c.*, COUNT(DISTINCT p.id) AS products_count, COUNT(DISTINCT s.id) AS subcategories_count 
        FROM categories c 
        LEFT JOIN products p ON c.id = p.category_id 
        LEFT JOIN subcategories s ON c.id = s.category_id 
        WHERE 1=1
      `;
      const params = [];
      if (module_type && module_type !== 'all') {
        sql += ' AND c.module_type = ?';
        params.push(module_type);
      }
      sql += ' GROUP BY c.id ORDER BY c.sort_order ASC, c.id ASC';
      categories = await db.query(sql, params);

      // Fetch all active subcategories
      const allSubcats = await db.query('SELECT * FROM subcategories ORDER BY sort_order ASC, id ASC');
      categories = categories.map((c) => ({
        ...c,
        subcategories: allSubcats.filter((s) => s.category_id === c.id)
      }));
    } else {
      categories = db.memoryStore.categories
        .filter((c) => !module_type || module_type === 'all' || c.module_type === module_type)
        .map((c) => {
          const subs = (db.memoryStore.subcategories || []).filter((s) => s.category_id === c.id);
          return {
            ...c,
            products_count: db.memoryStore.products.filter((p) => p.category_id === c.id).length,
            subcategories_count: subs.length,
            subcategories: subs
          };
        });
    }

    res.json({ success: true, count: categories.length, categories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function createCategory(req, res) {
  try {
    const { name, module_type = 'grocery', description, icon_url, image_url, sort_order = 0 } = req.body;
    if (!name) return res.status(400).json({ success: false, message: 'Category name is required' });

    const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');

    if (db.isConnected()) {
      const result = await db.query(
        'INSERT INTO categories (name, slug, module_type, description, icon_url, image_url, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [name, slug, module_type, description || null, icon_url || null, image_url || null, sort_order]
      );
      return res.status(201).json({ success: true, message: 'Category created successfully', categoryId: result.insertId });
    }

    const newCat = {
      id: db.memoryStore.categories.length + 1,
      name,
      slug,
      module_type,
      description: description || '',
      icon_url: icon_url || '📁',
      image_url: image_url || '',
      is_active: 1,
      sort_order: parseInt(sort_order) || 0
    };
    db.memoryStore.categories.push(newCat);
    res.status(201).json({ success: true, message: 'Category created successfully', category: newCat });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function toggleCategoryStatus(req, res) {
  try {
    const { id } = req.params;
    const { is_active } = req.body;
    const activeInt = is_active ? 1 : 0;

    if (db.isConnected()) {
      await db.query('UPDATE categories SET is_active = ? WHERE id = ?', [activeInt, id]);
    } else {
      const c = db.memoryStore.categories.find((item) => item.id == id);
      if (c) c.is_active = activeInt;
    }
    res.json({ success: true, message: 'Category status updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function deleteCategory(req, res) {
  try {
    const { id } = req.params;
    if (db.isConnected()) {
      await db.query('DELETE FROM categories WHERE id = ?', [id]);
    } else {
      db.memoryStore.categories = db.memoryStore.categories.filter((c) => c.id != id);
      db.memoryStore.subcategories = (db.memoryStore.subcategories || []).filter((s) => s.category_id != id);
    }
    res.json({ success: true, message: 'Category deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// SUBCATEGORY MANAGEMENT
async function getAllSubcategories(req, res) {
  try {
    const { category_id, module_type } = req.query;
    let subcategories = [];

    if (db.isConnected()) {
      let sql = `
        SELECT s.*, c.name AS category_name, c.module_type 
        FROM subcategories s 
        JOIN categories c ON s.category_id = c.id 
        WHERE 1=1
      `;
      const params = [];
      if (category_id) {
        sql += ' AND s.category_id = ?';
        params.push(category_id);
      }
      if (module_type && module_type !== 'all') {
        sql += ' AND c.module_type = ?';
        params.push(module_type);
      }
      sql += ' ORDER BY s.category_id ASC, s.sort_order ASC, s.id ASC';
      subcategories = await db.query(sql, params);
    } else {
      subcategories = (db.memoryStore.subcategories || []).map((s) => {
        const cat = db.memoryStore.categories.find((c) => c.id === s.category_id) || {};
        return {
          ...s,
          category_name: cat.name || 'Uncategorized',
          module_type: cat.module_type || 'grocery'
        };
      }).filter((s) => {
        if (category_id && s.category_id != category_id) return false;
        if (module_type && module_type !== 'all' && s.module_type !== module_type) return false;
        return true;
      });
    }

    res.json({ success: true, count: subcategories.length, subcategories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function createSubcategory(req, res) {
  try {
    const { category_id, name, icon_url, sort_order = 0 } = req.body;
    if (!category_id || !name) {
      return res.status(400).json({ success: false, message: 'category_id and subcategory name are required' });
    }

    const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');

    if (db.isConnected()) {
      const result = await db.query(
        'INSERT INTO subcategories (category_id, name, slug, icon_url, sort_order) VALUES (?, ?, ?, ?, ?)',
        [category_id, name, slug, icon_url || null, sort_order]
      );
      return res.status(201).json({ success: true, message: 'Subcategory created successfully', subcategoryId: result.insertId });
    }

    const newSub = {
      id: (db.memoryStore.subcategories || []).length + 1,
      category_id: parseInt(category_id),
      name,
      slug,
      icon_url: icon_url || null,
      is_active: 1,
      sort_order: parseInt(sort_order) || 0
    };
    if (!db.memoryStore.subcategories) db.memoryStore.subcategories = [];
    db.memoryStore.subcategories.push(newSub);
    res.status(201).json({ success: true, message: 'Subcategory created successfully', subcategory: newSub });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function toggleSubcategoryStatus(req, res) {
  try {
    const { id } = req.params;
    const { is_active } = req.body;
    const activeInt = is_active ? 1 : 0;

    if (db.isConnected()) {
      await db.query('UPDATE subcategories SET is_active = ? WHERE id = ?', [activeInt, id]);
    } else {
      const s = (db.memoryStore.subcategories || []).find((item) => item.id == id);
      if (s) s.is_active = activeInt;
    }
    res.json({ success: true, message: 'Subcategory status updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function deleteSubcategory(req, res) {
  try {
    const { id } = req.params;
    if (db.isConnected()) {
      await db.query('DELETE FROM subcategories WHERE id = ?', [id]);
    } else {
      db.memoryStore.subcategories = (db.memoryStore.subcategories || []).filter((s) => s.id != id);
    }
    res.json({ success: true, message: 'Subcategory deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.6 PRODUCT MANAGEMENT
async function getAllProducts(req, res) {
  try {
    let products = [];
    if (db.isConnected()) {
      products = await db.query(`
        SELECT p.*, v.business_name AS vendor_name, c.name AS category_name
        FROM products p
        LEFT JOIN vendors v ON p.vendor_id = v.id
        LEFT JOIN categories c ON p.category_id = c.id
        ORDER BY p.id DESC
      `);
    } else {
      products = db.memoryStore.products.map((p) => {
        const v = db.memoryStore.vendors.find((item) => item.id === p.vendor_id);
        const c = db.memoryStore.categories.find((item) => item.id === p.category_id);
        return {
          ...p,
          vendor_name: v ? v.business_name : 'Fresh Mart',
          category_name: c ? c.name : 'General'
        };
      });
    }
    res.json({ success: true, count: products.length, products });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function toggleProductStatus(req, res) {
  try {
    const { id } = req.params;
    const { is_available, approval_status } = req.body;

    if (db.isConnected()) {
      await db.query(
        'UPDATE products SET is_available = COALESCE(?, is_available), approval_status = COALESCE(?, approval_status) WHERE id = ?',
        [is_available !== undefined ? (is_available ? 1 : 0) : null, approval_status || null, id]
      );
    } else {
      const p = db.memoryStore.products.find((item) => item.id == id);
      if (p) {
        if (is_available !== undefined) p.is_available = is_available ? 1 : 0;
        if (approval_status) p.approval_status = approval_status;
      }
    }
    res.json({ success: true, message: 'Product updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function createProduct(req, res) {
  try {
    const {
      vendor_id,
      category_id,
      subcategory_id = null,
      name,
      description,
      price,
      discount_price,
      stock = 100,
      unit = 'piece',
      food_type = 'veg',
      image_url = null,
      is_featured = false,
      variations,
      addons
    } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Product name is required.' });
    }
    if (!price || Number(price) <= 0) {
      return res.status(400).json({ success: false, message: 'Please enter a valid selling price greater than 0.' });
    }
    if (!vendor_id) {
      return res.status(400).json({ success: false, message: 'Please select a valid vendor.' });
    }
    if (!category_id) {
      return res.status(400).json({ success: false, message: 'Please select a valid category.' });
    }

    const cleanName = String(name).trim();
    const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
    const slug = `${baseSlug}-${Date.now()}`;

    if (db.isConnected()) {
      const [vCheck] = await db.query('SELECT id FROM vendors WHERE id = ?', [vendor_id]);
      if (!vCheck) {
        return res.status(400).json({ success: false, message: 'Selected vendor does not exist. Please pick an active vendor.' });
      }
      const [cCheck] = await db.query('SELECT id FROM categories WHERE id = ?', [category_id]);
      if (!cCheck) {
        return res.status(400).json({ success: false, message: 'Selected category does not exist.' });
      }

      const result = await db.query(
        `INSERT INTO products (
          vendor_id, category_id, subcategory_id, name, slug, description, price, discount_price, stock, unit, food_type, image_url, is_featured, variations, addons, approval_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')`,
        [
          vendor_id, category_id, subcategory_id || null, cleanName, slug, description || null,
          Number(price), discount_price ? Number(discount_price) : null, Number(stock) || 0, unit, food_type,
          image_url || null, is_featured ? 1 : 0,
          variations ? JSON.stringify(variations) : null,
          addons ? JSON.stringify(addons) : null
        ]
      );
      await recordAuditLog(req, 'CREATE', 'product', result.insertId, `Created product ${cleanName}`);
      return res.status(201).json({ success: true, message: 'Product added successfully', productId: result.insertId });
    }

    const newProd = {
      id: Date.now(),
      vendor_id: Number(vendor_id),
      category_id: Number(category_id),
      subcategory_id: subcategory_id ? Number(subcategory_id) : null,
      name: cleanName,
      description: description || '',
      price: parseFloat(price),
      discount_price: discount_price ? parseFloat(discount_price) : null,
      stock: Number(stock) || 0,
      unit,
      food_type,
      image_url: image_url || null,
      is_available: 1,
      is_featured: is_featured ? 1 : 0,
      approval_status: 'approved'
    };
    db.memoryStore.products.unshift(newProd);
    await recordAuditLog(req, 'CREATE', 'product', newProd.id, `Created product ${cleanName}`);

    res.status(201).json({ success: true, message: 'Product added successfully', product: newProd });
  } catch (err) {
    res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

// 4.7 ORDER MANAGEMENT (Filterable tabs & manual status change)
async function getAllOrders(req, res) {
  try {
    const { status, vendor_id } = req.query;
    let orders = [];

    if (db.isConnected()) {
      let sql = `
        SELECT o.*, u.name AS customer_name, u.phone AS customer_phone, v.business_name AS vendor_name, d.full_name AS rider_name
        FROM orders o
        JOIN users u ON o.customer_id = u.id
        JOIN vendors v ON o.vendor_id = v.id
        LEFT JOIN delivery_boys d ON o.delivery_boy_id = d.id
        WHERE 1=1
      `;
      const params = [];
      if (status && status !== 'all') {
        sql += ' AND o.order_status = ?';
        params.push(status);
      }
      if (vendor_id) {
        sql += ' AND o.vendor_id = ?';
        params.push(vendor_id);
      }
      sql += ' ORDER BY o.id DESC';
      orders = await db.query(sql, params);
    } else {
      orders = db.memoryStore.orders.filter((o) => {
        if (status && status !== 'all' && o.order_status !== status) return false;
        if (vendor_id && o.vendor_id != vendor_id) return false;
        return true;
      });
    }

    res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function adminChangeOrderStatus(req, res) {
  try {
    const { orderId } = req.params;
    const { status, note } = req.body;

    const result = await orderService.updateOrderStatus(orderId, status, {
      role: 'admin',
      userId: req.user.id,
      name: req.user.name,
      reason: note
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
}

// 4.11 COUPONS & OFFERS
async function getAllCoupons(req, res) {
  try {
    let coupons = [];
    if (db.isConnected()) {
      coupons = await db.query('SELECT * FROM coupons ORDER BY id DESC');
    } else {
      coupons = db.memoryStore.coupons;
    }
    res.json({ success: true, count: coupons.length, coupons });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function createCoupon(req, res) {
  try {
    const { code, title, discount_type = 'percentage', discount_value, min_order_amount = 199, max_discount_amount = 100, valid_until = '2027-12-31' } = req.body;

    if (db.isConnected()) {
      await db.query(
        'INSERT INTO coupons (code, title, discount_type, discount_value, min_order_amount, max_discount_amount, valid_from, valid_until) VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)',
        [code, title, discount_type, discount_value, min_order_amount, max_discount_amount, valid_until]
      );
    } else {
      db.memoryStore.coupons.push({
        id: db.memoryStore.coupons.length + 1,
        code,
        title,
        discount_type,
        discount_value: parseFloat(discount_value),
        min_order_amount: parseFloat(min_order_amount),
        max_discount_amount: parseFloat(max_discount_amount),
        is_active: 1,
        valid_until
      });
    }
    res.status(201).json({ success: true, message: 'Coupon created successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.13 NOTIFICATIONS BROADCAST
async function sendBroadcastNotification(req, res) {
  try {
    const { recipientRole = 'all', category = 'General', title, body } = req.body;
    if (!title || !body) return res.status(400).json({ success: false, message: 'Title and body are required' });

    await notificationService.sendNotification({
      recipientRole,
      category,
      title,
      body
    });

    res.json({ success: true, message: `Notification broadcasted to ${recipientRole}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.14 REPORTS ENGINE
async function getReport(req, res) {
  try {
    const { type = 'sales' } = req.params;
    const { format = 'json' } = req.query;

    const report = await reportService.generateReport(type);
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${type}_report.csv"`);
      return res.send(report.csv);
    }

    res.json({ success: true, report });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.16 CMS PAGES
async function getCMSPages(req, res) {
  try {
    let pages = [];
    if (db.isConnected()) {
      pages = await db.query('SELECT slug, title, content, updated_at FROM cms_pages');
    } else {
      pages = [
        { slug: 'about-us', title: 'About Us', content: 'About Quick Commerce' },
        { slug: 'privacy-policy', title: 'Privacy Policy', content: 'Privacy Policy terms' },
        { slug: 'terms-conditions', title: 'Terms & Conditions', content: 'Terms' },
        { slug: 'refund-policy', title: 'Refund Policy', content: 'Instant refunds policy' }
      ];
    }
    res.json({ success: true, pages });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateCMSPage(req, res) {
  try {
    const { slug } = req.params;
    const { title, content } = req.body;
    if (db.isConnected()) {
      await db.query('UPDATE cms_pages SET title = ?, content = ? WHERE slug = ?', [title, content, slug]);
    }
    res.json({ success: true, message: `CMS page '${slug}' updated successfully` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.12 BANNERS
async function getAllBanners(req, res) {
  try {
    let banners = [];
    if (db.isConnected()) {
      banners = await db.query('SELECT * FROM banners ORDER BY sort_order ASC, id DESC');
    } else {
      banners = db.memoryStore.banners || [];
    }
    res.json({ success: true, count: banners.length, banners });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function createBanner(req, res) {
  try {
    const {
      title,
      subtitle = '',
      image_url = '',
      module_type = 'all',
      banner_type = 'home',
      placement = 'home_top',
      target_route,
      route,
      sort_order = 0,
      link_type = 'category',
      link_id = null,
      is_active = 1
    } = req.body;

    if (!title) {
      return res.status(400).json({ success: false, message: 'Banner title is required' });
    }

    const normModule = module_type === 'service_based' ? 'services' : module_type;
    const normPlacement = String(placement || 'home_top').trim() || 'home_top';
    const rawRoute = target_route !== undefined ? target_route : route;
    const normRoute = rawRoute && String(rawRoute).trim() ? String(rawRoute).trim() : null;
    const normSortOrder = Number.isFinite(Number(sort_order)) ? Number(sort_order) : 0;

    if (db.isConnected()) {
      const result = await db.query(
        'INSERT INTO banners (title, subtitle, image_url, module_type, banner_type, placement, target_route, link_type, link_id, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [title, subtitle, image_url, normModule, banner_type, normPlacement, normRoute, link_type, link_id, is_active ? 1 : 0, normSortOrder]
      );
      const createdBanner = {
        id: result.insertId,
        title,
        subtitle,
        image_url,
        module_type: normModule,
        banner_type,
        placement: normPlacement,
        target_route: normRoute,
        link_type,
        link_id,
        is_active: is_active ? 1 : 0,
        sort_order: normSortOrder
      };
      const io = req.app.get('io');
      if (io) io.emit('banner_updated', createdBanner);
      return res.status(201).json({
        success: true,
        message: 'Banner created successfully!',
        banner: createdBanner
      });
    }

    if (!db.memoryStore.banners) db.memoryStore.banners = [];
    const newBanner = {
      id: Date.now(),
      title,
      subtitle,
      image_url,
      module_type: normModule,
      banner_type,
      placement: normPlacement,
      target_route: normRoute,
      link_type,
      link_id,
      is_active: is_active ? 1 : 0,
      sort_order: normSortOrder,
      created_at: new Date().toISOString()
    };
    db.memoryStore.banners.unshift(newBanner);

    const io = req.app.get('io');
    if (io) io.emit('banner_updated', newBanner);

    res.status(201).json({ success: true, message: 'Banner created successfully!', banner: newBanner });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateBanner(req, res) {
  try {
    const { id } = req.params;
    const {
      title,
      subtitle,
      image_url,
      module_type,
      banner_type,
      placement,
      target_route,
      route,
      sort_order,
      is_active
    } = req.body;

    if (!title) {
      return res.status(400).json({ success: false, message: 'Banner title is required' });
    }

    const normModule = (module_type === 'service_based' ? 'services' : module_type) || 'all';
    const normPlacement = String(placement || 'home_top').trim() || 'home_top';
    const rawRoute = target_route !== undefined ? target_route : route;
    const normRoute = rawRoute && String(rawRoute).trim() ? String(rawRoute).trim() : null;
    const normSortOrder = Number.isFinite(Number(sort_order)) ? Number(sort_order) : 0;
    const normActive = is_active === undefined ? 1 : (is_active ? 1 : 0);

    if (db.isConnected()) {
      await db.query(
        'UPDATE banners SET title = ?, subtitle = ?, image_url = ?, module_type = ?, banner_type = ?, placement = ?, target_route = ?, sort_order = ?, is_active = ? WHERE id = ?',
        [title, subtitle || '', image_url || '', normModule, banner_type || 'home', normPlacement, normRoute, normSortOrder, normActive, id]
      );
      const updated = {
        id: Number(id),
        title,
        subtitle: subtitle || '',
        image_url: image_url || '',
        module_type: normModule,
        banner_type: banner_type || 'home',
        placement: normPlacement,
        target_route: normRoute,
        sort_order: normSortOrder,
        is_active: normActive
      };
      const io = req.app.get('io');
      if (io) io.emit('banner_updated', updated);
      return res.json({ success: true, message: 'Banner updated successfully!', banner: updated });
    }

    const b = (db.memoryStore.banners || []).find((item) => item.id == id);
    if (!b) return res.status(404).json({ success: false, message: 'Banner not found' });

    b.title = title;
    b.subtitle = subtitle || '';
    if (image_url !== undefined) b.image_url = image_url;
    b.module_type = normModule;
    if (banner_type) b.banner_type = banner_type;
    b.placement = normPlacement;
    b.target_route = normRoute;
    b.sort_order = normSortOrder;
    b.is_active = normActive;

    const io = req.app.get('io');
    if (io) io.emit('banner_updated', b);

    res.json({ success: true, message: 'Banner updated successfully!', banner: b });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function toggleBannerStatus(req, res) {
  try {
    const { id } = req.params;
    const { is_active } = req.body;
    if (db.isConnected()) {
      await db.query('UPDATE banners SET is_active = ? WHERE id = ?', [is_active ? 1 : 0, id]);
    } else {
      const b = (db.memoryStore.banners || []).find((item) => item.id == id);
      if (b) b.is_active = is_active ? 1 : 0;
    }
    res.json({ success: true, message: 'Banner status updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function deleteBanner(req, res) {
  try {
    const { id } = req.params;
    if (db.isConnected()) {
      await db.query('DELETE FROM banners WHERE id = ?', [id]);
    } else {
      db.memoryStore.banners = (db.memoryStore.banners || []).filter((b) => b.id != id);
    }
    res.json({ success: true, message: 'Banner deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.15 REVIEWS & RATINGS
async function getAllReviews(req, res) {
  try {
    let reviews = [];
    if (db.isConnected()) {
      reviews = await db.query(`
        SELECT r.*, u.name AS user_name, v.business_name AS vendor_name, p.name AS product_name
        FROM reviews r
        LEFT JOIN users u ON r.user_id = u.id
        LEFT JOIN vendors v ON r.vendor_id = v.id
        LEFT JOIN products p ON r.product_id = p.id
        ORDER BY r.id DESC
      `);
    } else {
      reviews = [
        { id: 1, user_name: 'Neha Verma', vendor_name: 'Spice Hub', product_name: 'Butter Paneer Masala Gravy', rating: 5, comment: 'Butter paneer was warm and piping fresh! Reached in 13 mins.', status: 'approved' },
        { id: 2, user_name: 'Pooja Singh', vendor_name: 'Fresh Mart', product_name: 'Fresh Farm Milk 500ml', rating: 5, comment: 'Chilled fresh milk in early morning. Superb delivery service.', status: 'approved' },
        { id: 3, user_name: 'Neha Verma', vendor_name: 'Sweet Delights Bakery', product_name: 'Belgian Dark Chocolate Truffle Cake', rating: 5, comment: 'The chocolate truffle cake was absolute heaven!', status: 'approved' }
      ];
    }
    res.json({ success: true, count: reviews.length, reviews });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateReviewStatus(req, res) {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (db.isConnected()) {
      await db.query('UPDATE reviews SET status = ? WHERE id = ?', [status, id]);
    }
    res.json({ success: true, message: `Review status updated to ${status}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4.17 ADMIN SETTINGS
async function getSettings(req, res) {
  try {
    let settings = {};
    if (db.isConnected()) {
      const rows = await db.query('SELECT setting_key, setting_value, setting_group FROM admin_settings');
      rows.forEach((r) => { settings[r.setting_key] = r.setting_value; });
    } else {
      settings = db.memoryStore.settings;
    }
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateSettings(req, res) {
  try {
    const updates = req.body;
    if (db.isConnected()) {
      for (const [key, value] of Object.entries(updates)) {
        await db.query(
          'INSERT INTO admin_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = ?',
          [key, String(value), String(value)]
        );
      }
    } else {
      Object.assign(db.memoryStore.settings, updates);
    }
    res.json({ success: true, message: 'Settings saved successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getDatabaseInspector(req, res) {
  try {
    const sanitizeUser = (u) => {
      if (!u || typeof u !== 'object') return u;
      const copy = { ...u };
      delete copy.password_hash;
      return copy;
    };

    let tables = {};
    if (db.isConnected()) {
      const [users, vendors, products, categories, orders, banners, delivery_boys] = await Promise.all([
        db.query('SELECT id, name, email, phone, role, status, created_at FROM users ORDER BY id DESC LIMIT 100'),
        db.query('SELECT id, user_id, business_name, vendor_category, phone, email, city, is_open, approval_status, created_at FROM vendors ORDER BY id DESC LIMIT 100'),
        db.query('SELECT id, vendor_id, category_id, name, price, discount_price, stock, unit, food_type, is_available, approval_status FROM products ORDER BY id DESC LIMIT 100'),
        db.query('SELECT id, name, slug, module_type, is_active, sort_order FROM categories ORDER BY id ASC LIMIT 100'),
        db.query('SELECT id, order_code, customer_id, vendor_id, total_amount, payment_method, order_status, delivery_address_json, created_at FROM orders ORDER BY id DESC LIMIT 100'),
        db.query('SELECT id, title, subtitle, module_type, banner_type, is_active FROM banners ORDER BY id DESC LIMIT 50'),
        db.query('SELECT id, user_id, full_name, phone, vehicle_type, approval_status, is_online FROM delivery_boys ORDER BY id DESC LIMIT 100')
      ]);
      tables = { users, vendors, products, categories, orders, banners, delivery_boys };
    } else {
      tables = {
        users: (db.memoryStore.users || []).map(sanitizeUser),
        vendors: (db.memoryStore.vendors || []).map((v) => ({
          id: v.id,
          business_name: v.business_name,
          vendor_category: v.vendor_category,
          phone: v.phone,
          approval_status: v.approval_status,
          is_open: v.is_open
        })),
        products: (db.memoryStore.products || []).map((p) => ({
          id: p.id,
          vendor_id: p.vendor_id,
          category_id: p.category_id,
          name: p.name,
          price: p.price,
          unit: p.unit,
          is_available: p.is_available
        })),
        categories: db.memoryStore.categories || [],
        orders: db.memoryStore.orders || [],
        banners: db.memoryStore.banners || [],
        delivery_boys: db.memoryStore.delivery_boys || []
      };
    }

    res.json({
      success: true,
      mysql_connected: db.isConnected(),
      db_host: process.env.DB_HOST || 'localhost (not set - using memoryStore)',
      db_name: process.env.DB_NAME || 'quick_commerce_db',
      counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])),
      tables
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function resetAllData(req, res) {
  try {
    const confirmText = String((req.body && req.body.confirmText) || '').trim();
    if (confirmText !== 'CLEAR ALL DATA') {
      return res.status(400).json({
        success: false,
        message: 'Confirmation required: send { "confirmText": "CLEAR ALL DATA" }'
      });
    }

    let clearedTables = [];
    if (db.isConnected()) {
      clearedTables = await clearMysqlTables((sql) => db.query(sql));
    }
    clearMemoryStore(db.memoryStore);

    res.json({
      success: true,
      message: 'All operational data cleared successfully. Admin accounts preserved.',
      mysql_cleared: db.isConnected(),
      cleared_tables: clearedTables
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

const BULK_ENTITY_MAP = {
  products: { table: 'products', memoryKey: 'products' },
  categories: { table: 'categories', memoryKey: 'categories' },
  subcategories: { table: 'subcategories', memoryKey: 'subcategories' },
  customers: { table: 'users', memoryKey: 'users', extraWhere: "role = 'customer'" },
  vendors: { table: 'vendors', memoryKey: 'vendors' },
  delivery_boys: { table: 'delivery_boys', memoryKey: 'delivery_boys' },
  orders: { table: 'orders', memoryKey: 'orders' },
  coupons: { table: 'coupons', memoryKey: 'coupons' },
  banners: { table: 'banners', memoryKey: 'banners' },
  hero_videos: { table: 'hero_videos', memoryKey: 'hero_videos' },
  reviews: { table: 'reviews', memoryKey: 'reviews' }
};

async function bulkDeleteRecords(req, res) {
  try {
    const { entity, ids } = req.body || {};
    const cfg = BULK_ENTITY_MAP[String(entity || '').trim()];
    if (!cfg) {
      return res.status(400).json({ success: false, message: 'Invalid entity for bulk delete' });
    }
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'Select at least one item to delete' });
    }

    const cleanIds = ids
      .map((id) => (Number.isFinite(Number(id)) ? Number(id) : String(id).trim()))
      .filter((id) => id !== '' && id !== null && id !== undefined);

    if (cleanIds.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid IDs provided' });
    }

    let deletedCount = 0;

    if (db.isConnected()) {
      const placeholders = cleanIds.map(() => '?').join(', ');
      try {
        const whereClause = cfg.extraWhere
          ? `id IN (${placeholders}) AND ${cfg.extraWhere}`
          : `id IN (${placeholders})`;
        // Snapshot deleted records into trash_bin for restore capability
        try {
          const toDelete = await db.query(`SELECT * FROM ${cfg.table} WHERE ${whereClause}`, cleanIds);
          for (const rec of toDelete) {
            const label = rec.name || rec.business_name || rec.full_name || rec.order_code || rec.title || `${entity} #${rec.id}`;
            await db.query(
              'INSERT INTO trash_bin (entity_type, original_id, label, payload_json, deleted_by) VALUES (?, ?, ?, ?, ?)',
              [cfg.memoryKey, String(rec.id), String(label), JSON.stringify(rec), req.user?.name || 'Admin']
            );
          }
        } catch (_) {}

        await db.query('SET FOREIGN_KEY_CHECKS = 0');
        if (entity === 'orders') {
          await db.query(`DELETE FROM order_items WHERE order_id IN (${placeholders})`, cleanIds).catch(() => {});
        } else if (entity === 'categories') {
          await db.query(`DELETE FROM subcategories WHERE category_id IN (${placeholders})`, cleanIds).catch(() => {});
        }
        const result = await db.query(`DELETE FROM ${cfg.table} WHERE ${whereClause}`, cleanIds);
        deletedCount = result.affectedRows || cleanIds.length;
      } finally {
        await db.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
      }
    } else {
      const list = db.memoryStore[cfg.memoryKey] || [];
      const idSet = new Set(cleanIds.map((x) => String(x)));
      const before = list.length;
      if (!db.memoryStore.trash_bin) db.memoryStore.trash_bin = [];
      db.memoryStore[cfg.memoryKey] = list.filter((item) => {
        if (entity === 'customers' && item.role !== 'customer') return true;
        if (idSet.has(String(item.id))) {
          const label = item.name || item.business_name || item.full_name || item.order_code || item.title || `${entity} #${item.id}`;
          db.memoryStore.trash_bin.unshift({
            id: Date.now() + Math.floor(Math.random() * 1000),
            entity_type: cfg.memoryKey,
            original_id: String(item.id),
            label: String(label),
            payload_json: JSON.stringify(item),
            deleted_by: req.user?.name || 'Admin',
            deleted_at: new Date().toISOString()
          });
          return false;
        }
        return true;
      });
      deletedCount = before - db.memoryStore[cfg.memoryKey].length;
    }

    if (entity === 'banners') {
      const io = req.app.get('io');
      if (io) io.emit('banner_updated', { deleted_ids: cleanIds });
    }

    await recordAuditLog(req, 'BULK_DELETE', entity, cleanIds.join(','), `Moved ${deletedCount} ${entity} item(s) to Trash`);

    res.json({
      success: true,
      message: `${deletedCount} ${entity.replace('_', ' ')} moved to Trash`,
      deletedCount
    });
  } catch (err) {
    res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

// 4.21 HEADER HERO VIDEOS
async function getAllHeroVideos(req, res) {
  try {
    let videos = [];
    if (db.isConnected()) {
      videos = await db.query('SELECT * FROM hero_videos ORDER BY sort_order ASC, id ASC');
    } else {
      videos = [...(db.memoryStore.hero_videos || [])].sort(
        (a, b) => (a.sort_order || 0) - (b.sort_order || 0) || (a.id - b.id)
      );
    }
    res.json({ success: true, count: videos.length, videos });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function createHeroVideo(req, res) {
  try {
    const {
      title,
      module_type = 'all',
      video_url = '',
      poster_url = '',
      sort_order = 0,
      is_active = 1
    } = req.body || {};

    if (!title || !video_url) {
      return res.status(400).json({ success: false, message: 'Video title and video URL/file are required' });
    }

    const normModule = module_type === 'daily_needs' ? 'grocery' : module_type;
    let normSort = Number.isFinite(Number(sort_order)) ? Number(sort_order) : 0;
    const normActive = is_active ? 1 : 0;

    if (db.isConnected()) {
      if (normSort <= 0) {
        const [maxRes] = await db.query('SELECT COALESCE(MAX(sort_order), 0) AS maxSeq FROM hero_videos');
        normSort = (Number(maxRes?.maxSeq) || 0) + 1;
      }
      const result = await db.query(
        'INSERT INTO hero_videos (title, module_type, video_url, poster_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)',
        [title, normModule, video_url, poster_url || null, normSort, normActive]
      );
      const created = { id: result.insertId, title, module_type: normModule, video_url, poster_url, sort_order: normSort, is_active: normActive };
      return res.status(201).json({ success: true, message: 'Header video added!', video: created });
    }

    if (!db.memoryStore.hero_videos) db.memoryStore.hero_videos = [];
    if (normSort <= 0) {
      normSort = db.memoryStore.hero_videos.reduce((m, v) => Math.max(m, Number(v.sort_order) || 0), 0) + 1;
    }
    const newVideo = {
      id: Date.now(),
      title,
      module_type: normModule,
      video_url,
      poster_url: poster_url || '',
      sort_order: normSort,
      is_active: normActive,
      created_at: new Date().toISOString()
    };
    db.memoryStore.hero_videos.push(newVideo);
    res.status(201).json({ success: true, message: 'Header video added!', video: newVideo });
  } catch (err) {
    res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function updateHeroVideo(req, res) {
  try {
    const { id } = req.params;
    const { title, module_type = 'all', video_url, poster_url, sort_order = 0, is_active = 1 } = req.body || {};
    if (!title) {
      return res.status(400).json({ success: false, message: 'Video title is required' });
    }
    const normModule = module_type === 'daily_needs' ? 'grocery' : module_type;
    const normSort = Number.isFinite(Number(sort_order)) ? Number(sort_order) : 0;
    const normActive = is_active ? 1 : 0;

    if (db.isConnected()) {
      await db.query(
        'UPDATE hero_videos SET title = ?, module_type = ?, video_url = COALESCE(NULLIF(?, ""), video_url), poster_url = COALESCE(NULLIF(?, ""), poster_url), sort_order = ?, is_active = ? WHERE id = ?',
        [title, normModule, video_url || '', poster_url || '', normSort, normActive, id]
      );
      return res.json({ success: true, message: 'Header video updated!' });
    }

    const v = (db.memoryStore.hero_videos || []).find((item) => item.id == id);
    if (!v) return res.status(404).json({ success: false, message: 'Header video not found' });
    v.title = title;
    v.module_type = normModule;
    if (video_url) v.video_url = video_url;
    if (poster_url !== undefined) v.poster_url = poster_url;
    v.sort_order = normSort;
    v.is_active = normActive;
    res.json({ success: true, message: 'Header video updated!', video: v });
  } catch (err) {
    res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function toggleHeroVideoStatus(req, res) {
  try {
    const { id } = req.params;
    const { is_active } = req.body;
    if (db.isConnected()) {
      await db.query('UPDATE hero_videos SET is_active = ? WHERE id = ?', [is_active ? 1 : 0, id]);
    } else {
      const v = (db.memoryStore.hero_videos || []).find((item) => item.id == id);
      if (v) v.is_active = is_active ? 1 : 0;
    }
    res.json({ success: true, message: 'Header video status updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function deleteHeroVideo(req, res) {
  try {
    const { id } = req.params;
    if (db.isConnected()) {
      await db.query('DELETE FROM hero_videos WHERE id = ?', [id]);
    } else {
      db.memoryStore.hero_videos = (db.memoryStore.hero_videos || []).filter((v) => v.id != id);
    }
    res.json({ success: true, message: 'Header video deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  getDashboardKPIs,
  getAllCustomers,
  toggleCustomerStatus,
  getAllVendors,
  updateVendorApproval,
  updateVendorDocumentStatus,
  getAllDeliveryBoys,
  updateDeliveryBoyApproval,
  updateDeliveryBoyDocumentStatus,
  getAllCategories,
  createCategory,
  toggleCategoryStatus,
  deleteCategory,
  getAllSubcategories,
  createSubcategory,
  toggleSubcategoryStatus,
  deleteSubcategory,
  getAllProducts,
  toggleProductStatus,
  createProduct,
  getAllOrders,
  adminChangeOrderStatus,
  getAllCoupons,
  createCoupon,
  getAllBanners,
  createBanner,
  updateBanner,
  toggleBannerStatus,
  deleteBanner,
  sendBroadcastNotification,
  getReport,
  getAllReviews,
  updateReviewStatus,
  getCMSPages,
  updateCMSPage,
  getSettings,
  updateSettings,
  getDatabaseInspector,
  resetAllData,
  bulkDeleteRecords,
  getAllHeroVideos,
  createHeroVideo,
  updateHeroVideo,
  toggleHeroVideoStatus,
  deleteHeroVideo
};
