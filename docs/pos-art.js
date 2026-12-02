// Product photography is packaged with the counter. Credits are in img/pos-photo-credits.txt.
const produce = [
  ["apple", /\b(apples?|seb)\b/],
  ["banana", /\b(bananas?|plantains?|kela)\b/],
  ["orange", /\b(oranges?|mandarins?|santra)\b/],
  ["mango", /\b(mango(?:es|s)?|aam)\b/],
  ["grapes", /\bgrapes?\b/],
  ["guava", /\b(guavas?|amrud)\b/],
  ["papaya", /\b(papayas?|papita)\b/],
  ["coconut", /\b(coconuts?|nariyal)\b/],
  ["lemon", /\blemons?\b/],
  ["pineapple", /\bpineapples?\b/],
  ["pomegranate", /\b(pomegranates?|anar)\b/],
  ["kiwi", /\bkiwis?\b/],
  ["strawberry", /\bstrawberr(?:y|ies)\b/],
  ["watermelon", /\bwatermelons?\b/],
  ["tomato", /\b(tomato(?:es|s)?|tamatar)\b/],
];
const packagedFood = /\b(juice|nectar|drink|flavou?r(?:ed)?|chips|pickle|puree|extract|powder|oil|chocolate|candy|biscuit|cookie|jam|jelly|cake|syrup|shake|soap|shampoo|detergent|wash|cream|tea|coffee|sauce|ketchup|squash|canned|dried|dehydrated|frozen|water|milk|vinegar|snack|cookies|biscuits)\b/;
const qualifiers = new Set(("fresh fruit fruits vegetable loose whole sliced ripe raw green red black white pink sweet sour " +
  "yelakki robusta elaichi cavendish nendran local organic premium small medium large baby imported yellow " +
  "gala fuji shimla kashmir kashmiri washington granny smith royal delicious pink lady golden breadfruit " +
  "alphonso kesar banganapalli badami totapuri mallika langra dasheri kent greenfield thompson seedless " +
  "nagpur navel valencia hass tender brown hairy king bunch pack piece pc kg gm g grams kilogram " +
  "box carton farm desi naati redlady hass avocados seedless table summer").split(/\s+/));
const categoryGlyphs = [
  [/vegetable|green[s ]?$|produce/, "🥬"], [/fruit/, "🍎"], [/dairy|chilled|milk/, "🥛"],
  [/pulse|nut/, "🫘"], [/rice|grain|flour|atta/, "🌾"], [/spice|oil|essential/, "🫙"],
  [/breakfast|beverage|tea|coffee/, "☕"], [/snack|biscuit|bakery/, "🍪"],
  [/care|beauty/, "🧴"], [/clean|household/, "🧽"], [/frozen/, "🧊"],
];

function artwork(item) {
  const name = String(item?.name || item?.product_name || "").normalize("NFKC").toLowerCase()
    .replace(/\b\d+(?:\.\d+)?\s*(kg|g|gm|ml|l|pc|pcs)?\b/g, " ").trim();
  if (!name || packagedFood.test(name)) return null;
  const hits = produce.filter(([, test]) => test.test(name));
  if (hits.length !== 1) return null;
  const [kind, test] = hits[0];
  const otherWords = name.replace(test, " ").match(/[a-z]+/g) || [];
  const category = String(item?.category || "").toLowerCase();
  if (otherWords.length && !/fruit|vegetable|produce/.test(category) && !otherWords.every(word => qualifiers.has(word))) {
    return null;
  }
  return kind;
}

export function productPhoto(item) {
  const key = artwork(item);
  if (!key) return null;
  if (key === "mango") return "./img/season-summer.jpg";
  if (key === "tomato") return "./img/feed-market.jpg";
  return "./img/pos-" + key + ".jpg";
}

export function productGlyph(item) {
  const category = String(item?.category || "").toLowerCase();
  const glyph = categoryGlyphs.find(([test]) => test.test(category));
  if (glyph) return glyph[1];
  return ({ kg: "⚖️", bottle: "🧴", cup: "🥛", pack: "📦", jar: "🫙", bunch: "🥬" })[item?.unit] || "🛒";
}
