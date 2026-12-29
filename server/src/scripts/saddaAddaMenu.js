/**
 * Sadda Adda — Complete Night Canteen Menu
 * Source: Uploaded Sadda Adda menu cards (DCRUST Complex, Shop No. 01)
 * Pricing: Every numeric menu price has +₹10 added as requested.
 * Half/Full items are listed as separate orderable variants.
 * MRP-only items (Extra Butter, Cold Drinks, Milk/Curd/Lassi, Chips/Biscuits)
 * are intentionally excluded from numeric online pricing.
 */

export const SADDA_ADDA_CATEGORIES = [
  { name: 'Burger', slug: 'burger', icon: 'hamburger', sortOrder: 1, description: 'Loaded crispy burgers' },
  { name: 'Roll & Wraps', slug: 'roll-wraps', icon: 'sandwich', sortOrder: 2, description: 'Hot rolls & stuffed wraps' },
  { name: 'Sides', slug: 'sides', icon: 'popcorn', sortOrder: 3, description: 'Hot dogs, pao bhaji & corn' },
  { name: 'Chinese', slug: 'chinese', icon: 'soup', sortOrder: 4, description: 'Spring rolls, momos & noodles' },
  { name: 'Sandwich', slug: 'sandwich', icon: 'sandwich', sortOrder: 5, description: 'Plain, grilled & cheese sandwiches' },
  { name: 'Pasta', slug: 'pasta', icon: 'utensils', sortOrder: 6, description: 'Creamy pasta & macaroni' },
  { name: 'Indian', slug: 'indian', icon: 'flame', sortOrder: 7, description: 'Samosa, tikki, kulche & chawal' },
  { name: 'Parantha', slug: 'parantha', icon: 'flame', sortOrder: 8, description: 'Stuffed tawa paranthas' },
  { name: 'Chai Maggi', slug: 'chai-maggi', icon: 'coffee', sortOrder: 9, description: 'Hot chai, coffee & Maggi' },
  { name: 'Drinks', slug: 'drinks', icon: 'cup-soda', sortOrder: 10, description: 'Chilled mojitos' },
  { name: 'Patties', slug: 'patties', icon: 'cookie', sortOrder: 11, description: 'Crispy stuffed patties' },
  { name: 'Fried', slug: 'fried', icon: 'flame', sortOrder: 12, description: 'Fries, chilli potato & fried rice' },
  { name: 'Shakes', slug: 'shakes', icon: 'milk', sortOrder: 13, description: 'Thick shakes, cold coffee & pastry' },
];

const MARKUP = 10;

const RAW_ITEMS = [
  // Burger
  { name: 'Veg Aloo Tikki Burger', category: 'burger', basePrice: 45, prepTimeMinutes: 10, isPopular: true },
  { name: 'Butter Aloo Tikki Burger', category: 'burger', basePrice: 55, prepTimeMinutes: 10 },
  { name: 'Paneer Burger', category: 'burger', basePrice: 60, prepTimeMinutes: 12, isPopular: true },
  { name: 'Noodle Burger', category: 'burger', basePrice: 50, prepTimeMinutes: 10 },
  { name: 'Classic Burger', category: 'burger', basePrice: 50, prepTimeMinutes: 10 },
  { name: 'Barbeque Burger', category: 'burger', basePrice: 50, prepTimeMinutes: 12 },
  { name: 'Mexican Spicy Burger', category: 'burger', basePrice: 60, prepTimeMinutes: 12 },
  { name: 'Veg Cheese Burger', category: 'burger', basePrice: 60, prepTimeMinutes: 12, isPopular: true },
  { name: 'Jumbo Burger', category: 'burger', basePrice: 70, prepTimeMinutes: 14, isFeatured: true },
  { name: 'Extra Add On (Burger)', category: 'burger', basePrice: 20, prepTimeMinutes: 5 },

  // Roll & Wraps
  { name: 'Chowmin Roll', category: 'roll-wraps', basePrice: 40, prepTimeMinutes: 10, isPopular: true },
  { name: 'Chowmin Kathi Roll', category: 'roll-wraps', basePrice: 50, prepTimeMinutes: 12 },
  { name: 'Paneer Chowmin Roll', category: 'roll-wraps', basePrice: 60, prepTimeMinutes: 12, isPopular: true },
  { name: 'Fries Mayo Roll', category: 'roll-wraps', basePrice: 60, prepTimeMinutes: 12 },
  { name: 'Masala Chilli Fries Roll', category: 'roll-wraps', basePrice: 70, prepTimeMinutes: 12, isFeatured: true },
  { name: 'Veg Wrap', category: 'roll-wraps', basePrice: 80, prepTimeMinutes: 12 },
  { name: 'Cheesy Chips Wrap', category: 'roll-wraps', basePrice: 80, prepTimeMinutes: 12 },
  { name: 'Cheese Corn Wrap', category: 'roll-wraps', basePrice: 90, prepTimeMinutes: 14 },
  { name: 'Paneer Kathi Wrap', category: 'roll-wraps', basePrice: 100, prepTimeMinutes: 14, isPopular: true },
  { name: 'Tandoori Paneer Wrap', category: 'roll-wraps', basePrice: 120, prepTimeMinutes: 15, isFeatured: true },

  // Sides
  { name: 'Hot Dog', category: 'sides', basePrice: 30, prepTimeMinutes: 8 },
  { name: 'Butter Hot Dog', category: 'sides', basePrice: 40, prepTimeMinutes: 8 },
  { name: 'Butter Paneer Hot Dog', category: 'sides', basePrice: 50, prepTimeMinutes: 10 },
  { name: 'Pao Bhaji', category: 'sides', basePrice: 80, prepTimeMinutes: 15, isPopular: true },
  { name: 'Masala Corn', category: 'sides', basePrice: 50, prepTimeMinutes: 8 },
  { name: 'Veg Corn', category: 'sides', basePrice: 70, prepTimeMinutes: 10 },

  // Chinese
  { name: 'Noodle Spring Roll', category: 'chinese', basePrice: 60, prepTimeMinutes: 12, isPopular: true },
  { name: 'Malai Spring Roll', category: 'chinese', basePrice: 110, prepTimeMinutes: 14, isFeatured: true },
  { name: 'Veg Fried Momos', category: 'chinese', basePrice: 70, prepTimeMinutes: 12, isPopular: true },
  { name: 'Paneer Fried Momos', category: 'chinese', basePrice: 90, prepTimeMinutes: 14 },
  { name: 'Gravy Momos', category: 'chinese', basePrice: 110, prepTimeMinutes: 15, isFeatured: true },
  { name: 'Veg Noodle (Half)', category: 'chinese', basePrice: 50, prepTimeMinutes: 12 },
  { name: 'Veg Noodle (Full)', category: 'chinese', basePrice: 80, prepTimeMinutes: 14, isPopular: true },
  { name: 'Paneer Noodle (Half)', category: 'chinese', basePrice: 60, prepTimeMinutes: 12 },
  { name: 'Paneer Noodle (Full)', category: 'chinese', basePrice: 100, prepTimeMinutes: 15 },
  { name: 'Singapuri Noodle (Half)', category: 'chinese', basePrice: 60, prepTimeMinutes: 12 },
  { name: 'Singapuri Noodle (Full)', category: 'chinese', basePrice: 110, prepTimeMinutes: 15 },
  { name: 'Butter Paneer Noodle', category: 'chinese', basePrice: 120, prepTimeMinutes: 15 },

  // Sandwich
  { name: 'Plain Veg Sandwich', category: 'sandwich', basePrice: 20, prepTimeMinutes: 6 },
  { name: 'Plain Masala Sandwich', category: 'sandwich', basePrice: 30, prepTimeMinutes: 8 },
  { name: 'Veg Grilled Sandwich (Half)', category: 'sandwich', basePrice: 40, prepTimeMinutes: 10 },
  { name: 'Veg Grilled Sandwich (Full)', category: 'sandwich', basePrice: 70, prepTimeMinutes: 12, isPopular: true },
  { name: 'Cheese Sandwich (Half)', category: 'sandwich', basePrice: 50, prepTimeMinutes: 10 },
  { name: 'Cheese Sandwich (Full)', category: 'sandwich', basePrice: 90, prepTimeMinutes: 12 },
  { name: 'Mexican Spicy Sandwich (Half)', category: 'sandwich', basePrice: 50, prepTimeMinutes: 10 },
  { name: 'Mexican Spicy Sandwich (Full)', category: 'sandwich', basePrice: 90, prepTimeMinutes: 12 },
  { name: 'Tandoori Paneer Sandwich (Half)', category: 'sandwich', basePrice: 50, prepTimeMinutes: 10 },
  { name: 'Tandoori Paneer Sandwich (Full)', category: 'sandwich', basePrice: 100, prepTimeMinutes: 14 },
  { name: 'Cheese Lover Sandwich (Half)', category: 'sandwich', basePrice: 60, prepTimeMinutes: 12 },
  { name: 'Cheese Lover Sandwich (Full)', category: 'sandwich', basePrice: 120, prepTimeMinutes: 14, isFeatured: true },

  // Pasta
  { name: 'Veg Pasta', category: 'pasta', basePrice: 80, prepTimeMinutes: 14 },
  { name: 'Veg Macaroni', category: 'pasta', basePrice: 80, prepTimeMinutes: 14 },
  { name: 'Malai Pasta', category: 'pasta', basePrice: 120, prepTimeMinutes: 16 },
  { name: 'Malai Macaroni', category: 'pasta', basePrice: 120, prepTimeMinutes: 16 },
  { name: 'Red Chilli Pasta', category: 'pasta', basePrice: 90, prepTimeMinutes: 14 },
  { name: 'Red Sauce Pasta', category: 'pasta', basePrice: 110, prepTimeMinutes: 15 },
  { name: 'White Sauce Pasta', category: 'pasta', basePrice: 120, prepTimeMinutes: 16, isPopular: true },
  { name: 'Mix Sauce Pasta', category: 'pasta', basePrice: 140, prepTimeMinutes: 16, isFeatured: true },

  // Indian
  { name: 'Samosa', category: 'indian', basePrice: 20, prepTimeMinutes: 5, isPopular: true },
  { name: 'Chole Samosa', category: 'indian', basePrice: 50, prepTimeMinutes: 8 },
  { name: 'Bread Tikki', category: 'indian', basePrice: 50, prepTimeMinutes: 10 },
  { name: 'Chole Tikki', category: 'indian', basePrice: 60, prepTimeMinutes: 10 },
  { name: 'Chole Kulche', category: 'indian', basePrice: 50, prepTimeMinutes: 10, isPopular: true },
  { name: 'Chole Chawal', category: 'indian', basePrice: 80, prepTimeMinutes: 12 },
  { name: 'Rajma Chawal', category: 'indian', basePrice: 80, prepTimeMinutes: 12 },

  // Parantha
  { name: 'Aloo Parantha', category: 'parantha', basePrice: 50, prepTimeMinutes: 12, isPopular: true },
  { name: 'Mix Parantha', category: 'parantha', basePrice: 60, prepTimeMinutes: 12 },
  { name: 'Paneer Onion Parantha', category: 'parantha', basePrice: 80, prepTimeMinutes: 14, isFeatured: true },

  // Chai Maggi
  { name: 'Tea', category: 'chai-maggi', basePrice: 15, prepTimeMinutes: 5, isPopular: true },
  { name: 'Special Tea (Milk Only)', category: 'chai-maggi', basePrice: 30, prepTimeMinutes: 6 },
  { name: 'Hot Coffee', category: 'chai-maggi', basePrice: 20, prepTimeMinutes: 6 },
  { name: 'Special Coffee Mug', category: 'chai-maggi', basePrice: 50, prepTimeMinutes: 8 },
  { name: 'Plain Maggi', category: 'chai-maggi', basePrice: 30, prepTimeMinutes: 8 },
  { name: 'Veg Masala Maggi', category: 'chai-maggi', basePrice: 50, prepTimeMinutes: 10, isPopular: true },
  { name: 'Butter Maggi', category: 'chai-maggi', basePrice: 60, prepTimeMinutes: 10 },
  { name: 'Cheese Maggi', category: 'chai-maggi', basePrice: 60, prepTimeMinutes: 10, isFeatured: true },

  // Drinks
  { name: 'Mint Mojito', category: 'drinks', basePrice: 70, prepTimeMinutes: 5, isPopular: true },
  { name: 'Blue Lagoon Mojito', category: 'drinks', basePrice: 70, prepTimeMinutes: 5 },
  { name: 'Green Apple Mojito', category: 'drinks', basePrice: 70, prepTimeMinutes: 5 },
  { name: 'Fresh Lime Mojito', category: 'drinks', basePrice: 70, prepTimeMinutes: 5 },

  // Patties
  { name: 'Aloo Patties', category: 'patties', basePrice: 20, prepTimeMinutes: 5 },
  { name: 'Masala Patties', category: 'patties', basePrice: 40, prepTimeMinutes: 6 },
  { name: 'Noodle Patties', category: 'patties', basePrice: 40, prepTimeMinutes: 6 },
  { name: 'Mayo Patties', category: 'patties', basePrice: 40, prepTimeMinutes: 6 },
  { name: 'Cheese Patties', category: 'patties', basePrice: 50, prepTimeMinutes: 8, isPopular: true },
  { name: 'Tandoori Paneer Patties', category: 'patties', basePrice: 60, prepTimeMinutes: 8 },

  // Fried
  { name: 'Finger Fries', category: 'fried', basePrice: 70, prepTimeMinutes: 10 },
  { name: 'Chilli Potato (Half)', category: 'fried', basePrice: 70, prepTimeMinutes: 12 },
  { name: 'Chilli Potato (Full)', category: 'fried', basePrice: 100, prepTimeMinutes: 14, isPopular: true },
  { name: 'Malai Chilli Potato', category: 'fried', basePrice: 120, prepTimeMinutes: 15, isFeatured: true },
  { name: 'Peri Peri Fries', category: 'fried', basePrice: 90, prepTimeMinutes: 10, isPopular: true },
  { name: 'Cheese Creamy Fries', category: 'fried', basePrice: 110, prepTimeMinutes: 12 },
  { name: 'Tandoori Mayo Fries', category: 'fried', basePrice: 120, prepTimeMinutes: 12 },
  { name: 'Fried Rice', category: 'fried', basePrice: 70, prepTimeMinutes: 12 },
  { name: 'Butter Fried Rice', category: 'fried', basePrice: 90, prepTimeMinutes: 14 },
  { name: 'Paneer Fried Rice', category: 'fried', basePrice: 100, prepTimeMinutes: 14 },

  // Shakes
  { name: 'Cold Coffee', category: 'shakes', basePrice: 50, prepTimeMinutes: 6, isPopular: true },
  { name: 'Vanilla Shake', category: 'shakes', basePrice: 50, prepTimeMinutes: 6 },
  { name: 'Strawberry Shake', category: 'shakes', basePrice: 50, prepTimeMinutes: 6 },
  { name: 'Chocolate Shake', category: 'shakes', basePrice: 60, prepTimeMinutes: 6 },
  { name: 'Oreo Shake', category: 'shakes', basePrice: 70, prepTimeMinutes: 8, isPopular: true },
  { name: 'Vanilla Ice Cream Shake', category: 'shakes', basePrice: 80, prepTimeMinutes: 8 },
  { name: 'Strawberry Ice Cream Shake', category: 'shakes', basePrice: 80, prepTimeMinutes: 8 },
  { name: 'Mango Shake', category: 'shakes', basePrice: 80, prepTimeMinutes: 8 },
  { name: 'Butterscotch Shake', category: 'shakes', basePrice: 90, prepTimeMinutes: 8 },
  { name: 'Choco Shake', category: 'shakes', basePrice: 90, prepTimeMinutes: 8 },
  { name: 'Classic Cold Coffee', category: 'shakes', basePrice: 80, prepTimeMinutes: 8 },
  { name: 'Dark Frappe', category: 'shakes', basePrice: 100, prepTimeMinutes: 8, isFeatured: true },
  { name: 'Oreo Ice Cream Shake', category: 'shakes', basePrice: 110, prepTimeMinutes: 8, isFeatured: true },
  { name: 'Pastry', category: 'shakes', basePrice: 30, prepTimeMinutes: 3 },
  { name: 'Special Pastry', category: 'shakes', basePrice: 50, prepTimeMinutes: 3 },
  { name: 'Hot Chocolate', category: 'shakes', basePrice: 60, prepTimeMinutes: 6 },
];

export const SADDA_ADDA_ITEMS = RAW_ITEMS.map((item) => ({
  name: item.name,
  category: item.category,
  price: item.basePrice + MARKUP,
  isVeg: true,
  prepTimeMinutes: item.prepTimeMinutes,
  isPopular: Boolean(item.isPopular),
  isFeatured: Boolean(item.isFeatured),
  description: '',
}));
