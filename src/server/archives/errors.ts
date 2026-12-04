export class ArchiveError extends Error {
  constructor(
    readonly reason: "invalidArchive" | "householdNotEmpty" | "forbidden",
  ) {
    super(reason);
  }
}
