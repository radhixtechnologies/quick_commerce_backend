const db = require('../config/db');

async function getCategories(req, res) {
  try {
    let module_type = req.query.module_type || req.query.category;
    if (module_type === 'service_based') module_type = 'services';
    let categories = [];

    if (db.isConnected()) {
      let sql = 'SELECT * FROM categories WHERE is_active = 1';
      const params = [];
      if (module_type && module_type !== 'all') {
        sql += ' AND module_type = ?';
        params.push(module_type);
      }
      sql += ' ORDER BY sort_order ASC, id ASC';
      categories = await db.query(sql, params);
    } else {
      categories = db.memoryStore.categories.filter((c) => !module_type || module_type === 'all' || c.module_type === module_type);
    }

    res.json({ success: true, count: categories.length, categories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getSubcategories(req, res) {
  try {
    const { category_id } = req.query;
    let subcategories = [];

    if (db.isConnected()) {
      let sql = 'SELECT * FROM subcategories WHERE is_active = 1';
      const params = [];
      if (category_id) {
        sql += ' AND category_id = ?';
        params.push(category_id);
      }
      sql += ' ORDER BY sort_order ASC, id ASC';
      subcategories = await db.query(sql, params);
    } else {
      subcategories = (db.memoryStore.subcategories || []).filter((s) => {
        if (s.is_active === 0) return false;
        if (category_id && s.category_id != category_id) return false;
        return true;
      });
    }

    res.json({ success: true, count: subcategories.length, subcategories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getProducts(req, res) {
  try {
    const { category_id, vendor_id, module_type, category, search, is_featured, food_type } = req.query;
    const vertical = category || module_type;
    let products = [];

    if (db.isConnected()) {
      let sql = `
        SELECT p.*, v.business_name AS vendor_name, v.vendor_category AS vendor_category, v.rating AS vendor_rating, c.name AS category_name
        FROM products p
        JOIN vendors v ON p.vendor_id = v.id
        LEFT JOIN categories c ON p.category_id = c.id
        WHERE p.is_available = 1
      `;
      const params = [];

      if (category_id) {
        sql += ' AND p.category_id = ?';
        params.push(category_id);
      }
      if (vendor_id) {
        sql += ' AND p.vendor_id = ?';
        params.push(vendor_id);
      }
      if (vertical) {
        if (vertical === 'grocery' || vertical === 'daily_needs') {
          sql += " AND (v.vendor_category IN ('grocery', 'daily_needs') OR v.business_type IN ('grocery', 'daily_needs') OR c.module_type IN ('grocery', 'daily_needs'))";
        } else {
          sql += ' AND (v.vendor_category = ? OR v.business_type = ? OR c.module_type = ?)';
          params.push(vertical, vertical, vertical);
        }
      }
      if (food_type) {
        sql += ' AND p.food_type = ?';
        params.push(food_type);
      }
      if (is_featured === 'true' || is_featured === '1') {
        sql += ' AND p.is_featured = 1';
      }
      if (search) {
        sql += ' AND (p.name LIKE ? OR p.description LIKE ?)';
        params.push(`%${search}%`, `%${search}%`);
      }

      sql += ' ORDER BY p.is_featured DESC, p.id DESC';
      products = await db.query(sql, params);
    } else {
      const catById = {};
      (db.memoryStore.categories || []).forEach((c) => { catById[c.id] = c; });
      const vendorById = {};
      (db.memoryStore.vendors || []).forEach((v) => { vendorById[v.id] = v; });

      products = db.memoryStore.products.filter((p) => {
        if (category_id && p.category_id != category_id) return false;
        if (vendor_id && p.vendor_id != vendor_id) return false;
        if (food_type && p.food_type !== food_type) return false;
        if (vertical) {
          const v = vendorById[p.vendor_id];
          const c = catById[p.category_id];
          const vMod = (v?.vendor_category || v?.business_type || '').toLowerCase();
          const cMod = (c?.module_type || '').toLowerCase();
          const normVert = (vertical === 'daily_needs') ? 'grocery' : vertical.toLowerCase();
          if (normVert === 'grocery') {
            if (!['grocery', 'daily_needs'].includes(vMod) && !['grocery', 'daily_needs'].includes(cMod)) return false;
          } else {
            if (vMod !== normVert && cMod !== normVert) return false;
          }
        }
        if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      }).map((p) => {
        const v = vendorById[p.vendor_id];
        const c = catById[p.category_id];
        return {
          ...p,
          vendor_name: v?.business_name || 'XWayu Store',
          vendor_category: v?.vendor_category || '',
          vendor_rating: v?.rating || 4.8,
          category_name: c?.name || ''
        };
      });
    }

    products = products.map((p) => ({
      ...p,
      image: p.image_url || p.image || '',
      is_veg: p.food_type ? p.food_type === 'veg' : true
    }));

    res.json({ success: true, count: products.length, products });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getBanners(req, res) {
  try {
    const { type, category, module_type, placement, route, target_route } = req.query;
    const mod = module_type || category;
    const normPlacement = placement ? String(placement).trim() : '';
    const normRoute = (target_route || route) ? String(target_route || route).trim() : '';
    let banners = [];

    if (db.isConnected()) {
      let sql = 'SELECT * FROM banners WHERE is_active = 1';
      const params = [];
      if (type) {
        sql += ' AND banner_type = ?';
        params.push(type);
      }
      if (mod && mod !== 'all') {
        sql += " AND (module_type = 'all' OR module_type = ? OR module_type IS NULL)";
        params.push(mod);
      }
      if (normPlacement && normPlacement !== 'all') {
        if (normPlacement === 'home_top') {
          sql += " AND (placement = 'home_top' OR placement IS NULL OR placement = '')";
        } else {
          sql += ' AND placement = ?';
          params.push(normPlacement);
        }
      }
      if (normRoute && normRoute !== 'all') {
        sql += " AND (target_route = ? OR target_route = 'all' OR target_route = '*')";
        params.push(normRoute);
      }
      sql += ' ORDER BY sort_order ASC, id DESC';
      banners = await db.query(sql, params);
    } else {
      banners = (db.memoryStore.banners || [])
        .filter((b) => {
          if (b.is_active === 0 || b.is_active === false) return false;
          if (type && b.banner_type !== type) return false;
          if (mod && mod !== 'all' && b.module_type && b.module_type !== 'all' && b.module_type !== mod) return false;
          if (normPlacement && normPlacement !== 'all') {
            const bPlacement = b.placement || 'home_top';
            if (bPlacement !== normPlacement) return false;
          }
          if (normRoute && normRoute !== 'all') {
            const bRoute = b.target_route || '';
            if (bRoute !== normRoute && bRoute !== 'all' && bRoute !== '*') return false;
          }
          return true;
        })
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || (b.id - a.id));
    }

    res.json({ success: true, count: banners.length, banners });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getVendorsList(req, res) {
  try {
    const { business_type, category } = req.query;
    const vertical = category || business_type;
    let vendors = [];
    if (db.isConnected()) {
      let sql = "SELECT * FROM vendors WHERE approval_status IN ('approved', 'pending')";
      const params = [];
      if (vertical) {
        if (vertical === 'grocery' || vertical === 'daily_needs') {
          sql += " AND (vendor_category IN ('grocery', 'daily_needs') OR business_type IN ('grocery', 'daily_needs'))";
        } else {
          sql += ' AND (vendor_category = ? OR business_type = ?)';
          params.push(vertical, vertical);
        }
      }
      sql += ' ORDER BY id DESC';
      vendors = await db.query(sql, params);

      // Attach each vendor's first product as Must Try & cover image fallback
      for (const v of vendors) {
        const prods = await db.query(
          'SELECT name, price, image_url FROM products WHERE vendor_id = ? AND is_available = 1 ORDER BY is_featured DESC, id DESC LIMIT 1',
          [v.id]
        );
        let docs = {};
        try { docs = typeof v.documents_json === 'string' ? JSON.parse(v.documents_json) : (v.documents_json || {}); } catch (_) {}
        v.logo = v.logo_url || docs.logo || docs.store_front || (prods[0]?.image_url || '');
        v.cover_image = v.cover_image_url || docs.store_front || (prods[0]?.image_url || v.logo || '');
        v.must_try_name = prods[0]?.name || 'Chef Special';
        v.must_try_price = prods[0]?.price || 99;
        v.eta = '20-30';
      }
    } else {
      const normVert = vertical ? ((vertical === 'daily_needs') ? 'grocery' : vertical.toLowerCase()) : null;
      vendors = db.memoryStore.vendors
        .filter((v) => !normVert || (v.vendor_category || '').toLowerCase() === normVert || (v.business_type || '').toLowerCase() === normVert)
        .map((v) => {
          const prods = (db.memoryStore.products || []).filter((p) => p.vendor_id == v.id && p.is_available !== 0);
          return {
            ...v,
            logo: v.logo_url || prods[0]?.image_url || '',
            cover_image: v.cover_image_url || prods[0]?.image_url || v.logo_url || '',
            must_try_name: prods[0]?.name || 'Chef Special',
            must_try_price: prods[0]?.discount_price || prods[0]?.price || 99,
            eta: normVert === 'grocery' ? '10-12' : '20-30'
          };
        });
    }

    res.json({ success: true, count: vendors.length, vendors });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getHeroVideos(req, res) {
  try {
    const { category, module_type } = req.query;
    let mod = (module_type || category || 'all').toLowerCase().trim();
    if (mod === 'daily_needs') mod = 'grocery';

    let videos = [];
    if (db.isConnected()) {
      let sql = 'SELECT * FROM hero_videos WHERE is_active = 1';
      const params = [];
      if (mod && mod !== 'all') {
        sql += " AND (module_type = 'all' OR module_type = ? OR module_type IS NULL)";
        params.push(mod);
      }
      sql += ' ORDER BY sort_order ASC, id ASC';
      videos = await db.query(sql, params);
    } else {
      videos = (db.memoryStore.hero_videos || [])
        .filter((v) => {
          if (v.is_active === 0 || v.is_active === false) return false;
          if (mod && mod !== 'all' && v.module_type && v.module_type !== 'all' && v.module_type !== mod) return false;
          return true;
        })
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || (a.id - b.id));
    }

    res.json({ success: true, count: videos.length, videos });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  getCategories,
  getSubcategories,
  getProducts,
  getBanners,
  getHeroVideos,
  getVendorsList
};
