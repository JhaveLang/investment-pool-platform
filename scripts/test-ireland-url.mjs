import assert from "node:assert/strict";

const origin = new URL(process.argv[2]);
assert(["https://investment-pool-platform-h0kf1g.amplify.app", "http://127.0.0.1:39147"].includes(origin.origin));

async function check(path, expected, headers = {}) {
  const response = await fetch(new URL(path, origin), {
    headers, redirect: "manual", signal: AbortSignal.timeout(30000),
  });
  console.log(path, headers.cookie ? "invalid session" : "anonymous", response.status);
  assert.equal(response.headers.has("www-authenticate"), false);
  assert.equal(response.status, expected);
  if (expected === 307) {
    const location = new URL(response.headers.get("location"), origin);
    assert.equal(location.pathname, "/login");
    assert.equal(location.origin, origin.origin);
  }
  if (path === "/api/health") {
    const body = await response.json();
    assert.deepEqual(body, { database: "up", redis: "up", status: "ok" });
    console.log("PostgreSQL and Valkey up");
  } else {
    await response.body?.cancel();
  }
}

for (const path of ["/", "/login", "/register", "/api/health"]) await check(path, 200);
for (const path of ["/dashboard", "/admin", "/admin/investors", "/transfer"]) await check(path, 307);
for (const path of ["/api/admin/notifications", "/api/investor/notifications"]) {
  await check(path, 401);
  await check(path, 401, {cookie: "pool_session=invalid-test-session"});
}
