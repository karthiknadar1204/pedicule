import "server-only";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

const exec = promisify(execFile);
export type SeoFontBuildNetwork = {
  networkName: string;
  proxyUrl: string;
};
export type SeoFontEgress = SeoFontBuildNetwork & {
  dispose: () => Promise<void>;
};

export async function createSeoFontEgress({
  image,
  environment,
}: {
  image: string;
  environment: NodeJS.ProcessEnv;
}): Promise<SeoFontEgress> {
  const uid = process.getuid?.() ?? 1000,
    gid = process.getgid?.() ?? 1000;
  if (!uid) throw Error("Font egress requires a non-root worker.");
  const suffix = randomUUID();
  const networkName = `pedicule-font-${suffix}`;
  const containerName = `pedicule-font-proxy-${suffix}`;
  const directory = await mkdtemp(join(tmpdir(), "pedicule-font-proxy-"));
  const docker = async (args: string[]) =>
    exec("docker", args, {
      env: environment,
      timeout: 15000,
      maxBuffer: 10000,
      encoding: "utf8",
    });
  const dispose = async () => {
    await docker(["rm", "--force", containerName]).catch(() => {});
    await docker(["network", "rm", "--force", networkName]).catch(() => {});
    await rm(directory, { recursive: true, force: true });
  };
  try {
    const version = await docker([
      "version",
      "--format",
      "{{.Server.Version}}",
    ]);
    z.coerce.number().int().min(28).parse(version.stdout.trim().split(".")[0]);
    const proxySource = await readFile(
      new URL("./font-proxy.mjs", import.meta.url),
    );
    await writeFile(join(directory, "proxy.mjs"), proxySource, { mode: 0o600 });
    await docker([
      "network",
      "create",
      "--internal",
      "--opt",
      "com.docker.network.bridge.gateway_mode_ipv4=isolated",
      networkName,
    ]);
    await docker([
      "run",
      "--detach",
      "--rm",
      "--pull=never",
      "--name",
      containerName,
      "--init",
      "--read-only",
      "--cap-drop=ALL",
      "--security-opt=no-new-privileges",
      "--pids-limit=32",
      "--memory=96m",
      "--cpus=0.5",
      "--user",
      `${uid}:${gid}`,
      "--network",
      "bridge",
      "--tmpfs",
      "/tmp:rw,nosuid,nodev,size=8m",
      "--mount",
      `type=bind,source=${directory},target=/proxy,readonly`,
      image,
      "timeout",
      "--signal=KILL",
      "330",
      "node",
      "--max-old-space-size=48",
      "/proxy/proxy.mjs",
    ]);
    await docker(["network", "connect", networkName, containerName]);
    const inspected = await docker([
      "inspect",
      "--format",
      "{{json .NetworkSettings.Networks}}",
      containerName,
    ]);
    const networks = z
      .record(z.string(), z.object({ IPAddress: z.ipv4() }))
      .parse(JSON.parse(inspected.stdout));
    const network = networks[networkName];
    if (!network)
      throw Error("The font proxy did not join its isolated network.");
    for (let attempt = 0; ; attempt++) {
      try {
        await docker([
          "exec",
          containerName,
          "node",
          "--eval",
          'const s=require("node:net").connect(3128,"127.0.0.1",()=>{s.end();process.exit(0)});s.on("error",()=>process.exit(1));setTimeout(()=>process.exit(1),2000);',
        ]);
        break;
      } catch (error) {
        if (attempt >= 9) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    return {
      networkName,
      proxyUrl: `http://${network.IPAddress}:3128`,
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
