import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { DataTable } from "./DataTable";

/** Text of a parsed node, for sorting and export. */
const textOf = (node) =>
  node.type === "text" ? node.value : (node.children ?? []).map(textOf).join("");

const elements = (node, tag) =>
  (node.children ?? []).flatMap((child) =>
    child.type !== "element" ? [] : child.tagName === tag ? [child] : elements(child, tag),
  );

function Table({ node }) {
  const [head, ...body] = elements(node, "tr");
  if (!head) return null;
  const cells = (row) =>
    (row.children ?? []).filter((c) => c.type === "element").map((c) => textOf(c).trim());
  return <DataTable headers={cells(head)} rows={body.map(cells)} />;
}

/*
 * Answers can quote text stored in records, so nothing in them may load or open an outside address:
 * images are dropped and links are shown as text. Raw HTML is never rendered by react-markdown.
 */
const components = {
  table: Table,
  img: () => null,
  a: ({ children, href }) => (
    <span>
      {children}
      {href && !String(children).includes(href) ? ` (${href})` : ""}
    </span>
  ),
  p: (props) => <p className="my-1.5 first:mt-0 last:mb-0">{props.children}</p>,
  ul: (props) => <ul className="my-1.5 list-disc pl-5">{props.children}</ul>,
  ol: (props) => <ol className="my-1.5 list-decimal pl-5">{props.children}</ol>,
  h1: (props) => <h3 className="mt-2 mb-1 font-semibold">{props.children}</h3>,
  h2: (props) => <h3 className="mt-2 mb-1 font-semibold">{props.children}</h3>,
  h3: (props) => <h3 className="mt-2 mb-1 font-semibold">{props.children}</h3>,
  code: (props) => <code className="bg-muted rounded px-1 text-[0.85em]">{props.children}</code>,
};

export const Markdown = memo(function Markdown({ text }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {text}
    </ReactMarkdown>
  );
});
