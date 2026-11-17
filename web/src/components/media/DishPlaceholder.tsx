const EMOJI: [RegExp, string][] = [
  [/samosa|pakora/i, "🥟"],
  [/kebab|kabab|seekh|boti/i, "🍢"],
  [/tikka|chicken|wing/i, "🍗"],
  [/biryani|pulao|rice/i, "🍛"],
  [/nihari|haleem|soup|daal|dal|lentil/i, "🍲"],
  [/karahi|handi|curry/i, "🥘"],
  [/naan|roti|paratha|bread/i, "🫓"],
  [/jamun|kheer|halwa|sweet|dessert/i, "🍮"],
  [/cake|pastry/i, "🍰"],
  [/tea|chai|coffee/i, "☕"],
  [/juice|shake|smoothie|soda|cooler|lassi/i, "🥤"],
  [/burger/i, "🍔"],
  [/pizza/i, "🍕"],
];

/** Stylish stand-in when a dish has no photo yet (or the image fails to load). */
export default function DishPlaceholder({ name, className = "" }: { name: string; className?: string }) {
  const emoji = EMOJI.find(([re]) => re.test(name))?.[1] ?? "🍽️";
  return (
    <div className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-amber-500/15 via-orange-600/10 to-transparent ${className}`}>
      <div className="absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle,white_1px,transparent_1px)] [background-size:14px_14px]" />
      <div className="absolute h-1/2 w-1/2 rounded-full bg-amber-400/20 blur-2xl" />
      <span className="relative animate-[float_4s_ease-in-out_infinite] text-6xl drop-shadow-[0_10px_20px_rgba(0,0,0,.5)]">{emoji}</span>
    </div>
  );
}
