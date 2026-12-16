// Run: pnpm dlx tsx --env-file=.env.local scripts/create-owner.ts <username> "<Full name>"
// Creates the indexes and the first owner. Password comes from OWNER_PASSWORD, or is generated and printed once.
import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import * as M from "../src/server/models";
import { hashPassword } from "../src/server/password";

const [username, name] = process.argv.slice(2);
if (!username || !name || !process.env.MONGODB_URI) {
  console.error('usage: create-owner.ts <username> "<Full name>"  (needs MONGODB_URI)');
  process.exit(1);
}

await mongoose.connect(process.env.MONGODB_URI);
for (const m of Object.values(M)) await m.syncIndexes();

const password = process.env.OWNER_PASSWORD ?? randomBytes(12).toString("base64url");
const u = username.toLowerCase();
if (await M.UserModel.exists({ username: u })) {
  console.log(`user "${u}" already exists, nothing changed`);
} else {
  await M.UserModel.create({ _id: randomUUID(), name, username: u, role: "owner", passwordHash: await hashPassword(password) });
  console.log(`created owner "${u}"`);
  if (!process.env.OWNER_PASSWORD) console.log(`password (shown once): ${password}`);
}
await mongoose.disconnect();
