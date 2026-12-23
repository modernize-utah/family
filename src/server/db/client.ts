import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function connectionString() {
  return process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
}

export function hasDatabase(): boolean {
  return Boolean(connectionString());
}

export function getPrisma(): PrismaClient {
  const url = connectionString();
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({ adapter: new PrismaPg(url) });
  }
  return globalForPrisma.prisma;
}
