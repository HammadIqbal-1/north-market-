import { Schema, deleteModel, model, models, type Model } from "mongoose";

// Client UUIDs are used as _id so the ids the PWA already holds are the server ids (no mapping layer),
// and a duplicate transactionId is rejected by Mongo's own _id uniqueness.
const id = { type: String, required: true };
// In dev, hot reload re-runs this file but Mongoose keeps the first schema it saw. A field added later (such as seq) is then silently
// stripped from every update until the server restarts. Re-register on each load; production loads the file once.
const make = <T>(name: string, s: Schema<T>) => {
  if (process.env.NODE_ENV !== "production" && models[name]) deleteModel(name);
  return (models[name] as Model<T>) ?? model<T>(name, s);
};

const User = new Schema(
  {
    _id: id,
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["owner", "warehouse"], required: true },
    warehouseIds: { type: [String], default: [] },
    /** Server change counter (see ledger-base nextSeq). Clients pull "seq greater than my cursor". */
    seq: { type: Number, default: 0, index: true },
    active: { type: Boolean, default: true },
    /** HMACs of device cookies that already passed an OTP. Last 5 kept. */
    trustedDevices: { type: [String], default: [] },
    /** Where this person came from. Empty for the first owner, who signed themself up. */
    jobTitle: { type: String, default: "" },
    invitedBy: String,
    invitedByName: String,
    invitedAt: Date,
    joinedAt: Date,
  },
  { timestamps: true },
);

/**
 * A person an admin has invited who has not joined yet. No account exists until they enter the emailed code, so nothing here can sign in.
 * Only an HMAC of the code is stored. At most one pending invite per email.
 */
const Invite = new Schema(
  {
    _id: id,
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true },
    jobTitle: { type: String, default: "" },
    role: { type: String, enum: ["owner", "warehouse"], required: true },
    warehouseIds: { type: [String], default: [] },
    invitedBy: { type: String, required: true },
    invitedByName: { type: String, required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    status: { type: String, enum: ["pending", "accepted", "cancelled"], default: "pending" },
    acceptedAt: Date,
    userId: String,
  },
  { timestamps: true },
);
Invite.index({ email: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });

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
    /** Server change counter (see ledger-base nextSeq). Clients pull "seq greater than my cursor". */
    seq: { type: Number, default: 0, index: true },
  },
  { timestamps: true },
);
Product.index({ barcode: 1 }, { unique: true, partialFilterExpression: { barcode: { $type: "string" } } });

const Warehouse = new Schema({
  _id: id,
  name: { type: String, required: true },
  code: { type: String, required: true, unique: true },
  active: { type: Boolean, default: true },
  /** Server change counter (see ledger-base nextSeq). Clients pull "seq greater than my cursor". */
  seq: { type: Number, default: 0, index: true },
});

/** Current-balance projection. The movement ledger stays authoritative. */
const Stock = new Schema({
  productId: { type: String, required: true },
  warehouseId: { type: String, required: true },
  quantity: { type: Number, default: 0 },
  /** Server change counter (see ledger-base nextSeq). Clients pull "seq greater than my cursor". */
  seq: { type: Number, default: 0, index: true },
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
  /** Server change counter (see ledger-base nextSeq). Clients pull "seq greater than my cursor". */
  seq: { type: Number, default: 0, index: true },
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

const Line = new Schema({
  productId: { type: String, required: true }, name: String, sku: String,
  quantity: { type: Number, required: true }, unitPrice: Number,
}, { _id: false });

/** Sales and purchase bills. _id is the client bill id. The server recomputes total; a client total is never stored. */
const Bill = new Schema({
  _id: id,
  kind: { type: String, enum: ["sale", "purchase"], required: true },
  billNo: { type: String, required: true },
  /** The temporary label the device printed while offline; kept so an old receipt can still be found. */
  clientNo: String,
  warehouseId: { type: String, required: true },
  lines: { type: [Line], required: true },
  total: { type: Number, required: true },
  customerName: String,
  createdBy: { type: String, required: true },
  clientCreatedAt: { type: Number, required: true },
  /** Bumped by every return against this bill, so two simultaneous returns conflict instead of both passing the "still returnable" check. */
  rev: { type: Number, default: 0 },
  seq: { type: Number, default: 0, index: true },
}, { versionKey: false });
Bill.index({ warehouseId: 1, seq: 1 });
Bill.index({ warehouseId: 1, kind: 1, billNo: 1 }, { unique: true });

const Return = new Schema({
  _id: id,
  returnNo: { type: String, required: true },
  billId: { type: String, required: true },
  billNo: String,
  warehouseId: { type: String, required: true },
  lines: { type: [Line], required: true },
  total: { type: Number, required: true },
  reason: String,
  restock: Boolean,
  status: { type: String, enum: ["requested", "approved", "rejected"], default: "approved" },
  decidedBy: String,
  decidedByName: String,
  decidedAt: Date,
  decisionNote: String,
  createdBy: { type: String, required: true },
  clientCreatedAt: { type: Number, required: true },
  seq: { type: Number, default: 0, index: true },
}, { versionKey: false });
Return.index({ warehouseId: 1, seq: 1 });
Return.index({ warehouseId: 1, returnNo: 1 }, { unique: true });

const Transfer = new Schema({
  _id: id,
  number: { type: String, required: true },
  sourceId: { type: String, required: true },
  destinationId: { type: String, required: true },
  lines: { type: [Line], required: true },
  status: { type: String, enum: ["draft", "dispatched", "received", "cancelled"], required: true },
  createdBy: { type: String, required: true },
  dispatchedBy: String, dispatchedAt: Date,
  receivedBy: String, receivedAt: Date,
  cancelledAt: Date,
  seq: { type: Number, default: 0, index: true },
}, { versionKey: false, timestamps: true });
Transfer.index({ number: 1 }, { unique: true });

/** Who did what, when. Never holds passwords, codes, tokens or cookies. */
const AuditLog = new Schema({
  actorId: { type: String, required: true },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: String, required: true },
  meta: Schema.Types.Mixed,
  at: { type: Date, default: Date.now, index: true },
}, { versionKey: false });

/** One row (_id "seq") whose n only goes up: the change cursor handed to clients. */
const Counter = new Schema({ _id: id, n: { type: Number, default: 0 } }, { versionKey: false });

export const UserModel = make("User", User);
export const InviteModel = make("Invite", Invite);
export const OtpModel = make("Otp", Otp);
export const RateLimitModel = make("RateLimit", RateLimit);
export const MetaModel = make("Meta", Meta);
export const SessionModel = make("Session", Session);
export const ProductModel = make("Product", Product);
export const WarehouseModel = make("Warehouse", Warehouse);
export const StockModel = make("Stock", Stock);
export const MovementModel = make("Movement", Movement);
export const ReceiptModel = make("Receipt", Receipt);
export const BillModel = make("Bill", Bill);
export const ReturnModel = make("Return", Return);
export const TransferModel = make("Transfer", Transfer);
export const AuditLogModel = make("AuditLog", AuditLog);
export const CounterModel = make("Counter", Counter);
