import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { accounts, users, type UserRole } from "@/server/db/schema";

export type Profile = {
  accountId: string | null;
  userId: string;
  fullName: string;
  email: string | null;
  /** An address shared with another account (emails go there; sign-in with the investor ID). */
  sharedEmail: string | null;
  phone: string | null;
  investorCode: string | null;
  role: UserRole;
  createdAt: Date;
};

export async function getProfile(userId: string): Promise<Profile | null> {
  const [profile] = await getDb()
    .select({
      accountId: accounts.id,
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      sharedEmail: users.sharedEmail,
      phone: users.phone,
      investorCode: users.investorCode,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(accounts, eq(accounts.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  return profile ?? null;
}
