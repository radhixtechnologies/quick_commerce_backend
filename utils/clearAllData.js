/**
 * Shared helper to wipe all operational data (vendors, customers, drivers,
 * categories, subcategories, products, orders, banners, coupons, reviews, etc.)
 * while preserving Admin / Super Admin accounts and platform settings.
 */

const TABLES_TO_CLEAR = [
  'order_status_logs',
  'order_items',
  'payments',
  'cod_collections',
  'vendor_settlements',
  'delivery_boy_settlements',
  'commission_history',
  'reviews',
  'support_tickets',
  'wishlists',
  'cart_items',
  'orders',
  'products',
  'subcategories',
  'categories',
  'vendors',
  'delivery_boys',
  'customer_addresses',
  'otps',
  'notifications',
  'coupons',
  'banners'
];

function clearMemoryStore(memoryStore) {
  if (!memoryStore || typeof memoryStore !== 'object') return;
  if (Array.isArray(memoryStore.users)) {
    memoryStore.users = memoryStore.users.filter(
      (u) => u && (u.role === 'admin' || u.role === 'super_admin')
    );
  }
  const arrayKeys = [
    'vendors',
    'delivery_boys',
    'categories',
    'subcategories',
    'products',
    'orders',
    'otps',
    'banners',
    'coupons',
    'reviews',
    'notifications'
  ];
  for (const key of arrayKeys) {
    if (Array.isArray(memoryStore[key])) {
      memoryStore[key] = [];
    }
  }
}

async function clearMysqlTables(queryFn) {
  const clearedTables = [];
  await queryFn('SET FOREIGN_KEY_CHECKS = 0');
  try {
    for (const table of TABLES_TO_CLEAR) {
      try {
        await queryFn(`DELETE FROM \`${table}\``);
        await queryFn(`ALTER TABLE \`${table}\` AUTO_INCREMENT = 1`);
        clearedTables.push(table);
      } catch (err) {
        if (err && err.code === 'ER_NO_SUCH_TABLE') continue;
        throw err;
      }
    }
    await queryFn("DELETE FROM `users` WHERE role NOT IN ('admin', 'super_admin')");
    clearedTables.push('users (non-admin)');
  } finally {
    await queryFn('SET FOREIGN_KEY_CHECKS = 1');
  }
  return clearedTables;
}

module.exports = {
  TABLES_TO_CLEAR,
  clearMemoryStore,
  clearMysqlTables
};
