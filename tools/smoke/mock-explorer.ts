// A stand-in for a block explorer's Etherscan-compatible verification API. It
// accepts every contract and prints each request's parameters as a line of
// JSON, so that a test can check what forge sent.

import { createServer } from "node:http";

const port = 4000;

function reply(action: string | undefined): object {
  switch (action) {
    case "verifysourcecode":
      return { status: "1", message: "OK", result: "smoke-test" };
    case "checkverifystatus":
      return { status: "1", message: "OK", result: "Pass - Verified" };
    default:
      return {
        status: "0",
        message: "NOTOK",
        result: "Contract source code not verified",
      };
  }
}

createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on("data", (chunk: Buffer) => chunks.push(chunk));
  request.on("end", () => {
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${String(port)}`);
    const parameters = Object.fromEntries([
      ...url.searchParams,
      ...new URLSearchParams(Buffer.concat(chunks).toString("utf8")),
    ]);
    console.log(JSON.stringify({ path: url.pathname, parameters }));
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(reply(parameters.action)));
  });
}).listen(port, "127.0.0.1");
