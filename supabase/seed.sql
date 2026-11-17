-- Demo data matching the built-in demo menu (web/src/lib/demo-menu.ts). Run after schema.sql.
-- Media paths point at files shipped in web/public/media, so they work as soon as the site is deployed.

insert into public.categories (name, sort_order) values
  ('Starters', 1), ('Mains', 2), ('Desserts', 3), ('Bakery', 4), ('Fresh Drinks', 5);

-- helper: 36 spin frame URLs for a rendered item
create or replace function pg_temp.spin(slug text) returns text[] language sql as $$
  select array_agg(format('/media/spin/%s/%s.webp', slug, lpad(g::text, 2, '0')) order by g) from generate_series(1, 36) g;
$$;

insert into public.menu_items (category_id, name, description, price, image_url, media_type, spin_frames, model_url, is_veg, spicy_level, sort_order)
select c.id, v.name, v.description, v.price,
       case when v.slug is not null then '/media/covers/' || v.slug || '.webp' else v.photo end,
       case when v.slug is not null then 'spin' else 'image' end,
       case when v.slug is not null then pg_temp.spin(v.slug) else '{}' end,
       case when v.slug is not null then '/media/models/' || v.slug || '.glb' end,
       v.is_veg, v.spicy, v.sort_order
from (values
  ('Starters', 'Chicken Samosa', 'Crisp golden pastry filled with spiced minced chicken, served with imli chutney. 4 pieces.', 450, null, null, false, 1, 1),
  ('Starters', 'Seekh Kebab', 'Hand-minced beef with green chilli and herbs, chargrilled on skewers over coal.', 1150, null, null, false, 2, 2),
  ('Starters', 'Chicken Tikka', 'Leg quarter marinated overnight in yoghurt and tikka masala, smoky from the tandoor.', 950, null, null, false, 2, 3),
  ('Mains', 'Chicken Dum Biryani', 'Aged basmati layered with tender chicken, saffron and fried onions, slow-cooked on dum. Served with raita.', 1250, null, '/media/photos/biryani.jpg', false, 2, 1),
  ('Mains', 'Beef Nihari', 'Shank simmered overnight in a rich, silky gravy. Finished with ginger, green chilli and lemon.', 1450, null, null, false, 2, 2),
  ('Mains', 'Chicken Karahi', 'Wok-tossed chicken with tomatoes, ginger and green chillies. Half / full.', 1650, null, null, false, 3, 3),
  ('Mains', 'Daal Makhni', 'Black lentils slow-cooked for hours with butter and cream.', 850, null, null, true, 0, 4),
  ('Desserts', 'Strawberry Chocolate Cake', 'Chocolate mousse dome crowned with fresh strawberries and cookie crumble. Our chef''s signature.', 950, 'strawberry-chocolate-cake', null, true, 0, 1),
  ('Desserts', 'Carrot Cake', 'Moist spiced carrot sponge with cream-cheese frosting and toasted walnuts.', 850, 'carrot-cake', null, true, 0, 2),
  ('Desserts', 'Gulab Jamun', 'Warm milk dumplings soaked in rose and cardamom syrup. 3 pieces.', 400, null, null, true, 0, 3),
  ('Bakery', 'Butter Croissant', 'Flaky, laminated all-butter croissant, baked fresh every morning.', 450, 'butter-croissant', null, true, 0, 1),
  ('Fresh Drinks', 'Fresh Anaar Juice', 'Cold-pressed from whole pomegranates. No sugar added.', 550, 'anaar-juice', null, true, 0, 1),
  ('Fresh Drinks', 'Avocado Smoothie', 'Ripe avocado blended with milk, honey and a hint of vanilla.', 650, 'avocado-smoothie', null, true, 0, 2),
  ('Fresh Drinks', 'Fresh Lime Soda', 'Freshly squeezed lime, soda and mint. Sweet or salted.', 300, 'fresh-lime-soda', null, true, 0, 3),
  ('Fresh Drinks', 'Banana Shake', 'Thick shake made with ripe bananas, chilled milk and dates.', 400, 'banana-shake', null, true, 0, 4),
  ('Fresh Drinks', 'Lychee Cooler', 'Lychee, lemon and crushed ice — summer in a glass.', 450, 'lychee-cooler', null, true, 0, 5)
) as v(cat, name, description, price, slug, photo, is_veg, spicy, sort_order)
join public.categories c on c.name = v.cat;

insert into public.restaurant_tables (code, label, seats, pos_x, pos_y, shape) values
  ('T1', 'Table 1', 4, 15, 20, 'square'),
  ('T2', 'Table 2', 4, 45, 20, 'square'),
  ('T3', 'Table 3', 2, 75, 20, 'round'),
  ('T4', 'Table 4', 6, 30, 65, 'long'),
  ('T5', 'Table 5', 4, 70, 65, 'square')
on conflict (code) do nothing;
