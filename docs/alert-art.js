// These are representative department images. The cashier's own name, SKU and pack stay in the alert.
import { productPhoto } from "./pos-art.js";

const photos = {
  shampoo: ["alert-shampoo.webp", "Hair care shown with unbranded shampoo bottles"],
  detergent: ["alert-detergent.webp", "Laundry supplies shown with an unbranded detergent pouch"],
  dairy: ["alert-dairy.webp", "Dairy shown with a milk pouch and a bowl of curd"],
  snacks: ["alert-snacks.webp", "Snacks shown with plain tea biscuits"],
  grains: ["alert-grains.webp", "Staple grains and pulses shown with rice and split lentils"],
  parcel: ["alert-parcel.webp", "Generic stock parcel"],
  oats: ["feed-breakfast.jpg", "Rolled oats in a jar and a bowl"],
};

function clean(value) {
  return String(value || "").normalize("NFKC").toLowerCase().replace(/[-_]/g, " ").trim();
}

function department(name, category) {
  if (/\b(shampoo|conditioner|hair wash|hand wash|handwash|body wash|lotion|bath soap|hair oil)\b/.test(name)) return "shampoo";
  if (/\b(detergent|laundry|dishwashing|dishwash|dish soap|floor cleaner|toilet cleaner|fabric softener)\b/.test(name)) return "detergent";
  if (/\b(biscuits?|cookies?|crackers?|rusks?|chips|crisps|chakli|murukku|namkeen|snack\w*)\b/.test(name)) return "snacks";
  // A plant drink or nut spread shouldn't be represented as dairy because it contains "milk" or "butter".
  if (/\b(oat|oats|almond|soya?|coconut|peanut|cashew|plant based)\b.*\b(milk|drink|butter|cream|yogurt|yoghurt)\b/.test(name)) return "parcel";
  if (/\b(milk|doodh|curd|dahi|paneer|buttermilk|lassi|yoghurt|yogurt|ghee|butter|cheese)\b/.test(name)) return "dairy";
  if (/\b(rolled oats|oatmeal|oats)\b/.test(name)) return "oats";
  if (/\b(rice|chawal|atta|maida|flour|dal|daal|dals|lentils?|moong|chana|masoor|toor|urad|ragi|poha|rava|semolina|besan|millets?|quinoa|wheat|barley)\b/.test(name)) return "grains";
  if (/personal care|hair care/.test(category)) return "shampoo";
  if (/laundry|household cleaning/.test(category)) return "detergent";
  if (/bakery|snacks|biscuits/.test(category)) return "snacks";
  if (/^(dairy|milk products)$/.test(category)) return "dairy";
  if (/grains|flour|pulses/.test(category)) return "grains";
  return "parcel";
}

export function alertArt(item) {
  const produce = productPhoto(item);
  if (produce) return { src: produce, photographic: true, alt: "Fresh produce shown for reference" };
  const kind = department(clean(item?.name || item?.product_name), clean(item?.category));
  const [file, alt] = photos[kind];
  return { src: "./img/" + file, photographic: true, alt };
}
