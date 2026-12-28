const mysql = require('mysql2/promise');
require('dotenv').config();
const { STARTER_VENDORS, STARTER_PRODUCTS } = require('../utils/defaultCatalogSeed');

let pool = null;
let isConnected = false;

// In-memory clean dataset: Admin accounts + professional starter catalog
const memoryStore = {
  users: [
    { id: 1, name: 'Super Administrator', email: 'superadmin@quickcommerce.com', phone: '+919999900001', role: 'super_admin', status: 'active', password_hash: '$2b$10$wU05Uls02P8Q9aL7Qc4LKeFqT41M0e7kUo52/zS09GzXqQhD2s2qW' },
    { id: 2, name: 'Operations Admin', email: 'admin@quickcommerce.com', phone: '+919999900002', role: 'admin', status: 'active', password_hash: '$2b$10$wU05Uls02P8Q9aL7Qc4LKeFqT41M0e7kUo52/zS09GzXqQhD2s2qW' }
  ],
  vendors: [...STARTER_VENDORS],
  otps: [],
  delivery_boys: [],
  categories: [
    // 1. FOOD CATEGORIES
    { id: 1, name: 'North Indian & Meals', slug: 'north-indian-meals', module_type: 'food', is_active: 1, sort_order: 1, icon_url: '🍲', description: 'Curries, biryanis, gravies and thalis' },
    { id: 2, name: 'Fast Food, Burgers & Pizza', slug: 'fast-food-pizza', module_type: 'food', is_active: 1, sort_order: 2, icon_url: '🍔', description: 'Burgers, cheesy pizzas, wraps and fries' },
    { id: 3, name: 'Bakery, Cakes & Desserts', slug: 'bakery-cakes-desserts', module_type: 'food', is_active: 1, sort_order: 3, icon_url: '🎂', description: 'Fresh birthday cakes, pastries and brownies' },

    // 2. E-COMMERCE CATEGORIES
    { id: 4, name: 'Fashion & Apparel', slug: 'fashion-apparel', module_type: 'ecommerce', is_active: 1, sort_order: 4, icon_url: '👕', description: "Men's, women's, footwear and clothing accessories" },
    { id: 5, name: 'Electronics & Mobile Gadgets', slug: 'electronics-gadgets', module_type: 'ecommerce', is_active: 1, sort_order: 5, icon_url: '📱', description: 'Smartwatches, headphones, chargers and powerbanks' },
    { id: 6, name: 'Home & Kitchen Essentials', slug: 'home-kitchen', module_type: 'ecommerce', is_active: 1, sort_order: 6, icon_url: '🍳', description: 'Cookware, storage, home decor and bedding' },
    { id: 7, name: 'Beauty & Personal Care', slug: 'beauty-personal-care', module_type: 'ecommerce', is_active: 1, sort_order: 7, icon_url: '💄', description: 'Skincare, perfumes, hair styling and grooming' },

    // 3. SERVICE BASED (URBAN CLAP STYLE)
    { id: 8, name: 'Home Cleaning & Pest Control', slug: 'home-cleaning-pest-control', module_type: 'services', is_active: 1, sort_order: 8, icon_url: '🧹', description: 'Full home deep cleaning, kitchen, bathroom & pest control' },
    { id: 9, name: 'Electrician, Plumber & Carpenter', slug: 'electrician-plumber-carpenter', module_type: 'services', is_active: 1, sort_order: 9, icon_url: '🔧', description: 'Doorstep wiring repairs, plumbing fixes and woodwork' },
    { id: 10, name: 'AC & Appliance Repair', slug: 'ac-appliance-repair', module_type: 'services', is_active: 1, sort_order: 10, icon_url: '❄️', description: 'AC servicing, gas refill, washing machine and RO service' },
    { id: 11, name: 'Salon & Spa for Men & Women', slug: 'salon-spa-grooming', module_type: 'services', is_active: 1, sort_order: 11, icon_url: '💇', description: 'Haircut, facial, waxing, cleanup and body massage' },

    // 4. GROCERY CATEGORIES
    { id: 12, name: 'Fruits & Vegetables', slug: 'fruits-vegetables', module_type: 'grocery', is_active: 1, sort_order: 12, icon_url: '🥦', description: 'Farm fresh green veggies and organic juicy fruits' },
    { id: 13, name: 'Dairy, Bread & Eggs', slug: 'dairy-bread-eggs', module_type: 'grocery', is_active: 1, sort_order: 13, icon_url: '🥛', description: 'Farm milk, butter, paneer, brown bread and eggs' },
    { id: 14, name: 'Atta, Rice, Oil & Dals', slug: 'atta-rice-oil-dals', module_type: 'grocery', is_active: 1, sort_order: 14, icon_url: '🌾', description: 'Chakki fresh atta, aged basmati, pulses and cooking oils' },
    { id: 15, name: 'Snacks & Beverages', slug: 'snacks-beverages', module_type: 'grocery', is_active: 1, sort_order: 15, icon_url: '🥤', description: 'Chips, namkeen, cold drinks, juices and cookies' }
  ],
  subcategories: [
    // Subcategories for Food
    { id: 1, category_id: 1, name: 'Main Course Curries & Dal', slug: 'main-course-curries', is_active: 1, sort_order: 1 },
    { id: 2, category_id: 1, name: 'Biryani, Pulao & Rice', slug: 'biryani-pulao-rice', is_active: 1, sort_order: 2 },
    { id: 3, category_id: 1, name: 'Tandoori Kebabs & Starters', slug: 'tandoori-kebabs', is_active: 1, sort_order: 3 },
    { id: 4, category_id: 2, name: 'Crispy Burgers & Wraps', slug: 'crispy-burgers-wraps', is_active: 1, sort_order: 1 },
    { id: 5, category_id: 2, name: 'Cheesy Gourmet Pizzas', slug: 'cheesy-pizzas', is_active: 1, sort_order: 2 },
    { id: 6, category_id: 2, name: 'Fries & Sides', slug: 'fries-sides', is_active: 1, sort_order: 3 },
    { id: 7, category_id: 3, name: 'Birthday & Custom Cakes', slug: 'birthday-cakes', is_active: 1, sort_order: 1 },
    { id: 8, category_id: 3, name: 'Pastries & Cheesecakes', slug: 'pastries-cheesecakes', is_active: 1, sort_order: 2 },

    // Subcategories for E-commerce
    { id: 9, category_id: 4, name: "Men's Casual & Formal Wear", slug: 'mens-wear', is_active: 1, sort_order: 1 },
    { id: 10, category_id: 4, name: "Women's Ethnic & Western", slug: 'womens-wear', is_active: 1, sort_order: 2 },
    { id: 11, category_id: 4, name: 'Footwear & Sneakers', slug: 'footwear-sneakers', is_active: 1, sort_order: 3 },
    { id: 12, category_id: 5, name: 'Smartwatches & Fitness Trackers', slug: 'smartwatches', is_active: 1, sort_order: 1 },
    { id: 13, category_id: 5, name: 'Wireless Earbuds & Headphones', slug: 'earbuds-headphones', is_active: 1, sort_order: 2 },
    { id: 14, category_id: 5, name: 'Fast Chargers & Cables', slug: 'chargers-cables', is_active: 1, sort_order: 3 },
    { id: 15, category_id: 6, name: 'Cookware & Kitchen Utensils', slug: 'cookware-kitchen', is_active: 1, sort_order: 1 },
    { id: 16, category_id: 6, name: 'Home Decor & Lighting', slug: 'home-decor-lighting', is_active: 1, sort_order: 2 },
    { id: 17, category_id: 7, name: 'Skincare & Sunscreen', slug: 'skincare-sunscreen', is_active: 1, sort_order: 1 },
    { id: 18, category_id: 7, name: 'Hair Care & Fragrances', slug: 'haircare-fragrances', is_active: 1, sort_order: 2 },

    // Subcategories for Services (Urban Clap Style)
    { id: 19, category_id: 8, name: 'Full Home Deep Cleaning', slug: 'full-home-deep-cleaning', is_active: 1, sort_order: 1 },
    { id: 20, category_id: 8, name: 'Kitchen & Bathroom Cleaning', slug: 'kitchen-bathroom-cleaning', is_active: 1, sort_order: 2 },
    { id: 21, category_id: 8, name: 'Pest & Termite Control Treatment', slug: 'pest-control', is_active: 1, sort_order: 3 },
    { id: 22, category_id: 9, name: 'Electrician & Wiring Repair', slug: 'electrician-services', is_active: 1, sort_order: 1 },
    { id: 23, category_id: 9, name: 'Plumbing & Water Leakage Fixes', slug: 'plumbing-services', is_active: 1, sort_order: 2 },
    { id: 24, category_id: 9, name: 'Carpenter & Furniture Assembly', slug: 'carpenter-services', is_active: 1, sort_order: 3 },
    { id: 25, category_id: 10, name: 'AC Foam Jet Service & Gas Charging', slug: 'ac-service-repair', is_active: 1, sort_order: 1 },
    { id: 26, category_id: 10, name: 'Washing Machine & RO Purifier Repair', slug: 'washing-machine-ro-repair', is_active: 1, sort_order: 2 },
    { id: 27, category_id: 11, name: "Men's Grooming, Haircut & Beard", slug: 'mens-salon-grooming', is_active: 1, sort_order: 1 },
    { id: 28, category_id: 11, name: "Women's Salon, Waxing & Facial", slug: 'womens-salon-facial', is_active: 1, sort_order: 2 },
    { id: 29, category_id: 11, name: 'Therapeutic Body Massage & Spa', slug: 'body-massage-spa', is_active: 1, sort_order: 3 },

    // Subcategories for Grocery
    { id: 30, category_id: 12, name: 'Fresh Farm Vegetables', slug: 'fresh-vegetables', is_active: 1, sort_order: 1 },
    { id: 31, category_id: 12, name: 'Fresh Organic Fruits', slug: 'fresh-fruits', is_active: 1, sort_order: 2 },
    { id: 32, category_id: 13, name: 'Pasteurized Full Cream Milk', slug: 'milk-cream', is_active: 1, sort_order: 1 },
    { id: 33, category_id: 13, name: 'Fresh Paneer, Butter & Cheese', slug: 'paneer-butter-cheese', is_active: 1, sort_order: 2 },
    { id: 34, category_id: 14, name: 'Chakki Fresh Atta & Grains', slug: 'atta-flours', is_active: 1, sort_order: 1 },
    { id: 35, category_id: 14, name: 'Basmati Rice & Cooking Oils', slug: 'rice-oils', is_active: 1, sort_order: 2 },
    { id: 36, category_id: 15, name: 'Chips, Namkeen & Savouries', slug: 'chips-namkeen', is_active: 1, sort_order: 1 },
    { id: 37, category_id: 15, name: 'Juices, Sodas & Energy Drinks', slug: 'cold-drinks-juices', is_active: 1, sort_order: 2 }
  ],
  products: [...STARTER_PRODUCTS],
  ai_settings: {
    enabled_categories: ['food', 'ecommerce', 'service_based', 'grocery'],
    monthly_quota_per_vendor: 50,
    model: 'gemini-1.5-flash',
    features: {
      image_enhancement: true,
      promo_video: true,
      partner_support_chat: true
    }
  },
  delivery_charge_slabs: [
    { id: 1, min_distance_km: 0.0, max_distance_km: 3.0, charge: 20.0, is_available: 1, title: '0 - 3 KM (Ultra-fast)', sort_order: 1 },
    { id: 2, min_distance_km: 3.01, max_distance_km: 5.0, charge: 30.0, is_available: 1, title: '3 - 5 KM (Local Hub)', sort_order: 2 },
    { id: 3, min_distance_km: 5.01, max_distance_km: 7.0, charge: 40.0, is_available: 1, title: '5 - 7 KM (City Reach)', sort_order: 3 },
    { id: 4, min_distance_km: 7.01, max_distance_km: 10.0, charge: 50.0, is_available: 1, title: '7 - 10 KM (Extended Area)', sort_order: 4 },
    { id: 5, min_distance_km: 10.01, max_distance_km: 99.0, charge: 0.0, is_available: 0, title: '10 KM+ (Not Available)', sort_order: 5 }
  ],
  orders: [],
  coupons: [
    { id: 1, code: 'WELCOME50', title: 'Flat 50% Off First Order', discount_type: 'percentage', discount_value: 50.0, min_order_amount: 149.0, max_discount_amount: 100.0, usage_limit_total: 5000, used_count: 0, is_active: 1, valid_until: '2027-12-31' },
    { id: 2, code: 'QUICK30', title: 'Flat ₹30 Instant Cashback', discount_type: 'fixed', discount_value: 30.0, min_order_amount: 199.0, max_discount_amount: 30.0, usage_limit_total: 10000, used_count: 0, is_active: 1, valid_until: '2027-12-31' },
    { id: 3, code: 'FREESHIP', title: 'Free Delivery Above ₹199', discount_type: 'percentage', discount_value: 100.0, min_order_amount: 199.0, max_discount_amount: 50.0, usage_limit_total: 2000, used_count: 0, is_active: 1, valid_until: '2027-12-31' }
  ],
  banners: [
    {
      id: 1,
      title: 'Flat 40% OFF on Hot Biryani & Meals!',
      subtitle: 'Freshly cooked & delivered in 20 mins',
      module_type: 'food',
      banner_type: 'home',
      placement: 'home_top',
      target_route: '/home',
      image_url: 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=1200&q=80',
      is_active: 1,
      sort_order: 1
    },
    {
      id: 2,
      title: '₹99 Super Saver Meals • Free Delivery!',
      subtitle: 'Order Chole Bhature, Fries, Pulao & more at ₹99',
      module_type: 'food',
      banner_type: 'home',
      placement: 'after_99_products',
      target_route: '/home',
      image_url: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=1200&q=80',
      is_active: 1,
      sort_order: 2
    },
    {
      id: 3,
      title: '10-Minute Fresh Grocery Delivery!',
      subtitle: 'Farm fresh veggies, fruits & dairy at your doorstep',
      module_type: 'grocery',
      banner_type: 'home',
      placement: 'home_top',
      target_route: '/home',
      image_url: 'https://quick-commerce-backend-a3f7.onrender.com/images/grocery_store.jpg',
      is_active: 1,
      sort_order: 1
    },
    {
      id: 4,
      title: 'Daily Needs & ₹99 Fresh Deals!',
      subtitle: 'Milk, Paneer, Strawberries & Dry Fruits in 10 mins',
      module_type: 'grocery',
      banner_type: 'home',
      placement: 'home_bottom',
      target_route: '/home',
      image_url: 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=1200&q=80',
      is_active: 1,
      sort_order: 2
    }
  ],
  hero_videos: [],
  notifications: [],
  audit_logs: [],
  trash_bin: [],
  refund_requests: [],
  support_tickets: [],
  service_zones: [
    { id: 1, name: 'Central City Hub', city: 'Noida', pincodes: '201301,201303,201304', base_delivery_charge: 20, free_above: 299, is_active: 1 },
    { id: 2, name: 'South Zone Express', city: 'Delhi', pincodes: '110001,110016,110024', base_delivery_charge: 25, free_above: 349, is_active: 1 }
  ],
  tax_rules: [
    { id: 1, category_type: 'food', name: 'Food & Restaurant GST', gst_percentage: 5.0, is_active: 1 },
    { id: 2, category_type: 'grocery', name: 'Grocery Essentials GST', gst_percentage: 0.0, is_active: 1 },
    { id: 3, category_type: 'ecommerce', name: 'E-Commerce Standard GST', gst_percentage: 18.0, is_active: 1 },
    { id: 4, category_type: 'services', name: 'Home Services GST', gst_percentage: 18.0, is_active: 1 }
  ],
  settings: {
    app_name: 'Xwayu',
    support_phone: '+91 98765 43210',
    support_email: 'support@xwayu.com',
    business_address: 'Xwayu HQ, Sector 62, Noida, UP 201301',
    free_delivery_threshold: '299.00',
    default_delivery_charge: '25.00',
    max_delivery_radius_km: '10.00',
    rider_dispatch_countdown_sec: '30',
    rider_base_earning: '40.00',
    min_order_amount: '99.00',
    cancellation_window_min: '5',
    auto_assign_delivery_boy: 'true',
    default_commission_rate: '15.00',
    platform_fee: '5.00',
    tax_percentage: '5.00',
    cod_enabled: 'true',
    online_payment_enabled: 'true',
    maintenance_mode: 'false',
    two_factor_enabled: 'false'
  }
};

let reconnectTimer = null;

async function initDB() {
  try {
    const dbHost = process.env.DB_HOST || 'localhost';
    pool = mysql.createPool({
      host: dbHost,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'quick_commerce_db',
      port: Number(process.env.DB_PORT) || 3306,
      charset: 'utf8mb4',
      ...(process.env.DB_SSL === 'true'
        ? { ssl: { rejectUnauthorized: false } }
        : {}),
      waitForConnections: true,
      connectionLimit: 15,
      queueLimit: 0
    });

    const conn = await pool.getConnection();
    isConnected = true;
    console.log('✅ Connected to MySQL Database [quick_commerce_db] successfully.');
    conn.release();
    await ensureLongTextImageColumns();
    await ensureStarterCatalog();

    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
  } catch (err) {
    isConnected = false;
    console.warn(`⚠️ MySQL Connection note: ${err.message}`);
    console.log('ℹ️ Running in resilient Dual-Mode: Using active high-speed memory store initialized with slide-exact quick commerce data.');
    console.log('ℹ️ Server will auto-connect to MySQL as soon as MySQL service is started.');

    if (!reconnectTimer) {
      reconnectTimer = setInterval(async () => {
        try {
          if (!isConnected && pool) {
            const conn = await pool.getConnection();
            isConnected = true;
            console.log('✅ MySQL Database [quick_commerce_db] is now online & connected!');
            conn.release();
            clearInterval(reconnectTimer);
            reconnectTimer = null;
          }
        } catch (e) {
          // Still waiting for MySQL to start
        }
      }, 5000);
    }
  }
}

// Ensure image/media URL columns can store persistent data URLs (base64) without truncation
async function ensureLongTextImageColumns() {
  if (!pool) return;
  const alters = [
    'ALTER TABLE vendors MODIFY COLUMN logo_url LONGTEXT DEFAULT NULL, MODIFY COLUMN cover_image_url LONGTEXT DEFAULT NULL, MODIFY COLUMN kyc_doc_url LONGTEXT DEFAULT NULL',
    'ALTER TABLE products MODIFY COLUMN image_url LONGTEXT DEFAULT NULL, MODIFY COLUMN raw_image_url LONGTEXT DEFAULT NULL, MODIFY COLUMN ai_generated_image_url LONGTEXT DEFAULT NULL',
    'ALTER TABLE categories MODIFY COLUMN image_url LONGTEXT DEFAULT NULL',
    'ALTER TABLE banners MODIFY COLUMN image_url LONGTEXT NOT NULL',
    'ALTER TABLE banners ADD COLUMN subtitle VARCHAR(255) DEFAULT NULL',
    "ALTER TABLE banners ADD COLUMN module_type VARCHAR(40) DEFAULT 'all'",
    "ALTER TABLE banners ADD COLUMN placement VARCHAR(80) NOT NULL DEFAULT 'home_top'",
    'ALTER TABLE banners ADD COLUMN target_route VARCHAR(150) DEFAULT NULL',
    `CREATE TABLE IF NOT EXISTS hero_videos (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(150) NOT NULL,
      module_type VARCHAR(40) NOT NULL DEFAULT 'all',
      video_url LONGTEXT NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT NULL
    ) ENGINE=InnoDB`,
    "ALTER TABLE delivery_boys MODIFY COLUMN vehicle_type VARCHAR(40) NOT NULL DEFAULT 'bike'",
    'ALTER TABLE delivery_boys MODIFY COLUMN license_doc_url LONGTEXT DEFAULT NULL, MODIFY COLUMN aadhaar_doc_url LONGTEXT DEFAULT NULL',
    'ALTER TABLE delivery_boys ADD COLUMN selfie_url LONGTEXT DEFAULT NULL',
    'ALTER TABLE delivery_boys ADD COLUMN documents_json LONGTEXT DEFAULT NULL',
    'ALTER TABLE delivery_boys ADD COLUMN vehicle_details_json LONGTEXT DEFAULT NULL',
    'ALTER TABLE delivery_boys ADD COLUMN bank_details_json LONGTEXT DEFAULT NULL',
    'ALTER TABLE delivery_boys ADD COLUMN modes_json VARCHAR(100) DEFAULT NULL',
    "ALTER TABLE delivery_boys ADD COLUMN active_mode VARCHAR(20) DEFAULT 'delivery'",
    'ALTER TABLE delivery_boys ADD COLUMN city VARCHAR(80) DEFAULT NULL',
    'ALTER TABLE delivery_boys ADD COLUMN dob VARCHAR(30) DEFAULT NULL',
    'ALTER TABLE delivery_boys ADD COLUMN gender VARCHAR(20) DEFAULT NULL',
    'ALTER TABLE delivery_boys ADD COLUMN emergency_contact VARCHAR(30) DEFAULT NULL',
    "ALTER TABLE users MODIFY COLUMN role VARCHAR(40) NOT NULL DEFAULT 'customer'",
    'ALTER TABLE hero_videos ADD COLUMN poster_url LONGTEXT DEFAULT NULL',
    'ALTER TABLE support_tickets ADD COLUMN admin_reply TEXT DEFAULT NULL',
    "ALTER TABLE support_tickets ADD COLUMN source_role VARCHAR(30) DEFAULT 'customer'",
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      admin_id INT UNSIGNED NULL,
      admin_name VARCHAR(120) DEFAULT 'System',
      admin_role VARCHAR(40) DEFAULT 'system',
      action VARCHAR(80) NOT NULL,
      entity_type VARCHAR(80) NOT NULL,
      entity_id VARCHAR(80) NULL,
      details TEXT NULL,
      ip_address VARCHAR(80) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS trash_bin (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      entity_type VARCHAR(60) NOT NULL,
      original_id VARCHAR(60) NOT NULL,
      label VARCHAR(200) NOT NULL,
      payload_json LONGTEXT NOT NULL,
      deleted_by VARCHAR(120) DEFAULT 'Admin',
      deleted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS tax_rules (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      category_type VARCHAR(40) NOT NULL,
      name VARCHAR(120) NOT NULL,
      gst_percentage DECIMAL(5,2) NOT NULL DEFAULT 5.00,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS refund_requests (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      order_id INT UNSIGNED NULL,
      order_code VARCHAR(60) NULL,
      customer_name VARCHAR(120) NULL,
      amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      reason TEXT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      gateway_ref VARCHAR(120) NULL,
      admin_note TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT NULL
    ) ENGINE=InnoDB`
  ];
  for (const sql of alters) {
    try {
      await pool.query(sql);
    } catch (_) {
      // Ignore if column already altered or table absent
    }
  }
}

async function ensureStarterCatalog() {
  if (!pool) return;
  try {
    const [pCount] = await pool.query('SELECT COUNT(*) AS cnt FROM products');
    if (pCount[0] && pCount[0].cnt > 0) return;

    let [uRows] = await pool.query('SELECT id FROM users LIMIT 1');
    let fallbackUserId = uRows[0]?.id;
    if (!fallbackUserId) {
      const [uIns] = await pool.query(
        `INSERT INTO users (name, email, phone, password_hash, role, status)
         VALUES ('Super Administrator', 'superadmin@quickcommerce.com', '+919999900001', '$2b$10$wU05Uls02P8Q9aL7Qc4LKeFqT41M0e7kUo52/zS09GzXqQhD2s2qW', 'super_admin', 'active')`
      );
      fallbackUserId = uIns.insertId;
    }

    const [vRows] = await pool.query('SELECT id FROM vendors LIMIT 1');
    let fallbackVendorId = vRows[0]?.id;
    if (!fallbackVendorId) {
      for (const v of STARTER_VENDORS) {
        try {
          const [ins] = await pool.query(
            `INSERT INTO vendors (user_id, business_name, legal_name, business_type, vendor_category, email, phone, address, pincode, latitude, longitude, service_radius_km, rating, is_open, approval_status, logo_url, cover_image_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'approved', ?, ?)`,
            [fallbackUserId, v.business_name, v.legal_name, v.business_type, v.vendor_category, v.email, v.phone, v.address, v.pincode, v.latitude, v.longitude, v.service_radius_km, v.rating, v.logo_url, v.cover_image_url]
          );
          if (!fallbackVendorId) fallbackVendorId = ins.insertId;
        } catch (err) {
          console.warn('Starter vendor seed err:', err.message);
        }
      }
    }

    const [allVendors] = await pool.query('SELECT id, vendor_category FROM vendors');
    const vendorByCat = {};
    allVendors.forEach((v) => {
      if (!vendorByCat[v.vendor_category]) vendorByCat[v.vendor_category] = v.id;
    });

    const catModMap = {
      1: 'food', 2: 'food', 3: 'food',
      4: 'ecommerce', 5: 'ecommerce', 6: 'ecommerce', 7: 'ecommerce',
      8: 'services', 9: 'services', 10: 'services', 11: 'services',
      12: 'grocery', 13: 'grocery', 14: 'grocery', 15: 'grocery'
    };

    for (const p of STARTER_PRODUCTS) {
      try {
        const mod = catModMap[p.category_id] || 'food';
        const vid = vendorByCat[mod] || fallbackVendorId || 1;
        await pool.query(
          `INSERT INTO products (vendor_id, category_id, subcategory_id, name, slug, description, price, discount_price, stock, unit, image_url, is_available)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          [vid, p.category_id, p.subcategory_id, p.name, `${p.slug}-${Date.now()}`, p.description, p.price, p.discount_price, p.stock, p.unit, p.image_url]
        );
      } catch (err) {
        console.warn('Starter product seed err:', err.message);
      }
    }
    console.log('✅ Seeded 18 professional starter products across Food, Grocery, Ecommerce & Services.');
  } catch (e) {
    console.warn('Starter catalog seed note:', e.message);
  }
}

// Unified query wrapper
async function query(sql, params = []) {
  if (isConnected && pool) {
    try {
      const [rows] = await pool.query(sql, params);
      return rows;
    } catch (err) {
      console.error('MySQL query error, checking fallback:', err.message);
      throw err;
    }
  }

  // Graceful Mock Query simulation for instant zero-dependency testing
  return mockQuery(sql, params);
}

function mockQuery(sql, params) {
  const s = sql.trim().toLowerCase();

  if (s.startsWith('select')) {
    if (s.includes('from users')) return memoryStore.users;
    if (s.includes('from vendors')) return memoryStore.vendors;
    if (s.includes('from delivery_boys')) return memoryStore.delivery_boys;
    if (s.includes('from categories')) return memoryStore.categories;
    if (s.includes('from subcategories')) return memoryStore.subcategories || [];
    if (s.includes('from products')) return memoryStore.products;
    if (s.includes('from delivery_charge_slabs')) return memoryStore.delivery_charge_slabs;
    if (s.includes('from orders')) return memoryStore.orders;
    if (s.includes('from coupons')) return memoryStore.coupons;
    if (s.includes('from banners')) return memoryStore.banners;
    if (s.includes('from notifications')) return memoryStore.notifications;
    if (s.includes('from otps')) return memoryStore.otps || [];
    return [];
  }

  return { insertId: Date.now(), affectedRows: 1 };
}

initDB();

module.exports = {
  pool,
  query,
  isConnected: () => isConnected,
  memoryStore
};
