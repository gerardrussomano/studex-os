/** An expected problem shown to the user. `message` is an i18n key. */
export class UserError extends Error {
  constructor(
    key: string,
    readonly field?: string,
  ) {
    super(key);
    this.name = "UserError";
  }
}
