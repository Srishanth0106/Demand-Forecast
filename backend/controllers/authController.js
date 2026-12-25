import Shop from "../models/Shop.js";

function formatShop(doc) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    shop_type: doc.shop_type,
    location: doc.location,
    username: doc.username || "",
  };
}

export async function registerUser(req, res, next) {
  try {
    const { username, email, shop_name, shop_type, location } = req.body;
    if (!username || !email) {
      return res.status(400).json({ detail: "Username and email are required." });
    }
    const shop = await Shop.create({
      name: shop_name || `${username}'s Store`,
      shop_type: shop_type || "Supermarket",
      location: location || "Local Market",
      username,
      email,
    });
    return res.json({
      id: shop._id.toString(),
      username,
      email,
      shop_id: shop._id.toString(),
      shop_name: shop.name,
    });
  } catch (err) {
    next(err);
  }
}

export async function loginUser(req, res, next) {
  try {
    const { username } = req.body;
    if (!username) {
      return res.status(400).json({ detail: "Username is required." });
    }
    let shop = await Shop.findOne().sort({ created_at: 1 });
    if (!shop) {
      shop = await Shop.create({
        name: `${username}'s Store`,
        shop_type: "Supermarket",
        location: "Local Market",
        username,
        email: `${username}@forecastiq.internal`,
      });
    }
    return res.json({
      id: shop._id.toString(),
      username,
      email: shop.email || `${username}@forecastiq.internal`,
      shop_id: shop._id.toString(),
      shop_name: shop.name,
    });
  } catch (err) {
    next(err);
  }
}

export async function listShops(_req, res, next) {
  try {
    const shops = await Shop.find().sort({ created_at: 1 });
    return res.json(shops.map(formatShop));
  } catch (err) {
    next(err);
  }
}

export async function getShop(req, res, next) {
  try {
    const shop = await Shop.findById(req.params.shop_id);
    if (!shop) return res.status(404).json({ detail: "Shop not found" });
    return res.json(formatShop(shop));
  } catch (err) {
    next(err);
  }
}

export async function createShop(req, res, next) {
  try {
    const { name, shop_type, location } = req.body;
    if (!name) return res.status(400).json({ detail: "Shop name is required." });
    const shop = await Shop.create({ name, shop_type, location });
    return res.status(201).json(formatShop(shop));
  } catch (err) {
    next(err);
  }
}

export async function updateShop(req, res, next) {
  try {
    const { name, shop_type, location, username, email } = req.body;
    const updates = {};
    if (typeof name === "string") {
      const trimmedName = name.trim();
      if (!trimmedName) {
        return res.status(400).json({ detail: "Shop name cannot be empty." });
      }
      updates.name = trimmedName;
    }
    if (typeof shop_type === "string" && shop_type.trim()) {
      updates.shop_type = shop_type.trim();
    }
    if (typeof location === "string" && location.trim()) {
      updates.location = location.trim();
    }
    if (typeof username === "string" && username.trim()) {
      updates.username = username.trim();
    }
    if (typeof email === "string" && email.trim()) {
      updates.email = email.trim();
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ detail: "No valid details provided to update." });
    }
    const shop = await Shop.findByIdAndUpdate(req.params.shop_id, updates, {
      new: true,
      runValidators: true,
    });
    if (!shop) return res.status(404).json({ detail: "Shop not found" });
    return res.json(formatShop(shop));
  } catch (err) {
    next(err);
  }
}
