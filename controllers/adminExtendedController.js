const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { ROLES } = require('../config/constants');
const { sanitizeErrorMessage, recordAuditLog } = require('../utils/adminHelpers');

async function createCustomer(req, res) {
  try {
    const { name, phone, email = '', address = '' } = req.body || {};
    if (!name || !phone) {
      return res.status(400).json({ success: false, message: 'Customer full name and phone number are required.' });
    }
    const cleanPhone = String(phone).trim();
    const cleanEmail = String(email).trim() || null;

    let userId = null;
    if (db.isConnected()) {
      const existing = await db.query('SELECT id FROM users WHERE phone = ? OR (email IS NOT NULL AND email = ?)', [
        cleanPhone,
        cleanEmail || '__none__'
      ]);
      if (existing.length > 0) {
        return res.status(409).json({ success: false, message: 'A customer with this phone or email already exists.' });
      }
      const tempHash = await bcrypt.hash(Math.random().toString(36).slice(2), 10);
      const ins = await db.query(
        'INSERT INTO users (name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)',
        [name.trim(), cleanEmail || `${cleanPhone}@xwayu.local`, cleanPhone, tempHash, ROLES.CUSTOMER, 'active']
      );
      userId = ins.insertId;
      if (address.trim()) {
        try {
          await db.query(
            'INSERT INTO customer_addresses (user_id, label, address_line, is_default) VALUES (?, ?, ?, 1)',
            [userId, 'Home', address.trim()]
          );
        } catch (_) {}
      }
    } else {
      const existing = db.memoryStore.users.find(
        (u) => u.phone === cleanPhone || (cleanEmail && u.email === cleanEmail)
      );
      if (existing) {
        return res.status(409).json({ success: false, message: 'A customer with this phone or email already exists.' });
      }
      userId = Date.now();
      db.memoryStore.users.push({
        id: userId,
        name: name.trim(),
        email: cleanEmail || '',
        phone: cleanPhone,
        address: address.trim(),
        role: ROLES.CUSTOMER,
        status: 'active',
        created_at: new Date().toISOString()
      });
    }

    await recordAuditLog(req, 'CREATE', 'customer', userId, `Created customer ${name.trim()} (${cleanPhone})`);
    return res.status(201).json({
      success: true,
      data: { id: userId, name: name.trim(), phone: cleanPhone, email: cleanEmail },
      message: 'Customer added successfully.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function inviteVendor(req, res) {
  try {
    const {
      business_name,
      owner_name,
      phone,
      email,
      vendor_category = 'food',
      commission_rate = 15
    } = req.body || {};

    if (!business_name || !owner_name || !phone || !email) {
      return res.status(400).json({
        success: false,
        message: 'Business name, owner name, phone, and email are required.'
      });
    }

    const cleanPhone = String(phone).trim();
    const cleanEmail = String(email).trim();
    const comm = Math.min(100, Math.max(0, Number(commission_rate) || 15));

    let vendorId = null;
    if (db.isConnected()) {
      const existingUser = await db.query('SELECT id FROM users WHERE email = ? OR phone = ?', [cleanEmail, cleanPhone]);
      let userId = existingUser[0]?.id;
      if (!userId) {
        const tempHash = await bcrypt.hash('Vendor@123', 10);
        const uIns = await db.query(
          'INSERT INTO users (name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)',
          [owner_name.trim(), cleanEmail, cleanPhone, tempHash, ROLES.VENDOR, 'active']
        );
        userId = uIns.insertId;
      }
      const vIns = await db.query(
        `INSERT INTO vendors (user_id, business_name, legal_name, vendor_category, email, phone, address, pincode, latitude, longitude, commission_rate, approval_status, is_open)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0)`,
        [userId, business_name.trim(), owner_name.trim(), vendor_category, cleanEmail, cleanPhone, 'Onboarding Pending', '201301', 28.628, 77.365, comm]
      );
      vendorId = vIns.insertId;
    } else {
      vendorId = Date.now();
      db.memoryStore.vendors.unshift({
        id: vendorId,
        user_id: vendorId + 1,
        business_name: business_name.trim(),
        legal_name: owner_name.trim(),
        vendor_category,
        email: cleanEmail,
        phone: cleanPhone,
        commission_rate: comm,
        approval_status: 'pending',
        is_open: 0,
        rating: 5.0,
        created_at: new Date().toISOString()
      });
    }

    await recordAuditLog(req, 'INVITE', 'vendor', vendorId, `Invited vendor ${business_name.trim()} (${cleanEmail})`);
    return res.status(201).json({
      success: true,
      data: { id: vendorId, business_name: business_name.trim(), email: cleanEmail },
      message: `Vendor invitation created for ${business_name.trim()}.`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function createDeliveryBoy(req, res) {
  try {
    const { full_name, phone, email = '', vehicle_type = 'bike', vehicle_number = '', city = '' } = req.body || {};
    if (!full_name || !phone || !vehicle_number) {
      return res.status(400).json({
        success: false,
        message: 'Rider full name, phone number, and vehicle number are required.'
      });
    }
    const cleanPhone = String(phone).trim();
    const cleanEmail = String(email).trim() || `${cleanPhone}@rider.xwayu.local`;

    let riderId = null;
    if (db.isConnected()) {
      const existing = await db.query('SELECT id FROM users WHERE phone = ?', [cleanPhone]);
      let userId = existing[0]?.id;
      if (!userId) {
        const tempHash = await bcrypt.hash('Rider@123', 10);
        const uIns = await db.query(
          'INSERT INTO users (name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)',
          [full_name.trim(), cleanEmail, cleanPhone, tempHash, ROLES.DELIVERY_BOY, 'active']
        );
        userId = uIns.insertId;
      }
      const rIns = await db.query(
        `INSERT INTO delivery_boys (user_id, full_name, phone, email, vehicle_type, vehicle_number, city, approval_status, is_online)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', 0)`,
        [userId, full_name.trim(), cleanPhone, cleanEmail, vehicle_type, vehicle_number.trim().toUpperCase(), city.trim() || null]
      );
      riderId = rIns.insertId;
    } else {
      riderId = Date.now();
      db.memoryStore.delivery_boys.unshift({
        id: riderId,
        full_name: full_name.trim(),
        phone: cleanPhone,
        email: cleanEmail,
        vehicle_type,
        vehicle_number: vehicle_number.trim().toUpperCase(),
        city: city.trim(),
        approval_status: 'approved',
        is_online: 0,
        rating: 5.0,
        total_deliveries: 0,
        created_at: new Date().toISOString()
      });
    }

    await recordAuditLog(req, 'CREATE', 'delivery_boy', riderId, `Added rider ${full_name.trim()} (${vehicle_number})`);
    return res.status(201).json({
      success: true,
      data: { id: riderId, full_name: full_name.trim() },
      message: 'Rider added successfully.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getGlobalSearch(req, res) {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q || q.length < 2) {
      return res.json({ success: true, data: { orders: [], customers: [], vendors: [], products: [] }, message: 'Enter at least 2 characters.' });
    }

    let orders = [];
    let customers = [];
    let vendors = [];
    let products = [];

    if (db.isConnected()) {
      const like = `%${q}%`;
      orders = await db.query('SELECT id, order_code, total_amount, status FROM orders WHERE order_code LIKE ? LIMIT 5', [like]);
      customers = await db.query("SELECT id, name, phone FROM users WHERE role = 'customer' AND (name LIKE ? OR phone LIKE ?) LIMIT 5", [like, like]);
      vendors = await db.query('SELECT id, business_name, vendor_category, approval_status FROM vendors WHERE business_name LIKE ? LIMIT 5', [like]);
      products = await db.query('SELECT id, name, price, stock FROM products WHERE name LIKE ? LIMIT 5', [like]);
    } else {
      orders = (db.memoryStore.orders || []).filter((o) => String(o.order_code || '').toLowerCase().includes(q)).slice(0, 5);
      customers = (db.memoryStore.users || []).filter((u) => u.role === 'customer' && (String(u.name || '').toLowerCase().includes(q) || String(u.phone || '').includes(q))).slice(0, 5);
      vendors = (db.memoryStore.vendors || []).filter((v) => String(v.business_name || '').toLowerCase().includes(q)).slice(0, 5);
      products = (db.memoryStore.products || []).filter((p) => String(p.name || '').toLowerCase().includes(q)).slice(0, 5);
    }

    return res.json({
      success: true,
      data: { orders, customers, vendors, products },
      message: 'Search results loaded.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function updateCategory(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, module_type, image_url, description } = req.body || {};
    if (!name) {
      return res.status(400).json({ success: false, message: 'Category name is required.' });
    }
    if (db.isConnected()) {
      await db.query(
        'UPDATE categories SET name = ?, module_type = COALESCE(?, module_type), image_url = COALESCE(?, image_url), description = COALESCE(?, description) WHERE id = ?',
        [name.trim(), module_type || null, image_url !== undefined ? image_url : null, description !== undefined ? description : null, id]
      );
    } else {
      const cat = db.memoryStore.categories.find((c) => c.id === id);
      if (cat) {
        cat.name = name.trim();
        if (module_type) cat.module_type = module_type;
        if (image_url !== undefined) cat.image_url = image_url;
        if (description !== undefined) cat.description = description;
      }
    }
    await recordAuditLog(req, 'UPDATE', 'category', id, `Updated category ${name.trim()}`);
    return res.json({ success: true, data: null, message: 'Category updated successfully.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getRefunds(req, res) {
  try {
    let refunds = [];
    if (db.isConnected()) {
      try {
        refunds = await db.query('SELECT * FROM refund_requests ORDER BY created_at DESC LIMIT 200');
      } catch {
        refunds = db.memoryStore.refund_requests || [];
      }
    } else {
      refunds = db.memoryStore.refund_requests || [];
    }
    return res.json({ success: true, data: { refunds }, message: 'Refund requests loaded.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function createRefund(req, res) {
  try {
    const { order_code, customer_name = '', amount, reason = '' } = req.body || {};
    if (!order_code || !amount || Number(amount) <= 0) {
      return res.status(400).json({ success: false, message: 'Order code and valid refund amount are required.' });
    }
    let id = Date.now();
    if (db.isConnected()) {
      const ins = await db.query(
        'INSERT INTO refund_requests (order_code, customer_name, amount, reason, status) VALUES (?, ?, ?, ?, ?)',
        [String(order_code).trim(), customer_name.trim(), Number(amount), reason.trim(), 'pending']
      );
      id = ins.insertId;
    } else {
      db.memoryStore.refund_requests.unshift({
        id,
        order_code: String(order_code).trim(),
        customer_name: customer_name.trim(),
        amount: Number(amount),
        reason: reason.trim(),
        status: 'pending',
        created_at: new Date().toISOString()
      });
    }
    await recordAuditLog(req, 'CREATE', 'refund', id, `Created refund request for ${order_code} (₹${amount})`);
    return res.status(201).json({ success: true, data: { id }, message: 'Refund request created.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function updateRefundStatus(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    const { status, admin_note = '' } = req.body || {};
    if (!['approved', 'rejected', 'processed'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid refund status.' });
    }
    if (db.isConnected()) {
      await db.query('UPDATE refund_requests SET status = ?, admin_note = ?, updated_at = NOW() WHERE id = ?', [
        status,
        admin_note,
        id
      ]);
    } else {
      const r = (db.memoryStore.refund_requests || []).find((x) => x.id === id);
      if (r) {
        r.status = status;
        r.admin_note = admin_note;
      }
    }
    await recordAuditLog(req, 'UPDATE', 'refund', id, `Marked refund #${id} as ${status}`);
    return res.json({ success: true, data: null, message: `Refund marked as ${status}.` });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getSupportTickets(req, res) {
  try {
    let tickets = [];
    if (db.isConnected()) {
      try {
        tickets = await db.query('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 200');
      } catch {
        tickets = db.memoryStore.support_tickets || [];
      }
    } else {
      tickets = db.memoryStore.support_tickets || [];
    }
    return res.json({ success: true, data: { tickets }, message: 'Support tickets loaded.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function updateSupportTicket(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    const { status, priority, admin_reply } = req.body || {};
    if (db.isConnected()) {
      await db.query(
        'UPDATE support_tickets SET status = COALESCE(?, status), priority = COALESCE(?, priority), admin_reply = COALESCE(?, admin_reply) WHERE id = ?',
        [status || null, priority || null, admin_reply !== undefined ? admin_reply : null, id]
      );
    } else {
      const t = (db.memoryStore.support_tickets || []).find((x) => x.id === id);
      if (t) {
        if (status) t.status = status;
        if (priority) t.priority = priority;
        if (admin_reply !== undefined) t.admin_reply = admin_reply;
      }
    }
    await recordAuditLog(req, 'UPDATE', 'support_ticket', id, `Updated support ticket #${id}`);
    return res.json({ success: true, data: null, message: 'Support ticket updated.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getServiceZones(req, res) {
  try {
    let zones = [];
    if (db.isConnected()) {
      try {
        zones = await db.query('SELECT * FROM delivery_zones ORDER BY id DESC');
      } catch {
        zones = db.memoryStore.service_zones || [];
      }
    } else {
      zones = db.memoryStore.service_zones || [];
    }
    return res.json({ success: true, data: { zones }, message: 'Service zones loaded.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function createServiceZone(req, res) {
  try {
    const { name, city, pincodes = '', base_delivery_charge = 25, free_above = 299 } = req.body || {};
    if (!name || !city) {
      return res.status(400).json({ success: false, message: 'Zone name and city are required.' });
    }
    let id = Date.now();
    if (db.isConnected()) {
      try {
        const ins = await db.query(
          'INSERT INTO delivery_zones (name, city, pincodes, base_delivery_charge, is_active) VALUES (?, ?, ?, ?, 1)',
          [name.trim(), city.trim(), pincodes.trim(), Number(base_delivery_charge) || 25]
        );
        id = ins.insertId;
      } catch {
        db.memoryStore.service_zones.unshift({
          id,
          name: name.trim(),
          city: city.trim(),
          pincodes: pincodes.trim(),
          base_delivery_charge: Number(base_delivery_charge) || 25,
          free_above: Number(free_above) || 299,
          is_active: 1
        });
      }
    } else {
      db.memoryStore.service_zones.unshift({
        id,
        name: name.trim(),
        city: city.trim(),
        pincodes: pincodes.trim(),
        base_delivery_charge: Number(base_delivery_charge) || 25,
        free_above: Number(free_above) || 299,
        is_active: 1
      });
    }
    await recordAuditLog(req, 'CREATE', 'service_zone', id, `Created zone ${name.trim()} (${city.trim()})`);
    return res.status(201).json({ success: true, data: { id }, message: 'Service zone added.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function deleteServiceZone(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (db.isConnected()) {
      try {
        await db.query('DELETE FROM delivery_zones WHERE id = ?', [id]);
      } catch (_) {}
    }
    db.memoryStore.service_zones = (db.memoryStore.service_zones || []).filter((z) => z.id !== id);
    await recordAuditLog(req, 'DELETE', 'service_zone', id, `Deleted service zone #${id}`);
    return res.json({ success: true, data: null, message: 'Service zone removed.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function getTaxRules(req, res) {
  try {
    let rules = [];
    if (db.isConnected()) {
      try {
        rules = await db.query('SELECT * FROM tax_rules ORDER BY id ASC');
      } catch {
        rules = db.memoryStore.tax_rules || [];
      }
    } else {
      rules = db.memoryStore.tax_rules || [];
    }
    return res.json({ success: true, data: { rules }, message: 'Tax rules loaded.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function createTaxRule(req, res) {
  try {
    const { category_type, name, gst_percentage } = req.body || {};
    if (!category_type || !name) {
      return res.status(400).json({ success: false, message: 'Category type and tax rule name are required.' });
    }
    const gst = Math.min(100, Math.max(0, Number(gst_percentage) || 0));
    let id = Date.now();
    if (db.isConnected()) {
      const ins = await db.query(
        'INSERT INTO tax_rules (category_type, name, gst_percentage, is_active) VALUES (?, ?, ?, 1)',
        [category_type, name.trim(), gst]
      );
      id = ins.insertId;
    } else {
      db.memoryStore.tax_rules.push({ id, category_type, name: name.trim(), gst_percentage: gst, is_active: 1 });
    }
    await recordAuditLog(req, 'CREATE', 'tax_rule', id, `Added GST rule ${name.trim()} (${gst}%)`);
    return res.status(201).json({ success: true, data: { id }, message: 'GST rule created.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function deleteTaxRule(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (db.isConnected()) {
      await db.query('DELETE FROM tax_rules WHERE id = ?', [id]);
    }
    db.memoryStore.tax_rules = (db.memoryStore.tax_rules || []).filter((r) => r.id !== id);
    await recordAuditLog(req, 'DELETE', 'tax_rule', id, `Deleted tax rule #${id}`);
    return res.json({ success: true, data: null, message: 'GST rule deleted.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

async function bulkImportProducts(req, res) {
  try {
    const rows = Array.isArray(req.body?.products) ? req.body.products : [];
    if (rows.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid product rows provided for import.' });
    }

    let imported = 0;
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.name || !row.price || Number(row.price) <= 0) {
        errors.push(`Row ${i + 1}: Missing valid product name or price.`);
        continue;
      }
      if (db.isConnected()) {
        try {
          await db.query(
            `INSERT INTO products (vendor_id, category_id, name, slug, description, price, stock, unit, is_available)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
            [
              Number(row.vendor_id) || 1,
              Number(row.category_id) || 1,
              String(row.name).trim(),
              `${String(row.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}-${i}`,
              String(row.description || '').trim(),
              Number(row.price),
              Number(row.stock) || 10,
              String(row.unit || '1 unit').trim()
            ]
          );
          imported++;
        } catch (err) {
          errors.push(`Row ${i + 1} (${row.name}): ${sanitizeErrorMessage(err)}`);
        }
      } else {
        db.memoryStore.products.unshift({
          id: Date.now() + i,
          vendor_id: Number(row.vendor_id) || 1,
          category_id: Number(row.category_id) || 1,
          name: String(row.name).trim(),
          price: Number(row.price),
          stock: Number(row.stock) || 10,
          unit: String(row.unit || '1 unit').trim(),
          is_available: 1
        });
        imported++;
      }
    }

    await recordAuditLog(req, 'BULK_IMPORT', 'product', null, `Imported ${imported} products (${errors.length} failed)`);
    return res.json({
      success: true,
      data: { imported, failed: errors.length, errors },
      message: `Imported ${imported} product(s).`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: sanitizeErrorMessage(err) });
  }
}

module.exports = {
  createCustomer,
  inviteVendor,
  createDeliveryBoy,
  getGlobalSearch,
  updateCategory,
  getRefunds,
  createRefund,
  updateRefundStatus,
  getSupportTickets,
  updateSupportTicket,
  getServiceZones,
  createServiceZone,
  deleteServiceZone,
  getTaxRules,
  createTaxRule,
  deleteTaxRule,
  bulkImportProducts
};
