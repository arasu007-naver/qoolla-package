/**
 * Zero-dependency Markdown + LaTeX -> MathJaxWrapper HTML converter.
 * Safe for React Native, Next.js browser clients, and Node.js servers.
 *
 * Non-inline (block) image width rules:
 * - body (concept/problem body): width:960px
 * - solution (solution/answer): width:420px
 * - inline image (embedded mid-sentence): no forced width
 */
export type ImageWidthRole = "body" | "solution";
export declare const BLOCK_IMAGE_WIDTH_PX: Record<ImageWidthRole, number>;
export type MathJaxHtmlOptions = {
    /** Image width role for non-inline images (default: "body") */
    imageRole?: ImageWidthRole;
    /** Preserve single newlines inside paragraphs as `<br />` (default: true) */
    preserveLineBreaks?: boolean;
};
/**
 * Encode unencoded parentheses `(` `)` inside Markdown HTTP(S) image URLs to `%28` / `%29`.
 */
export declare function encodeMarkdownImageUrls(md: string): string;
/**
 * Sanitize TeX math content for safe MathJax rendering inside HTML:
 * - `\lcm{...}` -> `\underline{\big|\,...}`
 * - `\left<` / `\right>` -> `\left\langle ` / `\right\rangle `
 * - `<` / `>` -> `\lt ` / `\gt ` (prevents HTML parsers from swallowing `<b`, `<x`, etc.)
 */
export declare function sanitizeTexForMathJax(tex: string): string;
/**
 * Normalize LaTeX math delimiters (`\[...\]` -> `$$...$$`, `\(...\)` -> `$...$` or `$$...$$`
 * for multi-line / `\begin{...}` environments) while leaving fenced code blocks and inline code untouched.
 */
export declare function normalizeLatexDelimitersForMarkdown(md: string): string;
/**
 * Preprocess Markdown source for MathJax HTML conversion:
 * - Strip Mathpix `\begin{figure}` / `\end{figure}` wrappers
 * - Encode parentheses in Markdown image URLs
 * - Strip 4+ space non-list indents outside fenced code blocks (avoids unintended `<pre>`)
 * - Isolate standalone Markdown images into their own paragraphs
 * - Expand `\lcm{...}` outside code blocks
 * - Normalize `$$...$$` display math blocks
 */
export declare function preprocessMarkdownForMathJax(md: string): string;
/**
 * Apply role-based standard widths to non-inline `<img>` tags in HTML:
 * - `body`: `width:960px;max-width:100%;height:auto;`
 * - `solution`: `width:420px;max-width:100%;height:auto;`
 * Inline images embedded mid-sentence are left untouched.
 */
export declare function applyNonInlineImageWidths(html: string, role?: ImageWidthRole): string;
/**
 * Replace residual Markdown image syntax (`![alt](url)`) inside HTML with `<img>` tags
 * and apply non-inline image width rules.
 */
export declare function replaceRawMarkdownImagesInHtml(html: string, role?: ImageWidthRole): string;
/**
 * Convert Markdown + LaTeX (or existing HTML containing raw LaTeX / Markdown images)
 * into MathJaxWrapper-compatible HTML with zero runtime dependencies.
 */
export declare function markdownToMathJaxHtml(md: string, opts?: MathJaxHtmlOptions): string;
/**
 * Lightweight inline HTML conversion for single-line titles / short answers
 * (strips outer `<div>...</div>` wrapper when output is a single block).
 */
export declare function markdownInlineToMathJaxHtml(md: string, opts?: MathJaxHtmlOptions): string;
