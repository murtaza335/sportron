#!/usr/bin/env python3
"""Build landing/privacy.html from PRIVACY_POLICY.md (terms.html is hand-written HTML).
Usage: python3 scripts/build-legal.py"""
import html, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
md = (root / 'PRIVACY_POLICY.md').read_text()

def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'\[(.+?)\]\((.+?)\)', r'<a href="\2">\1</a>', t)
    t = re.sub(r'(?<![">])\b([\w.+-]+@[\w-]+\.[\w.]+)', r'<a href="mailto:\1">\1</a>', t)
    return t

out, i, lines = [], 0, md.split('\n')
meta = []
title = 'Privacy Policy'
def list_block(i):
    """Parse a (possibly nested) list starting at lines[i]; returns (html, next_i)."""
    items = []  # [text, children_html]
    ordered = bool(re.match(r'\d+\.', lines[i].lstrip()))
    while i < len(lines):
        l = lines[i]
        m = re.match(r'^(\d+\.|-)\s+(.*)', l)
        if m:
            items.append([m.group(2), '']); i += 1
        elif re.match(r'^\s{2,}(-|\d+\.)\s+', l) and items:
            sub, i = list_block_indented(i)
            items[-1][1] += sub
        elif l.strip() == '' and i + 1 < len(lines) and re.match(r'^(\d+\.|-|\s{2,}-)\s', lines[i + 1]):
            i += 1
        else:
            break
    tag = 'ol' if ordered else 'ul'
    body = ''.join(f'<li>{inline(t)}{c}</li>' for t, c in items)
    return f'<{tag}>{body}</{tag}>', i
def list_block_indented(i):
    items = []
    while i < len(lines) and re.match(r'^\s{2,}-\s+', lines[i]):
        items.append(re.sub(r'^\s+-\s+', '', lines[i])); i += 1
    return '<ul>' + ''.join(f'<li>{inline(t)}</li>' for t in items) + '</ul>', i

while i < len(lines):
    l = lines[i]
    if l.startswith('# '):
        title = l[2:].strip(); i += 1
    elif l.startswith('## '):
        out.append(f'<h2>{inline(l[3:])}</h2>'); i += 1
    elif l.startswith('### '):
        out.append(f'<h3>{inline(l[4:])}</h3>'); i += 1
    elif l.strip() == '---' or l.strip() == '':
        i += 1
    elif re.match(r'^(\d+\.|-)\s+', l):
        h, i = list_block(i); out.append(h)
    else:
        para = [l.strip()]; i += 1
        while i < len(lines) and lines[i].strip() and not re.match(r'^(#|-|\d+\.|---)', lines[i]):
            para.append(lines[i].strip()); i += 1
        out.append('<p>' + '<br>'.join(inline(p) for p in para) + '</p>')

page = (root / 'landing' / 'legal-template.html').read_text()
page = page.replace('{{TITLE}}', title).replace('{{BODY}}', '\n'.join(out)).replace('{{OTHER_HREF}}', '/terms').replace('{{OTHER_LABEL}}', 'Terms of Service')
(root / 'landing' / 'privacy.html').write_text(page)
print('wrote landing/privacy.html')
