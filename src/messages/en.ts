export const messages = {
  appName: "Life Vault",
  appDescription: "A self-hosted vault for household documents.",
  navigation: {
    households: "Households",
    instanceStatus: "Instance status",
    signOut: "Sign out",
  },
  common: {
    working: "Saving…",
    loading: "Loading…",
    invalid: "Check the form and try again.",
    error: "Something went wrong. Try again.",
    saved: "Saved.",
  },
  auth: {
    email: "Email address",
    password: "Password",
    newPassword: "New password",
    name: "Your name",
    login: "Sign in",
    signup: "Create an account",
    loginDescription: "Sign in to access your households.",
    signupDescription: "Create a private vault for your household.",
    inviteSignupDescription:
      "Create an account with the address that received your invitation.",
    passwordHint: "Use at least 12 characters.",
    accessError:
      "The email or password could not be verified. Check your inbox if you recently signed up.",
    rateLimited: "Too many attempts. Try again in a few minutes.",
    unavailable:
      "Account creation is closed. You can still join with an invitation.",
    verifyNotice: "Check your inbox for a link to verify your email address.",
    verified: "Your email address is verified. You can sign in.",
    verifyAgain: "Resend verification email",
    emailLink: "Email me a sign-in link",
    emailLinkDescription: "We’ll send a one-time link to your email address.",
    sendLink: "Send link",
    emailLinkNotice:
      "If an account exists for that address, a sign-in link will arrive shortly.",
    forgot: "Forgot password?",
    resetTitle: "Reset your password",
    resetRequestDescription:
      "Enter your email to request a password reset link.",
    resetNotice:
      "If an account exists for that address, a reset link will arrive shortly.",
    resetDone: "Your password was reset. Sign in with your new password.",
    expiredLink: "This link is invalid or expired. Request a new one.",
    verificationEmail: {
      subject: "Verify your Life Vault email",
      text: "Verify your email address to start using Life Vault.",
    },
    signInEmail: {
      subject: "Sign in to Life Vault",
      text: "Use this one-time link to sign in to Life Vault. It expires in 5 minutes.",
    },
    resetEmail: {
      subject: "Reset your Life Vault password",
      text: "Use this link to reset your Life Vault password. It expires in an hour.",
    },
  },
  household: {
    list: "Your households",
    listDescription:
      "Choose a household to see its members and people profiles.",
    empty: "You haven’t joined a household yet.",
    defaultName: (name: string) => `${name}’s household`,
    role: "Role",
    roles: { owner: "Owner", adult: "Adult", viewer: "Viewer" },
    members: "Members",
    people: "People profiles",
    peopleDescription:
      "Add profiles for anyone whose documents you’ll keep in this household.",
    peopleEmpty: "There are no people profiles yet.",
    invite: "Invite a member",
    inviteDescription: "Invitations are sent by email and expire after 7 days.",
    inviteSent: "Invitation sent.",
    inviteAlreadyMember: "That person is already a member.",
    inviteDeliveryError: "The invitation could not be sent. Try again.",
    changeRole: "Save role",
    removeMember: "Remove member",
    personName: "Display name",
    linkedMember: "Linked member",
    noLinkedMember: "No linked member",
    addPerson: "Add person",
    savePerson: "Save profile",
    personLinkConflict: "This member already has a linked profile.",
    forbidden: "You do not have permission to make this change.",
    acceptTitle: "Household invitation",
    acceptDescription:
      "Sign in with the email address that received the invitation, or create an account with that address.",
    accept: "Accept invitation",
    acceptInvalid: "This invitation has expired or has already been used.",
    acceptWrongEmail:
      "Sign in with the email address that received the invitation.",
    inviteEmail: {
      subject: "You’re invited to a Life Vault household",
      text: (name: string) =>
        `Join ${name} in Life Vault. This invitation expires in 7 days.`,
    },
  },
  status: {
    title: "Instance status",
    description:
      "Check whether Life Vault can reach its database and file storage.",
    database: "Database",
    storage: "File storage",
    ok: "Available",
    unavailable: "Unavailable",
    loading: "Checking connections…",
    error:
      "Life Vault could not load the status. Reload this page to try again.",
    refresh: "Refresh status",
  },
  notFound: {
    title: "Page not found",
    home: "Go to Life Vault",
  },
};
