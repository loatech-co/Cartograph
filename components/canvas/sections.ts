/** Section color tags. Hues avoid the accent so sections never read as "selected". */
const PALETTE = [
  { name: "teal", fg: "#0f8a7e", bg: "color-mix(in srgb, #0f8a7e 12%, transparent)" },
  { name: "amber", fg: "#b26b00", bg: "color-mix(in srgb, #d98a00 14%, transparent)" },
  { name: "rose", fg: "#c23a64", bg: "color-mix(in srgb, #c23a64 12%, transparent)" },
  { name: "sky", fg: "#1a7fc1", bg: "color-mix(in srgb, #1a7fc1 12%, transparent)" },
  { name: "lime", fg: "#4d8a10", bg: "color-mix(in srgb, #5b9e18 14%, transparent)" },
  { name: "slate", fg: "#55606e", bg: "color-mix(in srgb, #55606e 14%, transparent)" },
  { name: "orange", fg: "#c2531a", bg: "color-mix(in srgb, #c2531a 12%, transparent)" },
  { name: "cyan", fg: "#0e8aa8", bg: "color-mix(in srgb, #0e8aa8 12%, transparent)" },
];

export function sectionColor(section: string | null | undefined) {
  if (!section) return null;
  let h = 0;
  for (const ch of section.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
