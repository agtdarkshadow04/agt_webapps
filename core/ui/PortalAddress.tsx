import { portalAddressOf } from '../lib/portal';

/**
 * A portal address: the glyphs for the eye, the code for screen readers, translation tools and copying (UI-14). Anything
 * else that somebody wrote in its place is text: the glyph font would turn it into an address that does not exist.
 */
export function PortalAddress({ code }: { code: string }) {
  const address = portalAddressOf(code);
  if (!address) return <>{code}</>;
  return (
    <>
      <span className="portal-address"><span className="portal-glyphs" aria-hidden="true" translate="no">{address}</span></span>
      <span className="portal-code-value">{address}</span>
    </>
  );
}
