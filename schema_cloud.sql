-- Clean Cloud MySQL Schema
SET FOREIGN_KEY_CHECKS = 0;

-- 1. USERS & ROLES
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(150) NOT NULL UNIQUE,
  `phone` VARCHAR(20) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('customer', 'vendor', 'delivery_boy', 'admin', 'super_admin') NOT NULL DEFAULT 'customer',
  `avatar` VARCHAR(255) DEFAULT NULL,
  `status` ENUM('active', 'inactive', 'blocked') NOT NULL DEFAULT 'active',
  `fcm_token` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  INDEX `idx_users_role` (`role`),
  INDEX `idx_users_status` (`status`),
  INDEX `idx_users_phone` (`phone`)
) ENGINE=InnoDB;

-- 2. CUSTOMER ADDRESSES
DROP TABLE IF EXISTS `customer_addresses`;
CREATE TABLE `customer_addresses` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `type` ENUM('Home', 'Work', 'Other') NOT NULL DEFAULT 'Home',
  `address_line1` VARCHAR(255) NOT NULL,
  `address_line2` VARCHAR(255) DEFAULT NULL,
  `landmark` VARCHAR(150) DEFAULT NULL,
  `city` VARCHAR(100) NOT NULL DEFAULT 'Noida',
  `state` VARCHAR(100) NOT NULL DEFAULT 'Uttar Pradesh',
  `pincode` VARCHAR(20) NOT NULL,
  `latitude` DECIMAL(10, 8) NOT NULL,
  `longitude` DECIMAL(11, 8) NOT NULL,
  `is_default` BOOLEAN NOT NULL DEFAULT FALSE,
  `delivery_instructions` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  INDEX `idx_cust_addr_coords` (`latitude`, `longitude`)
) ENGINE=InnoDB;

-- 2.1 OTP VERIFICATIONS (Conditional for Service-Based Vendors)
DROP TABLE IF EXISTS `otps`;
CREATE TABLE `otps` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `phone` VARCHAR(20) NOT NULL,
  `otp` VARCHAR(10) NOT NULL,
  `is_verified` BOOLEAN NOT NULL DEFAULT FALSE,
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_otps_phone` (`phone`)
) ENGINE=InnoDB;

-- 3. VENDORS (Business & Settlement Details)
DROP TABLE IF EXISTS `vendors`;
CREATE TABLE `vendors` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `business_name` VARCHAR(180) NOT NULL,
  `legal_name` VARCHAR(180) DEFAULT NULL,
  `business_type` ENUM('food', 'ecommerce', 'services', 'service_based', 'grocery', 'restaurant', 'bakery_cake', 'local_shop') NOT NULL DEFAULT 'grocery',
  `vendor_category` ENUM('food', 'ecommerce', 'service_based', 'grocery') NOT NULL DEFAULT 'grocery',
  `is_otp_verified` BOOLEAN NOT NULL DEFAULT FALSE,
  `documents_json` LONGTEXT DEFAULT NULL,
  `document_verification_json` LONGTEXT DEFAULT NULL,
  `bank_details_json` LONGTEXT DEFAULT NULL,
  `email` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `logo_url` VARCHAR(255) DEFAULT NULL,
  `cover_image_url` VARCHAR(255) DEFAULT NULL,
  `address` VARCHAR(255) NOT NULL,
  `city` VARCHAR(100) NOT NULL DEFAULT 'Noida',
  `state` VARCHAR(100) NOT NULL DEFAULT 'Uttar Pradesh',
  `pincode` VARCHAR(20) NOT NULL,
  `latitude` DECIMAL(10, 8) NOT NULL,
  `longitude` DECIMAL(11, 8) NOT NULL,
  `service_radius_km` DECIMAL(5, 2) NOT NULL DEFAULT 8.00,
  `opening_time` TIME NOT NULL DEFAULT '07:00:00',
  `closing_time` TIME NOT NULL DEFAULT '23:00:00',
  `is_open` BOOLEAN NOT NULL DEFAULT TRUE,
  `commission_rate` DECIMAL(5, 2) NOT NULL DEFAULT 15.00,
  `min_order_amount` DECIMAL(10, 2) NOT NULL DEFAULT 99.00,
  `approval_status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `rejection_reason` TEXT DEFAULT NULL,
  `pan_number` VARCHAR(30) DEFAULT NULL,
  `gst_number` VARCHAR(30) DEFAULT NULL,
  `kyc_doc_type` VARCHAR(50) DEFAULT 'FSSAI License',
  `kyc_doc_url` VARCHAR(255) DEFAULT NULL,
  `bank_name` VARCHAR(100) DEFAULT NULL,
  `bank_account_no` VARCHAR(50) DEFAULT NULL,
  `bank_ifsc` VARCHAR(30) DEFAULT NULL,
  `bank_account_holder` VARCHAR(120) DEFAULT NULL,
  `rating` DECIMAL(3, 2) NOT NULL DEFAULT 4.80,
  `total_reviews` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_orders` INT UNSIGNED NOT NULL DEFAULT 0,
  `is_featured` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  INDEX `idx_vendors_location` (`latitude`, `longitude`),
  INDEX `idx_vendors_status` (`approval_status`, `is_open`)
) ENGINE=InnoDB;

-- 4. DELIVERY BOYS (Riders)
DROP TABLE IF EXISTS `delivery_boys`;
CREATE TABLE `delivery_boys` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `full_name` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `email` VARCHAR(150) NOT NULL,
  `vehicle_type` ENUM('bike', 'scooter', 'cycle', 'ev') NOT NULL DEFAULT 'bike',
  `vehicle_number` VARCHAR(50) DEFAULT NULL,
  `driving_license_no` VARCHAR(50) DEFAULT NULL,
  `license_doc_url` VARCHAR(255) DEFAULT NULL,
  `aadhaar_no` VARCHAR(50) DEFAULT NULL,
  `aadhaar_doc_url` VARCHAR(255) DEFAULT NULL,
  `approval_status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `rejection_reason` TEXT DEFAULT NULL,
  `is_online` BOOLEAN NOT NULL DEFAULT FALSE,
  `current_latitude` DECIMAL(10, 8) DEFAULT NULL,
  `current_longitude` DECIMAL(11, 8) DEFAULT NULL,
  `last_location_updated_at` TIMESTAMP NULL DEFAULT NULL,
  `active_order_id` INT UNSIGNED DEFAULT NULL,
  `rating` DECIMAL(3, 2) NOT NULL DEFAULT 4.90,
  `total_deliveries` INT UNSIGNED NOT NULL DEFAULT 0,
  `wallet_balance` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `total_cod_collected` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `bank_name` VARCHAR(100) DEFAULT NULL,
  `bank_account_no` VARCHAR(50) DEFAULT NULL,
  `bank_ifsc` VARCHAR(30) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  INDEX `idx_delivery_boys_online_loc` (`is_online`, `current_latitude`, `current_longitude`),
  INDEX `idx_delivery_boys_approval` (`approval_status`)
) ENGINE=InnoDB;

-- 5. CATEGORIES & SUBCATEGORIES
DROP TABLE IF EXISTS `categories`;
CREATE TABLE `categories` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL,
  `slug` VARCHAR(120) NOT NULL UNIQUE,
  `module_type` ENUM('food', 'ecommerce', 'services', 'grocery', 'restaurant', 'bakery_cake', 'local_shop') NOT NULL DEFAULT 'grocery',
  `description` TEXT DEFAULT NULL,
  `icon_url` VARCHAR(255) DEFAULT NULL,
  `image_url` VARCHAR(255) DEFAULT NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `commission_rate` DECIMAL(5, 2) DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  INDEX `idx_category_module` (`module_type`, `is_active`)
) ENGINE=InnoDB;

DROP TABLE IF EXISTS `subcategories`;
CREATE TABLE `subcategories` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `category_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `slug` VARCHAR(120) NOT NULL,
  `icon_url` VARCHAR(255) DEFAULT NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE CASCADE,
  INDEX `idx_subcat_category` (`category_id`, `is_active`)
) ENGINE=InnoDB;

-- 6. PRODUCTS & MENU ITEMS
DROP TABLE IF EXISTS `products`;
CREATE TABLE `products` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `vendor_id` INT UNSIGNED NOT NULL,
  `category_id` INT UNSIGNED NOT NULL,
  `subcategory_id` INT UNSIGNED DEFAULT NULL,
  `name` VARCHAR(200) NOT NULL,
  `slug` VARCHAR(220) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `price` DECIMAL(10, 2) NOT NULL,
  `discount_price` DECIMAL(10, 2) DEFAULT NULL,
  `stock` INT NOT NULL DEFAULT 100,
  `unit` VARCHAR(50) NOT NULL DEFAULT 'piece',
  `image_url` VARCHAR(255) DEFAULT NULL,
  `raw_image_url` VARCHAR(255) DEFAULT NULL,
  `ai_generated_image_url` VARCHAR(255) DEFAULT NULL,
  `ai_generated_video_url` VARCHAR(255) DEFAULT NULL,
  `gallery_images` LONGTEXT DEFAULT NULL,
  `variations` LONGTEXT DEFAULT NULL,
  `addons` LONGTEXT DEFAULT NULL,
  `food_type` ENUM('veg', 'non_veg', 'egg', 'other') NOT NULL DEFAULT 'veg',
  `is_available` BOOLEAN NOT NULL DEFAULT TRUE,
  `is_featured` BOOLEAN NOT NULL DEFAULT FALSE,
  `approval_status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'approved',
  `rejection_reason` TEXT DEFAULT NULL,
  `rating` DECIMAL(3, 2) NOT NULL DEFAULT 4.70,
  `total_reviews` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`subcategory_id`) REFERENCES `subcategories`(`id`) ON DELETE SET NULL,
  INDEX `idx_prod_vendor` (`vendor_id`),
  INDEX `idx_prod_category` (`category_id`, `subcategory_id`),
  INDEX `idx_prod_featured` (`is_featured`, `is_available`)
) ENGINE=InnoDB;

-- 7. CART & CART ITEMS
DROP TABLE IF EXISTS `cart_items`;
CREATE TABLE `cart_items` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `product_id` INT UNSIGNED NOT NULL,
  `vendor_id` INT UNSIGNED NOT NULL,
  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
  `selected_variation` LONGTEXT DEFAULT NULL,
  `selected_addons` LONGTEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE CASCADE,
  INDEX `idx_cart_user` (`user_id`)
) ENGINE=InnoDB;

-- 8. COUPONS & OFFERS
DROP TABLE IF EXISTS `coupons`;
CREATE TABLE `coupons` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `code` VARCHAR(50) NOT NULL UNIQUE,
  `title` VARCHAR(150) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `discount_type` ENUM('percentage', 'fixed') NOT NULL DEFAULT 'percentage',
  `discount_value` DECIMAL(10, 2) NOT NULL,
  `min_order_amount` DECIMAL(10, 2) NOT NULL DEFAULT 199.00,
  `max_discount_amount` DECIMAL(10, 2) DEFAULT 100.00,
  `usage_limit_total` INT UNSIGNED NOT NULL DEFAULT 1000,
  `usage_limit_per_user` INT UNSIGNED NOT NULL DEFAULT 1,
  `used_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `valid_from` DATETIME NOT NULL,
  `valid_until` DATETIME NOT NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `user_id` INT UNSIGNED DEFAULT NULL,
  `vendor_id` INT UNSIGNED DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE SET NULL,
  INDEX `idx_coupon_code` (`code`, `is_active`)
) ENGINE=InnoDB;

-- 9. DYNAMIC LOCATION & DELIVERY RULES ENGINE
DROP TABLE IF EXISTS `delivery_charge_slabs`;
CREATE TABLE `delivery_charge_slabs` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `min_distance_km` DECIMAL(5, 2) NOT NULL,
  `max_distance_km` DECIMAL(5, 2) NOT NULL,
  `charge` DECIMAL(10, 2) NOT NULL,
  `is_available` BOOLEAN NOT NULL DEFAULT TRUE,
  `title` VARCHAR(100) DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  INDEX `idx_slab_dist` (`min_distance_km`, `max_distance_km`)
) ENGINE=InnoDB;

DROP TABLE IF EXISTS `delivery_zones`;
CREATE TABLE `delivery_zones` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL,
  `zone_type` ENUM('radius', 'pincode', 'polygon') NOT NULL DEFAULT 'pincode',
  `pincodes` LONGTEXT DEFAULT NULL,
  `center_latitude` DECIMAL(10, 8) DEFAULT NULL,
  `center_longitude` DECIMAL(11, 8) DEFAULT NULL,
  `radius_km` DECIMAL(5, 2) DEFAULT 10.00,
  `extra_fee` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB;

-- 10. ORDERS
DROP TABLE IF EXISTS `orders`;
CREATE TABLE `orders` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `order_code` VARCHAR(50) NOT NULL UNIQUE,
  `customer_id` INT UNSIGNED NOT NULL,
  `vendor_id` INT UNSIGNED NOT NULL,
  `delivery_boy_id` INT UNSIGNED DEFAULT NULL,
  `address_id` INT UNSIGNED DEFAULT NULL,
  `delivery_address_json` LONGTEXT NOT NULL,
  `customer_lat` DECIMAL(10, 8) NOT NULL,
  `customer_lng` DECIMAL(11, 8) NOT NULL,
  `vendor_lat` DECIMAL(10, 8) NOT NULL,
  `vendor_lng` DECIMAL(11, 8) NOT NULL,
  `distance_km` DECIMAL(5, 2) NOT NULL DEFAULT 2.50,
  `subtotal` DECIMAL(10, 2) NOT NULL,
  `discount_amount` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `coupon_code` VARCHAR(50) DEFAULT NULL,
  `delivery_charge` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `tax_amount` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `platform_fee` DECIMAL(10, 2) NOT NULL DEFAULT 5.00,
  `total_amount` DECIMAL(10, 2) NOT NULL,
  `vendor_earnings` DECIMAL(10, 2) NOT NULL,
  `platform_commission` DECIMAL(10, 2) NOT NULL,
  `delivery_boy_earnings` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `payment_method` ENUM('COD', 'UPI', 'CARD', 'NET_BANKING', 'WALLET') NOT NULL DEFAULT 'COD',
  `payment_status` ENUM('pending', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
  `order_status` ENUM(
    'placed',
    'accepted',
    'preparing',
    'ready_for_pickup',
    'assigned',
    'picked_up',
    'out_for_delivery',
    'delivered',
    'cancelled',
    'failed',
    'refunded'
  ) NOT NULL DEFAULT 'placed',
  `cancellation_reason` TEXT DEFAULT NULL,
  `cancelled_by` ENUM('customer', 'vendor', 'admin', 'system') DEFAULT NULL,
  `rejection_reason` TEXT DEFAULT NULL,
  `delivery_otp` VARCHAR(6) NOT NULL DEFAULT '1234',
  `proof_of_delivery_url` VARCHAR(255) DEFAULT NULL,
  `estimated_delivery_time` VARCHAR(50) NOT NULL DEFAULT '15-20 mins',
  `placed_at` TIMESTAMP NULL DEFAULT NULL,
  `accepted_at` TIMESTAMP NULL DEFAULT NULL,
  `preparing_at` TIMESTAMP NULL DEFAULT NULL,
  `ready_at` TIMESTAMP NULL DEFAULT NULL,
  `assigned_at` TIMESTAMP NULL DEFAULT NULL,
  `picked_up_at` TIMESTAMP NULL DEFAULT NULL,
  `delivered_at` TIMESTAMP NULL DEFAULT NULL,
  `cancelled_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`),
  FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`),
  FOREIGN KEY (`delivery_boy_id`) REFERENCES `delivery_boys`(`id`) ON DELETE SET NULL,
  FOREIGN KEY (`address_id`) REFERENCES `customer_addresses`(`id`) ON DELETE SET NULL,
  INDEX `idx_order_status` (`order_status`),
  INDEX `idx_order_customer` (`customer_id`),
  INDEX `idx_order_vendor` (`vendor_id`),
  INDEX `idx_order_delivery_boy` (`delivery_boy_id`),
  INDEX `idx_order_code` (`order_code`)
) ENGINE=InnoDB;

-- 11. ORDER ITEMS
DROP TABLE IF EXISTS `order_items`;
CREATE TABLE `order_items` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT UNSIGNED NOT NULL,
  `product_id` INT UNSIGNED NOT NULL,
  `product_name` VARCHAR(200) NOT NULL,
  `price` DECIMAL(10, 2) NOT NULL,
  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
  `subtotal` DECIMAL(10, 2) NOT NULL,
  `selected_variation` LONGTEXT DEFAULT NULL,
  `selected_addons` LONGTEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`product_id`) REFERENCES `products`(`id`),
  INDEX `idx_order_items_order` (`order_id`)
) ENGINE=InnoDB;

-- 12. ORDER STATUS TIMELINE LOGS
DROP TABLE IF EXISTS `order_status_logs`;
CREATE TABLE `order_status_logs` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT UNSIGNED NOT NULL,
  `status` VARCHAR(50) NOT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_by_user_id` INT UNSIGNED DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
  INDEX `idx_timeline_order` (`order_id`)
) ENGINE=InnoDB;

-- 13. PAYMENTS & TRANSACTIONS
DROP TABLE IF EXISTS `payments`;
CREATE TABLE `payments` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT UNSIGNED NOT NULL,
  `transaction_id` VARCHAR(100) NOT NULL UNIQUE,
  `payment_method` ENUM('COD', 'UPI', 'CARD', 'NET_BANKING', 'WALLET') NOT NULL,
  `amount` DECIMAL(10, 2) NOT NULL,
  `status` ENUM('pending', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
  `gateway_response` LONGTEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
  INDEX `idx_payment_status` (`status`)
) ENGINE=InnoDB;

-- 14. COD COLLECTIONS
DROP TABLE IF EXISTS `cod_collections`;
CREATE TABLE `cod_collections` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `delivery_boy_id` INT UNSIGNED NOT NULL,
  `order_id` INT UNSIGNED NOT NULL,
  `amount_collected` DECIMAL(10, 2) NOT NULL,
  `deposit_status` ENUM('pending', 'deposited', 'verified') NOT NULL DEFAULT 'pending',
  `verified_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `deposit_date` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`delivery_boy_id`) REFERENCES `delivery_boys`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
  INDEX `idx_cod_boy_status` (`delivery_boy_id`, `deposit_status`)
) ENGINE=InnoDB;

-- 15. VENDOR SETTLEMENTS & DELIVERY BOY SETTLEMENTS
DROP TABLE IF EXISTS `vendor_settlements`;
CREATE TABLE `vendor_settlements` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `vendor_id` INT UNSIGNED NOT NULL,
  `amount` DECIMAL(10, 2) NOT NULL,
  `settlement_date` DATE NOT NULL,
  `status` ENUM('pending', 'processed', 'failed') NOT NULL DEFAULT 'pending',
  `reference_id` VARCHAR(100) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE CASCADE,
  INDEX `idx_vend_settle` (`vendor_id`, `status`)
) ENGINE=InnoDB;

DROP TABLE IF EXISTS `delivery_boy_settlements`;
CREATE TABLE `delivery_boy_settlements` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `delivery_boy_id` INT UNSIGNED NOT NULL,
  `amount` DECIMAL(10, 2) NOT NULL,
  `cod_deduction` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `net_payout` DECIMAL(10, 2) NOT NULL,
  `settlement_date` DATE NOT NULL,
  `status` ENUM('pending', 'processed', 'failed') NOT NULL DEFAULT 'pending',
  `reference_id` VARCHAR(100) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`delivery_boy_id`) REFERENCES `delivery_boys`(`id`) ON DELETE CASCADE,
  INDEX `idx_boy_settle` (`delivery_boy_id`, `status`)
) ENGINE=InnoDB;

-- 16. COMMISSION HISTORY
DROP TABLE IF EXISTS `commission_history`;
CREATE TABLE `commission_history` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT UNSIGNED NOT NULL,
  `vendor_id` INT UNSIGNED NOT NULL,
  `order_amount` DECIMAL(10, 2) NOT NULL,
  `commission_rate` DECIMAL(5, 2) NOT NULL,
  `commission_amount` DECIMAL(10, 2) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 17. WISHLISTS
DROP TABLE IF EXISTS `wishlists`;
CREATE TABLE `wishlists` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `product_id` INT UNSIGNED NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE,
  UNIQUE KEY `unique_user_product_wishlist` (`user_id`, `product_id`)
) ENGINE=InnoDB;

-- 18. REVIEWS & RATINGS
DROP TABLE IF EXISTS `reviews`;
CREATE TABLE `reviews` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `vendor_id` INT UNSIGNED DEFAULT NULL,
  `product_id` INT UNSIGNED DEFAULT NULL,
  `order_id` INT UNSIGNED DEFAULT NULL,
  `rating` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  `comment` TEXT DEFAULT NULL,
  `status` ENUM('pending', 'approved', 'hidden') NOT NULL DEFAULT 'approved',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`vendor_id`) REFERENCES `vendors`(`id`) ON DELETE SET NULL,
  FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE SET NULL,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 19. SUPPORT TICKETS / COMPLAINTS
DROP TABLE IF EXISTS `support_tickets`;
CREATE TABLE `support_tickets` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `ticket_no` VARCHAR(50) NOT NULL UNIQUE,
  `user_id` INT UNSIGNED NOT NULL,
  `order_id` INT UNSIGNED DEFAULT NULL,
  `subject` VARCHAR(255) NOT NULL,
  `message` TEXT NOT NULL,
  `category` VARCHAR(100) NOT NULL DEFAULT 'Order Issue',
  `status` ENUM('open', 'in_progress', 'resolved', 'closed') NOT NULL DEFAULT 'open',
  `priority` ENUM('low', 'medium', 'high') NOT NULL DEFAULT 'medium',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 20. CATEGORIZED NOTIFICATIONS
DROP TABLE IF EXISTS `notifications`;
CREATE TABLE `notifications` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED DEFAULT NULL,
  `recipient_role` ENUM('all', 'customer', 'vendor', 'delivery_boy', 'admin') NOT NULL DEFAULT 'all',
  `category` ENUM('Orders', 'Offers', 'General') NOT NULL DEFAULT 'General',
  `title` VARCHAR(200) NOT NULL,
  `body` TEXT NOT NULL,
  `data` LONGTEXT DEFAULT NULL,
  `is_read` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
  INDEX `idx_notif_user` (`user_id`, `is_read`),
  INDEX `idx_notif_role` (`recipient_role`, `category`)
) ENGINE=InnoDB;

-- 21. PROMOTIONAL BANNERS
DROP TABLE IF EXISTS `banners`;
CREATE TABLE `banners` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(150) NOT NULL,
  `subtitle` VARCHAR(255) DEFAULT NULL,
  `module_type` VARCHAR(40) DEFAULT 'all',
  `banner_type` ENUM('home', 'promotional', 'offer', 'category') NOT NULL DEFAULT 'home',
  `placement` VARCHAR(80) NOT NULL DEFAULT 'home_top',
  `target_route` VARCHAR(150) DEFAULT NULL,
  `image_url` LONGTEXT NOT NULL,
  `link_type` VARCHAR(50) DEFAULT 'category',
  `link_id` VARCHAR(100) DEFAULT NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB;

-- 21B. HOME HEADER HERO VIDEOS
DROP TABLE IF EXISTS `hero_videos`;
CREATE TABLE `hero_videos` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(150) NOT NULL,
  `module_type` VARCHAR(40) NOT NULL DEFAULT 'all',
  `video_url` LONGTEXT NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB;

-- 22. CMS / STATIC PAGES
DROP TABLE IF EXISTS `cms_pages`;
CREATE TABLE `cms_pages` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(100) NOT NULL UNIQUE,
  `title` VARCHAR(200) NOT NULL,
  `content` LONGTEXT NOT NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB;

-- 23. ADMIN SETTINGS
DROP TABLE IF EXISTS `admin_settings`;
CREATE TABLE `admin_settings` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `setting_key` VARCHAR(100) NOT NULL UNIQUE,
  `setting_value` LONGTEXT NOT NULL,
  `setting_group` ENUM('general', 'app', 'payment', 'tax', 'delivery', 'commission', 'notification', 'service_area', 'minimum_order', 'business') NOT NULL DEFAULT 'general',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;


-- ============================================================================
-- DEFAULT SEED DATA (Ready for Immediate Testing & Slide-Accurate Metrics)
-- Password for all default accounts is: admin123 (bcrypt hash below)
-- $2b$10$wU05Uls02P8Q9aL7Qc4LKeFqT41M0e7kUo52/zS09GzXqQhD2s2qW
-- ============================================================================


INSERT INTO `users` (`id`, `name`, `email`, `phone`, `password_hash`, `role`, `status`) VALUES
(1, 'Super Administrator', 'superadmin@quickcommerce.com', '+919999900001', '$2b$10$wU05Uls02P8Q9aL7Qc4LKeFqT41M0e7kUo52/zS09GzXqQhD2s2qW', 'super_admin', 'active'),
(2, 'Operations Admin', 'admin@quickcommerce.com', '+919999900002', '$2b$10$wU05Uls02P8Q9aL7Qc4LKeFqT41M0e7kUo52/zS09GzXqQhD2s2qW', 'admin', 'active');

INSERT INTO `categories` (`id`, `name`, `slug`, `module_type`, `description`, `icon_url`, `image_url`, `is_active`, `sort_order`) VALUES
-- Grocery
(1, 'Fruits & Vegetables', 'fruits-vegetables', 'grocery', 'Fresh farm handpicked vegetables & organic fruits', 'ðŸ¥¦', '/images/categories/veg_banner.png', 1, 1),
(2, 'Dairy, Bread & Eggs', 'dairy-bread-eggs', 'grocery', 'Fresh farm milk, paneer, curd, butter and farm eggs', 'ðŸ¥›', '/images/categories/dairy_banner.png', 1, 2),
(3, 'Snacks & Munchies', 'snacks-munchies', 'grocery', 'Chips, namkeen, dry fruits, cookies & biscuits', 'ðŸŸ', '/images/categories/snacks_banner.png', 1, 3),
(4, 'Cold Drinks & Juices', 'cold-drinks-juices', 'grocery', 'Soft drinks, energy drinks, juices & flavored milk', 'ðŸ¥¤', '/images/categories/drinks_banner.png', 1, 4),
-- Food
(5, 'North Indian & Thalis', 'north-indian-thalis', 'food', 'Freshly prepared north indian, paneer curries, dals & thalis', 'ðŸ›', '/images/categories/food_banner.png', 1, 5),
(6, 'Biryani & Rice Dishes', 'biryani-rice-dishes', 'food', 'Dum cooked hyderabadi, lucknowi & kolkata biryanis', 'ðŸ²', '/images/categories/biryani_banner.png', 1, 6),
(7, 'Pizza, Burgers & Fast Food', 'pizza-burgers-fast-food', 'food', 'Wood-fired pizzas, gourmet burgers, wraps & crispy fries', 'ðŸ•', '/images/categories/pizza_banner.png', 1, 7),
(8, 'Bakery, Desserts & Cakes', 'bakery-desserts-cakes', 'food', 'Artisan cakes, pastries, sourdough bread and cookies', 'ðŸŽ‚', '/images/categories/bakery_banner.png', 1, 8),
-- E-commerce
(9, 'Fashion & Apparel', 'fashion-apparel', 'ecommerce', 'Men, women & kids fashion, t-shirts, jeans & accessories', 'ðŸ‘•', '/images/categories/fashion_banner.png', 1, 9),
(10, 'Electronics & Gadgets', 'electronics-gadgets', 'ecommerce', 'Smartphones, earbuds, power banks & mobile accessories', 'ðŸ“±', '/images/categories/gadgets_banner.png', 1, 10),
(11, 'Home, Kitchen & Decor', 'home-kitchen-decor', 'ecommerce', 'Cookware, organizer boxes, bedsheets & LED lamps', 'ðŸ ', '/images/categories/home_banner.png', 1, 11),
(12, 'Beauty & Personal Care', 'beauty-personal-care', 'ecommerce', 'Skincare serums, cosmetics, perfumes & haircare', 'ðŸ’„', '/images/categories/beauty_banner.png', 1, 12),
-- Service Based (Urban Company style)
(13, 'Home Cleaning & Pest Control', 'home-cleaning-pest-control', 'services', 'Deep bathroom cleaning, full home sanitization & sofa shampooing', 'ðŸ§¹', '/images/categories/cleaning_banner.png', 1, 13),
(14, 'AC & Appliance Repair', 'ac-appliance-repair', 'services', 'AC servicing & gas refill, washing machine & microwave repair', 'â„ï¸', '/images/categories/ac_repair_banner.png', 1, 14),
(15, 'Electrician, Plumber & Carpenter', 'electrician-plumber-carpenter', 'services', 'Fan installation, tap repair, drill & hang, door lock fixes', 'ðŸ”§', '/images/categories/handyman_banner.png', 1, 15),
(16, 'Salon & Spa for Women/Men', 'salon-spa', 'services', 'Facial, waxing, manicure, pedicure & professional massage at home', 'ðŸ’†', '/images/categories/salon_banner.png', 1, 16);

-- Subcategories (Mapped to 4 Verticals)
INSERT INTO `subcategories` (`id`, `category_id`, `name`, `slug`, `icon_url`, `is_active`, `sort_order`) VALUES
-- Grocery Subcategories
(1, 1, 'Fresh Vegetables', 'fresh-vegetables', 'ðŸ¥•', 1, 1),
(2, 1, 'Fresh Fruits', 'fresh-fruits', 'ðŸŽ', 1, 2),
(3, 1, 'Exotic & Organic Herbs', 'exotic-organic-herbs', 'ðŸŒ¿', 1, 3),
(4, 2, 'Milk & Cream', 'milk-cream', 'ðŸ¥›', 1, 1),
(5, 2, 'Paneer & Tofu', 'paneer-tofu', 'ðŸ§€', 1, 2),
(6, 2, 'Farm Fresh Eggs', 'farm-fresh-eggs', 'ðŸ¥š', 1, 3),
(7, 2, 'Butter, Curd & Yogurt', 'butter-curd-yogurt', 'ðŸ§ˆ', 1, 4),
(8, 3, 'Potato Chips & Crisps', 'chips-crisps', 'ðŸ¥”', 1, 1),
(9, 3, 'Namkeen & Mixtures', 'namkeen-mixtures', 'ðŸ¿', 1, 2),
(10, 3, 'Biscuits & Cookies', 'biscuits-cookies', 'ðŸª', 1, 3),
(11, 4, 'Carbonated Soft Drinks', 'carbonated-soft-drinks', 'ðŸ¥¤', 1, 1),
(12, 4, 'Fruit Juices & Smoothies', 'fruit-juices-smoothies', 'ðŸ§ƒ', 1, 2),
(13, 4, 'Energy Drinks & Soda', 'energy-drinks-soda', 'âš¡', 1, 3),
-- Food Subcategories
(14, 5, 'Paneer Curries & Gravies', 'paneer-curries', 'ðŸ²', 1, 1),
(15, 5, 'Dal Makhani & Tadka', 'dal-makhani-tadka', 'ðŸ¥£', 1, 2),
(16, 5, 'Indian Breads (Naan, Roti)', 'indian-breads', 'ðŸ«“', 1, 3),
(17, 5, 'Deluxe Executive Thalis', 'deluxe-thalis', 'ðŸ±', 1, 4),
(18, 6, 'Hyderabadi Dum Biryani', 'hyderabadi-dum-biryani', 'ðŸ—', 1, 1),
(19, 6, 'Veg & Paneer Biryani', 'veg-biryani', 'ðŸš', 1, 2),
(20, 7, 'Cheese Burst Pizzas', 'cheese-burst-pizzas', 'ðŸ•', 1, 1),
(21, 7, 'Crispy Fried Burgers', 'crispy-burgers', 'ðŸ”', 1, 2),
(22, 7, 'Kathi Rolls & Wraps', 'kathi-rolls-wraps', 'ðŸŒ¯', 1, 3),
(23, 8, 'Custom Birthday Cakes', 'birthday-cakes', 'ðŸŽ‚', 1, 1),
(24, 8, 'Pastries & Cheesecakes', 'pastries-cheesecakes', 'ðŸ°', 1, 2),
-- Ecommerce Subcategories
(25, 9, 'Men T-Shirts & Shirts', 'men-tshirts-shirts', 'ðŸ‘”', 1, 1),
(26, 9, 'Women Ethnic & Western Wear', 'women-wear', 'ðŸ‘—', 1, 2),
(27, 9, 'Footwear & Sneakers', 'footwear-sneakers', 'ðŸ‘Ÿ', 1, 3),
(28, 10, 'Smart Watches & Bands', 'smart-watches', 'âŒš', 1, 1),
(29, 10, 'TWS Earbuds & Headphones', 'earbuds-headphones', 'ðŸŽ§', 1, 2),
(30, 10, 'Fast Chargers & Cables', 'chargers-cables', 'ðŸ”Œ', 1, 3),
(31, 11, 'Kitchen Cookware & Bottles', 'kitchen-cookware', 'ðŸ³', 1, 1),
(32, 11, 'Storage Organizers & Boxes', 'storage-organizers', 'ðŸ“¦', 1, 2),
(33, 12, 'Skincare & Sunscreens', 'skincare-sunscreens', 'ðŸ§´', 1, 1),
(34, 12, 'Perfumes & Deodorants', 'perfumes-deodorants', 'ðŸŒ¸', 1, 2),
-- Service Based (Urban Clap style) Subcategories
(35, 13, 'Bathroom & Kitchen Deep Cleaning', 'deep-cleaning', 'âœ¨', 1, 1),
(36, 13, 'Sofa & Carpet Cleaning', 'sofa-carpet-cleaning', 'ðŸ›‹ï¸', 1, 2),
(37, 13, 'Pest Control & Cockroach Spray', 'pest-control', 'ðŸœ', 1, 3),
(38, 14, 'AC Foam Jet Servicing', 'ac-servicing', 'â„ï¸', 1, 1),
(39, 14, 'AC Gas Refill & Leak Fix', 'ac-gas-refill', 'ðŸ› ï¸', 1, 2),
(40, 14, 'Washing Machine Repair', 'washing-machine-repair', 'ðŸ§º', 1, 3),
(41, 15, 'Fan, Switch & Light Installation', 'electrician-install', 'ðŸ’¡', 1, 1),
(42, 15, 'Tap & Pipe Leak Repair', 'plumber-repair', 'ðŸš°', 1, 2),
(43, 15, 'Door Lock & Furniture Assembly', 'carpenter-work', 'ðŸšª', 1, 3),
(44, 16, 'Salon Classic Facial & Clean-up', 'salon-facial', 'ðŸ’†â€â™€ï¸', 1, 1),
(45, 16, 'Manicure & Pedicure at Home', 'manicure-pedicure', 'ðŸ’…', 1, 2),
(46, 16, 'Men Haircut & Beard Grooming', 'men-grooming', 'ðŸ’ˆ', 1, 3);

-- Products

INSERT INTO `delivery_charge_slabs` (`id`, `min_distance_km`, `max_distance_km`, `charge`, `is_available`, `title`, `sort_order`) VALUES
(1, 0.00, 3.00, 20.00, 1, '0 - 3 KM (Ultra-fast)', 1),
(2, 3.01, 5.00, 30.00, 1, '3 - 5 KM (Local Hub)', 2),
(3, 5.01, 7.00, 40.00, 1, '5 - 7 KM (City Reach)', 3),
(4, 7.01, 10.00, 50.00, 1, '7 - 10 KM (Extended Area)', 4),
(5, 10.01, 99.00, 0.00, 0, '10 KM+ (Not Available)', 5);

-- Delivery Zones

INSERT INTO `cms_pages` (`slug`, `title`, `content`) VALUES
('about-us', 'About Quick Commerce', '<h1>About Us</h1><p>Welcome to our hyper-local Quick Commerce Platform delivering essentials, groceries, restaurant meals, and bakery items to your doorstep in 10 to 30 minutes.</p>'),
('privacy-policy', 'Privacy Policy', '<h1>Privacy Policy</h1><p>We respect your privacy. User coordinates and phone numbers are encrypted and only shared with active delivery riders during order dispatch.</p>'),
('terms-conditions', 'Terms & Conditions', '<h1>Terms and Conditions</h1><p>Deliveries are governed by real-time GPS boundary routing and service area availability.</p>'),
('refund-policy', 'Refund Policy', '<h1>Refund Policy</h1><p>In case of missing, damaged, or cancelled orders, instant refunds are processed to your original payment method or wallet within 2-4 hours.</p>'),
('contact-us', 'Contact Us', '<h1>Contact Us</h1><p>Customer Support Helpline: +91 99999 00000<br/>Email: support@quickcommerce.com</p>'),
('faq', 'Frequently Asked Questions', '<h1>Frequently Asked Questions</h1><p><b>Q: How fast is delivery?</b><br/>A: Our rider fleet delivers within 10 to 30 minutes depending on your distance.</p>'),
('help-support', 'Help & Support', '<h1>Help & Support</h1><p>Live order chat and 24x7 customer ticket resolution is available directly in the app.</p>');

-- Admin Settings
INSERT INTO `admin_settings` (`setting_key`, `setting_value`, `setting_group`) VALUES
('app_name', 'Quick Commerce Multi-Vendor', 'general'),
('app_logo', '/images/logo.png', 'general'),
('support_email', 'support@quickcommerce.com', 'general'),
('support_phone', '+91 99999 00000', 'general'),
('free_delivery_threshold', '299.00', 'delivery'),
('default_delivery_charge', '25.00', 'delivery'),
('max_delivery_radius_km', '10.00', 'delivery'),
('rider_dispatch_countdown_sec', '30', 'delivery'),
('auto_assign_delivery_boy', 'true', 'delivery'),
('default_commission_rate', '15.00', 'commission'),
('category_commission_enabled', 'true', 'commission'),
('platform_fee', '5.00', 'business'),
('tax_percentage', '5.00', 'tax'),
('gst_number', '07AAAAA0000A1Z5', 'tax'),
('min_order_amount', '99.00', 'minimum_order'),
('cod_enabled', 'true', 'payment'),
('online_payment_enabled', 'true', 'payment'),
('razorpay_key_id', 'rzp_test_quickcommerce123', 'payment'),
('razorpay_key_secret', 'secret_key_quickcommerce_abc', 'payment'),
('fcm_server_key', 'AAAA_TEST_FCM_SERVER_KEY', 'notification'),
('sms_gateway_enabled', 'false', 'notification');
