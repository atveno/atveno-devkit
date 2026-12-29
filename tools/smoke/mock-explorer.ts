// A stand-in for the Etherscan-compatible verification API of the test
// network's explorer. It accepts every contract and prints each request's
// parameters as a line of JSON, so that a test can check what a tool sent.
//
// Like the real explorer, it redirects /api to /api/. A client that follows
// this with a POST request sends a GET request without the body instead, which
// the API refuses.

import { createServer } from "node:http";

const port = 4000;

function reply(action: string | undefined): object {
  switch (action) {
    case "verifysourcecode":
      return { status: "1", message: "OK", result: "smoke-test" };
    case "checkverifystatus":
      return { status: "1", message: "OK", result: "Pass - Verified" };
    case undefined:
      return {
        status: "0",
        message: "Params 'module' and 'action' are required parameters",
        result: null,
      };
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
    if (url.pathname === "/api") {
      url.pathname = "/api/";
      response.writeHead(301, { location: url.href }).end();
      return;
    }
    const parameters = Object.fromEntries([
      ...url.searchParams,
      ...new URLSearchParams(Buffer.concat(chunks).toString("utf8")),
    ]);
    console.log(JSON.stringify({ path: url.pathname, parameters }));
    response.setHeader("content-type", "application/json");
    response.statusCode = parameters.action === undefined ? 400 : 200;
    response.end(JSON.stringify(reply(parameters.action)));
  });
}).listen(port, "127.0.0.1");
