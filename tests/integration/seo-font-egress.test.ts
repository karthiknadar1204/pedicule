import { expect, mock, test } from "bun:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";

mock.module("server-only", () => ({}));
const { createSeoFontEgress } = await import("../../src/lib/seo/font-egress");
const exec = promisify(execFile);
const environment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  DOCKER_HOST: process.env.DOCKER_HOST,
  DOCKER_CONTEXT: process.env.DOCKER_CONTEXT,
};
const docker = (args: string[]) =>
  exec("docker", args, {
    env: environment,
    timeout: 45000,
    maxBuffer: 10000,
    encoding: "utf8",
  });

test("the actual Docker font network permits validated Google TLS and blocks other network paths", async () => {
  const inspected = await docker([
    "image",
    "inspect",
    "node:22-bookworm-slim",
    "--format",
    "{{.Id}}",
  ]);
  const image = z
    .string()
    .regex(/^sha256:[a-f0-9]{64}$/)
    .parse(inspected.stdout.trim());
  const lease = await createSeoFontEgress({ image, environment });
  try {
    const network = await docker(["network", "inspect", lease.networkName]);
    const configuration = z
      .array(
        z.object({
          Internal: z.literal(true),
          Options: z.object({
            "com.docker.network.bridge.gateway_mode_ipv4":
              z.literal("isolated"),
          }),
        }),
      )
      .parse(JSON.parse(network.stdout));
    expect(configuration).toHaveLength(1);
    const probe = String.raw`
      const http=require("node:http"),tls=require("node:tls"),net=require("node:net"),dns=require("node:dns");
      const proxy=new URL(process.env.HTTPS_PROXY);
      const connection=authority=>new Promise((resolve,reject)=>{
        const request=http.request({host:proxy.hostname,port:proxy.port,method:"CONNECT",path:authority});
        request.once("error",reject);request.once("connect",(response,socket)=>resolve({status:response.statusCode,socket}));request.end();
      });
      const unreachable=(host,port)=>new Promise(resolve=>{
        const socket=net.connect({host,port});const timer=setTimeout(()=>{socket.destroy();resolve(true)},1500);
        socket.once("connect",()=>{clearTimeout(timer);socket.destroy();resolve(false)});
        socket.once("error",()=>{clearTimeout(timer);resolve(true)});
      });
      const resource=async url=>{
        const parsed=new URL(url);const tunnel=await connection(parsed.hostname+":443");
        if(tunnel.status!==200)throw Error("Allowed font tunnel was rejected");
        return new Promise((resolve,reject)=>{
          const socket=tls.connect({socket:tunnel.socket,servername:parsed.hostname,rejectUnauthorized:true});const chunks=[];
          socket.once("secureConnect",()=>socket.write("GET "+parsed.pathname+parsed.search+" HTTP/1.1\r\nHost: "+parsed.hostname+"\r\nConnection: close\r\n\r\n"));
          socket.on("data",chunk=>chunks.push(chunk));socket.once("error",reject);socket.once("end",()=>resolve(Buffer.concat(chunks)));
        });
      };
      (async()=>{
        const css=await resource("https://fonts.googleapis.com/css2?family=Geist:wght@100..900&display=swap");
        if(!css.toString().startsWith("HTTP/1.1 200")||!css.includes(Buffer.from("@font-face")))throw Error("Real Google font CSS was not retrieved");
        const fontUrl=css.toString().match(/https:\/\/fonts\.gstatic\.com\/[^)\s]+/)[0];
        const font=await resource(fontUrl);
        if(!font.toString().startsWith("HTTP/1.1 200")||font.length<1000)throw Error("Real Google font asset was not retrieved");
        const forbidden=await connection("example.com:443");forbidden.socket.destroy();
        const metadata=await connection("169.254.169.254:443");metadata.socket.destroy();
        const directInternet=await unreachable("1.1.1.1",443);
        const directMetadata=await unreachable("169.254.169.254",80);
        const directHost=await unreachable("172.17.0.1",80);
        const arbitraryDns=await Promise.race([new Promise(resolve=>dns.lookup("example.com",error=>resolve(!!error))),new Promise(resolve=>setTimeout(()=>resolve(true),2000))]);
        process.stdout.write(JSON.stringify({realCss:true,realFont:true,forbidden:forbidden.status,metadata:metadata.status,directInternet,directMetadata,directHost,arbitraryDns})+"\n");
        process.exit(0);
      })().catch(error=>{process.stderr.write(error.message);process.exit(1)});
      setTimeout(()=>process.exit(1),30000);
    `;
    const output = await docker([
      "run",
      "--rm",
      "--pull=never",
      "--read-only",
      "--cap-drop=ALL",
      "--security-opt=no-new-privileges",
      "--user",
      `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`,
      "--network",
      lease.networkName,
      "--dns",
      "127.0.0.1",
      "--env",
      `HTTPS_PROXY=${lease.proxyUrl}`,
      image,
      "node",
      "--eval",
      probe,
    ]);
    expect(JSON.parse(output.stdout)).toEqual({
      realCss: true,
      realFont: true,
      forbidden: 403,
      metadata: 403,
      directInternet: true,
      directMetadata: true,
      directHost: true,
      arbitraryDns: true,
    });
  } finally {
    await lease.dispose();
  }
  await expect(
    docker(["network", "inspect", lease.networkName]),
  ).rejects.toThrow();
}, 60000);
