import type { ReactNode } from "react";
import { messages } from "@/messages/en";
import { Card, CardContent } from "./ui/card";

export function AuthForm({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        {title}
      </h1>
      {description && (
        <p className="mt-3 text-muted-foreground">{description}</p>
      )}
      <Card className="mt-7">
        <CardContent>{children}</CardContent>
      </Card>
      {footer && (
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-3 text-sm">
          {footer}
        </div>
      )}
    </div>
  );
}

export function EmailField() {
  return (
    <label className="form-field">
      {messages.auth.email}
      <input
        name="email"
        type="email"
        autoComplete="email"
        required
        maxLength={254}
      />
    </label>
  );
}

export function PasswordField({
  create = false,
  reset = false,
}: {
  create?: boolean;
  reset?: boolean;
}) {
  return (
    <label className="form-field">
      {reset ? messages.auth.newPassword : messages.auth.password}
      <input
        name="password"
        type="password"
        autoComplete={create ? "new-password" : "current-password"}
        required
        minLength={create ? 12 : undefined}
        maxLength={128}
      />
      {create && (
        <span className="font-normal text-muted-foreground">
          {messages.auth.passwordHint}
        </span>
      )}
    </label>
  );
}
