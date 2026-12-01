-- ==============================================================================
-- ZELVO — Seed Data (Roles, Categories, Jaipur Launch Zones)
-- Note: Does NOT fabricate fake merchant stores or inventory.
-- ==============================================================================

INSERT INTO public.roles (name, description) VALUES
  ('customer', 'End customer ordering from Jaipur neighbourhoods'),
  ('merchant', 'Verified local shop, restaurant, or service owner'),
  ('delivery_partner', 'On-duty hyperlocal delivery partner'),
  ('super_admin', 'Platform administrator with full governance access')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.merchant_categories (slug, name_en, name_hi, name_hinglish, icon_name, sort_order) VALUES
  ('restaurants', 'Restaurants', 'रेस्टोरेंट', 'Restaurants', 'Utensils', 1),
  ('cafes', 'Cafes', 'कैफ़े', 'Cafes', 'Coffee', 2),
  ('grocery', 'Kirana & Grocery', 'किराना और ग्रोसरी', 'Kirana & Grocery', 'ShoppingBasket', 3),
  ('vegetables_fruits', 'Fruits & Vegetables', 'फल और सब्ज़ी', 'Sabzi & Fruits', 'Apple', 4),
  ('electronics', 'Electronics', 'इलेक्ट्रॉनिक्स', 'Electronics', 'Cpu', 5),
  ('fashion', 'Fashion', 'फ़ैशन', 'Fashion', 'Shirt', 6),
  ('pharmacy', 'Pharmacy', 'फ़ार्मेसी', 'Medical & Pharmacy', 'Pill', 7),
  ('beauty_salons', 'Beauty & Salons', 'ब्यूटी और सैलून', 'Salons', 'Scissors', 8),
  ('home_services', 'Home Services', 'होम सर्विसेज़', 'Home Services', 'Wrench', 9),
  ('stationery', 'Stationery', 'स्टेशनरी', 'Stationery', 'BookOpen', 10),
  ('home_essentials', 'Home Essentials', 'घरेलू सामान', 'Home Essentials', 'Home', 11),
  ('handicrafts', 'Jaipur Handicrafts', 'जयपुर हस्तशिल्प', 'Jaipur Handicrafts', 'Palette', 12)
ON CONFLICT (slug) DO NOTHING;

-- Jaipur Launch Serviceability Zones (PostGIS Polygons around each neighbourhood center)
INSERT INTO public.service_zones (slug, city, name, hindi_name, pin_codes, boundary, center, is_serviceable, base_delivery_fee_inr)
VALUES
  (
    'c-scheme', 'Jaipur', 'C-Scheme', 'सी-स्कीम', ARRAY['302001'],
    ST_Buffer(ST_SetSRID(ST_MakePoint(75.7988, 26.9068), 4326)::geography, 2200)::geography,
    ST_SetSRID(ST_MakePoint(75.7988, 26.9068), 4326)::geography, TRUE, 25.00
  ),
  (
    'vaishali-nagar', 'Jaipur', 'Vaishali Nagar', 'वैशाली नगर', ARRAY['302021'],
    ST_Buffer(ST_SetSRID(ST_MakePoint(75.7446, 26.9114), 4326)::geography, 2500)::geography,
    ST_SetSRID(ST_MakePoint(75.7446, 26.9114), 4326)::geography, TRUE, 25.00
  ),
  (
    'malviya-nagar', 'Jaipur', 'Malviya Nagar', 'मालवीय नगर', ARRAY['302017'],
    ST_Buffer(ST_SetSRID(ST_MakePoint(75.8243, 26.8549), 4326)::geography, 2500)::geography,
    ST_SetSRID(ST_MakePoint(75.8243, 26.8549), 4326)::geography, TRUE, 25.00
  ),
  (
    'mansarovar', 'Jaipur', 'Mansarovar', 'मानसरोवर', ARRAY['302020'],
    ST_Buffer(ST_SetSRID(ST_MakePoint(75.7647, 26.8639), 4326)::geography, 2800)::geography,
    ST_SetSRID(ST_MakePoint(75.7647, 26.8639), 4326)::geography, TRUE, 29.00
  ),
  (
    'jagatpura', 'Jaipur', 'Jagatpura', 'जगतपुरा', ARRAY['302017'],
    ST_Buffer(ST_SetSRID(ST_MakePoint(75.8622, 26.8172), 4326)::geography, 2600)::geography,
    ST_SetSRID(ST_MakePoint(75.8622, 26.8172), 4326)::geography, TRUE, 29.00
  ),
  (
    'raja-park', 'Jaipur', 'Raja Park', 'राजा पार्क', ARRAY['302004'],
    ST_Buffer(ST_SetSRID(ST_MakePoint(75.8295, 26.8982), 4326)::geography, 1800)::geography,
    ST_SetSRID(ST_MakePoint(75.8295, 26.8982), 4326)::geography, TRUE, 25.00
  ),
  (
    'mi-road', 'Jaipur', 'MI Road', 'एमआई रोड', ARRAY['302001'],
    ST_Buffer(ST_SetSRID(ST_MakePoint(75.8124, 26.9167), 4326)::geography, 1800)::geography,
    ST_SetSRID(ST_MakePoint(75.8124, 26.9167), 4326)::geography, TRUE, 25.00
  ),
  (
    'bapu-bazaar', 'Jaipur', 'Bapu Bazaar', 'बापू बाजार', ARRAY['302003'],
    ST_Buffer(ST_SetSRID(ST_MakePoint(75.8235, 26.9195), 4326)::geography, 1600)::geography,
    ST_SetSRID(ST_MakePoint(75.8235, 26.9195), 4326)::geography, TRUE, 25.00
  )
ON CONFLICT (slug) DO NOTHING;
