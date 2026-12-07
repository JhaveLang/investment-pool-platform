import { Sha256 } from "@aws-crypto/sha256-js";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { SignatureV4 } from "@smithy/signature-v4";
import { createCluster, type RedisClusterOptions } from "@redis/client";
import { inAmplifyProduction } from "./preview";

export function clusterOptions() {
  const host = process.env.VALKEY_HOST;
  const cache = process.env.VALKEY_CACHE_NAME;
  const user = process.env.VALKEY_USER_ID;
  if (!inAmplifyProduction() || !host || !/^investment-pool-cache-[a-z0-9]+\.public\.serverless\.euw1\.cache\.amazonaws\.com$/.test(host)
      || cache !== "investment-pool-cache" || user !== "default.iam-user") {
    throw new Error("Unexpected Ireland Valkey configuration");
  }
  const signer = new SignatureV4({
    credentials: defaultProvider(), service: "elasticache", region: "eu-west-1", sha256: Sha256,
  });
  return {
    rootNodes: [{ socket: { host, port: 6379 } }],
    defaults: {
      disableOfflineQueue: true,
      socket: {
        tls: true, minVersion: "TLSv1.3", servername: host, rejectUnauthorized: true,
        connectTimeout: 3_000, reconnectStrategy: (attempt: number) => attempt < 1 ? 100 : false,
      },
      credentialsProvider: {
        type: "async-credentials-provider",
        async credentials() {
          // Sign the logical cache name. The DNS endpoint is used only for the TLS socket.
          const signed = await signer.presign({
            method: "GET", protocol: "https:", hostname: cache, path: "/", headers: { host: cache },
            query: { Action: "connect", User: user, ResourceType: "ServerlessCache" },
          }, { expiresIn: 900 });
          const query = new URLSearchParams();
          for (const [name, value] of Object.entries(signed.query ?? {})) {
            if (typeof value !== "string") throw new Error("Unexpected IAM signature parameter");
            query.set(name, value);
          }
          return { username: user, password: cache + "/?" + query.toString() };
        },
      },
    },
  } satisfies RedisClusterOptions;
}

function connect() {
  const client = createCluster(clusterOptions());
  // Do not log driver errors or command arguments that could include AUTH credentials.
  client.on("error", () => console.error("[valkey] cluster connection failed"));
  return client.connect().catch((error: unknown) => {
    if (client.isOpen) client.destroy();
    throw error;
  });
}

let active: ReturnType<typeof connect> | undefined;

export async function valkey() {
  const pending = (active ??= connect());
  try {
    const client = await pending;
    if (!client.isOpen) throw new Error("Valkey cluster closed");
    return client;
  } catch (error) {
    if (active === pending) active = undefined;
    throw error;
  }
}
