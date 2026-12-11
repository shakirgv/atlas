"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extensions";
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, Redo2, Strikethrough, Undo2, Unlink } from "lucide-react";
import { cn } from "@/lib/utils";

/** Matches the typography of the read-only <Markdown> view, so text looks the same while writing. */
const proseClass =
  "text-[15px] leading-relaxed text-ink/90 [&_a]:text-accent [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-accent [&_blockquote]:pl-3 [&_blockquote]:italic [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1 [&_h1]:mt-4 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_li_p]:my-0 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_p.is-editor-empty:first-child]:before:pointer-events-none [&_p.is-editor-empty:first-child]:before:float-left [&_p.is-editor-empty:first-child]:before:h-0 [&_p.is-editor-empty:first-child]:before:text-muted/80 [&_p.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]";

type Props = {
  /** Markdown. The editor shows it formatted and hands markdown back. */
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  ariaLabel: string;
  id?: string;
  autoFocus?: boolean;
  onBlur?: () => void;
  className?: string;
  /** Classes for the writing area, such as a min-height. */
  contentClassName?: string;
};

/**
 * A simple formatted-text editor: bold, italic, strikethrough, two heading sizes,
 * bullet and numbered lists, quotes, links, undo and redo. Text is stored as
 * markdown, so everything that shows it (cards, journal PDF, shares) keeps working.
 */
export function RichTextEditor({ value, onChange, placeholder, ariaLabel, id, autoFocus, onBlur, className, contentClassName }: Props) {
  const last = useRef(value);
  const onChangeRef = useRef(onChange);
  const onBlurRef = useRef(onBlur);
  useEffect(() => {
    onChangeRef.current = onChange;
    onBlurRef.current = onBlur;
  });

  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        underline: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Markdown,
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        "aria-label": ariaLabel,
        "aria-multiline": "true",
        role: "textbox",
        class: cn("min-h-20 outline-none", proseClass, contentClassName),
      },
    },
    onUpdate: ({ editor }) => {
      const md = editor.isEmpty ? "" : editor.getMarkdown().trim();
      last.current = md;
      onChangeRef.current(md);
    },
    onBlur: () => onBlurRef.current?.(),
  });

  // Text set from outside (a form reset, a template) replaces what is shown.
  useEffect(() => {
    if (!editor || value === last.current) return;
    last.current = value;
    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor | null }) {
  const t = useTranslations();
  const [linking, setLinking] = useState<string | null>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            strike: e.isActive("strike"),
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            link: e.isActive("link"),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });
  if (!editor || !state) return <div className="h-8" aria-hidden />;

  const chain = () => editor.chain().focus();
  const applyLink = () => {
    const url = (linking ?? "").trim();
    if (url) chain().extendMarkRange("link").setLink({ href: /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}` }).run();
    else chain().extendMarkRange("link").unsetLink().run();
    setLinking(null);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div role="toolbar" aria-label={t("textEditor.toolbar")} className="-mx-1 flex items-center gap-0.5 overflow-x-auto px-1 [scrollbar-width:none]">
        <Btn label={t("textEditor.bold")} active={state.bold} onClick={() => chain().toggleBold().run()}>
          <Bold />
        </Btn>
        <Btn label={t("textEditor.italic")} active={state.italic} onClick={() => chain().toggleItalic().run()}>
          <Italic />
        </Btn>
        <Btn label={t("textEditor.strikethrough")} active={state.strike} onClick={() => chain().toggleStrike().run()}>
          <Strikethrough />
        </Btn>
        <Sep />
        <Btn label={t("textEditor.heading")} active={state.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
          <Heading2 />
        </Btn>
        <Btn label={t("textEditor.subheading")} active={state.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
          <Heading3 />
        </Btn>
        <Sep />
        <Btn label={t("textEditor.bulletList")} active={state.bullet} onClick={() => chain().toggleBulletList().run()}>
          <List />
        </Btn>
        <Btn label={t("textEditor.numberedList")} active={state.ordered} onClick={() => chain().toggleOrderedList().run()}>
          <ListOrdered />
        </Btn>
        <Btn label={t("textEditor.quote")} active={state.quote} onClick={() => chain().toggleBlockquote().run()}>
          <Quote />
        </Btn>
        <Sep />
        {state.link ? (
          <Btn label={t("textEditor.removeLink")} active onClick={() => chain().extendMarkRange("link").unsetLink().run()}>
            <Unlink />
          </Btn>
        ) : (
          <Btn label={t("textEditor.addLink")} active={linking !== null} onClick={() => setLinking(linking === null ? "" : null)}>
            <Link2 />
          </Btn>
        )}
        <Sep />
        <Btn label={t("common.undo")} disabled={!state.canUndo} onClick={() => chain().undo().run()}>
          <Undo2 />
        </Btn>
        <Btn label={t("textEditor.redo")} disabled={!state.canRedo} onClick={() => chain().redo().run()}>
          <Redo2 />
        </Btn>
      </div>
      {linking !== null && (
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            type="url"
            inputMode="url"
            value={linking}
            onChange={(e) => setLinking(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setLinking(null);
                editor.commands.focus();
              }
            }}
            placeholder={t("textEditor.linkPlaceholder")}
            aria-label={t("textEditor.linkAddress")}
            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-sm outline-none focus-visible:border-accent max-md:text-base"
          />
          <button type="button" onClick={applyLink} className="h-8 rounded-lg px-2.5 text-sm font-medium text-accent hover:bg-ink/5">
            {t("common.apply")}
          </button>
          <button type="button" onClick={() => setLinking(null)} className="h-8 rounded-lg px-2.5 text-sm text-muted hover:bg-ink/5">
            {t("common.cancel")}
          </button>
        </div>
      )}
    </div>
  );
}

function Btn({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      // Keep the text selection while clicking a button.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-ink/5 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent [&_svg]:size-4",
        active && "bg-ink/10 text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Sep() {
  return <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />;
}
