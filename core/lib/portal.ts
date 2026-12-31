/** The portal address in `value`, exactly 12 hexadecimal digits after trimming and uppercasing, or null. */
export function portalAddressOf(value: string): string | null {
  const address = value.trim().toUpperCase();
  return /^[0-9A-F]{12}$/.test(address) ? address : null;
}
