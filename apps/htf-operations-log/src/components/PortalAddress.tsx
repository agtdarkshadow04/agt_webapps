/** A portal address: the glyphs for the eye, the code for screen readers, translation tools and copying (UI-14). */
export function PortalAddress({ code }: { code: string }) {
  return (
    <>
      <span className="log-glyphs"><span className="portal-glyphs" aria-hidden="true" translate="no">{code}</span></span>
      <span className="portal-code-value">{code}</span>
    </>
  );
}
