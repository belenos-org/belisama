// SPDX-License-Identifier: CECILL-C
// Fixtures shared by both spike variants: hostile URLs, hostile pasted HTML and a Markdown
// document that uses every node and mark of the feature set.

/** URLs that a link or an image source must never accept. */
export const UNSAFE_URLS = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  '  javascript:alert(1)',
  'java\tscript:alert(1)',
  'java\nscript:alert(1)',
  '\u0000javascript:alert(1)',
  'vbscript:msgbox(1)',
  'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
  'file:///etc/passwd',
  '',
]

export const HOSTILE_PASTE: Record<string, string> = {
  'scripts and event handlers': [
    '<p onclick="alert(1)">Click <b onmouseover="alert(2)">me</b></p>',
    '<script>alert(3)</script><style>p { color: red }</style>',
    '<img src="x" onerror="alert(4)"><svg onload="alert(5)"><circle r="1"/></svg>',
    '<iframe src="https://evil.example/"></iframe><object data="x.swf"></object>',
    '<embed src="x.swf"><form action="javascript:alert(6)"><input value="x"></form>',
    '<math><mi xlink:href="javascript:alert(7)">x</mi></math>',
  ].join(''),
  'unsafe links': [
    '<p><a href="javascript:alert(1)">one</a> <a href="  JaVaScRiPt:alert(1)">two</a>',
    ' <a href="vbscript:msgbox(1)">three</a> <a href="data:text/html,x">four</a>',
    ' <a href="java&#x09;script:alert(1)">five</a></p>',
  ].join(''),
  'word processor': [
    '<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=Generator',
    ' content="Microsoft Word 15"><style>p.MsoNormal { mso-style-parent: ""; }</style></head>',
    '<body lang=FR><!--[if gte mso 9]><xml><o:DocumentProperties></o:DocumentProperties></xml>',
    '<![endif]--><h1 class=MsoTitle>Report<o:p></o:p></h1>',
    '<p class=MsoNormal style="mso-margin-top-alt:auto"><b><span style="mso-bidi-font-weight:',
    'normal">Bold</span></b> and <i>italic</i> text.<o:p></o:p></p>',
    '<p class=MsoListParagraph style="mso-list:l0 level1 lfo1"><![if !supportLists]>',
    '<span>·<span style="font:7.0pt">&nbsp;</span></span><![endif]>Item<o:p></o:p></p>',
    '</body></html>',
  ].join(''),
  'google docs': [
    '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b">',
    '<p dir="ltr"><span style="font-weight:400;">plain and </span>',
    '<span style="font-weight:700;">bold</span></p></b>',
  ].join(''),
  'web page': [
    '<article><h2>Title</h2><p>See <a href="https://example.org/safe" onclick="alert(1)">safe</a>',
    ' and <a href="javascript:void(0)">bad</a>.</p>',
    '<img src="https://example.org/a.png" alt="A safe image">',
    '<img src="https://example.org/no-alt.png">',
    '<img src="javascript:alert(1)" alt="bad source">',
    '<figure><img src="data:text/html,x" alt="bad data"><figcaption>cap</figcaption></figure>',
    '</article>',
  ].join(''),
}

/** Every node and mark of the feature set, in the Markdown both variants write. */
export const MARKDOWN_SAMPLE = [
  '# Title',
  '',
  'A paragraph with **bold**, *italic* and a [link](https://example.org/).',
  '',
  '## Section',
  '',
  '- one',
  '- two',
  '',
  '1. first',
  '2. second',
  '',
  '### Quote',
  '',
  '> A quotation.',
  '',
  '![A red door](https://example.org/door.png "The door")',
  '',
  'Last paragraph.',
].join('\n')
