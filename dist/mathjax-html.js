"use strict";
/**
 * Zero-dependency Markdown + LaTeX -> MathJaxWrapper HTML converter.
 * Safe for React Native, Next.js browser clients, and Node.js servers.
 *
 * Non-inline (block) image width rules:
 * - body (concept/problem body): width:960px
 * - solution (solution/answer): width:420px
 * - inline image (embedded mid-sentence): no forced width
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.BLOCK_IMAGE_WIDTH_PX = void 0;
exports.encodeMarkdownImageUrls = encodeMarkdownImageUrls;
exports.sanitizeTexForMathJax = sanitizeTexForMathJax;
exports.normalizeLatexDelimitersForMarkdown = normalizeLatexDelimitersForMarkdown;
exports.preprocessMarkdownForMathJax = preprocessMarkdownForMathJax;
exports.applyNonInlineImageWidths = applyNonInlineImageWidths;
exports.replaceRawMarkdownImagesInHtml = replaceRawMarkdownImagesInHtml;
exports.markdownToMathJaxHtml = markdownToMathJaxHtml;
exports.markdownInlineToMathJaxHtml = markdownInlineToMathJaxHtml;
exports.BLOCK_IMAGE_WIDTH_PX = {
    body: 960,
    solution: 420,
};
// Replace `\macro{...}` with balanced brace matching (nested-brace safe).
function replaceUnaryMacro(src, macro, build) {
    const token = `\\${macro}`;
    let out = "";
    let i = 0;
    while (i < src.length) {
        const idx = src.indexOf(token, i);
        if (idx === -1) {
            out += src.slice(i);
            break;
        }
        const nextChar = src[idx + token.length];
        if (nextChar && /[a-zA-Z]/.test(nextChar)) {
            out += src.slice(i, idx + token.length);
            i = idx + token.length;
            continue;
        }
        out += src.slice(i, idx);
        let j = idx + token.length;
        while (j < src.length && /\s/.test(src[j]))
            j++;
        if (src[j] !== "{") {
            out += token;
            i = idx + token.length;
            continue;
        }
        let depth = 0;
        const start = j + 1;
        let end = -1;
        for (let k = j; k < src.length; k++) {
            if (src[k] === "\\" && k + 1 < src.length) {
                k++;
                continue;
            }
            if (src[k] === "{")
                depth++;
            else if (src[k] === "}") {
                depth--;
                if (depth === 0) {
                    end = k;
                    break;
                }
            }
        }
        if (end === -1) {
            out += src.slice(idx);
            break;
        }
        out += build(src.slice(start, end));
        i = end + 1;
    }
    return out;
}
function isEscaped(src, pos) {
    let bs = 0;
    for (let k = pos - 1; k >= 0 && src[k] === "\\"; k--) {
        bs++;
    }
    return bs % 2 === 1;
}
function escapeHtmlText(text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeHtmlAttr(value) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}
function escapeAmpForHtml(tex) {
    return tex.replace(/&/g, "&amp;");
}
function decodeBasicHtmlEntities(s) {
    return s
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .replace(/&#x27;/gi, "'")
        .replace(/&#39;/g, "'");
}
/**
 * Split text into alternating [non-code, code, non-code, ...] segments
 * preserving fenced code blocks (``` / ~~~) and inline code spans (`...`).
 */
function splitOutsideCode(src) {
    const segments = [];
    let buf = "";
    let i = 0;
    while (i < src.length) {
        // Check fenced code block at line start
        if (i === 0 || src[i - 1] === "\n") {
            const rest = src.slice(i);
            const fenceMatch = rest.match(/^[ \t]{0,3}(`{3,}|~{3,})([^\n]*)/);
            if (fenceMatch) {
                const fence = fenceMatch[1];
                const fenceChar = fence[0];
                const info = fenceMatch[2];
                // CommonMark: backtick fence info string must not contain backticks
                if (fenceChar === "~" || !info.includes("`")) {
                    if (buf) {
                        segments.push(buf);
                        buf = "";
                    }
                    else if (segments.length % 2 === 0) {
                        segments.push("");
                    }
                    const lineEnd = src.indexOf("\n", i);
                    if (lineEnd === -1) {
                        segments.push(src.slice(i));
                        i = src.length;
                        continue;
                    }
                    let scan = lineEnd + 1;
                    let closeEnd = src.length;
                    const closeRe = new RegExp(`^[ \\t]{0,3}${fenceChar}{${fence.length},}[ \\t]*$`);
                    while (scan <= src.length) {
                        const nl = src.indexOf("\n", scan);
                        const line = nl === -1 ? src.slice(scan) : src.slice(scan, nl);
                        if (closeRe.test(line)) {
                            closeEnd = nl === -1 ? src.length : nl + 1;
                            break;
                        }
                        if (nl === -1)
                            break;
                        scan = nl + 1;
                    }
                    segments.push(src.slice(i, closeEnd));
                    i = closeEnd;
                    continue;
                }
            }
        }
        // Check inline code span
        if (src[i] === "`" && !isEscaped(src, i)) {
            let tickLen = 0;
            while (i + tickLen < src.length && src[i + tickLen] === "`")
                tickLen++;
            let k = i + tickLen;
            let foundEnd = -1;
            while (k < src.length) {
                if (src[k] === "\n" && src[k + 1] === "\n")
                    break;
                if (src[k] === "`") {
                    let run = 0;
                    while (k + run < src.length && src[k + run] === "`")
                        run++;
                    if (run === tickLen) {
                        foundEnd = k + run;
                        break;
                    }
                    k += run;
                    continue;
                }
                k++;
            }
            if (foundEnd !== -1) {
                segments.push(buf);
                buf = "";
                segments.push(src.slice(i, foundEnd));
                i = foundEnd;
                continue;
            }
            buf += src.slice(i, i + tickLen);
            i += tickLen;
            continue;
        }
        buf += src[i];
        i++;
    }
    segments.push(buf);
    return segments;
}
/**
 * Encode unencoded parentheses `(` `)` inside Markdown HTTP(S) image URLs to `%28` / `%29`.
 */
function encodeMarkdownImageUrls(md) {
    const src = String(md ?? "");
    let out = "";
    let i = 0;
    while (i < src.length) {
        const bang = src.indexOf("![", i);
        if (bang === -1) {
            out += src.slice(i);
            break;
        }
        const closeBracket = src.indexOf("]", bang + 2);
        if (closeBracket === -1 || src[closeBracket + 1] !== "(") {
            out += src.slice(i, bang + 2);
            i = bang + 2;
            continue;
        }
        const urlStart = closeBracket + 2;
        if (!/^https?:\/\//i.test(src.slice(urlStart, urlStart + 10))) {
            out += src.slice(i, urlStart);
            i = urlStart;
            continue;
        }
        let depth = 1;
        let k = urlStart;
        let urlEnd = -1;
        while (k < src.length) {
            const ch = src[k];
            if (ch === "\n" || ch === "\r")
                break;
            if (ch === "(")
                depth++;
            else if (ch === ")") {
                depth--;
                if (depth === 0) {
                    urlEnd = k;
                    break;
                }
            }
            k++;
        }
        if (urlEnd === -1) {
            out += src.slice(i, urlStart);
            i = urlStart;
            continue;
        }
        const rawUrl = src.slice(urlStart, urlEnd);
        const encodedUrl = rawUrl.replace(/\(/g, "%28").replace(/\)/g, "%29");
        out += src.slice(i, urlStart) + encodedUrl + ")";
        i = urlEnd + 1;
    }
    return out;
}
/**
 * Sanitize TeX math content for safe MathJax rendering inside HTML:
 * - `\lcm{...}` -> `\underline{\big|\,...}`
 * - `\left<` / `\right>` -> `\left\langle ` / `\right\rangle `
 * - `<` / `>` -> `\lt ` / `\gt ` (prevents HTML parsers from swallowing `<b`, `<x`, etc.)
 */
function sanitizeTexForMathJax(tex) {
    let s = String(tex ?? "");
    s = replaceUnaryMacro(s, "lcm", (arg) => `\\underline{\\big|\\,${arg}}`);
    s = s.replace(/\\left\s*</g, "\\left\\langle ").replace(/\\right\s*>/g, "\\right\\rangle ");
    s = s.replace(/</g, "\\lt ").replace(/>/g, "\\gt ");
    return s;
}
/**
 * Normalize LaTeX math delimiters (`\[...\]` -> `$$...$$`, `\(...\)` -> `$...$` or `$$...$$`
 * for multi-line / `\begin{...}` environments) while leaving fenced code blocks and inline code untouched.
 */
function normalizeLatexDelimitersForMarkdown(md) {
    const normalized = String(md ?? "").replace(/\r\n?/g, "\n");
    const segments = splitOutsideCode(normalized);
    return segments
        .map((seg, idx) => {
        if (idx % 2 === 1)
            return seg;
        let out = seg;
        // Display math: \[ ... \] -> $$\n...\n$$
        out = out.replace(/\\\[([\s\S]*?)\\\]/g, (_m, body) => {
            const inner = body.trim();
            return `\n\n$$\n${inner}\n$$\n\n`;
        });
        // Inline math: \( ... \) -> $...$ (promote multi-line or \begin{...} to $$...$$)
        out = out.replace(/\\\(([\s\S]*?)\\\)/g, (_m, body) => {
            const inner = body.trim();
            if (inner.includes("\n") || /\\begin\{/.test(inner)) {
                return `\n\n$$\n${inner}\n$$\n\n`;
            }
            return `$${inner}$`;
        });
        return out;
    })
        .join("");
}
function normalizeDisplayMathBlocks(src) {
    const segments = splitOutsideCode(src);
    return segments
        .map((seg, idx) => {
        if (idx % 2 === 1)
            return seg;
        let out = "";
        let i = 0;
        while (i < seg.length) {
            let open = -1;
            for (let k = i; k < seg.length - 1; k++) {
                if (seg[k] === "$" && seg[k + 1] === "$" && !isEscaped(seg, k)) {
                    open = k;
                    break;
                }
            }
            if (open === -1) {
                out += seg.slice(i);
                break;
            }
            let close = -1;
            for (let k = open + 2; k < seg.length - 1; k++) {
                if (seg[k] === "$" && seg[k + 1] === "$" && !isEscaped(seg, k)) {
                    close = k;
                    break;
                }
            }
            if (close === -1) {
                out += seg.slice(i);
                break;
            }
            const before = seg.slice(i, open);
            const body = seg
                .slice(open + 2, close)
                .replace(/\n[ \t]*\n+/g, "\n")
                .trim();
            const trimmedBefore = before.replace(/[ \t]+$/, "");
            const prefixSep = trimmedBefore.length === 0 || trimmedBefore.endsWith("\n\n")
                ? ""
                : trimmedBefore.endsWith("\n")
                    ? "\n"
                    : "\n\n";
            out += `${trimmedBefore}${prefixSep}$$\n${body}\n$$`;
            const afterChar = seg[close + 2];
            if (afterChar !== undefined && afterChar !== "\n") {
                out += "\n\n";
            }
            else if (afterChar === "\n" && seg[close + 3] !== "\n" && seg[close + 3] !== undefined) {
                out += "\n";
            }
            i = close + 2;
        }
        return out;
    })
        .join("");
}
/**
 * Preprocess Markdown source for MathJax HTML conversion:
 * - Strip Mathpix `\begin{figure}` / `\end{figure}` wrappers
 * - Encode parentheses in Markdown image URLs
 * - Strip 4+ space non-list indents outside fenced code blocks (avoids unintended `<pre>`)
 * - Isolate standalone Markdown images into their own paragraphs
 * - Expand `\lcm{...}` outside code blocks
 * - Normalize `$$...$$` display math blocks
 */
function preprocessMarkdownForMathJax(md) {
    const normalized = String(md ?? "").replace(/\r\n?/g, "\n");
    const segments = splitOutsideCode(normalized);
    const processed = segments
        .map((seg, idx) => {
        if (idx % 2 === 1)
            return seg;
        let s = seg;
        s = s.replace(/^\s*\\begin\{figure\}(?:\[[^\]]*\])?\s*$/gm, "");
        s = s.replace(/^\s*\\end\{figure\}\s*$/gm, "");
        s = s.replace(/\\begin\{figure\}(?:\[[^\]]*\])?/g, "").replace(/\\end\{figure\}/g, "");
        s = encodeMarkdownImageUrls(s);
        s = s
            .split("\n")
            .map((line) => {
            if (/^[ \t]{4,}(?![-*+]\s|\d+\.\s)/.test(line)) {
                return line.replace(/^[ \t]+/, "");
            }
            return line;
        })
            .join("\n");
        // Isolate standalone Markdown images on their own line into separate paragraphs
        s = s.replace(/^[ \t]*(!\[[^\]]*\]\(https?:\/\/[^)\s]+\))[ \t]*$/gm, "\n\n$1\n\n");
        s = replaceUnaryMacro(s, "lcm", (arg) => `\\underline{\\big|\\,${arg}}`);
        return s;
    })
        .join("");
    return normalizeDisplayMathBlocks(processed).trim();
}
// Determine whether an `<img>` tag is embedded inline mid-sentence (text directly before AND after on same line).
function isInlineImgInHtml(html, matchStart, matchEnd, tag) {
    if (/\bdata-inline\s*=\s*["']?true["']?/i.test(tag))
        return true;
    if (/\bclass\s*=\s*["'][^"']*\binline\b[^"']*["']/i.test(tag))
        return true;
    const before = html.slice(Math.max(0, matchStart - 120), matchStart);
    const after = html.slice(matchEnd, Math.min(html.length, matchEnd + 120));
    const beforeTrim = before.replace(/[ \t]+$/, "");
    const hasBlockBefore = beforeTrim.length === 0 ||
        /\n$/.test(beforeTrim) ||
        /<\/?(?:div|p|br|hr|figure|section|article|td|th|li)\b[^>]*>$/i.test(beforeTrim);
    const afterTrim = after.replace(/^[ \t]+/, "");
    const hasBlockAfter = afterTrim.length === 0 ||
        /^\n/.test(afterTrim) ||
        /^<\/?(?:div|p|br|hr|figure|section|article|td|th|li)\b[^>]*>/i.test(afterTrim);
    return !hasBlockBefore && !hasBlockAfter;
}
function setImgBlockWidth(tag, widthPx) {
    const widthDecl = `width:${widthPx}px;max-width:100%;height:auto;`;
    if (/\bstyle\s*=\s*"([^"]*)"/i.test(tag)) {
        return tag.replace(/\bstyle\s*=\s*"([^"]*)"/i, (_m, existing) => {
            const cleaned = existing
                .replace(/\b(?:max-)?width\s*:[^;"]*;?/gi, "")
                .replace(/\bheight\s*:[^;"]*;?/gi, "")
                .trim();
            const merged = cleaned ? `${widthDecl}${cleaned.endsWith(";") ? cleaned : `${cleaned};`}` : widthDecl;
            return `style="${merged}"`;
        });
    }
    if (/\bstyle\s*=\s*'([^']*)'/i.test(tag)) {
        return tag.replace(/\bstyle\s*=\s*'([^']*)'/i, (_m, existing) => {
            const cleaned = existing
                .replace(/\b(?:max-)?width\s*:[^;']*;?/gi, "")
                .replace(/\bheight\s*:[^;']*;?/gi, "")
                .trim();
            const merged = cleaned ? `${widthDecl}${cleaned.endsWith(";") ? cleaned : `${cleaned};`}` : widthDecl;
            return `style="${merged}"`;
        });
    }
    return tag.replace(/\/?>$/, (end) => ` style="${widthDecl}"${end}`);
}
/**
 * Apply role-based standard widths to non-inline `<img>` tags in HTML:
 * - `body`: `width:960px;max-width:100%;height:auto;`
 * - `solution`: `width:420px;max-width:100%;height:auto;`
 * Inline images embedded mid-sentence are left untouched.
 */
function applyNonInlineImageWidths(html, role = "body") {
    if (!html || !/<img\b/i.test(html))
        return html;
    const widthPx = exports.BLOCK_IMAGE_WIDTH_PX[role];
    const imgRe = /<img\b[^>]*>/gi;
    let out = "";
    let lastIndex = 0;
    let m;
    while ((m = imgRe.exec(html)) !== null) {
        out += html.slice(lastIndex, m.index);
        const tag = m[0];
        const end = m.index + tag.length;
        if (isInlineImgInHtml(html, m.index, end, tag)) {
            out += tag;
        }
        else {
            out += setImgBlockWidth(tag, widthPx);
        }
        lastIndex = end;
    }
    out += html.slice(lastIndex);
    return out;
}
/**
 * Replace residual Markdown image syntax (`![alt](url)`) inside HTML with `<img>` tags
 * and apply non-inline image width rules.
 */
function replaceRawMarkdownImagesInHtml(html, role = "body") {
    if (!html)
        return html;
    const encoded = encodeMarkdownImageUrls(html);
    const replaced = encoded.replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, (_m, alt, url) => {
        const safeAlt = alt.replace(/"/g, "&quot;");
        return `<img src="${url}" alt="${safeAlt}" />`;
    });
    return applyNonInlineImageWidths(replaced, role);
}
// Match real HTML block/img tags while avoiding false positives on TeX like `$0<p<1$...$q>0$`.
const EXISTING_HTML_BLOCK_RE = /<(?:div|p|br|img|table|thead|tbody|tr|td|th|ul|ol|li|hr)(?:\s+(?:[^<>"'$]|"[^"]*"|'[^']*')*|\s*\/?)>/i;
const REAL_HTML_TAG_IN_MATH_RE = /<\/[a-zA-Z][a-zA-Z0-9]*\s*>|<(?:div|p|br|img|table|thead|tbody|tr|td|th|ul|ol|li|hr|span|strong|em|a|code|pre|blockquote)(?:\s+(?:[^<>"'$]|"[^"]*"|'[^']*')*|\s*\/?)>/i;
function hasExistingHtmlBlock(src) {
    // Strip code blocks/spans and math spans so `<div>` inside code or `<p` inside `$0<p<1$` never triggers HTML mode.
    const outsideCode = splitOutsideCode(src)
        .filter((_seg, idx) => idx % 2 === 0)
        .join(" ");
    const withoutMath = outsideCode
        .replace(/\$\$[\s\S]*?\$\$/g, " ")
        .replace(/\\\[[\s\S]*?\\\]/g, " ")
        .replace(/\\\([\s\S]*?\\\)/g, " ")
        .replace(/\$(?:\\.|[^$\\\n])+\$/g, " ");
    return EXISTING_HTML_BLOCK_RE.test(withoutMath);
}
function sanitizeMathInExistingHtml(html, imageRole) {
    let out = html.replace(/\r\n?/g, "\n").trim();
    // Protect <code>...</code> and <pre>...</pre> from math rewriting
    const protectedCode = [];
    out = out.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>|<code\b[^>]*>[\s\S]*?<\/code>/gi, (m) => {
        const idx = protectedCode.length;
        protectedCode.push(m);
        return `\uE000QHC${idx}\uE001`;
    });
    // Normalize \[...\] and \(...\) to $$ / $ with TeX sanitization
    out = out.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => {
        const safe = escapeAmpForHtml(sanitizeTexForMathJax(decodeBasicHtmlEntities(inner.trim())));
        return `$$${safe}$$`;
    });
    out = out.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => {
        const trimmed = inner.trim();
        const safe = escapeAmpForHtml(sanitizeTexForMathJax(decodeBasicHtmlEntities(trimmed)));
        if (trimmed.includes("\n") || /\\begin\{/.test(trimmed)) {
            return `$$${safe}$$`;
        }
        return `$${safe}$`;
    });
    // Sanitize existing $$...$$ and $...$ spans
    out = out.replace(/(\$\$[\s\S]*?\$\$|\$(?:\\.|[^$\\\n])+\$)/g, (m) => {
        const isDisplay = m.startsWith("$$");
        const delim = isDisplay ? "$$" : "$";
        const inner = m.slice(delim.length, -delim.length);
        if (REAL_HTML_TAG_IN_MATH_RE.test(inner))
            return m;
        const decoded = decodeBasicHtmlEntities(inner);
        const safe = escapeAmpForHtml(sanitizeTexForMathJax(decoded));
        return `${delim}${safe}${delim}`;
    });
    // Escape stray backticks outside HTML tags (code/pre are already protected)
    out = out.replace(/(<[^>]+>)|`/g, (m, tag) => (tag ? tag : "&#96;"));
    // Restore protected code/pre blocks
    out = out.replace(/\uE000QHC(\d+)\uE001/g, (_m, idxStr) => protectedCode[Number(idxStr)] ?? "");
    return replaceRawMarkdownImagesInHtml(out, imageRole);
}
function createPlaceholderContext(src) {
    let open = "\uE000";
    let close = "\uE001";
    while (src.includes(open))
        open += "\uE002";
    while (src.includes(close))
        close += "\uE003";
    return {
        sentinelOpen: open,
        sentinelClose: close,
        blocks: [],
        inlines: [],
        brToken: `${open}QBR${close}`,
    };
}
function pushBlock(ctx, html) {
    const idx = ctx.blocks.length;
    ctx.blocks.push(html);
    return `${ctx.sentinelOpen}QB${idx}${ctx.sentinelClose}`;
}
function pushInline(ctx, html) {
    const idx = ctx.inlines.length;
    ctx.inlines.push(html);
    return `${ctx.sentinelOpen}QI${idx}${ctx.sentinelClose}`;
}
function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function restorePlaceholders(html, ctx) {
    const openEsc = escapeRegExp(ctx.sentinelOpen);
    const closeEsc = escapeRegExp(ctx.sentinelClose);
    const blockRe = new RegExp(`${openEsc}QB(\\d+)${closeEsc}`, "g");
    const inlineRe = new RegExp(`${openEsc}QI(\\d+)${closeEsc}`, "g");
    let out = html;
    for (let pass = 0; pass < 10; pass++) {
        const prev = out;
        out = out.replace(blockRe, (_m, i) => ctx.blocks[Number(i)] ?? "");
        out = out.replace(inlineRe, (_m, i) => ctx.inlines[Number(i)] ?? "");
        if (out === prev)
            break;
    }
    return out;
}
/**
 * Single-pass extractor protecting:
 * 1. Fenced code blocks (` ``` ` / `~~~`)
 * 2. Display math blocks (`$$...$$`)
 * 3. Inline code spans (`` `...` ``)
 * 4. Inline math spans (`$...$`)
 */
function extractCodeAndMath(src, ctx) {
    let out = "";
    let i = 0;
    while (i < src.length) {
        // 1. Fenced code block at start of line
        if (i === 0 || src[i - 1] === "\n") {
            const rest = src.slice(i);
            const fenceMatch = rest.match(/^[ \t]{0,3}(`{3,}|~{3,})([^\n]*)/);
            if (fenceMatch) {
                const fence = fenceMatch[1];
                const fenceChar = fence[0];
                const info = fenceMatch[2];
                if (fenceChar === "~" || !info.includes("`")) {
                    const lang = info.trim().split(/\s+/)[0] ?? "";
                    const firstNl = src.indexOf("\n", i);
                    let codeBody = "";
                    let closeEnd = src.length;
                    if (firstNl !== -1) {
                        let scan = firstNl + 1;
                        const closeRe = new RegExp(`^[ \\t]{0,3}${fenceChar}{${fence.length},}[ \\t]*$`);
                        const codeLines = [];
                        while (scan <= src.length) {
                            const nl = src.indexOf("\n", scan);
                            const line = nl === -1 ? src.slice(scan) : src.slice(scan, nl);
                            if (closeRe.test(line)) {
                                closeEnd = nl === -1 ? src.length : nl + 1;
                                break;
                            }
                            codeLines.push(line);
                            if (nl === -1) {
                                closeEnd = src.length;
                                break;
                            }
                            scan = nl + 1;
                        }
                        codeBody = codeLines.join("\n");
                    }
                    const classAttr = lang ? ` class="language-${escapeHtmlAttr(lang)}"` : "";
                    const blockHtml = `<pre><code${classAttr}>${escapeHtmlText(codeBody)}</code></pre>`;
                    const token = pushBlock(ctx, blockHtml);
                    out += `\n\n${token}\n\n`;
                    i = closeEnd;
                    continue;
                }
            }
        }
        // 2. Display math $$...$$
        if (src[i] === "$" && src[i + 1] === "$" && !isEscaped(src, i)) {
            let close = -1;
            for (let k = i + 2; k < src.length - 1; k++) {
                if (src[k] === "$" && src[k + 1] === "$" && !isEscaped(src, k)) {
                    close = k;
                    break;
                }
            }
            if (close !== -1) {
                const rawTex = src.slice(i + 2, close).trim();
                const safeTex = escapeAmpForHtml(sanitizeTexForMathJax(rawTex));
                // Determine if standalone block on its own lines
                let lineStart = i;
                while (lineStart > 0 && src[lineStart - 1] !== "\n")
                    lineStart--;
                const beforeOnLine = src.slice(lineStart, i);
                let lineEnd = close + 2;
                while (lineEnd < src.length && src[lineEnd] !== "\n")
                    lineEnd++;
                const afterOnLine = src.slice(close + 2, lineEnd);
                if (/^[ \t]*$/.test(beforeOnLine) && /^[ \t]*$/.test(afterOnLine)) {
                    const token = pushBlock(ctx, `<div>$$${safeTex}$$</div>`);
                    out += token;
                }
                else {
                    const token = pushInline(ctx, `$$${safeTex}$$`);
                    out += token;
                }
                i = close + 2;
                continue;
            }
        }
        // 3. Inline code span `...`
        if (src[i] === "`" && !isEscaped(src, i)) {
            let tickLen = 0;
            while (i + tickLen < src.length && src[i + tickLen] === "`")
                tickLen++;
            let k = i + tickLen;
            let foundStart = -1;
            while (k < src.length) {
                if (src[k] === "\n" && src[k + 1] === "\n")
                    break;
                if (src[k] === "`") {
                    let run = 0;
                    while (k + run < src.length && src[k + run] === "`")
                        run++;
                    if (run === tickLen) {
                        foundStart = k;
                        break;
                    }
                    k += run;
                    continue;
                }
                k++;
            }
            if (foundStart !== -1) {
                let codeContent = src.slice(i + tickLen, foundStart).replace(/\n/g, " ");
                if (codeContent.length >= 2 &&
                    codeContent.startsWith(" ") &&
                    codeContent.endsWith(" ") &&
                    codeContent.trim().length > 0) {
                    codeContent = codeContent.slice(1, -1);
                }
                const token = pushInline(ctx, `<code>${escapeHtmlText(codeContent)}</code>`);
                out += token;
                i = foundStart + tickLen;
                continue;
            }
            out += src.slice(i, i + tickLen);
            i += tickLen;
            continue;
        }
        // 4. Inline math $...$ (single line, non-empty)
        if (src[i] === "$" && src[i + 1] !== "$" && !isEscaped(src, i)) {
            let close = -1;
            for (let k = i + 1; k < src.length; k++) {
                if (src[k] === "\n")
                    break;
                if (src[k] === "\\" && k + 1 < src.length && src[k + 1] !== "\n") {
                    k++;
                    continue;
                }
                if (src[k] === "$") {
                    if (src[k + 1] === "$")
                        break;
                    close = k;
                    break;
                }
            }
            if (close !== -1) {
                const rawTex = src.slice(i + 1, close);
                if (rawTex.trim().length > 0) {
                    const safeTex = escapeAmpForHtml(sanitizeTexForMathJax(rawTex));
                    const token = pushInline(ctx, `$${safeTex}$`);
                    out += token;
                    i = close + 1;
                    continue;
                }
            }
        }
        out += src[i];
        i++;
    }
    return out;
}
function isSafeLinkUrl(url) {
    const trimmed = url.trim().toLowerCase();
    if (trimmed.startsWith("javascript:") || trimmed.startsWith("vbscript:") || trimmed.startsWith("data:text/html")) {
        return false;
    }
    return true;
}
function parseUrlAndTitle(rawDest) {
    const trimmed = rawDest.trim();
    // Match optional trailing title: url "title" or url 'title'
    const titleMatch = trimmed.match(/^(\S+)\s+(?:"([^"]*)"|'([^']*)')$/);
    if (titleMatch) {
        return { url: titleMatch[1], title: titleMatch[2] ?? titleMatch[3] ?? null };
    }
    return { url: trimmed, title: null };
}
function replaceMarkdownImagesAndLinks(text, ctx) {
    let out = "";
    let i = 0;
    while (i < text.length) {
        const isImage = text[i] === "!" && text[i + 1] === "[" && !isEscaped(text, i);
        const isLink = !isImage && text[i] === "[" && !isEscaped(text, i);
        if (isImage || isLink) {
            const bracketStart = isImage ? i + 1 : i;
            let depth = 0;
            let bracketEnd = -1;
            for (let k = bracketStart; k < text.length; k++) {
                if (text[k] === "\\" && k + 1 < text.length) {
                    k++;
                    continue;
                }
                if (text[k] === "[")
                    depth++;
                else if (text[k] === "]") {
                    depth--;
                    if (depth === 0) {
                        bracketEnd = k;
                        break;
                    }
                }
            }
            if (bracketEnd !== -1 && text[bracketEnd + 1] === "(") {
                let pDepth = 1;
                let pEnd = -1;
                for (let k = bracketEnd + 2; k < text.length; k++) {
                    const ch = text[k];
                    if (ch === "\n")
                        break;
                    if (ch === "\\" && k + 1 < text.length) {
                        k++;
                        continue;
                    }
                    if (ch === "(")
                        pDepth++;
                    else if (ch === ")") {
                        pDepth--;
                        if (pDepth === 0) {
                            pEnd = k;
                            break;
                        }
                    }
                }
                if (pEnd !== -1) {
                    const label = text.slice(bracketStart + 1, bracketEnd);
                    const rawDest = text.slice(bracketEnd + 2, pEnd);
                    const { url, title } = parseUrlAndTitle(rawDest);
                    if (url) {
                        if (isImage) {
                            const encodedUrl = /^https?:\/\//i.test(url)
                                ? url.replace(/\(/g, "%28").replace(/\)/g, "%29")
                                : url;
                            const titleAttr = title ? ` title="${escapeHtmlAttr(title)}"` : "";
                            const imgHtml = `<img src="${escapeHtmlAttr(encodedUrl)}" alt="${escapeHtmlAttr(label)}"${titleAttr} />`;
                            out += pushInline(ctx, imgHtml);
                            i = pEnd + 1;
                            continue;
                        }
                        else if (isSafeLinkUrl(url)) {
                            const innerHtml = renderInline(label, ctx);
                            const titleAttr = title ? ` title="${escapeHtmlAttr(title)}"` : "";
                            const linkHtml = `<a href="${escapeHtmlAttr(url)}"${titleAttr}>${innerHtml}</a>`;
                            out += pushInline(ctx, linkHtml);
                            i = pEnd + 1;
                            continue;
                        }
                    }
                }
            }
        }
        out += text[i];
        i++;
    }
    return out;
}
function renderInline(text, ctx) {
    // 1. Images and links (protected as inline placeholders so URLs aren't mangled)
    let s = replaceMarkdownImagesAndLinks(text, ctx);
    // 2. Autolinks: <https://...>
    s = s.replace(/<(https?:\/\/[^\s<>]+)>/gi, (_m, url) => {
        return pushInline(ctx, `<a href="${escapeHtmlAttr(url)}">${escapeHtmlText(url)}</a>`);
    });
    // 3. Protect backslash-escaped Markdown punctuation (keep `\$` untouched for MathJax processEscapes!)
    s = s.replace(/\\([\\`*_{}[\]()#+\-.!~|])/g, (_m, ch) => {
        const escaped = ch === "`" ? "&#96;" : escapeHtmlText(ch);
        return pushInline(ctx, escaped);
    });
    // 4. HTML-escape remaining plain prose (<, >, &)
    s = escapeHtmlText(s);
    // 5. Bold + italic (***...***)
    s = s.replace(/\*\*\*((?:(?!\*\*\*)[^\s])(?:(?:(?!\*\*\*)[\s\S])*?(?:(?!\*\*\*)[^\s]))?)\*\*\*/g, "<strong><em>$1</em></strong>");
    // 6. Bold (**...**)
    s = s.replace(/\*\*((?:(?!\*\*)[^\s])(?:(?:(?!\*\*)[\s\S])*?(?:(?!\*\*)[^\s]))?)\*\*/g, "<strong>$1</strong>");
    // 7. Bold (__...__ at non-word boundaries)
    s = s.replace(/(^|[^a-zA-Z0-9_])__((?:(?!__)[^\s])(?:(?:(?!__)[\s\S])*?(?:(?!__)[^\s]))?)__(?=$|[^a-zA-Z0-9_])/g, "$1<strong>$2</strong>");
    // 8. Strikethrough (~~...~~)
    s = s.replace(/~~((?:(?!~~)[^\s])(?:(?:(?!~~)[\s\S])*?(?:(?!~~)[^\s]))?)~~/g, "<del>$1</del>");
    // 9. Italic (*...*, avoiding ** and spaced operators like `2 * 3 * 4`)
    s = s.replace(/(^|[^*])\*((?:(?!\*)[^\s])(?:(?:(?!\*)[\s\S])*?(?:(?!\*)[^\s]))?)\*(?!\*)/g, "$1<em>$2</em>");
    // 10. Italic (_..._ at non-word boundaries, avoiding snake_case)
    s = s.replace(/(^|[^a-zA-Z0-9_])_((?:(?!_)[^\s])(?:(?:(?!_)[\s\S])*?(?:(?!_)[^\s]))?)_(?=$|[^a-zA-Z0-9_])/g, "$1<em>$2</em>");
    // 11. Escape any stray backticks outside code blocks
    s = s.replace(/`/g, "&#96;");
    // 12. Restore paragraph soft/hard line breaks
    if (s.includes(ctx.brToken)) {
        s = s.split(ctx.brToken).join("<br />");
    }
    return s;
}
const HR_LINE_RE = /^[ \t]{0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/;
const HEADING_LINE_RE = /^[ \t]{0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*#*$/;
const BLOCKQUOTE_LINE_RE = /^[ \t]{0,3}> ?(.*)$/;
const UL_ITEM_RE = /^([ \t]*)[-*+][ \t]+(.*)$/;
const OL_ITEM_RE = /^([ \t]*)(\d+)\.[ \t]+(.*)$/;
const TABLE_DELIM_RE = /^[ \t]*\|?[ \t]*:?-{1,}:?[ \t]*(?:\|[ \t]*:?-{1,}:?[ \t]*)+\|?[ \t]*$|^[ \t]*\|[ \t]*:?-{1,}:?[ \t]*\|[ \t]*$/;
function splitTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith("|"))
        trimmed = trimmed.slice(1);
    if (trimmed.endsWith("|") && !isEscaped(trimmed, trimmed.length - 1)) {
        trimmed = trimmed.slice(0, -1);
    }
    const cells = [];
    let cur = "";
    for (let i = 0; i < trimmed.length; i++) {
        if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
            cur += "|";
            i++;
            continue;
        }
        if (trimmed[i] === "|") {
            cells.push(cur.trim());
            cur = "";
            continue;
        }
        cur += trimmed[i];
    }
    cells.push(cur.trim());
    return cells;
}
function parseTableAlignments(delimLine) {
    return splitTableRow(delimLine).map((cell) => {
        const left = cell.startsWith(":");
        const right = cell.endsWith(":");
        if (left && right)
            return "center";
        if (right)
            return "right";
        if (left)
            return "left";
        return null;
    });
}
function isBlockPlaceholderLine(line, blockTokenLineRe) {
    return blockTokenLineRe.test(line);
}
function isTableStart(lines, idx) {
    if (idx + 1 >= lines.length)
        return false;
    const headerLine = lines[idx];
    const delimLine = lines[idx + 1];
    if (!headerLine.includes("|"))
        return false;
    if (!TABLE_DELIM_RE.test(delimLine))
        return false;
    const headerCells = splitTableRow(headerLine);
    const delimCells = splitTableRow(delimLine);
    return headerCells.length > 0 && headerCells.length === delimCells.length;
}
function isBlockStarter(lines, idx, blockTokenLineRe) {
    const line = lines[idx];
    if (!line.trim())
        return true;
    if (isBlockPlaceholderLine(line, blockTokenLineRe))
        return true;
    if (HR_LINE_RE.test(line))
        return true;
    if (HEADING_LINE_RE.test(line))
        return true;
    if (BLOCKQUOTE_LINE_RE.test(line))
        return true;
    if (UL_ITEM_RE.test(line))
        return true;
    if (OL_ITEM_RE.test(line))
        return true;
    if (isTableStart(lines, idx))
        return true;
    return false;
}
function joinParagraphLines(lines, preserveLineBreaks, ctx) {
    if (lines.length === 1)
        return lines[0].replace(/[ \t]+$/, "");
    let out = "";
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const isLast = i === lines.length - 1;
        if (isLast) {
            out += line.replace(/[ \t]+$/, "");
            break;
        }
        const hasHardBreak = / {2,}$/.test(line) || (/\\$/.test(line) && !isEscaped(line, line.length - 1));
        if (preserveLineBreaks || hasHardBreak) {
            const cleaned = /\\$/.test(line) && !isEscaped(line, line.length - 1)
                ? line.slice(0, -1).replace(/[ \t]+$/, "")
                : line.replace(/[ \t]+$/, "");
            out += cleaned + ctx.brToken;
        }
        else {
            out += line.replace(/[ \t]+$/, "") + "\n";
        }
    }
    return out;
}
function renderBlocks(lines, preserveLineBreaks, ctx) {
    const openEsc = escapeRegExp(ctx.sentinelOpen);
    const closeEsc = escapeRegExp(ctx.sentinelClose);
    const blockTokenLineRe = new RegExp(`^[ \\t]*(${openEsc}QB\\d+${closeEsc})[ \\t]*$`);
    const out = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        // Skip blank lines
        if (!line.trim()) {
            i++;
            continue;
        }
        // Standalone block placeholder (code fence or display math)
        const blkMatch = line.match(blockTokenLineRe);
        if (blkMatch) {
            out.push(blkMatch[1]);
            i++;
            continue;
        }
        // Horizontal rule (check before unordered list so `- - -` / `* * *` parses as HR)
        if (HR_LINE_RE.test(line)) {
            out.push("<hr />");
            i++;
            continue;
        }
        // Headings (#..###### -> <div><strong>...</strong></div>)
        const headingMatch = line.match(HEADING_LINE_RE);
        if (headingMatch) {
            const headingText = (headingMatch[2] ?? "").trim();
            out.push(`<div><strong>${renderInline(headingText, ctx)}</strong></div>`);
            i++;
            continue;
        }
        // Blockquotes
        if (BLOCKQUOTE_LINE_RE.test(line)) {
            const quoteLines = [];
            while (i < lines.length) {
                const qm = lines[i].match(BLOCKQUOTE_LINE_RE);
                if (!qm)
                    break;
                quoteLines.push(qm[1]);
                i++;
            }
            const inner = renderBlocks(quoteLines, preserveLineBreaks, ctx);
            out.push(`<blockquote>${inner}</blockquote>`);
            continue;
        }
        // GFM Tables
        if (isTableStart(lines, i)) {
            const headers = splitTableRow(lines[i]);
            const aligns = parseTableAlignments(lines[i + 1]);
            i += 2;
            const bodyRows = [];
            while (i < lines.length) {
                const rowLine = lines[i];
                if (!rowLine.trim() || !rowLine.includes("|"))
                    break;
                if (isBlockPlaceholderLine(rowLine, blockTokenLineRe) ||
                    HR_LINE_RE.test(rowLine) ||
                    HEADING_LINE_RE.test(rowLine) ||
                    BLOCKQUOTE_LINE_RE.test(rowLine)) {
                    break;
                }
                bodyRows.push(splitTableRow(rowLine));
                i++;
            }
            const ths = headers
                .map((cell, colIdx) => {
                const align = aligns[colIdx];
                const attr = align ? ` style="text-align:${align}"` : "";
                return `<th${attr}>${renderInline(cell, ctx)}</th>`;
            })
                .join("");
            const trs = bodyRows
                .map((row) => {
                const tds = headers
                    .map((_h, colIdx) => {
                    const cell = row[colIdx] ?? "";
                    const align = aligns[colIdx];
                    const attr = align ? ` style="text-align:${align}"` : "";
                    return `<td${attr}>${renderInline(cell, ctx)}</td>`;
                })
                    .join("");
                return `<tr>${tds}</tr>`;
            })
                .join("");
            const tbody = trs ? `<tbody>${trs}</tbody>` : "";
            out.push(`<table><thead><tr>${ths}</tr></thead>${tbody}</table>`);
            continue;
        }
        // Unordered or Ordered Lists
        const ulMatch = line.match(UL_ITEM_RE);
        const olMatch = !ulMatch ? line.match(OL_ITEM_RE) : null;
        if (ulMatch || olMatch) {
            const listHtml = [];
            const baseIndent = (ulMatch ? ulMatch[1] : olMatch[1]).replace(/\t/g, "  ").length;
            const countersByLevel = new Map();
            while (i < lines.length) {
                const curLine = lines[i];
                if (!curLine.trim()) {
                    // Allow single blank line between loose list items if next non-blank line is another list item
                    if (i + 1 < lines.length &&
                        (UL_ITEM_RE.test(lines[i + 1]) || OL_ITEM_RE.test(lines[i + 1])) &&
                        !HR_LINE_RE.test(lines[i + 1])) {
                        i++;
                        continue;
                    }
                    break;
                }
                if (HR_LINE_RE.test(curLine))
                    break;
                const u = curLine.match(UL_ITEM_RE);
                const o = !u ? curLine.match(OL_ITEM_RE) : null;
                if (!u && !o)
                    break;
                const indentStr = u ? u[1] : o[1];
                const indentWidth = indentStr.replace(/\t/g, "  ").length;
                const level = Math.max(0, Math.floor((indentWidth - baseIndent) / 2));
                const marginEm = level + 1;
                let marker;
                if (u) {
                    marker = "• ";
                }
                else {
                    const explicitNum = Number(o[2]);
                    const prevCount = countersByLevel.get(level);
                    const nextNum = prevCount === undefined ? explicitNum : prevCount + 1;
                    countersByLevel.set(level, nextNum);
                    // Reset deeper level counters when a shallower ordered item appears
                    for (const key of countersByLevel.keys()) {
                        if (key > level)
                            countersByLevel.delete(key);
                    }
                    marker = `${nextNum}. `;
                }
                const itemLines = [u ? u[2] : o[3]];
                i++;
                // Collect continuation lines for this list item
                while (i < lines.length) {
                    const nextLine = lines[i];
                    if (!nextLine.trim())
                        break;
                    if (isBlockStarter(lines, i, blockTokenLineRe))
                        break;
                    itemLines.push(nextLine.trim());
                    i++;
                }
                const joined = joinParagraphLines(itemLines, preserveLineBreaks, ctx);
                listHtml.push(`<div style="margin-left:${marginEm}em">${marker}${renderInline(joined, ctx)}</div>`);
            }
            out.push(listHtml.join(""));
            continue;
        }
        // Paragraph
        const paraLines = [line];
        i++;
        while (i < lines.length) {
            if (isBlockStarter(lines, i, blockTokenLineRe))
                break;
            paraLines.push(lines[i]);
            i++;
        }
        const joined = joinParagraphLines(paraLines, preserveLineBreaks, ctx);
        out.push(`<div>${renderInline(joined, ctx)}</div>`);
    }
    return out.join("");
}
/**
 * Convert Markdown + LaTeX (or existing HTML containing raw LaTeX / Markdown images)
 * into MathJaxWrapper-compatible HTML with zero runtime dependencies.
 */
function markdownToMathJaxHtml(md, opts = {}) {
    const raw = String(md ?? "");
    if (!raw.trim())
        return "";
    const imageRole = opts.imageRole ?? "body";
    const preserveLineBreaks = opts.preserveLineBreaks !== false;
    if (hasExistingHtmlBlock(raw)) {
        return sanitizeMathInExistingHtml(raw, imageRole);
    }
    const normalized = normalizeLatexDelimitersForMarkdown(raw);
    const pre = preprocessMarkdownForMathJax(normalized);
    if (!pre)
        return "";
    const ctx = createPlaceholderContext(pre);
    const protectedSrc = extractCodeAndMath(pre, ctx);
    const lines = protectedSrc.split("\n");
    let html = renderBlocks(lines, preserveLineBreaks, ctx);
    html = restorePlaceholders(html, ctx);
    html = applyNonInlineImageWidths(html, imageRole);
    return html.trim();
}
/**
 * Lightweight inline HTML conversion for single-line titles / short answers
 * (strips outer `<div>...</div>` wrapper when output is a single block).
 */
function markdownInlineToMathJaxHtml(md, opts = {}) {
    const block = markdownToMathJaxHtml(md, opts);
    if (/^<div>[\s\S]*<\/div>$/.test(block) && !block.slice(5, -6).includes("<div>")) {
        return block.slice(5, -6);
    }
    return block;
}
