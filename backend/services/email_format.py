from html import escape

from markdown_it import MarkdownIt


STYLES = {
    "h1": "margin:24px 0 10px;font-size:24px;line-height:1.3;",
    "h2": "margin:22px 0 10px;font-size:20px;line-height:1.35;",
    "h3": "margin:18px 0 8px;font-size:16px;line-height:1.4;",
    "p": "margin:0 0 14px;",
    "ul": "margin:0 0 16px;padding-left:24px;",
    "ol": "margin:0 0 16px;padding-left:24px;",
    "li": "margin:0 0 6px;",
    "a": "color:#A83D26;text-decoration:underline;",
    "blockquote": "margin:0 0 16px;padding-left:14px;border-left:3px solid #E0D6CA;color:#69564B;",
    "hr": "border:0;border-top:1px solid #E0D6CA;margin:20px 0;",
}


def _image_as_text(renderer, tokens, index, options, env):
    return escape(tokens[index].content)


MARKDOWN = MarkdownIt("commonmark", {"html": False, "breaks": True})
MARKDOWN.add_render_rule("image", _image_as_text)


def render_workflow_email(body: str) -> str:
    """Render workflow text as email-safe Markdown inside the AutoFlow template."""
    env = {}
    tokens = MARKDOWN.parse(body.strip(), env)
    for token in tokens:
        for element in token.children or (token,):
            if element.nesting >= 0 and element.tag in STYLES:
                element.attrSet("style", STYLES[element.tag])
    content = MARKDOWN.renderer.render(tokens, MARKDOWN.options, env)

    return f"""<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background-color:#F6F1EA;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F6F1EA;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background-color:#FFFFFF;border:1px solid #E0D6CA;border-top:4px solid #EB5E3D;border-radius:12px;font-family:Arial,sans-serif;color:#241812;">
<tr><td style="padding:18px 24px;border-bottom:1px solid #E0D6CA;background-color:#FCFAF7;font-size:19px;font-weight:700;">AutoFlow</td></tr>
<tr><td style="padding:22px 24px 12px;font-size:15px;line-height:1.65;overflow-wrap:anywhere;">{content}</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #E0D6CA;background-color:#FCFAF7;color:#69564B;font-size:12px;line-height:1.5;">Sent automatically by your AutoFlow workflow.</td></tr>
</table>
</td></tr></table>
</body></html>"""
