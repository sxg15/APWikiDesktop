import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { formatMultilineTextForMarkdown } from "./markdownText.ts";

test("renders every textarea newline as a visible preview break", () => {
  const markdown = formatMultilineTextForMarkdown("第一行\n第二行\r\n第三行");
  const html = renderToStaticMarkup(React.createElement(ReactMarkdown, null, markdown));
  assert.match(html, /第一行<br\/>\s*第二行<br\/>\s*第三行/);
});

test("leaves single-line text unchanged", () => {
  assert.equal(formatMultilineTextForMarkdown("只有一行"), "只有一行");
});
