"""Builds the round-1 submission: one bilingual DOCX, one slide deck per language and a ZIP.

usage: python build_submission.py
Text lives in content.py; team.json and interviews.json are optional.
Needs python-docx, python-pptx, matplotlib.
"""
import io
import os
import zipfile

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

from pptx import Presentation
from pptx.dml.color import RGBColor as PRGB
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt as PPt
from PIL import Image

from content import INTERVIEWS, MATRIX, SOURCES, T, TEAM

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, '..', 'screenshots', 'after')
# (file, crop box): each box keeps only the part being discussed so the text stays readable.
SHOT_CONFLICT = ('demo-b-conflict.png', (248, 232, 1358, 712))
SHOT_GATE = ('15-demo-c-stops-1366x768.png', (258, 208, 1045, 678))
SHOT_SIMILAR = ('09-8d-similar-1366x768.png', (258, 176, 1045, 646))
SHOT_READER = ('19-vnpt-smartreader-live.png', (528, 401, 2311, 1400))
SHOT_LIVE = ('17-live-model-referee.png', (0, 0, 1094, 496))

NAVY, TEAL = RGBColor(0x0B, 0x2E, 0x59), RGBColor(0x0F, 0x76, 0x6E)
LEVEL_FILL = {'Cao': 'FDE2E2', 'High': 'FDE2E2', 'Trung bình': 'FFF1D6', 'Medium': 'FFF1D6', 'Thấp': 'E3F5E9', 'Low': 'E3F5E9'}


def png(name, lang):
    return os.path.join(HERE, f'{name}-{lang}.png')


def cropped(shot):
    buffer = io.BytesIO()
    Image.open(os.path.join(SHOTS, shot[0])).crop(shot[1]).save(buffer, 'PNG')
    buffer.seek(0)
    return buffer


def stamp(document):
    """Replace the library template's author and comments in the file properties."""
    p = document.core_properties
    p.author = p.last_modified_by = TEAM.get('team') or '8D Healthcare Copilot'
    p.title = '8D Healthcare Copilot – VNPT AI Hackathon 2026, Round 1'
    p.comments = ''


def team_rows(c):
    members = [m for m in TEAM.get('members', []) if m.get('name')] or [{'name': '[…]', 'role': '[…]', 'experience': '[…]'}] * 3
    return [c['team_head']] + [[m.get('name', ''), m.get('role', ''), m.get('experience', '')] for m in members]


def validation(c, lang):
    """Interview findings when there are some, otherwise the plan to get them."""
    if not INTERVIEWS:
        return c['valid_plan'], None
    rows = [c['interview_head']] + [[i[f'role_{lang}'], i[f'finding_{lang}']] for i in INTERVIEWS]
    return c['valid_done'], rows


# ── Diagrams ────────────────────────────────────────────────────────────────
WORDS = {
    'vi': dict(
        now='Hiện nay\n(giả định)', then='Với 8D\nHealthcare\nCopilot',
        asis=['Máy xét\nnghiệm dừng', 'Gọi kỹ sư,\nghi sổ, Zalo', 'Sửa máy,\nchạy lại', 'Viết báo cáo\nsau, theo\ntrí nhớ', 'Gửi phòng\nQuản lý\nchất lượng', 'Ít khi kiểm\nhiệu quả'],
        tobe=['Máy xét\nnghiệm dừng', 'Báo bằng\nảnh phiếu,\ngiọng nói', 'Dòng thời\ngian từ\nmọi nguồn', 'AI soạn 8D,\nngười duyệt\ntừng bước', 'Xác minh\nhiệu quả\nkhắc phục', 'Tri thức\ncho lần sau'],
        src='Phiếu báo sự cố\nNhật ký máy\nBiên bản, giọng nói', intake='① Tiếp nhận\nSmartReader,\nSmartVoice', confirm='② Người xác nhận\ntừng trường', timeline='③ Dòng thời gian\nmâu thuẫn,\nthời gian dừng',
        orch='④ Điều phối 8D', retrieve='Truy hồi tiền lệ lai\n(trọng số, từ khóa,\nembedding)', draft='LLM soạn D1–D8\ntheo từng đợt,\ndữ kiện có mã', guard='Rào chắn đầu ra\nnguồn, mã, giờ,\nthẩm quyền', referee='⑤ AI Referee: LLM độc lập, phân tích mù, không thấy kết luận và tiền lệ',
        gate='⑥ Cổng duyệt theo bằng chứng\nngười có thẩm quyền quyết định', kb='⑦ Kho tri thức\nchỉ ca đã duyệt và đóng',
        users='Người báo\nKỹ sư\nChất lượng\nLãnh đạo\nQuản trị', web='Web React\n(trình duyệt)', service='SAP CAP / Node.js\nOData, phân quyền\nluật duyệt, nhật ký', db='CSDL\nSQLite (demo)\nPostgreSQL\n(vòng 2)', ai='Lớp AI\nđiều phối, Referee\ntruy hồi, bộ nối', vnpt='VNPT AI\nSmartReader\nSmartVoice\nSmartBot (đề xuất)', llm='Mô hình ngôn ngữ\nBTC/VNPT cấp\nhoặc tại chỗ',
        boundary='Máy chủ phía đơn vị: khóa API chỉ nằm ở đây',
    ),
    'en': dict(
        now='Today\n(assumed)', then='With 8D\nHealthcare\nCopilot',
        asis=['Analyzer\nstops', 'Call engineer,\nlogbook,\nchat', 'Repair and\nrestart', 'Report written\nlater, from\nmemory', 'Sent to the\nquality office', 'Effect rarely\nchecked'],
        tobe=['Analyzer\nstops', 'Report by\nslip photo\nor voice', 'Timeline from\nevery source', 'AI drafts 8D,\npeople approve\neach step', 'Effect of the\nfix verified', 'Knowledge for\nnext time'],
        src='Incident slip\nDevice log\nHandover, voice', intake='① Intake\nSmartReader,\nSmartVoice', confirm='② Person confirms\nevery field', timeline='③ Timeline rules\nconflicts,\ndowntime',
        orch='④ 8D orchestration', retrieve='Hybrid precedent\nretrieval (weights,\nkeywords, embeddings)', draft='LLM drafts D1–D8\nin waves,\nfacts with ids', guard='Output guardrails\nsources, codes,\ntimes, authority', referee='⑤ AI Referee: independent LLM, blind to the conclusion and to precedents',
        gate='⑥ Evidence-gated approval\nan authorised person decides', kb='⑦ Knowledge base\napproved, closed cases only',
        users='Reporter\nEngineer\nQuality\nManager\nAdministrator', web='React web app\n(browser)', service='SAP CAP / Node.js\nOData, permissions\napproval rules, audit', db='Database\nSQLite (demo)\nPostgreSQL\n(round 2)', ai='AI layer\norchestrator, Referee\nretrieval, adapters', vnpt='VNPT AI\nSmartReader\nSmartVoice\nSmartBot (proposed)', llm='Language model\nfrom organisers/VNPT\nor on premises',
        boundary="Server on the site's side: API keys live only here",
    ),
}


def canvas(width, height):
    fig, ax = plt.subplots(figsize=(10, 10 * height / width), dpi=180)
    ax.set_xlim(0, width)
    ax.set_ylim(0, height)
    ax.axis('off')
    return fig, ax


def box(ax, x, y, w, h, text_, fc, ec='#0b2e59', color='#0b2e59', size=9.0, weight='normal'):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0.2,rounding_size=1.0', fc=fc, ec=ec, lw=1.1))
    ax.text(x + w / 2, y + h / 2, text_, ha='center', va='center', fontsize=size, color=color, weight=weight, linespacing=1.25)


def arrow(ax, x1, y1, x2, y2, color='#475569'):
    ax.annotate('', xy=(x2, y2), xytext=(x1, y1), arrowprops=dict(arrowstyle='-|>', color=color, lw=1.2))


def dashed(ax, x, y, w, h, title, color='#0f766e'):
    ax.add_patch(Rectangle((x, y), w, h, fc='none', ec=color, lw=1.2, ls='--'))
    ax.text(x + 1, y + h - 1.9, title, ha='left', va='center', fontsize=9.2, color=color, weight='bold')


def save(fig, path):
    fig.savefig(path, bbox_inches='tight', pad_inches=0.04)
    plt.close(fig)


def draw_flow(t, path):
    fig, ax = canvas(100, 30)
    for row, (label, steps, fill, edge) in enumerate(((t['now'], t['asis'], '#fdf2e9', '#b45309'), (t['then'], t['tobe'], '#e6f4f1', '#0f766e'))):
        y = 17 if row == 0 else 2
        ax.text(5.2, y + 5.5, label, ha='center', va='center', fontsize=9.2, color=edge, weight='bold')
        for i, step in enumerate(steps):
            x = 11.5 + i * 14.9
            box(ax, x, y, 12.4, 11, step, fill, ec=edge, size=8.4)
            if i:
                arrow(ax, x - 2.4, y + 5.5, x - 0.3, y + 5.5)
    save(fig, path)


def draw_ai(t, path):
    fig, ax = canvas(100, 56)
    for i, (key, fill, edge) in enumerate((('src', '#eef6fb', '#0b2e59'), ('intake', '#e6f4f1', '#0f766e'), ('confirm', '#fff7e6', '#b45309'), ('timeline', '#eef6fb', '#0b2e59'))):
        box(ax, 1 + i * 25.5, 43.5, 21.5, 11.5, t[key], fill, ec=edge)
        if i:
            arrow(ax, 1 + i * 25.5 - 3.8, 49.2, 1 + i * 25.5 - 0.3, 49.2)
    dashed(ax, 1, 13.5, 98.5, 26, t['orch'])
    for i, key in enumerate(('retrieve', 'draft', 'guard')):
        box(ax, 4 + i * 33, 24, 27, 10.5, t[key], '#f1f5f9')
        if i:
            arrow(ax, 4 + i * 33 - 5.6, 29.2, 4 + i * 33 - 0.3, 29.2)
    box(ax, 4, 15.8, 93, 5.6, t['referee'], '#ede9fe', ec='#6d28d9', color='#4c1d95', size=9.0)
    arrow(ax, 88, 43.1, 88, 39.9)
    box(ax, 1, 0.8, 52, 8.8, t['gate'], '#0b2e59', color='white', weight='bold')
    box(ax, 62, 0.8, 37.5, 8.8, t['kb'], '#0f766e', ec='#0f766e', color='white')
    arrow(ax, 27, 13.3, 27, 10)
    arrow(ax, 53.6, 5.2, 61.6, 5.2)
    save(fig, path)


def draw_system(t, path):
    fig, ax = canvas(100, 46)
    box(ax, 1, 27, 17, 17, t['users'], '#fff7e6', ec='#b45309')
    dashed(ax, 22, 2, 53, 43.5, t['boundary'])
    box(ax, 25, 28, 18, 12, t['web'], '#eef6fb')
    box(ax, 48, 28, 24.5, 12, t['service'], '#eef6fb', weight='bold')
    box(ax, 48, 6, 24.5, 14, t['ai'], '#e6f4f1', ec='#0f766e')
    box(ax, 25, 6, 18, 14, t['db'], '#0b2e59', color='white')
    box(ax, 79, 24, 20.5, 16, t['vnpt'], '#e6f4f1', ec='#0f766e')
    box(ax, 79, 5, 20.5, 14, t['llm'], '#ede9fe', ec='#6d28d9', color='#4c1d95')
    arrow(ax, 18.4, 34, 24.6, 34)
    arrow(ax, 43.4, 34, 47.6, 34)
    arrow(ax, 60, 27.6, 60, 20.5)
    arrow(ax, 49, 27.6, 43.4, 20.5)
    arrow(ax, 72.9, 16, 78.6, 28)
    arrow(ax, 72.9, 12, 78.6, 12)
    save(fig, path)


def draw_all():
    for lang, words in WORDS.items():
        draw_flow(words, png('flow', lang))
        draw_ai(words, png('ai', lang))
        draw_system(words, png('sys', lang))


# ── DOCX ────────────────────────────────────────────────────────────────────
def shade(cell, fill):
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), fill)
    cell._tc.get_or_add_tcPr().append(shd)


def dtable(doc, rows, widths, center=(), header=True, levels=()):
    """center: column indexes to centre; levels: columns shaded by High/Medium/Low."""
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            cell = t.cell(i, j)
            cell.width = Cm(widths[j])
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            run = p.add_run(val)
            run.font.size = Pt(8.5)
            if j in center:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            if header and i == 0:
                run.bold = True
                run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
                shade(cell, '0B2E59')
            elif j in levels and val in LEVEL_FILL:
                shade(cell, LEVEL_FILL[val])
    if header:
        flag = OxmlElement('w:tblHeader')
        flag.set(qn('w:val'), 'true')
        t.rows[0]._tr.get_or_add_trPr().append(flag)
    for row in t.rows:
        row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
    # Short tables stay on one page; long ones never leave the header row alone.
    for row in (t.rows[:-1] if len(rows) <= 8 else t.rows[:1]):
        for cell in row.cells:
            cell.paragraphs[0].paragraph_format.keep_with_next = True
    gap = doc.add_paragraph()
    gap.paragraph_format.space_after = Pt(0)
    gap.paragraph_format.line_spacing = 0.6


def head(doc, text_, level=1):
    p = doc.add_heading(text_, level=level)
    for r in p.runs:
        r.font.color.rgb = NAVY if level == 1 else TEAL


def para(doc, text_, bold=False, italic=False, size=None, keep=False):
    p = doc.add_paragraph()
    r = p.add_run(text_)
    r.bold, r.italic = bold, italic
    if size:
        r.font.size = Pt(size)
    p.paragraph_format.keep_with_next = keep
    return p


def note(doc, text_):
    return para(doc, text_, italic=True, size=8.8)


def bullets(doc, items):
    for it in items:
        p = doc.add_paragraph(style='List Bullet')
        p.paragraph_format.space_after = Pt(1)
        if isinstance(it, tuple):
            p.add_run(it[0] + ' ').bold = True
            p.add_run(it[1])
        else:
            p.add_run(it)


def figure(doc, path, caption, width):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = bool(caption)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.line_spacing = 1.0
    p.add_run().add_picture(path, width=Cm(width))
    if caption:
        note(doc, caption).alignment = WD_ALIGN_PARAGRAPH.CENTER


def two_figures(doc, items):
    t = doc.add_table(rows=2, cols=len(items))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for j, (path, caption) in enumerate(items):
        top, bottom = t.cell(0, j).paragraphs[0], t.cell(1, j).paragraphs[0]
        top.alignment = bottom.alignment = WD_ALIGN_PARAGRAPH.CENTER
        top.paragraph_format.keep_with_next = True
        top.paragraph_format.space_after = Pt(1)
        top.add_run().add_picture(path, width=Cm(8.6))
        r = bottom.add_run(caption)
        r.italic = True
        r.font.size = Pt(8.5)
    for row in t.rows:
        row._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))


def cover(doc, c):
    def line(text_, size, color=None, bold=False, after=2):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(after)
        r = p.add_run(text_)
        r.font.size = Pt(size)
        r.bold = bold
        if color is not None:
            r.font.color.rgb = color

    line('8D Healthcare Copilot', 22, NAVY, True)
    line(c['tagline'], 11.5, TEAL)
    line(c['event'], 9)
    line(f"{c['team_label']}: {TEAM.get('team') or c['team_blank']}", 9.5, bold=True, after=6)


def docx_part(doc, lang):
    c = T[lang]
    cover(doc, c)
    head(doc, c['summary_h'])
    para(doc, c['summary'])
    dtable(doc, c['glance'], [2.8, 15.0], header=False)
    para(doc, c['map_h'], bold=True, keep=True)
    dtable(doc, c['criteria'], [4.8, 1.3, 11.7], center=(1,))

    head(doc, c['s1'])
    head(doc, c['s11'], 2)
    para(doc, c['brief'])
    dtable(doc, c['users'], [4.3, 6.0, 7.5])
    head(doc, c['s12'], 2)
    figure(doc, png('flow', lang), c['flow_note'], 14.4)
    head(doc, c['s13'], 2)
    para(doc, c['reg_h'], bold=True, keep=True)
    dtable(doc, c['regs'], [4.4, 13.4])
    para(doc, c['weak_h'], bold=True, keep=True)
    dtable(doc, c['weak'], [11.2, 6.6])
    note(doc, c['weak_note'])
    para(doc, c['gap_h'], bold=True, keep=True)
    para(doc, c['gap'])
    para(doc, c['scene'])
    figure(doc, cropped(SHOT_CONFLICT), c['fig_conflict'], 14.0)
    head(doc, c['s14'], 2)
    para(doc, c['desk_intro'], keep=True)
    dtable(doc, c['desk'], [3.8, 9.4, 4.6])
    lead, rows = validation(c, lang)
    para(doc, lead)
    if rows:
        dtable(doc, rows, [4.6, 13.2])

    head(doc, c['s2'])
    head(doc, c['s21'], 2)
    dtable(doc, c['value'], [3.6, 5.6, 8.6])
    note(doc, c['value_note'])
    head(doc, c['s22'], 2)
    dtable(doc, c['market'], [3.0, 10.2, 4.6])
    note(doc, c['market_note'])
    head(doc, c['s23'], 2)
    dtable(doc, c['impact'], [6.6, 4.4, 6.8])
    para(doc, c['social'])
    head(doc, c['s24'], 2)
    dtable(doc, c['expand'], [3.8, 14.0])

    head(doc, c['s3'])
    head(doc, c['s31'], 2)
    para(doc, c['compare_intro'], keep=True)
    rows = [c['matrix_head']] + [[f] + list(m) for f, m in zip(c['features'], MATRIX)]
    dtable(doc, rows, [7.3, 2.1, 2.1, 2.1, 2.1, 2.1], center=(1, 2, 3, 4, 5))
    para(doc, c['compare_result'])
    para(doc, c['chatbot_h'], bold=True, keep=True)
    para(doc, c['chatbot'])
    head(doc, c['s32'], 2)
    bullets(doc, c['ideas'])
    head(doc, c['s33'], 2)
    dtable(doc, c['canvas'], [3.6, 14.2])
    bullets(doc, c['gtm'])

    head(doc, c['s4'])
    head(doc, c['s41'], 2)
    dtable(doc, c['why'], [6.6, 5.2, 6.0])
    dtable(doc, c['hybrid'], [7.6, 3.8, 3.0, 3.4], center=(1, 2, 3))
    head(doc, c['s42'], 2)
    figure(doc, png('ai', lang), '', 16.8)
    head(doc, c['s43'], 2)
    dtable(doc, c['pipeline'], [3.0, 7.6, 7.2])
    head(doc, c['s44'], 2)
    dtable(doc, c['example'], [3.0, 14.8])
    head(doc, c['s45'], 2)
    para(doc, c['sovereignty'])
    head(doc, c['s46'], 2)
    para(doc, c['measured'])
    dtable(doc, c['metrics'], [7.0, 4.6, 6.2])
    figure(doc, cropped(SHOT_LIVE), c['fig_live'], 15.6)
    para(doc, c['lesson'])
    para(doc, c['eval_sets'])
    para(doc, c['ablation'])

    head(doc, c['s5'])
    head(doc, c['s51'], 2)
    para(doc, c['flow'])
    dtable(doc, c['eightd'], [1.2, 12.0, 4.6])
    head(doc, c['s52'], 2)
    figure(doc, png('sys', lang), '', 15.0)
    para(doc, c['deploy'])
    head(doc, c['s53'], 2)
    dtable(doc, c['scope'], [2.6, 11.4, 3.8])
    two_figures(doc, [(cropped(SHOT_GATE), c['fig_gate']), (cropped(SHOT_SIMILAR), c['fig_similar'])])
    figure(doc, cropped(SHOT_READER), c['fig_reader'], 13.0)

    head(doc, c['s6'])
    head(doc, c['s61'], 2)
    dtable(doc, c['data'], [3.9, 4.6, 5.3, 4.0])
    note(doc, c['data_note'])
    head(doc, c['s62'], 2)
    bullets(doc, c['law'])
    head(doc, c['s63'], 2)
    dtable(doc, c['risks'], [5.4, 2.2, 2.0, 8.2], center=(1, 2), levels=(1, 2))
    head(doc, c['s64'], 2)
    dtable(doc, c['licences'], [6.8, 3.8, 7.2])

    head(doc, c['s7'])
    dtable(doc, c['status'], [3.6, 14.2])
    dtable(doc, c['roadmap'], [4.0, 13.8])
    head(doc, c['team_h'], 2)
    dtable(doc, team_rows(c), [5.0, 4.0, 8.8])


def page_number(section):
    p = section.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run()
    run.font.size = Pt(8)
    for tag, instruction in (('begin', None), (None, 'PAGE'), ('end', None)):
        if tag:
            el = OxmlElement('w:fldChar')
            el.set(qn('w:fldCharType'), tag)
        else:
            el = OxmlElement('w:instrText')
            el.text = instruction
        run._r.append(el)


def build_docx():
    doc = Document()
    sec = doc.sections[0]
    sec.page_height, sec.page_width = Cm(29.7), Cm(21)
    sec.left_margin = sec.right_margin = Cm(1.5)
    sec.top_margin = sec.bottom_margin = Cm(1.2)
    sec.footer_distance = Cm(0.5)
    normal = doc.styles['Normal']
    normal.font.name = 'Calibri'
    normal.element.rPr.rFonts.set(qn('w:eastAsia'), 'Calibri')
    normal.font.size = Pt(10)
    normal.paragraph_format.space_after = Pt(3)
    for name, size in (('Heading 1', 13.5), ('Heading 2', 11)):
        style = doc.styles[name]
        style.font.name = 'Calibri'
        style.font.size = Pt(size)
        style.paragraph_format.space_before = Pt(7)
        style.paragraph_format.space_after = Pt(3)
    page_number(sec)

    docx_part(doc, 'vi')
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
    docx_part(doc, 'en')
    head(doc, f"{T['vi']['refs']} / {T['en']['refs']}")
    for i, (title, url) in enumerate(SOURCES.values()):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(0)
        p.add_run(f'[S{i + 1}] {title}. ').font.size = Pt(7.5)
        r = p.add_run(url)
        r.font.size = Pt(7)
        r.font.color.rgb = TEAL
    out = os.path.join(HERE, '8D-Healthcare-Copilot_Proposal_VI-EN.docx')
    stamp(doc)
    doc.save(out)
    print(out)


# ── PPTX ────────────────────────────────────────────────────────────────────
P_NAVY, P_TEAL, P_INK = PRGB(0x0B, 0x2E, 0x59), PRGB(0x0F, 0x76, 0x6E), PRGB(0x1F, 0x29, 0x37)
P_WHITE, P_PALE, P_MINT = PRGB(0xFF, 0xFF, 0xFF), PRGB(0xEE, 0xF6, 0xFB), PRGB(0x99, 0xE6, 0xD8)


def text(slide, x, y, w, h, content_, size=16.0, color=P_INK, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
    body_frame = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)).text_frame
    body_frame.word_wrap = True
    body_frame.vertical_anchor = anchor
    for i, line in enumerate(content_ if isinstance(content_, list) else [content_]):
        p = body_frame.paragraphs[0] if i == 0 else body_frame.add_paragraph()
        p.alignment = align
        p.space_after = PPt(6)
        lead, body = line if isinstance(line, tuple) else (None, line)
        if lead:
            r = p.add_run()
            r.text = lead + ' '
            r.font.size, r.font.bold, r.font.color.rgb = PPt(size), True, P_TEAL
        r = p.add_run()
        r.text = body
        r.font.size, r.font.bold, r.font.color.rgb = PPt(size), bold, color


def rect(slide, x, y, w, h, fill, shape=MSO_SHAPE.RECTANGLE):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    s.fill.solid()
    s.fill.fore_color.rgb = fill
    s.line.fill.background()
    s.shadow.inherit = False


def ptable(slide, x, y, widths, rows, size=12.0, center=(), row_h=0.36, levels=()):
    table = slide.shapes.add_table(len(rows), len(rows[0]), Inches(x), Inches(y), Inches(sum(widths)), Inches(row_h * len(rows))).table
    for j, w in enumerate(widths):
        table.columns[j].width = Inches(w)
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            cell = table.cell(i, j)
            cell.margin_left = cell.margin_right = Inches(0.07)
            cell.margin_top = cell.margin_bottom = Inches(0.02)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            if i and j in levels and val in LEVEL_FILL:
                cell.fill.fore_color.rgb = PRGB.from_string(LEVEL_FILL[val])
            else:
                cell.fill.fore_color.rgb = P_NAVY if i == 0 else (P_PALE if i % 2 else P_WHITE)
            p = cell.text_frame.paragraphs[0]
            if j in center:
                p.alignment = PP_ALIGN.CENTER
            r = p.add_run()
            r.text = val
            r.font.size = PPt(size)
            r.font.color.rgb = P_WHITE if i == 0 else P_INK
            r.font.bold = i == 0


def new_slide(prs, title):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    rect(slide, 0, 0, 13.333, 1.0, P_NAVY)
    text(slide, 0.45, 0.1, 12.4, 0.8, title, size=25, color=P_WHITE, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    text(slide, 0.45, 7.08, 9, 0.3, '8D Healthcare Copilot · VNPT AI Hackathon 2026', size=10, color=P_TEAL)
    text(slide, 12.3, 7.08, 0.7, 0.3, str(len(prs.slides)), size=10, color=P_TEAL, align=PP_ALIGN.RIGHT)
    return slide


def picture(slide, path, x, y, w=None, h=None):
    slide.shapes.add_picture(path, Inches(x), Inches(y), width=Inches(w) if w else None, height=Inches(h) if h else None)


def cards(slide, items, y, h, big_size, size):
    for i, (big, body) in enumerate(items):
        x = 0.45 + i * 3.14
        rect(slide, x, y, 3.0, h, P_PALE, MSO_SHAPE.ROUNDED_RECTANGLE)
        text(slide, x + 0.08, y + 0.05 * h, 2.84, 0.3 * h, big, size=big_size, color=P_TEAL, bold=True, align=PP_ALIGN.CENTER)
        text(slide, x + 0.14, y + 0.39 * h, 2.72, 0.58 * h, body, size=size, color=P_NAVY, align=PP_ALIGN.CENTER)


def build_pptx(lang):
    c = T[lang]
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)

    s = prs.slides.add_slide(prs.slide_layouts[6])
    rect(s, 0, 0, 13.333, 7.5, P_NAVY)
    text(s, 0.9, 1.7, 11.5, 1.0, '8D Healthcare Copilot', size=48, color=P_WHITE, bold=True)
    text(s, 0.9, 2.9, 11.5, 1.0, c['tagline'], size=22, color=P_MINT)
    text(s, 0.9, 4.5, 11.5, 0.9, c['event'], size=15, color=P_WHITE)
    text(s, 0.9, 5.7, 11.5, 0.5, f"{c['team_label']}: {TEAM.get('team') or c['team_blank']}", size=16, color=P_WHITE, bold=True)

    s = new_slide(prs, c['sl_problem'])
    cards(s, c['cards'], 1.35, 2.8, 30, 14)
    text(s, 0.45, 4.5, 12.4, 2.0, c['scene'], size=17)
    text(s, 0.45, 6.55, 12.4, 0.45, c['weak_note'], size=11)

    s = new_slide(prs, c['sl_reg'])
    ptable(s, 0.45, 1.25, [3.5, 8.9], c['regs'], size=13, row_h=0.72)

    s = new_slide(prs, c['sl_desk'])
    ptable(s, 0.45, 1.25, [2.7, 6.5, 3.2], c['desk'], size=13, row_h=0.85)
    text(s, 0.45, 6.5, 12.4, 0.5, c['desk_intro'], size=11, color=P_TEAL)

    s = new_slide(prs, c['sl_users'])
    ptable(s, 0.45, 1.35, [3.0, 4.2, 5.2], c['users'], size=15, row_h=0.72)
    ptable(s, 0.45, 5.25, [5.0, 3.6, 3.8], c['impact'][:4], size=11, row_h=0.4)

    s = new_slide(prs, c['sl_flow'])
    picture(s, png('flow', lang), 0.45, 1.7, w=12.4)
    text(s, 0.45, 6.0, 12.4, 0.5, c['flow_note'], size=13)

    s = new_slide(prs, c['sl_reader'])
    picture(s, cropped(SHOT_READER), 1.9, 1.15, h=5.3)
    text(s, 0.45, 6.55, 12.4, 0.4, c['fig_reader'], size=12)

    s = new_slide(prs, c['sl_conflict'])
    picture(s, cropped(SHOT_CONFLICT), 0.45, 1.15, w=12.4)
    text(s, 0.45, 6.6, 12.4, 0.4, c['fig_conflict'], size=13)

    s = new_slide(prs, c['sl_live'])
    picture(s, cropped(SHOT_LIVE), 1.85, 1.1, h=4.2)
    text(s, 0.45, 5.35, 12.4, 0.35, c['fig_live'], size=11)
    cards(s, c['live_cards'], 5.72, 1.32, 19, 10.5)

    s = new_slide(prs, c['sl_gate'])
    picture(s, cropped(SHOT_GATE), 0.4, 1.3, w=6.2)
    picture(s, cropped(SHOT_SIMILAR), 6.75, 1.3, w=6.2)
    text(s, 0.4, 5.7, 6.2, 1.0, c['fig_gate'], size=14)
    text(s, 6.75, 5.7, 6.2, 1.0, c['fig_similar'], size=14)

    s = new_slide(prs, c['sl_ai'])
    picture(s, png('ai', lang), 1.7, 1.1, h=5.9)

    s = new_slide(prs, c['sl_guard'])
    ptable(s, 0.4, 1.2, [2.2, 5.7, 4.65], c['pipeline'], size=12, row_h=0.74)

    s = new_slide(prs, c['sl_example'])
    ptable(s, 0.45, 1.35, [2.4, 10.0], c['example'], size=15, row_h=0.68)
    text(s, 0.45, 6.35, 12.4, 0.6, c['chatbot'], size=12)

    s = new_slide(prs, c['sl_eval'])
    ptable(s, 0.45, 1.15, [4.7, 2.9, 4.8], c['metrics'], size=11.5, row_h=0.35)
    text(s, 0.45, 6.5, 12.4, 0.4, c['eval_note'], size=12, color=P_TEAL)

    s = new_slide(prs, c['sl_method'])
    text(s, 0.45, 1.35, 12.4, 5.3, [c['measured'], c['lesson'], c['eval_sets']], size=16)

    s = new_slide(prs, c['sl_diff'])
    rows = [c['matrix_head']] + [[f] + list(m) for f, m in zip(c['features'], MATRIX)]
    ptable(s, 0.4, 1.2, [5.3, 1.45, 1.45, 1.45, 1.45, 1.45], rows, size=12, center=(1, 2, 3, 4, 5), row_h=0.43)
    text(s, 0.4, 6.3, 12.5, 0.7, c['compare_result'], size=11.5)

    s = new_slide(prs, c['sl_market'])
    ptable(s, 0.45, 1.3, [2.6, 6.8, 3.0], c['market'], size=14, row_h=0.7)
    text(s, 0.45, 4.35, 12.4, 0.5, c['market_note'], size=12, color=P_TEAL)
    ptable(s, 0.45, 5.0, [3.0, 9.4], c['expand'], size=13, row_h=0.45)

    s = new_slide(prs, c['sl_model'])
    ptable(s, 0.45, 1.25, [2.6, 9.8], c['canvas'], size=13, row_h=0.6)
    text(s, 0.45, 5.7, 12.4, 1.3, c['gtm'], size=13)

    s = new_slide(prs, c['sl_arch'])
    picture(s, png('sys', lang), 2.5, 1.08, h=3.85)
    ptable(s, 0.45, 5.05, [1.6, 8.2, 2.6], c['scope'], size=11.5, row_h=0.34)

    s = new_slide(prs, c['sl_data'])
    ptable(s, 0.45, 1.2, [2.6, 3.2, 3.8, 2.8], c['data'], size=11.5, row_h=0.36)
    ptable(s, 0.45, 4.1, [5.0, 2.6, 4.8], c['licences'], size=10.5, row_h=0.34)
    text(s, 0.45, 6.3, 12.4, 0.75, c['law'][1] + ' ' + c['law'][2], size=10.5)

    s = new_slide(prs, c['sl_risk'])
    ptable(s, 0.45, 1.25, [3.9, 1.3, 1.2, 6.0], c['risks'], size=12, center=(1, 2), row_h=0.55, levels=(1, 2))

    s = new_slide(prs, c['sl_status'])
    ptable(s, 0.45, 1.2, [2.6, 9.8], c['status'], size=11.5, row_h=0.46)
    ptable(s, 0.45, 3.75, [2.6, 4.4], c['roadmap'], size=11, row_h=0.37)
    ptable(s, 7.65, 3.75, [2.0, 1.3, 1.9], team_rows(c), size=11, row_h=0.37)
    lead, rows = validation(c, lang)
    text(s, 0.45, 6.25, 12.4, 0.8, lead, size=10.5)

    if rows:
        s = new_slide(prs, c['s14'])
        ptable(s, 0.45, 1.35, [3.6, 8.8], rows, size=14, row_h=0.7)

    s = new_slide(prs, c['refs'])
    half = (len(SOURCES) + 1) // 2
    pitch = 5.8 / half
    for i, (title, url) in enumerate(SOURCES.values()):
        column, row = divmod(i, half)
        box_ = s.shapes.add_textbox(Inches(0.45 + column * 6.3), Inches(1.12 + row * pitch), Inches(6.2), Inches(pitch)).text_frame
        box_.word_wrap = True
        box_.margin_top = box_.margin_bottom = 0
        r = box_.paragraphs[0].add_run()
        r.text = f'[S{i + 1}] {title}'
        r.font.size = PPt(8)
        r.hyperlink.address = url

    out = os.path.join(HERE, f'8D-Healthcare-Copilot_Slides_{lang.upper()}.pptx')
    stamp(prs)
    prs.save(out)
    print(out, len(prs.slides), 'slides')


def bundle():
    out = os.path.join(HERE, '8D-Healthcare-Copilot_Round1.zip')
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for name in ('Proposal_VI-EN.docx', 'Slides_VI.pptx', 'Slides_EN.pptx'):
            z.write(os.path.join(HERE, f'8D-Healthcare-Copilot_{name}'), f'8D-Healthcare-Copilot_{name}')
    print(out)


if __name__ == '__main__':
    draw_all()
    build_docx()
    build_pptx('vi')
    build_pptx('en')
    bundle()
