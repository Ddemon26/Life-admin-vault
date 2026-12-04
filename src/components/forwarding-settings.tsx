import { messages } from "@/messages/en";
import { replaceForwardingAddress } from "@/server/inbound/actions";
import { ActionForm } from "./action-form";
import { Card, CardContent } from "./ui/card";

export function ForwardingSettings({
  householdId,
  address,
  canReplace,
}: {
  householdId: string;
  address: string;
  canReplace: boolean;
}) {
  const text = messages.inbound;
  return (
    <section className="mt-7 space-y-3" aria-labelledby="forwarding-heading">
      <h2 id="forwarding-heading" className="text-xl font-semibold">
        {text.title}
      </h2>
      <p className="text-muted-foreground">{text.description}</p>
      <Card>
        <CardContent className="space-y-4">
          <label className="form-field">
            {text.address}
            <input type="email" value={address} readOnly />
          </label>
          {canReplace && (
            <ActionForm
              action={replaceForwardingAddress}
              label={text.replace}
              secondary
            >
              <input type="hidden" name="householdId" value={householdId} />
            </ActionForm>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
