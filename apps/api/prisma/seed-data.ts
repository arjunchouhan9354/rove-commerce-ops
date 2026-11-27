/**
 * Static lists used by the seed script: a dashcam and car-accessories seller.
 * Brand names are made up.
 */

export const DEMO_PASSWORD = "Demo@1234";

export const USERS = [
  { email: "admin@demo.rove.dev", name: "Alex Morgan", role: "ADMIN" },
  { email: "manager@demo.rove.dev", name: "Priya Sharma", role: "MANAGER" },
  {
    email: "warehouse@demo.rove.dev",
    name: "Diego Ramirez",
    role: "WAREHOUSE",
  },
  { email: "support@demo.rove.dev", name: "Emma Wilson", role: "SUPPORT" },
  { email: "viewer@demo.rove.dev", name: "Kenji Tanaka", role: "VIEWER" },
] as const;

export const WAREHOUSES = [
  { code: "DAL", name: "Dallas Fulfilment Center", city: "Dallas, TX" },
  { code: "NJ", name: "Newark Fulfilment Center", city: "Newark, NJ" },
  {
    code: "LA",
    name: "Los Angeles Fulfilment Center",
    city: "Los Angeles, CA",
  },
] as const;

export const MARKETPLACES = [
  { code: "AMAZON", name: "Amazon", weight: 35, orderPrefix: "AMZ" },
  { code: "WALMART", name: "Walmart", weight: 20, orderPrefix: "WMT" },
  { code: "SHOPIFY", name: "Shopify", weight: 20, orderPrefix: "SHP" },
  { code: "EBAY", name: "eBay", weight: 15, orderPrefix: "EBY" },
  { code: "BESTBUY", name: "Best Buy", weight: 7, orderPrefix: "BBY" },
] as const;

/** Parent categories first, so children can point at them. */
export const CATEGORIES = [
  { slug: "dash-cams", name: "Dash Cams", parent: null },
  { slug: "front-dash-cams", name: "Front Dash Cams", parent: "dash-cams" },
  {
    slug: "dual-dash-cams",
    name: "Front & Rear Dash Cams",
    parent: "dash-cams",
  },
  { slug: "memory-cards", name: "Memory Cards", parent: null },
  { slug: "accessories", name: "Accessories", parent: null },
  { slug: "mounts", name: "Mounts", parent: "accessories" },
  { slug: "power-cables", name: "Power & Cables", parent: "accessories" },
  { slug: "car-electronics", name: "Car Electronics", parent: null },
] as const;

type OptionSet = {
  label: string;
  values: { name: string; code: string; extraCents: number }[];
};

const BUNDLE: OptionSet = {
  label: "Bundle",
  values: [
    { name: "Camera only", code: "CAM", extraCents: 0 },
    { name: "With 64GB card", code: "64", extraCents: 1500 },
    { name: "With hardwire kit", code: "HW", extraCents: 2000 },
  ],
};
const CAPACITY: OptionSet = {
  label: "Capacity",
  values: [
    { name: "64GB", code: "64", extraCents: 0 },
    { name: "128GB", code: "128", extraCents: 900 },
    { name: "256GB", code: "256", extraCents: 2400 },
  ],
};
const COLOR: OptionSet = {
  label: "Color",
  values: [
    { name: "Black", code: "BLK", extraCents: 0 },
    { name: "Graphite", code: "GRP", extraCents: 0 },
  ],
};
const LENGTH: OptionSet = {
  label: "Length",
  values: [
    { name: "6 ft", code: "6FT", extraCents: 0 },
    { name: "11 ft", code: "11FT", extraCents: 300 },
    { name: "20 ft", code: "20FT", extraCents: 700 },
  ],
};

/** [name, sku code, category slug, brand, base price in cents, options] */
export const PRODUCTS: [string, string, string, string, number, OptionSet][] = [
  [
    "Drivelens R2 4K Dash Cam",
    "DL-R2",
    "front-dash-cams",
    "Drivelens",
    11999,
    BUNDLE,
  ],
  [
    "Drivelens R2 Pro 4K Dash Cam",
    "DL-R2P",
    "front-dash-cams",
    "Drivelens",
    14999,
    BUNDLE,
  ],
  [
    "Drivelens Mini 2K Dash Cam",
    "DL-MINI",
    "front-dash-cams",
    "Drivelens",
    6999,
    BUNDLE,
  ],
  [
    "Drivelens R3 Dual Dash Cam",
    "DL-R3",
    "dual-dash-cams",
    "Drivelens",
    18999,
    BUNDLE,
  ],
  [
    "Drivelens R3 Pro Dual 4K",
    "DL-R3P",
    "dual-dash-cams",
    "Drivelens",
    22999,
    BUNDLE,
  ],
  [
    "Kestrel K1 1080p Dash Cam",
    "KS-K1",
    "front-dash-cams",
    "Kestrel Auto",
    4999,
    BUNDLE,
  ],
  [
    "Kestrel K2 Night Vision Cam",
    "KS-K2",
    "front-dash-cams",
    "Kestrel Auto",
    7999,
    BUNDLE,
  ],
  [
    "Kestrel Duo Front & Cabin Cam",
    "KS-DUO",
    "dual-dash-cams",
    "Kestrel Auto",
    12999,
    BUNDLE,
  ],
  [
    "Velo Trip 3-Channel Dash Cam",
    "VL-TRIP",
    "dual-dash-cams",
    "Velo",
    25999,
    BUNDLE,
  ],
  [
    "Velo Edge 2.5K Dash Cam",
    "VL-EDGE",
    "front-dash-cams",
    "Velo",
    8999,
    BUNDLE,
  ],
  [
    "Velo Fleet Dual LTE Cam",
    "VL-FLEET",
    "dual-dash-cams",
    "Velo",
    32999,
    BUNDLE,
  ],
  [
    "Trailmark Rideshare Dual Cam",
    "TM-RIDE",
    "dual-dash-cams",
    "Trailmark",
    15999,
    BUNDLE,
  ],
  [
    "Trailmark Compact 1440p",
    "TM-COMP",
    "front-dash-cams",
    "Trailmark",
    5999,
    BUNDLE,
  ],
  [
    "Drivelens High Endurance microSD",
    "DL-SD",
    "memory-cards",
    "Drivelens",
    1499,
    CAPACITY,
  ],
  [
    "Kestrel Max Endurance microSD",
    "KS-SD",
    "memory-cards",
    "Kestrel Auto",
    1299,
    CAPACITY,
  ],
  ["Velo Pro Video microSD", "VL-SD", "memory-cards", "Velo", 1799, CAPACITY],
  [
    "Trailmark Everyday microSD",
    "TM-SD",
    "memory-cards",
    "Trailmark",
    999,
    CAPACITY,
  ],
  ["Suction Cup Mount", "AC-SUCT", "mounts", "Drivelens", 1299, COLOR],
  ["Adhesive GPS Mount", "AC-GPSM", "mounts", "Drivelens", 1999, COLOR],
  ["Rear-View Mirror Mount", "AC-MIRR", "mounts", "Kestrel Auto", 1599, COLOR],
  ["Magnetic Quick-Release Mount", "AC-MAGM", "mounts", "Velo", 2499, COLOR],
  [
    "Low-Profile Windshield Mount",
    "AC-LOWP",
    "mounts",
    "Trailmark",
    999,
    COLOR,
  ],
  [
    "Hardwire Kit with Voltage Cut-off",
    "PW-HWK",
    "power-cables",
    "Drivelens",
    2499,
    LENGTH,
  ],
  ["OBD Power Cable", "PW-OBD", "power-cables", "Kestrel Auto", 2999, LENGTH],
  ["USB-C Car Charger Cable", "PW-USBC", "power-cables", "Velo", 1499, LENGTH],
  [
    "Rear Camera Extension Cable",
    "PW-REXT",
    "power-cables",
    "Drivelens",
    1199,
    LENGTH,
  ],
  ["Fuse Tap Kit", "PW-FUSE", "power-cables", "Trailmark", 899, LENGTH],
  [
    "Dual USB Fast Car Charger",
    "CE-CHG",
    "car-electronics",
    "Velo",
    1999,
    COLOR,
  ],
  [
    "Wireless CarPlay Adapter",
    "CE-CPLY",
    "car-electronics",
    "Velo",
    7999,
    COLOR,
  ],
  [
    "Tire Pressure Monitor",
    "CE-TPMS",
    "car-electronics",
    "Kestrel Auto",
    4999,
    COLOR,
  ],
  [
    "Portable Jump Starter 2000A",
    "CE-JUMP",
    "car-electronics",
    "Trailmark",
    8999,
    COLOR,
  ],
  [
    "Backup Camera Kit",
    "CE-BKCM",
    "car-electronics",
    "Kestrel Auto",
    6999,
    COLOR,
  ],
  [
    "Bluetooth FM Transmitter",
    "CE-FMTX",
    "car-electronics",
    "Velo",
    2499,
    COLOR,
  ],
  [
    "Radar Detector Pro",
    "CE-RADR",
    "car-electronics",
    "Trailmark",
    14999,
    COLOR,
  ],
  ["Car Phone Holder Vent Clip", "AC-VENT", "mounts", "Velo", 1299, COLOR],
  [
    "Polarizing Lens Filter (CPL)",
    "AC-CPL",
    "accessories",
    "Drivelens",
    1999,
    COLOR,
  ],
  [
    "Dash Cam Lens Cleaning Kit",
    "AC-CLEAN",
    "accessories",
    "Trailmark",
    799,
    COLOR,
  ],
  [
    "Static Window Cling Set",
    "AC-CLING",
    "accessories",
    "Kestrel Auto",
    699,
    COLOR,
  ],
  ["GPS Module Add-on", "AC-GPS", "accessories", "Drivelens", 2999, COLOR],
  [
    "Parking Mode Battery Pack",
    "PW-BATT",
    "power-cables",
    "Velo",
    17999,
    COLOR,
  ],
];

export const FIRST_NAMES = [
  "James",
  "Olivia",
  "Noah",
  "Emma",
  "Liam",
  "Ava",
  "Mason",
  "Sophia",
  "Ethan",
  "Isabella",
  "Lucas",
  "Mia",
  "Aiden",
  "Amelia",
  "Carlos",
  "Harper",
  "Ravi",
  "Chloe",
  "Mateo",
  "Zoe",
];
export const LAST_NAMES = [
  "Johnson",
  "Garcia",
  "Smith",
  "Brown",
  "Lee",
  "Martinez",
  "Davis",
  "Patel",
  "Nguyen",
  "Clark",
  "Lopez",
  "Walker",
  "Young",
  "Hall",
  "Kim",
];
export const CITIES = [
  "Austin, TX",
  "Seattle, WA",
  "Denver, CO",
  "Chicago, IL",
  "Miami, FL",
  "Phoenix, AZ",
  "Boston, MA",
  "Atlanta, GA",
  "San Diego, CA",
  "Portland, OR",
  "Nashville, TN",
  "Columbus, OH",
];

export const SYNC_ERRORS: Record<string, string> = {
  AMAZON: "Amazon: request throttled (429), retries exhausted",
  WALMART: "Walmart: invalid UPC for this item",
  SHOPIFY: "Shopify: inventory location not found",
  EBAY: "eBay: listing ended by the marketplace",
  BESTBUY: "Best Buy: price is below the minimum advertised price",
};

export const TICKET_SUBJECTS = [
  "Dash cam won't power on after install",
  "Order hasn't arrived yet",
  "Received the wrong memory card size",
  "How do I enable parking mode?",
  "Rear camera shows a black screen",
  "Request to cancel my order",
  "Mount keeps falling off the windshield",
  "App can't connect to the camera over Wi-Fi",
  "Refund status for returned item",
  "Package arrived damaged",
  "Need an invoice for my company",
  "Video files are corrupted",
];
