/** An 8-bit sRGB channel as linear light. */
function linear(channel: number): number {
  const value = channel / 255;
  // 10 is the last 8-bit step on the curve's straight part.
  return channel <= 10 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** The red, green and blue of a `#rrggbb`, `rgb()` or `rgba()` colour. */
function channelsOf(color: string): number[] | null {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (hex) return hex.slice(1).map((channel) => Number.parseInt(channel, 16));
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(color);
  return rgb ? rgb.slice(1).map(Number) : null;
}

/**
 * Black or white, whichever reads better on `color`: a `#rrggbb` or computed `rgb()` colour (WCAG
 * relative luminance). Null when it is neither, so the stylesheet's own text colour stays.
 */
export function textOn(color: string): "#000000" | "#ffffff" | null {
  const channels = channelsOf(color.trim());
  if (!channels) return null;
  const [red = 0, green = 0, blue = 0] = channels;
  const luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
  return luminance > 0.179 ? "#000000" : "#ffffff";
}
