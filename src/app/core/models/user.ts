export interface User {
  id: string;
  name: string;
  email: string;
  /** Present after Cognito email confirmation (doc/api-reference.md Shared Types). */
  emailVerified?: boolean;
}
