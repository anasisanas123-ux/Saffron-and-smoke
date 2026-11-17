import type { Category, MenuItem } from "./types";

/**
 * Built-in demo menu, used automatically while Supabase is not configured.
 * 360°/3D media: rendered from CC0 scans on Poly Haven (scripts/build-demo-media.mjs).
 * Photos: Wikimedia Commons, see CREDITS below (shown on /credits).
 */

const spin = (slug: string, n = 36) => Array.from({ length: n }, (_, i) => `/media/spin/${slug}/${String(i + 1).padStart(2, "0")}.webp`);

type Media = Pick<MenuItem, "image_url" | "spin_frames" | "model_url" | "model_ios_url" | "media_type">;

function rendered(slug: string): Media {
  return {
    image_url: `/media/covers/${slug}.webp`,
    spin_frames: spin(slug),
    model_url: `/media/models/${slug}.glb`,
    model_ios_url: null,
    media_type: "spin",
  };
}

function photo(file: string | null): Media {
  return { image_url: file ? `/media/photos/${file}` : null, spin_frames: [], model_url: null, model_ios_url: null, media_type: "image" };
}

export const DEMO_CATEGORIES: Category[] = [
  { id: "c-starters", name: "Starters", sort_order: 1 },
  { id: "c-mains", name: "Mains", sort_order: 2 },
  { id: "c-desserts", name: "Desserts", sort_order: 3 },
  { id: "c-bakery", name: "Bakery", sort_order: 4 },
  { id: "c-drinks", name: "Fresh Drinks", sort_order: 5 },
];

type Base = Omit<MenuItem, "image_url" | "spin_frames" | "model_url" | "model_ios_url" | "media_type">;
const item = (b: Partial<Base> & Pick<Base, "id" | "name" | "price" | "category_id">, media: Media): MenuItem => ({
  description: "",
  is_available: true,
  is_veg: false,
  spicy_level: 0,
  sort_order: 0,
  ...b,
  ...media,
});

export const DEMO_ITEMS: MenuItem[] = [
  // Starters
  item({ id: "d-samosa", category_id: "c-starters", name: "Chicken Samosa", description: "Crisp golden pastry filled with spiced minced chicken, served with imli chutney. 4 pieces.", price: 450, spicy_level: 1 }, photo(null)),
  item({ id: "d-seekh", category_id: "c-starters", name: "Seekh Kebab", description: "Hand-minced beef with green chilli and herbs, chargrilled on skewers over coal.", price: 1150, spicy_level: 2 }, photo(null)),
  item({ id: "d-tikka", category_id: "c-starters", name: "Chicken Tikka", description: "Leg quarter marinated overnight in yoghurt and tikka masala, smoky from the tandoor.", price: 950, spicy_level: 2 }, photo(null)),

  // Mains
  item({ id: "d-biryani", category_id: "c-mains", name: "Chicken Dum Biryani", description: "Aged basmati layered with tender chicken, saffron and fried onions, slow-cooked on dum. Served with raita.", price: 1250, spicy_level: 2, sort_order: 1 }, photo("biryani.jpg")),
  item({ id: "d-nihari", category_id: "c-mains", name: "Beef Nihari", description: "Shank simmered overnight in a rich, silky gravy. Finished with ginger, green chilli and lemon.", price: 1450, spicy_level: 2, sort_order: 2 }, photo(null)),
  item({ id: "d-karahi", category_id: "c-mains", name: "Chicken Karahi", description: "Wok-tossed chicken with tomatoes, ginger and green chillies. Half / full.", price: 1650, spicy_level: 3, sort_order: 3 }, photo(null)),
  item({ id: "d-daal", category_id: "c-mains", name: "Daal Makhni", description: "Black lentils slow-cooked for hours with butter and cream.", price: 850, is_veg: true, sort_order: 4 }, photo(null)),

  // Desserts (360° + 3D)
  item({ id: "d-strawberry-cake", category_id: "c-desserts", name: "Strawberry Chocolate Cake", description: "Chocolate mousse dome crowned with fresh strawberries and cookie crumble. Our chef's signature.", price: 950, is_veg: true, sort_order: 1 }, rendered("strawberry-chocolate-cake")),
  item({ id: "d-carrot-cake", category_id: "c-desserts", name: "Carrot Cake", description: "Moist spiced carrot sponge with cream-cheese frosting and toasted walnuts.", price: 850, is_veg: true, sort_order: 2 }, rendered("carrot-cake")),
  item({ id: "d-gulab", category_id: "c-desserts", name: "Gulab Jamun", description: "Warm milk dumplings soaked in rose and cardamom syrup. 3 pieces.", price: 400, is_veg: true, sort_order: 3 }, photo(null)),

  // Bakery
  item({ id: "d-croissant", category_id: "c-bakery", name: "Butter Croissant", description: "Flaky, laminated all-butter croissant, baked fresh every morning.", price: 450, is_veg: true }, rendered("butter-croissant")),

  // Drinks
  item({ id: "d-anaar", category_id: "c-drinks", name: "Fresh Anaar Juice", description: "Cold-pressed from whole pomegranates. No sugar added.", price: 550, is_veg: true, sort_order: 1 }, rendered("anaar-juice")),
  item({ id: "d-avocado", category_id: "c-drinks", name: "Avocado Smoothie", description: "Ripe avocado blended with milk, honey and a hint of vanilla.", price: 650, is_veg: true, sort_order: 2 }, rendered("avocado-smoothie")),
  item({ id: "d-lime", category_id: "c-drinks", name: "Fresh Lime Soda", description: "Freshly squeezed lime, soda and mint. Sweet or salted.", price: 300, is_veg: true, sort_order: 3 }, rendered("fresh-lime-soda")),
  item({ id: "d-banana", category_id: "c-drinks", name: "Banana Shake", description: "Thick shake made with ripe bananas, chilled milk and dates.", price: 400, is_veg: true, sort_order: 4 }, rendered("banana-shake")),
  item({ id: "d-lychee", category_id: "c-drinks", name: "Lychee Cooler", description: "Lychee, lemon and crushed ice — summer in a glass.", price: 450, is_veg: true, sort_order: 5 }, rendered("lychee-cooler")),
];

export const FEATURED_IDS = ["d-strawberry-cake", "d-carrot-cake", "d-croissant", "d-anaar"];

export interface Credit {
  what: string;
  title: string;
  author: string;
  license: string;
  source: string;
}

export const CREDITS: Credit[] = [
  { what: "Photo: Chicken Dum Biryani", title: "Hyderabadi Dum Biryani", author: "Mahi Tatavarty", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:%22Hyderabadi_Dum_Biryani%22.jpg" },
  { what: "360° & 3D: Strawberry Chocolate Cake, Carrot Cake, Croissant, Pomegranate, Avocado, Lime, Bananas, Lychee", title: "Poly Haven 3D scans", author: "Poly Haven contributors", license: "CC0", source: "https://polyhaven.com/models/food" },
];
