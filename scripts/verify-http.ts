import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";

const PORT = 3098;
const BASE = `http://127.0.0.1:${PORT}`;
const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");

async function waitForServer(timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // waiting
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Server timed out.");
}

async function main() {
  const server = spawn(
    process.execPath,
    [
      path.join(PROJECT_ROOT, "node_modules", "next", "dist", "bin", "next"),
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(PORT),
    ],
    { cwd: PROJECT_ROOT, stdio: ["ignore", "pipe", "pipe"] }
  );
  let stderrBuf = "";
  server.stderr?.on("data", (chunk) => {
    stderrBuf += String(chunk);
  });

  try {
    await waitForServer();

    // 1. Health & SQLite WAL
    const health = (await (await fetch(`${BASE}/api/health`)).json()) as {
      ok: boolean;
      journalMode: string;
      counts: { users: number; products: number };
    };
    assert.equal(health.ok, true);
    assert.equal(health.journalMode.toLowerCase(), "wal");
    assert.equal(health.counts.users, 2);
    assert.equal(health.counts.products, 10);
    console.log("✓ [1/9] /api/health & SQLite WAL (10 demo products) OK");

    // 2. Bilingual SSR + Unauth redirect
    const unauth = await fetch(`${BASE}/`, { redirect: "manual" });
    assert.equal(unauth.status, 307);
    const loginEnHtml = await (
      await fetch(`${BASE}/login`, {
        headers: { Cookie: "grosirflow_locale=en" },
      })
    ).text();
    assert.ok(loginEnHtml.includes("1-Click Owner Login"));
    const loginIdHtml = await (
      await fetch(`${BASE}/login`, {
        headers: { Cookie: "grosirflow_locale=id" },
      })
    ).text();
    assert.ok(loginIdHtml.includes("1-Klik Masuk Owner"));
    console.log("✓ [2/9] Bilingual SSR (EN & ID) + auth redirect OK");

    // 3. 1-Click Quick Demo Login (Owner & Cashier)
    const ownerQuick = await fetch(`${BASE}/api/demo/quick-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "OWNER" }),
    });
    assert.equal(ownerQuick.status, 200);
    const ownerCookie = ownerQuick.headers.get("set-cookie")!.split(";")[0];

    const cashierQuick = await fetch(`${BASE}/api/demo/quick-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "CASHIER" }),
    });
    assert.equal(cashierQuick.status, 200);
    const cashierCookie = cashierQuick.headers.get("set-cookie")!.split(";")[0];
    console.log("✓ [3/9] Portfolio 1-click role switcher (Owner & Cashier) OK");

    // 4. RBAC & COGS Privacy Check (EN + ID)
    const ownerDashEn = await (
      await fetch(`${BASE}/`, {
        headers: { Cookie: `${ownerCookie}; grosirflow_locale=en` },
      })
    ).text();
    assert.ok(ownerDashEn.includes("Inventory Asset (COGS)"));

    const cashierDashEn = await (
      await fetch(`${BASE}/`, {
        headers: { Cookie: `${cashierCookie}; grosirflow_locale=en` },
      })
    ).text();
    assert.ok(cashierDashEn.includes("CASHIER MODE (COGS &amp; PROFIT HIDDEN)"));
    assert.equal(cashierDashEn.includes("Inventory Asset (COGS)"), false);

    const cashierLookup = (await (
      await fetch(`${BASE}/api/products/lookup?q=8998866200579`, {
        headers: { Cookie: cashierCookie },
      })
    ).json()) as {
      found: boolean;
      matchedUnit: { estimatedCost?: number };
      batches: Array<{ costPerBaseX1000?: number }>;
    };
    assert.equal(cashierLookup.found, true);
    assert.equal(cashierLookup.matchedUnit.estimatedCost, undefined);
    assert.equal(cashierLookup.batches[0].costPerBaseX1000, undefined);
    console.log("✓ [4/9] Bilingual Dashboard + Strict Cashier COGS Privacy OK");

    // 5. QRIS Dinamis + Soundbox Bridge
    const qrisRes = await fetch(`${BASE}/api/qris/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ amount: 169000 }),
    });
    assert.equal(qrisRes.status, 200);
    const qris = (await qrisRes.json()) as { sinceInboxId: number; payload: string };
    assert.ok(qris.payload.includes("5406169000"));

    const bridge = await fetch(`${BASE}/api/qris/bridge`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ rawText: "Pembayaran QRIS diterima sebesar Rp169.000" }),
    });
    assert.equal(bridge.status, 201);
    const inbox = (await (
      await fetch(
        `${BASE}/api/qris/bridge/inbox?sinceId=${qris.sinceInboxId}&expectedAmount=169000`,
        { headers: { Cookie: cashierCookie } }
      )
    ).json()) as { matchedLog: { parsedAmount: number } | null };
    assert.equal(inbox.matchedLog?.parsedAmount, 169000);
    console.log("✓ [5/9] Offline EMVCo Dynamic QRIS + Soundbox Bridge OK");

    // 6. Full POS FEFO Sale -> Void with Owner PIN -> Exact Batch Restoration
    const indBefore = (await (
      await fetch(`${BASE}/api/products/lookup?q=8998866200579`, {
        headers: { Cookie: ownerCookie },
      })
    ).json()) as {
      product: { id: number };
      matchedUnit: { id: number };
      stock: { totalBase: number };
    };

    const saleRes = await fetch(`${BASE}/api/sales`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cashierCookie },
      body: JSON.stringify({
        items: [
          {
            productId: indBefore.product.id,
            productUnitId: indBefore.matchedUnit.id,
            qtyUnit: 1,
          },
        ],
        payments: [{ method: "CASH", amount: 115000, cashReceived: 120000 }],
      }),
    });
    assert.equal(saleRes.status, 201);
    const saleJson = (await saleRes.json()) as { sale: { id: number } };

    const voidNoPin = await fetch(`${BASE}/api/sales/${saleJson.sale.id}/void`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cashierCookie },
      body: JSON.stringify({ reason: "No PIN test" }),
    });
    assert.equal(voidNoPin.status, 403);

    const voidWithPin = await fetch(`${BASE}/api/sales/${saleJson.sale.id}/void`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cashierCookie },
      body: JSON.stringify({ reason: "Owner PIN test", ownerPin: "123456" }),
    });
    assert.equal(voidWithPin.status, 200);

    const indAfter = (await (
      await fetch(`${BASE}/api/products/lookup?q=8998866200579`, {
        headers: { Cookie: ownerCookie },
      })
    ).json()) as { stock: { totalBase: number } };
    assert.equal(indAfter.stock.totalBase, indBefore.stock.totalBase);
    console.log("✓ [6/9] POS FEFO checkout + Owner PIN Void exact restore OK");

    // 7. Reports (30-day P&L + 2 Dead Stock items) & RBAC
    const rCashier = await fetch(`${BASE}/api/reports?days=30`, {
      headers: { Cookie: cashierCookie },
    });
    assert.equal(rCashier.status, 403);
    const rOwner = (await (
      await fetch(`${BASE}/api/reports?days=30`, {
        headers: { Cookie: ownerCookie },
      })
    ).json()) as {
      profitLoss: { omzet: number; netProfit: number };
      deadStock: unknown[];
      fastMoving: unknown[];
    };
    assert.ok(rOwner.profitLoss.omzet > 0);
    assert.ok(rOwner.fastMoving.length >= 5);
    assert.ok(rOwner.deadStock.length >= 2);
    console.log("✓ [7/9] 30-Day P&L, Fast Moving & Dead Stock analytics OK");

    // 8. Live SQLite VACUUM INTO Backup + Download
    const bkRes = await fetch(`${BASE}/api/backup`, {
      method: "POST",
      headers: { Cookie: ownerCookie },
    });
    assert.equal(bkRes.status, 201);
    const bk = (await bkRes.json()) as { backup: { name: string } };
    const dl = await fetch(
      `${BASE}/api/backup/download?file=${encodeURIComponent(bk.backup.name)}`,
      { headers: { Cookie: ownerCookie } }
    );
    assert.equal(dl.status, 200);
    const buf = Buffer.from(await dl.arrayBuffer());
    assert.equal(buf.subarray(0, 15).toString("ascii"), "SQLite format 3");
    console.log("✓ [8/9] Live SQLite VACUUM INTO backup & download OK");

    // 9. Portfolio 1-Click Demo Reset + All 8 Routes SSR 200
    const resetRes = await fetch(`${BASE}/api/demo/reset`, {
      method: "POST",
      headers: { Cookie: ownerCookie },
    });
    assert.equal(resetRes.status, 200);
    const freshOwnerCookie = resetRes.headers.get("set-cookie")!.split(";")[0];

    for (const route of [
      "/",
      "/cek-barang",
      "/kasir",
      "/produk",
      "/gudang",
      "/mitra",
      "/keuangan",
      "/pengaturan",
    ]) {
      const pageRes = await fetch(`${BASE}${route}`, {
        headers: { Cookie: freshOwnerCookie },
        redirect: "manual",
      });
      assert.equal(pageRes.status, 200, `Route ${route} must return 200`);
    }
    console.log("✓ [9/9] 1-Click Demo Reset & all 8 routes SSR 200 OK");

    console.log("\n✅ GROSIRFLOW PORTFOLIO END-TO-END SUITE PASSED 100%!");
  } catch (err) {
    if (stderrBuf) console.error("Server stderr:", stderrBuf);
    throw err;
  } finally {
    server.kill();
  }
}

main().catch((err) => {
  console.error("HTTP verification failed:", err);
  process.exit(1);
});
