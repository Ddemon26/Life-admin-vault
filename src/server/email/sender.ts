import nodemailer from "nodemailer";
import { getRuntimeConfig } from "../config";

let transport: ReturnType<typeof nodemailer.createTransport> | undefined;

export async function sendEmail(to: string, subject: string, text: string) {
  const config = getRuntimeConfig();
  transport ??= nodemailer.createTransport({
    url: config.SMTP_URL,
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  await transport.sendMail({ from: config.EMAIL_FROM, to, subject, text });
}
