-- =============================================================
-- Switch the demo dishes to real photos (shipped in web/public/media/photos).
-- 360° frames and 3D models stay in the database, so they come back
-- if you set NEXT_PUBLIC_SHOW_3D=true later.
-- Safe to run again. Only touches dishes with these exact names.
-- =============================================================
update public.menu_items m
set image_url = '/media/photos/' || v.file,
    media_type = 'image'
from (values
  ('Chicken Samosa', 'samosa.jpg'),
  ('Seekh Kebab', 'seekh-kebab.jpg'),
  ('Chicken Tikka', 'chicken-tikka.jpg'),
  ('Chicken Dum Biryani', 'biryani.jpg'),
  ('Beef Nihari', 'nihari.jpg'),
  ('Chicken Karahi', 'karahi.jpg'),
  ('Daal Makhni', 'daal-makhni.jpg'),
  ('Strawberry Chocolate Cake', 'strawberry-chocolate-cake.jpg'),
  ('Carrot Cake', 'carrot-cake.jpg'),
  ('Gulab Jamun', 'gulab-jamun.jpg'),
  ('Butter Croissant', 'croissant.jpg'),
  ('Fresh Anaar Juice', 'anaar-juice.jpg'),
  ('Avocado Smoothie', 'avocado-smoothie.jpg'),
  ('Fresh Lime Soda', 'lime-soda.jpg'),
  ('Banana Shake', 'banana-shake.jpg'),
  ('Lychee Cooler', 'lychee.jpg')
) as v(name, file)
where m.name = v.name;
