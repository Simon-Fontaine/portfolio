/** Inline Markdown renderer for cover letters: **bold**, *italic*, [text](url). */
const TOKEN = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)\s]+\))/g;

export function InlineMarkdown({ text }: { text: string }) {
  return (
    <>
      {text.split(TOKEN).map((part, index) => {
        const key = `${index}-${part}`;
        if (/^\*\*[^*]+\*\*$/.test(part)) {
          return (
            <strong key={key} className="font-bold">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (/^\*[^*]+\*$/.test(part)) {
          return (
            <em key={key} className="italic">
              {part.slice(1, -1)}
            </em>
          );
        }
        const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
        if (link) {
          return (
            <a key={key} href={link[2]} className="text-doc-ink underline">
              {link[1]}
            </a>
          );
        }
        return part;
      })}
    </>
  );
}
