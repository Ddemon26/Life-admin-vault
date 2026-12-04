import { ActionForm } from "@/components/action-form";
import { EmailField } from "@/components/auth-form";
import { messages } from "@/messages/en";
import {
  changeMembership,
  editPerson,
  inviteMember,
} from "@/server/households/actions";

const text = messages.household;

function RoleField({ role = "viewer" }: { role?: "adult" | "viewer" }) {
  return (
    <label className="form-field">
      {text.role}
      <select name="role" defaultValue={role}>
        <option value="adult">{text.roles.adult}</option>
        <option value="viewer">{text.roles.viewer}</option>
      </select>
    </label>
  );
}

export function InviteForm({ householdId }: { householdId: string }) {
  return (
    <ActionForm action={inviteMember} label={text.invite}>
      <input type="hidden" name="householdId" value={householdId} />
      <EmailField />
      <RoleField />
    </ActionForm>
  );
}

export function MembershipForms({
  householdId,
  memberId,
  role,
}: {
  householdId: string;
  memberId: string;
  role: "adult" | "viewer";
}) {
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <ActionForm action={changeMembership} label={text.changeRole} secondary>
        <input type="hidden" name="householdId" value={householdId} />
        <input type="hidden" name="memberId" value={memberId} />
        <RoleField role={role} />
      </ActionForm>
      <ActionForm action={changeMembership} label={text.removeMember} secondary>
        <input type="hidden" name="householdId" value={householdId} />
        <input type="hidden" name="memberId" value={memberId} />
        <input type="hidden" name="role" value="remove" />
      </ActionForm>
    </div>
  );
}

export function PersonForm({
  householdId,
  members,
  person,
}: {
  householdId: string;
  members: { userId: string; name: string }[];
  person?: { id: string; displayName: string; userId: string | null };
}) {
  return (
    <ActionForm
      action={editPerson}
      label={person ? text.savePerson : text.addPerson}
      secondary={Boolean(person)}
    >
      <input type="hidden" name="householdId" value={householdId} />
      {person && <input type="hidden" name="personId" value={person.id} />}
      <label className="form-field">
        {text.personName}
        <input
          name="displayName"
          required
          maxLength={100}
          defaultValue={person?.displayName}
        />
      </label>
      <label className="form-field">
        {text.linkedMember}
        <select name="userId" defaultValue={person?.userId ?? ""}>
          <option value="">{text.noLinkedMember}</option>
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </select>
      </label>
    </ActionForm>
  );
}
