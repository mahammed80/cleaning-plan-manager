import PDFDocument from 'pdfkit';
import type { ProofReport, ProofRow } from '../services/reports.service.js';

/** PDFKit's built-in fonts are Latin-1; replace anything outside printable ASCII. */
function pdfText(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, '?');
}

const INK = '#1B2422';
const MUTED = '#5C6663';
const HAIRLINE = '#D9D4CA';
const PAPER = '#F3F1EC';
const ACCENT = '#0E5A4E';
const DANGER = '#A33A2B';

interface Column {
  key: string;
  label: string;
  width: number;
  align?: 'left' | 'right';
}

export function renderProofPdf(report: ProofReport): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: report.title,
        Author: 'Cleaning Plan Manager',
        Subject: `${report.scope} / ${report.range.from} to ${report.range.to}`,
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageLeft = doc.page.margins.left;
    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const bottomLimit = doc.page.height - 56;

    const ensureSpace = (needed: number): void => {
      if (doc.y + needed > bottomLimit) {
        doc.addPage();
      }
    };

    // ---- Header ----------------------------------------------------------
    doc.rect(0, 0, doc.page.width, 8).fill(ACCENT);
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(20).text(pdfText(report.title), pageLeft, 40);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(MUTED)
      .text(
        `Period: ${report.range.from} to ${report.range.to} (${report.timezone})   |   Generated: ${report.generated_at.slice(0, 16).replace('T', ' ')} UTC`,
        pageLeft,
        doc.y + 4,
      );
    doc.text(`Scope: ${pdfText(report.scope)}`, pageLeft, doc.y + 2);

    // ---- Summary band ----------------------------------------------------
    doc.moveDown(1.2);
    const bandY = doc.y;
    const bandHeight = 46;
    const cells: { label: string; value: number; color: string }[] = [
      { label: 'EXPECTED', value: report.summary.expected, color: INK },
      { label: 'COMPLETED', value: report.summary.completed, color: ACCENT },
      { label: 'MISSED', value: report.summary.missed, color: report.summary.missed > 0 ? DANGER : INK },
      { label: 'PENDING', value: report.summary.pending, color: INK },
    ];
    const cellWidth = pageWidth / cells.length;
    doc.roundedRect(pageLeft, bandY, pageWidth, bandHeight, 6).fill(PAPER);
    cells.forEach((cell, index) => {
      const x = pageLeft + index * cellWidth + 12;
      doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7).text(cell.label, x, bandY + 9, { lineBreak: false });
      doc.fillColor(cell.color).font('Helvetica-Bold').fontSize(16).text(String(cell.value), x, bandY + 20, { lineBreak: false });
    });
    doc.y = bandY + bandHeight + 18;
    doc.x = pageLeft;

    // ---- Completed cleanings table --------------------------------------
    const columns: Column[] = [
      { key: 'date', label: 'DATE', width: 58 },
      { key: 'time', label: 'TIME', width: 34 },
      { key: 'room', label: 'ROOM (FLOOR)', width: 108 },
      { key: 'staff', label: 'STAFF', width: 84 },
      { key: 'checklist', label: 'CHECKLIST', width: 139 },
      { key: 'photo', label: 'PHOTO', width: 34 },
      { key: 'hash', label: 'AUDIT HASH', width: 58 },
    ];

    const drawTableHeader = (): void => {
      const y = doc.y;
      doc.rect(pageLeft, y, pageWidth, 20).fill(PAPER);
      let x = pageLeft + 4;
      doc.font('Helvetica-Bold').fontSize(7).fillColor(MUTED);
      for (const column of columns) {
        doc.text(column.label, x, y + 6.5, { width: column.width - 6, lineBreak: false });
        x += column.width;
      }
      doc.y = y + 20;
      doc.x = pageLeft;
    };

    const rowCell = (row: ProofRow, key: string): string => {
      switch (key) {
        case 'date':
          return row.service_date;
        case 'time':
          return row.scanned_at_local.split(' ')[1] ?? '';
        case 'room':
          return `${row.room_name} (F${row.floor})`;
        case 'staff':
          return row.staff_name;
        case 'checklist':
          return row.checklist_total > 0 ? `${row.checklist_done}/${row.checklist_total}  ${row.checklist_summary}` : '-';
        case 'photo':
          return row.photo_signed_url ? 'Yes' : '-';
        case 'hash':
          return row.audit_hash ? `${row.audit_hash.slice(0, 10)}...` : '-';
        default:
          return '-';
      }
    };

    doc.fillColor(INK).font('Helvetica-Bold').fontSize(11).text('Completed cleanings', pageLeft, doc.y);
    doc.moveDown(0.3);
    drawTableHeader();

    const completed = report.rows.filter((row) => row.status === 'completed');
    if (completed.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('No cleanings were recorded in this period.', pageLeft + 4, doc.y + 8);
      doc.y += 24;
    }
    completed.forEach((row, index) => {
      doc.font('Helvetica').fontSize(7.5);
      let rowHeight = 16;
      for (const column of columns) {
        const text = pdfText(rowCell(row, column.key));
        rowHeight = Math.max(rowHeight, doc.heightOfString(text, { width: column.width - 8 }) + 8);
      }
      ensureSpace(rowHeight);
      const y = doc.y;
      if (index % 2 === 1) {
        doc.rect(pageLeft, y, pageWidth, rowHeight).fill('#FAF9F6');
      }
      let x = pageLeft + 4;
      doc.font('Helvetica').fontSize(7.5).fillColor(INK);
      for (const column of columns) {
        doc.text(pdfText(rowCell(row, column.key)), x, y + 4, {
          width: column.width - 8,
          height: rowHeight - 6,
          ellipsis: true,
        });
        x += column.width;
      }
      doc
        .moveTo(pageLeft, y + rowHeight)
        .lineTo(pageLeft + pageWidth, y + rowHeight)
        .lineWidth(0.5)
        .strokeColor(HAIRLINE)
        .stroke();
      doc.y = y + rowHeight;
      doc.x = pageLeft;
    });

    // ---- Missed cleanings -----------------------------------------------
    const missed = report.rows.filter((row) => row.status === 'missed');
    ensureSpace(70);
    doc.moveDown(1.4);
    doc.fillColor(report.summary.missed > 0 ? DANGER : INK).font('Helvetica-Bold').fontSize(11).text('Missed cleanings', pageLeft, doc.y);
    doc.moveDown(0.3);
    if (missed.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('No missed cleanings in this period.', pageLeft, doc.y);
    } else {
      for (const row of missed) {
        ensureSpace(18);
        const y = doc.y;
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(INK).text(row.service_date, pageLeft, y, { width: 70, lineBreak: false });
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor(INK)
          .text(pdfText(`${row.room_name} (Floor ${row.floor})`), pageLeft + 74, y, { width: 170, lineBreak: false });
        doc.text(pdfText(row.staff_name), pageLeft + 250, y, { width: 120, lineBreak: false });
        doc.fillColor(MUTED).text(`Window ${row.window}`, pageLeft + 375, y, { width: 120, lineBreak: false });
        doc.y = y + 16;
        doc.x = pageLeft;
      }
    }

    // ---- Footer with page numbers ---------------------------------------
    const range = doc.bufferedPageRange();
    for (let index = 0; index < range.count; index += 1) {
      doc.switchToPage(range.start + index);
      const margins = doc.page.margins;
      doc.page.margins = { ...margins, bottom: 0 };
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(MUTED)
        .text(
          `Cleaning Plan Manager  |  ${report.range.from} to ${report.range.to}  |  Page ${index + 1} of ${range.count}`,
          pageLeft,
          doc.page.height - 30,
          { width: pageWidth, align: 'center', lineBreak: false },
        );
      doc.page.margins = margins;
    }

    doc.end();
  });
}
