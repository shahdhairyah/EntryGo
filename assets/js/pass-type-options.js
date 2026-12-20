// Exact event-scoped pass type labels shared by the filter and editor.
// Do not infer a category from an attendee name: custom labels are authoritative.
export function passTypeOptions(catalog = [], passes = []) {
  const labels = new Map();
  for (const item of catalog) {
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    if (name && !labels.has(name)) labels.set(name, { name, active: item.is_active !== false, archived: false });
  }
  for (const pass of passes) {
    const name = typeof pass?.tier === "string" && pass.tier.trim() ? pass.tier.trim() : "Standard";
    if (!labels.has(name)) labels.set(name, { name, active: false, archived: true });
  }
  return [...labels.values()];
}
export function passHasType(pass, selected) {
  if (!selected || selected === "all") return true;
  const actual = typeof pass?.tier === "string" && pass.tier.trim() ? pass.tier.trim() : "Standard";
  return actual === selected;
}
