const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { generateToken } = require('../config/jwt');
const orderService = require('../services/orderService');
const dispatchService = require('../services/dispatchService');
const { ORDER_STATUSES, ROLES, SOCKET_EVENTS } = require('../config/constants');

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

async function sendOtp(req, res) {
  try {
    const phone = String(req.body.phone || '').trim();
    if (!phone || phone.length < 10) {
      return res.status(400).json({ success: false, message: 'Valid 10-digit phone number required' });
    }
    const otp = '1234';
    console.log(`📲 [Driver Auth] OTP for ${phone}: ${otp}`);
    res.json({
      success: true,
      otp,
      message: `OTP sent to +91 ${phone} (Demo OTP: 1234)`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function verifyOtp(req, res) {
  try {
    const phone = String(req.body.phone || '').trim();
    const otp = String(req.body.otp || '').trim();
    const fullName = String(req.body.full_name || 'XWayu Partner').trim();

    if (!phone || !otp) {
      return res.status(400).json({ success: false, message: 'Phone and OTP are required' });
    }
    if (otp !== '1234' && otp !== '123456') {
      return res.status(400).json({ success: false, message: 'Invalid OTP. Use 1234 for demo.' });
    }

    let userId = null;
    let rider = null;

    if (db.isConnected()) {
      const users = await db.query('SELECT * FROM users WHERE phone = ? AND role = ?', [phone, ROLES.DELIVERY_BOY]);
      if (users.length > 0) {
        userId = users[0].id;
      } else {
        const email = `driver_${phone.replace(/\D/g, '')}@xwayu.app`;
        const hash = await bcrypt.hash('xwayu123', 8);
        const insUser = await db.query(
          'INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
          [fullName, email, phone, hash, ROLES.DELIVERY_BOY]
        );
        userId = insUser.insertId;
      }

      const riders = await db.query('SELECT * FROM delivery_boys WHERE user_id = ? OR phone = ?', [userId, phone]);
      if (riders.length > 0) {
        rider = riders[0];
      } else {
        const email = `driver_${phone.replace(/\D/g, '')}@xwayu.app`;
        const insRider = await db.query(
          `INSERT INTO delivery_boys (user_id, full_name, phone, email, vehicle_type, approval_status)
           VALUES (?, ?, ?, ?, 'bike', 'pending')`,
          [userId, fullName, phone, email]
        );
        const created = await db.query('SELECT * FROM delivery_boys WHERE id = ?', [insRider.insertId]);
        rider = created[0];
      }
    } else {
      let user = db.memoryStore.users.find((u) => u.phone === phone && u.role === ROLES.DELIVERY_BOY);
      if (!user) {
        user = {
          id: db.memoryStore.users.length + 1,
          name: fullName,
          email: `driver_${phone}@xwayu.app`,
          phone,
          role: ROLES.DELIVERY_BOY,
          status: 'active'
        };
        db.memoryStore.users.push(user);
      }
      userId = user.id;

      rider = db.memoryStore.delivery_boys.find((b) => b.user_id === userId || b.phone === phone);
      if (!rider) {
        rider = {
          id: db.memoryStore.delivery_boys.length + 1,
          user_id: userId,
          full_name: fullName,
          phone,
          email: user.email,
          vehicle_type: 'bike',
          vehicle_number: '',
          approval_status: 'pending',
          is_online: 0,
          wallet_balance: 100,
          total_deliveries: 0,
          total_cod_collected: 0,
          documents_json: '{}'
        };
        db.memoryStore.delivery_boys.push(rider);
      }
    }

    const token = generateToken({
      id: userId,
      deliveryBoyId: rider.id,
      phone,
      email: rider.email,
      role: ROLES.DELIVERY_BOY,
      name: rider.full_name
    });

    res.json({
      success: true,
      message: 'Driver authenticated successfully',
      token,
      rider: {
        ...rider,
        documents: safeJsonParse(rider.documents_json, {}),
        vehicle_details: safeJsonParse(rider.vehicle_details_json, {}),
        bank_details: safeJsonParse(rider.bank_details_json, {}),
        modes: safeJsonParse(rider.modes_json, { ride: true, delivery: true })
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function submitOnboarding(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || req.body.rider_id;
    const {
      full_name,
      email,
      city,
      dob,
      gender,
      emergency_contact,
      selfie_url,
      vehicle_type,
      vehicle_number,
      vehicle_details,
      bank_details,
      modes,
      documents
    } = req.body;

    if (!riderId) {
      return res.status(400).json({ success: false, message: 'Driver ID missing from token' });
    }

    const docsObj = documents && typeof documents === 'object' ? documents : {};
    const dlDoc = docsObj.driving_license || {};
    const aadhaarDoc = docsObj.aadhaar_card || {};
    const bankObj = bank_details && typeof bank_details === 'object' ? bank_details : {};
    const vehObj = vehicle_details && typeof vehicle_details === 'object' ? vehicle_details : {};

    const docsJson = JSON.stringify(docsObj);
    const vehJson = JSON.stringify(vehObj);
    const bankJson = JSON.stringify(bankObj);
    const modesJson = JSON.stringify(modes || { ride: true, delivery: true });

    if (db.isConnected()) {
      await db.query(
        `UPDATE delivery_boys SET
          full_name = COALESCE(NULLIF(?, ''), full_name),
          email = COALESCE(NULLIF(?, ''), email),
          city = ?,
          dob = ?,
          gender = ?,
          emergency_contact = ?,
          selfie_url = COALESCE(?, selfie_url),
          vehicle_type = COALESCE(NULLIF(?, ''), vehicle_type),
          vehicle_number = COALESCE(NULLIF(?, ''), vehicle_number),
          driving_license_no = COALESCE(?, driving_license_no),
          license_doc_url = COALESCE(?, license_doc_url),
          aadhaar_no = COALESCE(?, aadhaar_no),
          aadhaar_doc_url = COALESCE(?, aadhaar_doc_url),
          bank_name = COALESCE(?, bank_name),
          bank_account_no = COALESCE(?, bank_account_no),
          bank_ifsc = COALESCE(?, bank_ifsc),
          documents_json = ?,
          vehicle_details_json = ?,
          bank_details_json = ?,
          modes_json = ?,
          approval_status = IF(approval_status = 'approved', 'approved', 'pending'),
          updated_at = NOW()
        WHERE id = ?`,
        [
          full_name || '',
          email || '',
          city || null,
          dob || null,
          gender || null,
          emergency_contact || null,
          selfie_url || null,
          vehicle_type || vehObj.type || 'bike',
          vehicle_number || vehObj.number_plate || '',
          dlDoc.doc_number || null,
          dlDoc.front_image_url || dlDoc.front_image_path || null,
          aadhaarDoc.doc_number || null,
          aadhaarDoc.front_image_url || aadhaarDoc.front_image_path || null,
          bankObj.upi_id ? 'UPI' : 'Bank Account',
          bankObj.account_number || null,
          bankObj.ifsc_code || null,
          docsJson,
          vehJson,
          bankJson,
          modesJson,
          riderId
        ]
      );
    } else {
      const r = db.memoryStore.delivery_boys.find((b) => b.id == riderId);
      if (r) {
        if (full_name) r.full_name = full_name;
        if (email) r.email = email;
        r.city = city;
        r.dob = dob;
        r.gender = gender;
        r.emergency_contact = emergency_contact;
        if (selfie_url) r.selfie_url = selfie_url;
        r.vehicle_type = vehicle_type || vehObj.type || r.vehicle_type;
        r.vehicle_number = vehicle_number || vehObj.number_plate || r.vehicle_number;
        r.documents_json = docsJson;
        r.vehicle_details_json = vehJson;
        r.bank_details_json = bankJson;
        r.modes_json = modesJson;
      }
    }

    const io = req.app.get('io');
    if (io) {
      io.to('admin_room').emit('driver_kyc_submitted', {
        riderId,
        full_name,
        docCount: Object.keys(docsObj).length
      });
    }

    res.json({
      success: true,
      rider_id: riderId,
      approval_status: 'pending',
      uploaded_docs_count: Object.keys(docsObj).length,
      message: 'Driver profile & all KYC documents saved to database for Admin review.'
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getRiderProfile(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || req.params.riderId || 1;
    let rider = null;

    if (db.isConnected()) {
      const rows = await db.query('SELECT * FROM delivery_boys WHERE id = ?', [riderId]);
      rider = rows[0];
    } else {
      rider = db.memoryStore.delivery_boys.find((b) => b.id == riderId) || db.memoryStore.delivery_boys[0];
    }

    if (!rider) return res.status(404).json({ success: false, message: 'Delivery rider not found' });
    res.json({
      success: true,
      rider: {
        ...rider,
        documents: safeJsonParse(rider.documents_json, {}),
        vehicle_details: safeJsonParse(rider.vehicle_details_json, {}),
        bank_details: safeJsonParse(rider.bank_details_json, {}),
        modes: safeJsonParse(rider.modes_json, { ride: true, delivery: true })
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function toggleOnlineStatus(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || req.params.riderId || 1;
    const { is_online, active_mode } = req.body;
    const onlineVal = is_online ? 1 : 0;

    if (db.isConnected()) {
      await db.query(
        'UPDATE delivery_boys SET is_online = ?, active_mode = COALESCE(?, active_mode) WHERE id = ?',
        [onlineVal, active_mode || null, riderId]
      );
    } else {
      const r = db.memoryStore.delivery_boys.find((b) => b.id == riderId);
      if (r) {
        r.is_online = onlineVal;
        if (active_mode) r.active_mode = active_mode;
      }
    }

    res.json({
      success: true,
      message: `Rider is now ${onlineVal ? 'ONLINE' : 'OFFLINE'}`,
      is_online: !!onlineVal,
      active_mode: active_mode || 'delivery'
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function updateGPSLocation(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || req.params.riderId || 1;
    const { latitude, longitude, active_order_id } = req.body;

    if (latitude == null || longitude == null) {
      return res.status(400).json({ success: false, message: 'latitude and longitude are required' });
    }

    if (db.isConnected()) {
      await db.query(
        'UPDATE delivery_boys SET current_latitude = ?, current_longitude = ?, last_location_updated_at = NOW() WHERE id = ?',
        [latitude, longitude, riderId]
      );
    } else {
      const r = db.memoryStore.delivery_boys.find((b) => b.id == riderId);
      if (r) {
        r.current_latitude = latitude;
        r.current_longitude = longitude;
      }
    }

    const io = req.app.get('io');
    if (io && active_order_id) {
      io.to(`order_${active_order_id}`).emit(SOCKET_EVENTS.RIDER_LOCATION_BROADCAST, {
        orderId: active_order_id,
        riderId,
        latitude,
        longitude,
        timestamp: new Date().toISOString()
      });
    }

    res.json({ success: true, message: 'GPS location updated', latitude, longitude });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getAvailableOrders(req, res) {
  try {
    let orders = [];
    if (db.isConnected()) {
      const rows = await db.query(
        `SELECT o.*,
                v.business_name AS vendor_name,
                v.address AS vendor_address,
                v.phone AS vendor_phone,
                u.name AS customer_name,
                u.phone AS customer_phone
         FROM orders o
         LEFT JOIN vendors v ON o.vendor_id = v.id
         LEFT JOIN users u ON o.customer_id = u.id
         WHERE o.order_status IN ('accepted', 'preparing', 'ready_for_pickup')
           AND (o.delivery_boy_id IS NULL OR o.delivery_boy_id = 0)
         ORDER BY o.id DESC
         LIMIT 20`
      );

      for (const row of rows) {
        const items = await db.query('SELECT product_name, quantity, price AS unit_price, subtotal AS total_price FROM order_items WHERE order_id = ?', [row.id]);
        orders.push({
          ...row,
          delivery_address: safeJsonParse(row.delivery_address_json, { full_address: row.delivery_address_json }),
          items
        });
      }
    } else {
      orders = (db.memoryStore.orders || []).filter(
        (o) => ['accepted', 'preparing', 'ready_for_pickup'].includes(o.order_status) && !o.delivery_boy_id
      );
    }

    res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getMyActiveOrder(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || 1;
    let order = null;

    if (db.isConnected()) {
      const rows = await db.query(
        `SELECT o.*, v.business_name AS vendor_name, v.address AS vendor_address, v.phone AS vendor_phone,
                u.name AS customer_name, u.phone AS customer_phone
         FROM orders o
         LEFT JOIN vendors v ON o.vendor_id = v.id
         LEFT JOIN users u ON o.customer_id = u.id
         WHERE o.delivery_boy_id = ? AND o.order_status IN ('assigned', 'picked_up', 'out_for_delivery')
         ORDER BY o.id DESC LIMIT 1`,
        [riderId]
      );
      if (rows.length > 0) {
        const items = await db.query('SELECT product_name, quantity, price AS unit_price, subtotal AS total_price FROM order_items WHERE order_id = ?', [rows[0].id]);
        order = { ...rows[0], delivery_address: safeJsonParse(rows[0].delivery_address_json, {}), items };
      }
    } else {
      order = (db.memoryStore.orders || []).find(
        (o) => o.delivery_boy_id == riderId && ['assigned', 'picked_up', 'out_for_delivery'].includes(o.order_status)
      ) || null;
    }

    res.json({ success: true, order });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getDriverOrderHistory(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || 1;
    let orders = [];
    if (db.isConnected()) {
      orders = await db.query(
        `SELECT o.*, v.business_name AS vendor_name, v.address AS vendor_address, u.name AS customer_name
         FROM orders o
         LEFT JOIN vendors v ON o.vendor_id = v.id
         LEFT JOIN users u ON o.customer_id = u.id
         WHERE o.delivery_boy_id = ? AND o.order_status IN ('delivered', 'cancelled')
         ORDER BY o.id DESC LIMIT 50`,
        [riderId]
      );
    } else {
      orders = (db.memoryStore.orders || []).filter(
        (o) => o.delivery_boy_id == riderId && ['delivered', 'cancelled'].includes(o.order_status)
      );
    }
    res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function acceptOrder(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || 1;
    const { orderId } = req.params;

    if (db.isConnected()) {
      const rows = await db.query('SELECT * FROM orders WHERE id = ?', [orderId]);
      if (rows.length === 0) return res.status(404).json({ success: false, message: 'Order not found' });
      const order = rows[0];
      if (order.delivery_boy_id && order.delivery_boy_id != riderId) {
        return res.status(409).json({ success: false, message: 'Order already accepted by another rider.' });
      }

      await db.query(
        "UPDATE orders SET delivery_boy_id = ?, order_status = 'assigned' WHERE id = ?",
        [riderId, orderId]
      );
      await db.query('UPDATE delivery_boys SET active_order_id = ? WHERE id = ?', [orderId, riderId]);
      await db.query(
        "INSERT INTO order_status_logs (order_id, status, notes, created_by_user_id) VALUES (?, 'assigned', ?, ?)",
        [orderId, `Accepted by delivery partner #${riderId}`, req.user.id || null]
      );
    } else {
      const order = db.memoryStore.orders.find((o) => o.id == orderId);
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
      order.delivery_boy_id = riderId;
      order.order_status = 'assigned';
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('order_status_updated', { orderId, status: 'assigned', delivery_boy_id: riderId });
      io.to(`order_${orderId}`).emit(SOCKET_EVENTS.ORDER_STATUS_CHANGED, {
        orderId,
        status: 'assigned',
        delivery_boy_id: riderId,
        riderName: req.user.name
      });
    }

    res.json({ success: true, message: 'Order assigned to you!', orderId, status: 'assigned' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function markOrderPickedUp(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || 1;
    const { orderId } = req.params;

    await orderService.updateOrderStatus(orderId, ORDER_STATUSES.OUT_FOR_DELIVERY, {
      role: 'delivery_boy',
      riderId,
      userId: req.user.id,
      name: req.user.name
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('order_status_updated', { orderId, status: 'out_for_delivery', delivery_boy_id: riderId });
    }

    res.json({ success: true, message: 'Order picked up! Out for delivery.', orderId, status: 'out_for_delivery' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function respondToDispatch(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || 1;
    const { orderId, decision } = req.body;

    if (!orderId || !['accept', 'reject'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'orderId and valid decision (accept/reject) required' });
    }

    const result = await dispatchService.handleRiderDecision(orderId, riderId, decision);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function verifyAndDeliver(req, res) {
  try {
    const riderId = req.user.deliveryBoyId || 1;
    const { orderId } = req.params;
    const { otp } = req.body;

    if (!otp) {
      return res.status(400).json({ success: false, message: 'Customer delivery OTP is required' });
    }

    let order = null;
    if (db.isConnected()) {
      const rows = await db.query('SELECT * FROM orders WHERE id = ?', [orderId]);
      order = rows[0];
    } else {
      order = db.memoryStore.orders.find((o) => o.id == orderId);
    }

    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    if (order.delivery_otp && String(order.delivery_otp).trim() !== String(otp).trim()) {
      return res.status(400).json({ success: false, message: 'Invalid OTP! Please ask customer for the exact 4-digit delivery OTP.' });
    }

    await orderService.updateOrderStatus(orderId, ORDER_STATUSES.DELIVERED, {
      role: 'delivery_boy',
      riderId,
      userId: req.user.id,
      name: req.user.name
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('order_status_updated', { orderId, status: 'delivered', delivery_boy_id: riderId });
    }

    res.json({
      success: true,
      message: 'Order successfully delivered! Earnings credited to wallet.',
      orderId,
      earnings_credited: parseFloat(order.delivery_boy_earnings || order.delivery_charge || 45)
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  sendOtp,
  verifyOtp,
  submitOnboarding,
  getRiderProfile,
  toggleOnlineStatus,
  updateGPSLocation,
  getAvailableOrders,
  getMyActiveOrder,
  getDriverOrderHistory,
  acceptOrder,
  markOrderPickedUp,
  respondToDispatch,
  verifyAndDeliver
};
