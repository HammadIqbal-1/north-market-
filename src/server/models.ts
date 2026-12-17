import { Schema, model, models, type Model } from "mongoose";

// Client UUIDs are used as _id so the ids the PWA already holds are the server ids (no mapping layer),
// and a duplicate transactionId is rejected by Mongo's own _id uniqueness.
const id = { type: String, required: true };
const make = <T>(name: string, s: Schema<T>) => (models[name] as Model<T>) ?? model<T>(name, s);

const User = new Schema(
  {
    _id: id,
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["owner", "warehouse"], required: true },
    warehouseIds: { type: [String], default: [] },
    active: { type: Boolean, default: true },
    /** HMACs of device cookies that already passed an OTP. Last 5 kept. */
    trustedDevices: { type: [String], default: [] },
  },
  { timestamps: true },
);

/** One pending code per purpose and email (_id = "purpose:email"). Only an HMAC of the code is stored. */
const Otp = new Schema({
  _id: id,
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  /** Signup: the name and password hash held until the code is confirmed. */
  payload: Schema.Types.Mixed,
}, { versionKey: false });

/** Fixed-window counter for rate limits. _id = "scope:key". */
const RateLimit = new Schema({
  _id: id,
  n: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { versionKey: false });

/** Single-row lock so two simultaneous sign-ups can never both become the first owner. */
const Meta = new Schema({ _id: id, at: { type: Date, default: Date.now } }, { versionKey: false });

/** _id is the sha256 of the cookie token, so a leaked database never contains a usable session token. */
const Session = new Schema({
  _id: id,
  userId: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: { createdAt: true, updatedAt: false } });

const Product = new Schema(
  {
    _id: id,
    name: { type: String, required: true },
    sku: { type: String, required: true, unique: true },
    barcode: String,
    category: { type: String, default: "" },
    purchasePrice: { type: Number, required: true, min: 0 },
    sellingPrice: { type: Number, required: true, min: 0 },
    reorderLevel: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
Product.index({ barcode: 1 }, { unique: true, partialFilterExpression: { barcode: { $type: "string" } } });

const Warehouse = new Schema({
  _id: id,
  name: { type: String, required: true },
  code: { type: String, required: true, unique: true },
  active: { type: Boolean, default: true },
});

/** Current-balance projection. The movement ledger stays authoritative. */
const Stock = new Schema({
  productId: { type: String, required: true },
  warehouseId: { type: String, required: true },
  quantity: { type: Number, default: 0 },
}, { timestamps: { createdAt: false, updatedAt: true } });
Stock.index({ productId: 1, warehouseId: 1 }, { unique: true });

/** Immutable ledger. _id is the client's transactionId. Corrections are new compensating movements. */
const Movement = new Schema({
  _id: id,
  productId: { type: String, required: true },
  warehouseId: { type: String, required: true },
  type: { type: String, enum: ["opening", "stock_in", "stock_out", "return", "adjustment", "transfer_dispatch", "transfer_receipt"], required: true },
  quantityDelta: { type: Number, required: true },
  reason: String,
  reference: String,
  userId: { type: String, required: true },
  deviceId: String,
  clientCreatedAt: { type: Number, required: true },
  serverReceivedAt: { type: Date, default: Date.now, index: true },
}, { versionKey: false });
Movement.index({ warehouseId: 1, productId: 1, serverReceivedAt: -1 });

/** One row per processed client transaction: a retry gets this stored answer back instead of applying twice. */
const Receipt = new Schema({
  _id: id,
  deviceId: String,
  userId: { type: String, required: true },
  status: { type: String, enum: ["accepted", "rejected"], required: true },
  reason: String,
  processedAt: { type: Date, default: Date.now },
}, { versionKey: false });

export const UserModel = make("User", User);
export const OtpModel = make("Otp", Otp);
export const RateLimitModel = make("RateLimit", RateLimit);
export const MetaModel = make("Meta", Meta);
export const SessionModel = make("Session", Session);
export const ProductModel = make("Product", Product);
export const WarehouseModel = make("Warehouse", Warehouse);
export const StockModel = make("Stock", Stock);
export const MovementModel = make("Movement", Movement);
export const ReceiptModel = make("Receipt", Receipt);
