/**
 * The tooltip a plugin's Toolbar command shows: its accessible name without the
 * Resource it names, so the tooltip is always contained in the name (UI-112).
 * A name that ends `… Resource <name>` loses that ending, and a dangling `of`
 * with it (`Replace image of Resource <name>` shows `Replace image`); any other
 * name is shown whole.
 */
export const railCommandTooltip = (label: string, name: string): string => {
  const ending = ` Resource ${name}`;
  if (!label.endsWith(ending)) return label;
  const verb = label.slice(0, -ending.length);
  return verb.endsWith(' of') ? verb.slice(0, -' of'.length) : verb;
};
