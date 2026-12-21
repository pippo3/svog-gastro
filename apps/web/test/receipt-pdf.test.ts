import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMonthlyReceipt } from '../../../packages/shared/src/monthly-receipt.ts';
import { receiptDocument } from '../src/app/receipt-pdf.ts';

test('receipt PDF opens with separate cash, bank and combined monthly income amounts',
  /** Prüft die tatsächlich exportierten Summen auf der ersten Belegseite. */
  () => {
    const report = createMonthlyReceipt({
      people: [{ id: 'p', first: 'Test', last: 'Person', kind: 'member' }], articles: [], bookings: [],
      payments: [
        { id: 'cash', personId: 'p', date: '2026-02-10T12:00:00Z', amount: 1400, actor: 'Test', method: 'cash' },
        { id: 'bank', personId: 'p', date: '2026-02-11T12:00:00Z', amount: 900, actor: 'Test', method: 'bank', invoiceId: 'invoice' },
      ],
    }, '2026-02', 'Test', new Date('2026-03-01T10:00:00Z'));
    const definition = receiptDocument(report, 'synthetic-logo');
    const summary = (definition.content as any[]).find(
      /** Wählt die erste kompakte Summenübersicht vor den variablen Zahlungstabellen. @param node - Exportierter Inhaltsblock. @returns Wahr für die dreispaltige Übersicht. */
      node => node.table?.body?.[0]?.length === 3,
    );
    assert.deepEqual(summary.table.body[0].map(
      /** Liest den sichtbaren Summenbetrag pro Zahlungsart. @param cell - Summenzelle des exportierten Belegs. @returns Formatierter Eurobetrag. */
      (cell: any) => cell.stack[1].text,
    ), ['14,00 €', '9,00 €', '23,00 €']);
  });
