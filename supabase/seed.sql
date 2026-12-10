-- Synthetic seed template for TRACEBACK AI
-- IMPORTANT:
-- 1. Create auth users first via Supabase Auth Admin API or Dashboard
--    (e.g. demo-lost@example.test, demo-found@example.test, demo-admin@example.test).
-- 2. Public signup NEVER grants admin role. Promote a trusted admin account explicitly:
--    update public.profiles set role = 'admin' where id = '<ADMIN_AUTH_USER_UUID>';
-- 3. Below is a reference transactional seed block you can execute once the three UUIDs exist.

/*
do $$
declare
  v_lost_user uuid := '00000000-0000-0000-0000-000000000101';
  v_found_user uuid := '00000000-0000-0000-0000-000000000102';
  v_admin_user uuid := '00000000-0000-0000-0000-000000000103';
  v_lost_id uuid := gen_random_uuid();
  v_found_id uuid := gen_random_uuid();
  v_unrelated_found_id uuid := gen_random_uuid();
begin
  -- Promote trusted demo admin explicitly (never via signup metadata)
  update public.profiles set role = 'admin', full_name = 'Admin Reviewer (Demo)' where id = v_admin_user;

  -- Synthetic lost report: Silver HP laptop
  insert into public.lost_reports (
    id, user_id, item_name, category, brand, colour, description, visible_characteristics,
    last_seen_location, last_seen_lat, last_seen_lng, last_seen_at, image_path, status, analysis_status
  ) values (
    v_lost_id, v_lost_user, 'Silver HP Laptop (Demo)', 'electronics', 'HP', 'Silver',
    'Silver HP laptop left on study table in the college library second floor.',
    'Metallic silver lid with a small blue sticker near the top-right corner',
    'College Library, Block A', 17.4450, 78.3489, now() - interval '6 hours',
    v_lost_user || '/lost/' || v_lost_id || '/demo-laptop.webp', 'match_found', 'completed'
  );

  insert into public.private_item_clues (lost_report_id, clue_payload)
  values (
    v_lost_id,
    jsonb_build_object(
      'distinctive_marks', 'Small diagonal scratch beside the left hinge',
      'stickers', jsonb_build_array('Blue NIAT geometric sticker on top right lid'),
      'accessories', 'Black braided USB-C dongle inside sleeve',
      'private_description', 'Lock screen shows a purple mountain wallpaper (Demo)'
    )
  );

  -- Synthetic matching found report
  insert into public.found_reports (
    id, user_id, item_name, category, brand, colour, description, visible_characteristics,
    found_location, found_lat, found_lng, found_at, image_path, custody_notes, status, analysis_status
  ) values (
    v_found_id, v_found_user, 'Silver Laptop (Demo)', 'electronics', 'HP', 'Silver',
    'Found silver HP laptop near the college library ground entrance desk.',
    'Silver aluminium lid, blue corner sticker visible',
    'College Library Entrance', 17.4454, 78.3492, now() - interval '4 hours',
    v_found_user || '/found/' || v_found_id || '/demo-found-laptop.webp',
    'Held securely at Campus Security Help Desk', 'match_found', 'completed'
  );

  -- Synthetic non-matching found report
  insert into public.found_reports (
    id, user_id, item_name, category, brand, colour, description, visible_characteristics,
    found_location, found_lat, found_lng, found_at, image_path, custody_notes, status, analysis_status
  ) values (
    v_unrelated_found_id, v_found_user, 'Black Wireless Headphones (Demo)', 'electronics', 'Sony', 'Black',
    'Matte black over-ear headphones found in cafeteria seating area.',
    'Minor scuff on right earcup',
    'Main Cafeteria', 17.4470, 78.3510, now() - interval '2 hours',
    v_found_user || '/found/' || v_unrelated_found_id || '/demo-headphones.webp',
    'Held at Cafeteria Lost & Found counter', 'active', 'completed'
  );
end $$;
*/
