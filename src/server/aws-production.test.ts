import { SESSION_COOKIE_NAME } from "./auth/constants";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";
import { databaseOptions } from "./db/connection";
import { clusterOptions } from "./valkey";

const mocks = vi.hoisted(() => ({ credentials: vi.fn(), identity: vi.fn() }));
vi.mock("@aws-amplifygen3/db-js", () => ({createDatabaseConnector: () => ({credentials: mocks.credentials})}));
vi.mock("@aws-sdk/credential-provider-node", () => ({defaultProvider: () => mocks.identity}));
const branch = "arn:aws:amplifygen3:eu-west-1:240782756416:app/investment-pool-platform/environment/production/branch/production";
const host = "investment-pool-cache-test.public.serverless.euw1.cache.amazonaws.com";
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe("Amplify production", () => {
  it("keeps local PostgreSQL URLs", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/example");
    expect(databaseOptions().connectionString).toBe(process.env.DATABASE_URL);
  });
  it("allows only the intended production branch, even if a local URL is available", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/example");
    vi.stubEnv("AMPLIFY_BACKEND_BRANCH_ARN", branch.replace("production/branch/production", "preview/branch/source-upload"));
    expect(() => databaseOptions()).toThrow(/production/);
    expect(() => clusterOptions()).toThrow(/production/);
  });
  it("rejects a different account or branch", () => {
    for (const alternate of [branch.replace("240782756416","123456789012"),branch+"-copy"]) {
      vi.stubEnv("AMPLIFY_BACKEND_BRANCH_ARN",alternate);
      expect(() => databaseOptions()).toThrow(/production/);
    }
  });
  it("obtains PostgreSQL credentials per connection without caching a password", async () => {
    vi.stubEnv("AMPLIFY_BACKEND_BRANCH_ARN", branch);
    vi.stubEnv("AMPLIFY_DATABASE_HOST", "relay.example");
    vi.stubEnv("AMPLIFY_DATABASE_PORT", "5432");
    vi.stubEnv("AMPLIFY_DATABASE_NAME", "postgres");
    mocks.credentials.mockResolvedValueOnce({password:"one"}).mockResolvedValueOnce({password:"two"});
    const config = databaseOptions();
    expect(config).toMatchObject({host:"relay.example", port:5432, user:"amplify_admin", ssl:{rejectUnauthorized:true}});
    if (typeof config.password !== "function") throw Error("Missing callback");
    expect(await config.password()).toBe("one");
    expect(await config.password()).toBe("two");
  });
  it("refuses to send credentials to an unexpected cache", () => {
    vi.stubEnv("AMPLIFY_BACKEND_BRANCH_ARN", branch);
    vi.stubEnv("VALKEY_HOST", host + ".attacker.example");
    vi.stubEnv("VALKEY_CACHE_NAME", "investment-pool-cache");
    vi.stubEnv("VALKEY_USER_ID", "default.iam-user");
    expect(() => clusterOptions()).toThrow(/Valkey/);
    expect(mocks.identity).not.toHaveBeenCalled();
  });
  it("signs a new TLS cluster login with the current role credentials", async () => {
    vi.stubEnv("AMPLIFY_BACKEND_BRANCH_ARN", branch);
    vi.stubEnv("VALKEY_HOST", host);
    vi.stubEnv("VALKEY_CACHE_NAME", "investment-pool-cache");
    vi.stubEnv("VALKEY_USER_ID", "default.iam-user");
    const options = clusterOptions();
    expect(options.defaults.socket).toMatchObject({tls:true, minVersion:"TLSv1.3", servername:host});
    for (const sessionToken of ["one+/=", "two+/="]) {
      mocks.identity.mockResolvedValueOnce({accessKeyId:"TEST",secretAccessKey:"fake",sessionToken});
      const {username,password} = await options.defaults.credentialsProvider.credentials();
      const url = new URL("https://" + password);
      expect(username).toBe("default.iam-user");
      expect(url.hostname).toBe("investment-pool-cache");
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        Action:"connect", User: username, ResourceType:"ServerlessCache",
        "X-Amz-Expires":"900", "X-Amz-Security-Token":sessionToken,
        "X-Amz-Signature":expect.stringMatching(/^[0-9a-f]{64}$/),
        "X-Amz-Credential":expect.stringContaining("/eu-west-1/elasticache/aws4_request")
      });
    }
  });
});

describe("production access", () => {
  function visit(path: string, cookie = false) {
    vi.stubEnv("AMPLIFY_BACKEND_BRANCH_ARN", branch);
    const request = new NextRequest("https://production.example" + path);
    if (cookie) request.cookies.set(SESSION_COOKIE_NAME, "check-on-server");
    return proxy(request);
  }

  it("serves public pages without a browser password prompt; search engines may index them, not the API", () => {
    for (const path of ["/", "/login", "/register", "/api/health", "/_next/static/example.js"]) {
      const response = visit(path);
      expect(response.status).toBe(200);
      expect(response.headers.has("www-authenticate")).toBe(false);
      expect(response.headers.get("x-robots-tag")).toBe(path.startsWith("/api/") ? "noindex, nofollow" : null);
    }
  });

  it("redirects private pages to login and lets the server validate session cookies", () => {
    for (const path of ["/admin", "/admin/investors", "/dashboard", "/transactions", "/partners", "/savings-plan", "/deposit", "/withdraw", "/transfer", "/promos", "/profile"]) {
      const response = visit(path);
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("https://production.example/login");
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(visit(path, true).headers.get("x-middleware-next")).toBe("1");
    }
  });
});
