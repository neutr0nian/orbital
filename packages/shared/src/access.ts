/** Public access response. Database column names and Date values do not cross this boundary. */
export type AccessBudget = {
  orbChats: number;
  orbMessages: number;
  pages: number;
};
type AccessBase = {
  admin: boolean;
  demoTeamId: string | null;
  requiresPasswordChange: boolean;
  disabled: boolean;
  features: { teams: boolean; calls: boolean; administration: boolean };
};
export type PlatformAccess = AccessBase &
  (
    | { kind: "member"; expiresAt: null; limits: null; usage: null }
    | {
        kind: "guest";
        expiresAt: string;
        limits: AccessBudget;
        usage: AccessBudget;
      }
  );
