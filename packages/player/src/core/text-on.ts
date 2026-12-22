/** An 8-bit sRGB channel as linear light. */
function linear(channel: number): number {
  const value = channel / 255;
  // 10 is the last 8-bit step on the curve's straight part.
  return channel <= 10 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/**
 * Black or white, whichever reads better on `color`: a computed `rgb()` or `rgba()` colour (WCAG
 * relative luminance). Null when it is not one, so the stylesheet's own text colour stays.
 */
export function textOn(color: string): "#000000" | "#ffffff" | null {
  const channels = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(color.trim());
  if (!channels) return null;
  const [red = 0, green = 0, blue = 0] = channels.slice(1).map(Number);
  const luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
  return luminance > 0.179 ? "#000000" : "#ffffff";
}
