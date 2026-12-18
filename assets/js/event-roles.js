// UI permissions mirror gp_team_permission. Database checks remain authoritative.
export const INVITABLE_ROLES = Object.freeze({
  "co-organiser": "Co-organiser",
  "registration-manager": "Registration manager",
  "programme-manager": "Programme manager",
  "gate-operator": "Gate operator",
  viewer: "Viewer"
});
export const ROLE_LABELS = Object.freeze({ owner: "Owner", admin: "Admin", ...INVITABLE_ROLES });
export const canInviteAs = role => Object.hasOwn(INVITABLE_ROLES, role);

const operations = ["read", "settings", "registrations", "passes", "programme", "gate", "team"];
const fullAccess = [...operations, "administer"];
const permissions = {
  owner: fullAccess,
  admin: fullAccess,
  "co-organiser": operations,
  "registration-manager": ["read", "registrations", "passes"],
  "programme-manager": ["read", "programme"],
  "gate-operator": ["read", "gate"],
  viewer: ["read"]
};
export function hasEventPermission(role, permission) {
  return Object.hasOwn(permissions, role) && permissions[role].includes(permission);
}
