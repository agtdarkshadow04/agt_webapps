/** Text without Markdown, in paragraphs, looking like the text of an article. */
export function PlainText({ children }: { children: string }) {
  return (
    <div className="article-text">
      {children.trim().split(/\n\s*\n/).map((paragraph, index) => <p key={index} className="plain-paragraph">{paragraph}</p>)}
    </div>
  );
}
