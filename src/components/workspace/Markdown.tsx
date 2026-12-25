import React from "react";

/**
 * Tiny, dependency-free markdown renderer for descriptions and comments.
 * Builds React nodes (never dangerouslySetInnerHTML) so user content cannot inject HTML.
 */

function safeUrl(raw: string): string | null {
  try {
    const url = new URL(raw, "https://example.invalid");
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|@[\w.+-]+(?:@[\w.-]+\.\w+)?)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-i${index++}`;

    if (token.startsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`")) {
      nodes.push(
        <code key={key} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-rose-700">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      const href = linkMatch ? safeUrl(linkMatch[2]) : null;
      if (linkMatch && href) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 underline underline-offset-2 hover:text-indigo-800"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("@")) {
      nodes.push(
        <span key={key} className="rounded bg-indigo-50 px-1 py-0.5 font-medium text-indigo-700">
          {token}
        </span>
      );
    } else {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export default function Markdown({ content }: { content: string }) {
  if (!content || !content.trim()) {
    return <p className="text-sm italic text-slate-400">No description provided.</p>;
  }

  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  let code: string[] = [];
  let inCode = false;

  const flushList = () => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`} className="my-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
        {list.map((item, i) => (
          <li key={i}>{renderInline(item, `l${blocks.length}-${i}`)}</li>
        ))}
      </ul>
    );
    list = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      if (inCode) {
        blocks.push(
          <pre
            key={`code-${blocks.length}`}
            className="my-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100"
          >
            <code>{code.join("\n")}</code>
          </pre>
        );
        code = [];
        inCode = false;
      } else {
        flushList();
        inCode = true;
      }
      continue;
    }

    if (inCode) {
      code.push(line);
      continue;
    }

    const listMatch = line.match(/^\s*[-*]\s+(.*)$/);
    if (listMatch) {
      list.push(listMatch[1]);
      continue;
    }
    flushList();

    if (!line.trim()) continue;

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const size =
        level === 1 ? "text-lg" : level === 2 ? "text-base" : "text-sm";
      blocks.push(
        <p key={`h-${blocks.length}`} className={`mt-3 mb-1 font-bold text-slate-900 ${size}`}>
          {renderInline(heading[2], `h${blocks.length}`)}
        </p>
      );
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      blocks.push(
        <blockquote
          key={`q-${blocks.length}`}
          className="my-2 border-l-2 border-slate-300 pl-3 text-sm italic text-slate-600"
        >
          {renderInline(line.replace(/^\s*>\s?/, ""), `q${blocks.length}`)}
        </blockquote>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${blocks.length}`} className="my-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
        {renderInline(line, `p${blocks.length}`)}
      </p>
    );
  }

  if (inCode && code.length) {
    blocks.push(
      <pre key="code-last" className="my-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
        <code>{code.join("\n")}</code>
      </pre>
    );
  }
  flushList();

  return <div>{blocks}</div>;
}
