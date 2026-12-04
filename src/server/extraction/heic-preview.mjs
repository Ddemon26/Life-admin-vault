import convert from "heic-convert";

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const buffer = Buffer.concat(chunks);
const image = await convert({ buffer, format: "JPEG", quality: 0.8 });
process.stdout.write(Buffer.from(image));
