import { spawn } from "node:child_process";
import { join } from "node:path";

export function runImageProcess(
  command: string,
  args: string[],
  bytes: Uint8Array,
  timeout = 15_000,
) {
  return new Promise<Buffer<ArrayBuffer>>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
      signal: AbortSignal.timeout(timeout),
    });
    const blocks: Buffer[] = [];
    let length = 0;
    const failure = () => reject(new Error("The file could not be converted."));
    child.on("error", failure);
    child.stdout.on("data", (data: Buffer) => {
      length += data.length;
      if (length > 12_000_000) {
        child.kill();
        failure();
        return;
      }
      blocks.push(data);
    });
    child.stdin.on("error", failure);
    child.once("close", (code) => {
      if (code === 0 && length > 0) resolve(Buffer.concat(blocks));
      else failure();
    });
    child.stdin.end(bytes);
  });
}

export function renderPdfPage(bytes: Uint8Array, page: number, width: number) {
  const number = String(page);
  return runImageProcess(
    "pdftoppm",
    [
      "-f",
      number,
      "-l",
      number,
      "-singlefile",
      "-scale-to",
      String(width),
      "-png",
      "-",
    ],
    bytes,
  );
}

export function renderHeic(bytes: Uint8Array) {
  const script = join(
    process.cwd(),
    "src",
    "server",
    "extraction",
    "heic-preview.mjs",
  );
  return runImageProcess(
    process.execPath,
    ["--max-old-space-size=256", script],
    bytes,
  );
}
