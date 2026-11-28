import { PrismaClient } from "@prisma/client";
import { resetAndSeedPortfolioDemo } from "../src/core/demo-seed";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding GrosirFlow Portfolio Demo (30-day realistic dataset)...");
  const result = await resetAndSeedPortfolioDemo(prisma);
  console.log(
    `✓ Done! Seeded ${result.productsCount} products, ${result.salesCount} sales across 14+ days, shifts, expenses, FEFO batches, & audit logs.`
  );
  console.log("✓ Demo accounts: Owner PIN 123456 | Cashier PIN 111111");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
