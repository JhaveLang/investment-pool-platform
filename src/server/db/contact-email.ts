import { sql } from "drizzle-orm";
import { users } from "./schema";

/** Where emails to an investor go: their own address, or else the address they share with another account. */
export const contactEmail = sql<string | null>`coalesce(${users.email}, ${users.sharedEmail})`;
