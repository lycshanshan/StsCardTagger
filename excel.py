"""标签定义表的导入与导出。"""
from io import BytesIO
from pathlib import Path
from posixpath import join, normpath
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile
import re

TEMPLATE = Path(__file__).with_name("tags-template.xlsx")
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
FIELDS = ["编号", "标签", "标签类型(下拉选择)", "权重(1-100)", "解释（非必填）"]


def workbook_parts(archive):
    book = ET.fromstring(archive.read("xl/workbook.xml"))
    relations = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    paths = {r.get("Id"): normpath(join("xl", r.get("Target"))).lstrip("/") for r in relations}
    return {s.get("name"): paths[s.get(RID)] for s in book.find(NS + "sheets")}


def strings(node):
    return "".join(x.text or "" for x in node.iter(NS + "t"))


def rows(archive, part, shared):
    sheet = ET.fromstring(archive.read(part))
    for row in sheet.find(NS + "sheetData"):
        cells = [""] * 5
        for cell in row.findall(NS + "c"):
            col = cell.get("r").rstrip("0123456789")
            if col not in ("A", "B", "C", "D", "E"):
                continue
            value = cell.findtext(NS + "v", "")
            kind = cell.get("t")
            if kind == "s":
                value = shared[int(value)]
            elif kind == "inlineStr":
                value = strings(cell)
            elif kind == "e" or (cell.find(NS + "f") is not None and not value):
                raise ValueError(f"{cell.get('r')} 有错误或未计算的公式，请在 Excel 中检查后保存")
            cells[ord(col) - 65] = value
        if any(cells):
            yield row.get("r"), cells


def read_xlsx(data):
    with ZipFile(BytesIO(data)) as archive:
        if sum(f.file_size for f in archive.infolist()) > 48 * 1024 * 1024:
            raise ValueError("工作簿解压后超出 48 MB")
        parts = workbook_parts(archive)
        shared = []
        if "xl/sharedStrings.xml" in archive.namelist():
            shared = [strings(s) for s in ET.fromstring(archive.read("xl/sharedStrings.xml"))]
        if "Sheet1" not in parts:
            raise ValueError("缺少标签定义工作表 Sheet1")
        table = rows(archive, parts["Sheet1"], shared)
        _, heading = next(table, (0, []))
        legacy = heading[:4] == FIELDS[1:]
        if not legacy and heading != FIELDS:
            raise ValueError("标签表的列名或顺序与模板不一致")
        tags = []
        for line, values in table:
            number, name, group, weight, note = ([""] + values[:4]) if legacy else values
            number, weight = number.strip(), weight.strip()
            if not re.fullmatch(r"(?:[0-9]+(?:\.0+)?)?", number) or not re.fullmatch(r"[0-9]+(?:\.0+)?", weight):
                raise ValueError(f"第 {line} 行的编号或权重格式有误")
            tags.append(dict(id=int(number.split(".")[0]) if number else None, name=name, type=group,
                             weight=int(weight.split(".")[0]), description=note))
        categories = []
        if "tagtype" in parts:
            types = rows(archive, parts["tagtype"], shared)
            if next(types, (0, [""]))[1][0] != "标签类型":
                raise ValueError("请检查 tagtype 工作表的第一列")
            categories = [cells[0] for _, cells in types if cells[0]]
        return {"tags": tags, "categories": categories}


def cell_xml(coord, value):
    if isinstance(value, int):
        return f'<c r="{coord}"><v>{value}</v></c>'
    # 文本按字面量写入，保留空格和换行。
    text = escape(value).replace("\r", "&#13;")
    return f'<c r="{coord}" t="inlineStr"><is><t xml:space="preserve">{text}</t></is></c>'


def sheet_xml(raw, table, end):
    content = []
    for row, values in enumerate(table, 1):
        cells = "".join(cell_xml(f"{letter}{row}", value)
                        for letter, value in zip("ABCDE", values) if value != "")
        content.append(f'<row r="{row}">{cells}</row>')
    xml = raw.decode().replace(f'A1:{end}8"', f'A1:{end}{len(table)}"')
    start = xml.index("<sheetData>") + len("<sheetData>")
    return (xml[:start] + "".join(content) + xml[xml.index("</sheetData>"):]).encode()


def write_xlsx(state):
    tags = [FIELDS] + [[t[k] for k in ("id", "name", "type", "weight", "description")] for t in state["tags"]]
    types = [["标签类型", "", "注：可拓展表格"]] + [[name] for name in state["categories"]]
    buf = BytesIO()
    with ZipFile(TEMPLATE) as src, ZipFile(buf, "w", ZIP_DEFLATED) as dst:
        for part in src.namelist():
            data = src.read(part)
            if part == "xl/worksheets/sheet1.xml":
                data = sheet_xml(data, tags, "E")
            elif part == "xl/worksheets/sheet2.xml":
                data = sheet_xml(data, types, "C")
            elif part == "xl/tables/table1.xml":
                data = data.replace(b"A1:A8", f"A1:A{len(types)}".encode())
            elif part == "xl/sharedStrings.xml":
                data = f'<sst xmlns="{NS[1:-1]}" count="0" uniqueCount="0"/>'.encode()
            dst.writestr(part, data)
    return buf.getvalue()
